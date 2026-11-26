import { useState, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import api from '../lib/api'
import { ProjectDocsPanel } from '../components/ProjectDocsPanel'

interface Project {
  id: number; customer_id: number; customer_name: string
  name: string; revenue_type: string | null; project_type: string | null
  revenue_type_id: number | null; project_type_id: number | null
  cloud_provider: string | null
  funding_tags: string | null   // MySQL SET; UI treats the first value as the Incentive
  customer_deal_source: string | null
  customer_distributor: string | null
  stage: string; tcv: number | null; start_date: string | null; end_date: string | null
  notes: string | null; lead_gen_date: string | null
}
interface Lookup { id: number; name: string }
interface Stage { code: string; label: string; sort_order: number }
interface Lookups { revenue_types: Lookup[]; project_types: Lookup[]; customers: Lookup[]; project_stages: Stage[] }
interface CustomerInfo { id: number; name: string; status: string; deal_source: string | null; distributor: string | null }

type SortDir = 'asc' | 'desc'

const CLOUD_PROVIDERS = ['AWS', 'Azure', 'GCP', 'Multi-Cloud', 'Other']
const CLOUD_ICON: Record<string, string> = {
  AWS: '🟠', Azure: '🔵', GCP: '🟢', 'Multi-Cloud': '🌐', Other: '☁️',
}
const INCENTIVE_OPTIONS = ['ECIF', 'Pre-Assessment', 'Post-Assessment', 'POC'] as const

const STAGE_BADGE: Record<string, string> = { prospect: 'warning', strong_prospect: 'blue', won: 'success', lost: 'danger' }

const firstIncentive = (tags: string | null) => tags ? tags.split(',')[0].trim() : ''

// ── Edit (single project) ────────────────────────────────────────────────────
const EMPTY_EDIT = {
  customer_id: '', name: '', revenue_type_id: '', project_type_id: '',
  cloud_provider: '', incentive: '', stage: 'prospect', tcv: '',
  start_date: '', end_date: '', notes: '', lead_gen_date: '',
}

// ── Add (many projects under one customer) ───────────────────────────────────
interface Row {
  key: number; name: string; revenue_type_id: string; project_type_id: string
  stage: string; cloud_provider: string; incentive: string
  tcv: string; start_date: string; end_date: string
}
let rowSeq = 1
const blankRow = (from?: Row): Row => ({
  key: rowSeq++, name: '', revenue_type_id: from?.revenue_type_id ?? '', project_type_id: '',
  stage: from?.stage ?? 'prospect', cloud_provider: from?.cloud_provider ?? '', incentive: '',
  tcv: '', start_date: '', end_date: '',
})
const isBlank = (r: Row) => !r.name.trim() && !r.tcv && !r.start_date && !r.end_date

const CELL: React.CSSProperties = {
  width: '100%', height: 34, padding: '0 8px', fontSize: 13,
  border: '1px solid var(--border)', borderRadius: 4,
  background: 'var(--surface)', color: 'var(--text)', fontFamily: 'inherit',
}
const TD: React.CSSProperties = { padding: '6px 4px' }
const TH: React.CSSProperties = {
  textAlign: 'left', padding: '8px 4px', fontSize: 11, fontWeight: 700,
  textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', whiteSpace: 'nowrap',
}

export default function Projects() {
  const qc = useQueryClient()
  const [filterStage, setFilterStage] = useState('all')
  const [search, setSearch] = useState('')
  const [sortCol, setSortCol] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [docsProjectId, setDocsProjectId] = useState<number | null>(null)

  // edit modal
  const [editing, setEditing] = useState<Project | null>(null)
  const [form, setForm] = useState(EMPTY_EDIT)

  // add modal
  const [showAdd, setShowAdd] = useState(false)
  const [addCustomer, setAddCustomer] = useState('')
  const [rows, setRows] = useState<Row[]>([blankRow()])
  const [badRows, setBadRows] = useState<Set<number>>(new Set())

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const { data: projects = [], isLoading } = useQuery<Project[]>({
    queryKey: ['projects'],
    queryFn: () => api.get('/projects').then(r => r.data),
  })
  const { data: lookups } = useQuery<Lookups>({
    queryKey: ['project-lookups'],
    queryFn: () => api.get('/projects/lookups').then(r => r.data),
  })
  const { data: customers = [] } = useQuery<CustomerInfo[]>({
    queryKey: ['customers'],
    queryFn: () => api.get('/customers').then(r => r.data),
  })

  const stages = lookups?.project_stages ?? []
  const customerList = lookups?.customers ?? []
  const activeCustomers = customers
    .filter(c => c.status === 'active')
    .sort((a, b) => a.name.localeCompare(b.name))

  function toggleSort(col: string) {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('asc') }
  }

  const SortTh = ({ col, children, style }: { col: string; children: React.ReactNode; style?: React.CSSProperties }) => (
    <th style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap', ...style }}
        onClick={() => toggleSort(col)}>
      {children}{' '}
      <span style={{ opacity: sortCol === col ? 1 : 0.2, fontSize: 10 }}>
        {sortCol === col ? (sortDir === 'asc' ? '▲' : '▼') : '▲▼'}
      </span>
    </th>
  )

  const visible = useMemo(() => {
    const q = search.toLowerCase()
    let list = filterStage === 'all' ? projects : projects.filter(p => p.stage === filterStage)
    if (q) {
      list = list.filter(p =>
        p.customer_name.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.customer_deal_source || '').toLowerCase().includes(q) ||
        (p.revenue_type || '').toLowerCase().includes(q) ||
        (p.project_type || '').toLowerCase().includes(q) ||
        (p.cloud_provider || '').toLowerCase().includes(q)
      )
    }
    if (sortCol) {
      list = [...list].sort((a: any, b: any) => {
        const av = a[sortCol] ?? '', bv = b[sortCol] ?? ''
        const cmp = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv))
        return sortDir === 'asc' ? cmp : -cmp
      })
    }
    return list
  }, [projects, filterStage, search, sortCol, sortDir])

  function afterSave() {
    qc.invalidateQueries({ queryKey: ['projects'] })
    qc.invalidateQueries({ queryKey: ['revenue-grid'] })
  }

  // ── add flow ───────────────────────────────────────────────────────────────
  function openAdd() {
    setAddCustomer(''); setRows([blankRow()]); setBadRows(new Set()); setError(''); setShowAdd(true)
  }
  const setRow = (key: number, patch: Partial<Row>) =>
    setRows(rs => rs.map(r => r.key === key ? { ...r, ...patch } : r))
  const addRow = () => setRows(rs => [...rs, blankRow(rs[rs.length - 1])])
  const removeRow = (key: number) => setRows(rs => rs.length > 1 ? rs.filter(r => r.key !== key) : rs)

  const filledRows = rows.filter(r => !isBlank(r))

  async function saveAdd() {
    if (!addCustomer) { setError('Select a customer'); return }
    if (!filledRows.length) { setError('Enter at least one project'); return }
    const bad = new Set(filledRows.filter(r => !r.name.trim()).map(r => r.key))
    setBadRows(bad)
    if (bad.size) { setError('Every project row needs a name'); return }
    setSaving(true); setError('')
    try {
      await api.post('/projects/bulk', {
        customer_id: parseInt(addCustomer),
        projects: filledRows.map(r => ({
          name: r.name.trim(),
          revenue_type_id: r.revenue_type_id ? parseInt(r.revenue_type_id) : null,
          project_type_id: r.project_type_id ? parseInt(r.project_type_id) : null,
          stage: r.stage,
          cloud_provider: r.cloud_provider || null,
          incentive: r.incentive || null,
          tcv: r.tcv ? parseFloat(r.tcv) : null,
          start_date: r.start_date || null,
          end_date: r.end_date || null,
        })),
      })
      afterSave()
      setShowAdd(false)
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  // ── edit flow ──────────────────────────────────────────────────────────────
  function openEdit(p: Project) {
    setEditing(p)
    setForm({
      customer_id: String(p.customer_id), name: p.name,
      revenue_type_id: p.revenue_type_id ? String(p.revenue_type_id) : '',
      project_type_id: p.project_type_id ? String(p.project_type_id) : '',
      cloud_provider: p.cloud_provider || '',
      incentive: firstIncentive(p.funding_tags),
      stage: p.stage,
      tcv: p.tcv ? String(p.tcv) : '',
      start_date: p.start_date?.slice(0, 10) || '',
      end_date: p.end_date?.slice(0, 10) || '',
      notes: p.notes || '',
      lead_gen_date: p.lead_gen_date?.slice(0, 10) || '',
    })
    setError('')
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!editing) return
    if (!form.customer_id || !form.name.trim()) { setError('Customer and project name are required'); return }
    setSaving(true); setError('')
    try {
      const { incentive, ...rest } = form
      await api.put(`/projects/${editing.id}`, {
        ...rest,
        customer_id: parseInt(form.customer_id),
        revenue_type_id: form.revenue_type_id ? parseInt(form.revenue_type_id) : null,
        project_type_id: form.project_type_id ? parseInt(form.project_type_id) : null,
        tcv: form.tcv ? parseFloat(form.tcv) : null,
        lead_gen_date: form.lead_gen_date || null,
        funding_tags: incentive || null,
      })
      afterSave()
      setEditing(null)
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  const wonCount      = projects.filter(p => p.stage === 'won').length
  const strongCount   = projects.filter(p => p.stage === 'strong_prospect').length
  const prospectCount = projects.filter(p => p.stage === 'prospect').length
  const totalTCV      = projects.filter(p => p.stage !== 'lost').reduce((s, p) => s + (parseFloat(String(p.tcv)) || 0), 0)
  const fmtINR = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 })
  const addTCV = filledRows.reduce((s, r) => s + (parseFloat(r.tcv) || 0), 0)
  const selCust = customers.find(c => String(c.id) === addCustomer)

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="tab-bar">
          {[{ value: 'all', label: 'All' }, ...stages.map(s => ({ value: s.code, label: s.label }))].map(s => (
            <button key={s.value} className={`tab-btn${filterStage === s.value ? ' active' : ''}`} onClick={() => setFilterStage(s.value)}>
              {s.label}
            </button>
          ))}
        </div>
        <button className="btn btn-primary" onClick={openAdd}>+ Add Projects</button>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 20 }}>
        <div className="stat-card success"><div className="label">Won</div><div className="value">{wonCount}</div></div>
        <div className="stat-card accent"><div className="label">Strong Prospects</div><div className="value">{strongCount}</div></div>
        <div className="stat-card warning"><div className="label">Prospects</div><div className="value">{prospectCount}</div></div>
        <div className="stat-card accent"><div className="label">Total TCV (Active)</div><div className="value">{fmtINR(totalTCV)}</div></div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Projects ({visible.length})</h3>
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search customer, project, source…"
            style={{ width: 260, padding: '6px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, background: 'var(--bg)', color: 'var(--text)' }}
          />
        </div>
        {isLoading ? <div className="empty">Loading…</div> : visible.length === 0 ? (
          <div className="empty"><p>No projects found.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <SortTh col="id" style={{ width: 56 }}>ID</SortTh>
                  <SortTh col="customer_name">Customer</SortTh>
                  <SortTh col="name">Project Name</SortTh>
                  <SortTh col="revenue_type">Revenue Type</SortTh>
                  <SortTh col="project_type">Project Type</SortTh>
                  <SortTh col="cloud_provider">Cloud</SortTh>
                  <SortTh col="funding_tags">Incentive</SortTh>
                  <SortTh col="customer_distributor">Distributor</SortTh>
                  <SortTh col="customer_deal_source">Lead Source</SortTh>
                  <SortTh col="stage">Stage</SortTh>
                  <SortTh col="tcv" style={{ textAlign: 'right' }}>TCV</SortTh>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(p => {
                  const inc = firstIncentive(p.funding_tags)
                  return (
                    <tr key={p.id}>
                      <td style={{ color: '#94a3b8', fontSize: 12, fontFamily: 'monospace' }}>{p.id}</td>
                      <td style={{ fontWeight: 600 }}>{p.customer_name}</td>
                      <td>{p.name}</td>
                      <td>{p.revenue_type || '—'}</td>
                      <td>{p.project_type || '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {p.cloud_provider
                          ? <span title={p.cloud_provider}>{CLOUD_ICON[p.cloud_provider] ?? '☁️'} {p.cloud_provider}</span>
                          : <span style={{ color: '#94a3b8' }}>—</span>}
                      </td>
                      <td>
                        {inc
                          ? <span className="badge badge-blue" style={{ fontSize: 10, padding: '1px 6px' }}>{inc}</span>
                          : <span style={{ color: '#94a3b8' }}>—</span>}
                      </td>
                      <td>
                        {p.customer_distributor
                          ? <span className="badge badge-neutral" style={{ fontSize: 11 }}>{p.customer_distributor}</span>
                          : <span style={{ color: '#94a3b8' }}>—</span>}
                      </td>
                      <td>{p.customer_deal_source || <span style={{ color: '#94a3b8' }}>—</span>}</td>
                      <td>
                        <span className={`badge badge-${STAGE_BADGE[p.stage] ?? 'neutral'}`}>
                          {stages.find(s => s.code === p.stage)?.label ?? p.stage}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: 13 }}>
                        {p.tcv ? fmtINR(parseFloat(String(p.tcv))) : '—'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button className="btn btn-sm btn-secondary" onClick={() => openEdit(p)}>Edit</button>
                          <button className="btn btn-sm btn-secondary" onClick={() => setDocsProjectId(p.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <FileText size={12} />Docs
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Add projects (multi-row) ── */}
      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal" style={{ maxWidth: 'none', width: '97vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
            onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add Projects</h3>
              <button className="modal-close" onClick={() => setShowAdd(false)}>×</button>
            </div>
            <div className="modal-body" style={{ flex: 1, overflowY: 'auto' }}>
              {error && <div className="error-msg">{error}</div>}

              <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 16 }}>
                <div className="form-group" style={{ minWidth: 280, marginBottom: 0 }}>
                  <label>Customer *</label>
                  <select value={addCustomer} onChange={e => setAddCustomer(e.target.value)} autoFocus>
                    <option value="">Select customer…</option>
                    {activeCustomers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                {selCust && (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', paddingBottom: 8 }}>
                    Lead source: <strong style={{ color: 'var(--text)' }}>{selCust.deal_source || '—'}</strong>
                    {' · '}Distributor: <strong style={{ color: 'var(--text)' }}>{selCust.distributor || '—'}</strong>
                    <span style={{ marginLeft: 6 }}>(edit on the Customers screen)</span>
                  </div>
                )}
              </div>

              <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1560 }}>
                  <thead>
                    <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
                      <th style={{ ...TH, width: 32, textAlign: 'center' }}>#</th>
                      <th style={{ ...TH, minWidth: 240 }}>Project Name *</th>
                      <th style={{ ...TH, minWidth: 160 }}>Revenue Type</th>
                      <th style={{ ...TH, minWidth: 170 }}>Project Type</th>
                      <th style={{ ...TH, minWidth: 130 }}>Cloud OEM</th>
                      <th style={{ ...TH, minWidth: 160 }}>Incentive</th>
                      <th style={{ ...TH, minWidth: 130, textAlign: 'right' }}>TCV (₹)</th>
                      <th style={{ ...TH, minWidth: 160 }}>Stage</th>
                      <th style={{ ...TH, minWidth: 150 }}>Start Date</th>
                      <th style={{ ...TH, minWidth: 150 }}>End Date</th>
                      <th style={{ ...TH, width: 36 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={r.key} style={{ borderBottom: '1px solid var(--border)', background: badRows.has(r.key) ? '#fef2f2' : undefined }}>
                        <td style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>{i + 1}</td>
                        <td style={TD}>
                          <input style={{ ...CELL, borderColor: badRows.has(r.key) ? '#dc2626' : 'var(--border)' }}
                            value={r.name} placeholder="e.g. GitHub Migration"
                            onChange={e => setRow(r.key, { name: e.target.value })} />
                        </td>
                        <td style={TD}>
                          <select style={CELL} value={r.revenue_type_id} onChange={e => setRow(r.key, { revenue_type_id: e.target.value })}>
                            <option value="">—</option>
                            {lookups?.revenue_types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                          </select>
                        </td>
                        <td style={TD}>
                          <select style={CELL} value={r.project_type_id} onChange={e => setRow(r.key, { project_type_id: e.target.value })}>
                            <option value="">—</option>
                            {lookups?.project_types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                          </select>
                        </td>
                        <td style={TD}>
                          <select style={CELL} value={r.cloud_provider} onChange={e => setRow(r.key, { cloud_provider: e.target.value })}>
                            <option value="">—</option>
                            {CLOUD_PROVIDERS.map(cp => <option key={cp} value={cp}>{cp}</option>)}
                          </select>
                        </td>
                        <td style={TD}>
                          <select style={CELL} value={r.incentive} onChange={e => setRow(r.key, { incentive: e.target.value })}>
                            <option value="">—</option>
                            {INCENTIVE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </td>
                        <td style={TD}>
                          <input style={{ ...CELL, textAlign: 'right', fontFamily: 'monospace' }}
                            type="number" value={r.tcv} placeholder="0"
                            onChange={e => setRow(r.key, { tcv: e.target.value })} />
                        </td>
                        <td style={TD}>
                          <select style={CELL} value={r.stage} onChange={e => setRow(r.key, { stage: e.target.value })}>
                            {stages.map(s => <option key={s.code} value={s.code}>{s.label}</option>)}
                          </select>
                        </td>
                        <td style={TD}>
                          <input style={CELL} type="date" value={r.start_date} onChange={e => setRow(r.key, { start_date: e.target.value })} />
                        </td>
                        <td style={TD}>
                          <input style={CELL} type="date" value={r.end_date} onChange={e => setRow(r.key, { end_date: e.target.value })} />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button type="button" className="btn btn-ghost btn-sm" title="Remove row"
                            style={{ padding: '2px 8px', color: '#94a3b8' }}
                            disabled={rows.length === 1} onClick={() => removeRow(r.key)}>×</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addRow}>+ Add row</button>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {filledRows.length} project{filledRows.length !== 1 ? 's' : ''} · TCV {fmtINR(addTCV)}
                </span>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={saving || !filledRows.length} onClick={saveAdd}>
                {saving ? 'Saving…' : `Save ${filledRows.length || ''} project${filledRows.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Edit single project ── */}
      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Edit Project #{editing.id}</h3>
              <button className="modal-close" onClick={() => setEditing(null)}>×</button>
            </div>
            <form onSubmit={saveEdit}>
              <div className="modal-body">
                {error && <div className="error-msg">{error}</div>}
                <div className="form-row">
                  <div className="form-group">
                    <label>Customer *</label>
                    <select value={form.customer_id} onChange={e => setForm({ ...form, customer_id: e.target.value })} required>
                      <option value="">Select customer…</option>
                      {customerList.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Project Name *</label>
                    <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Revenue Type</label>
                    <select value={form.revenue_type_id} onChange={e => setForm({ ...form, revenue_type_id: e.target.value })}>
                      <option value="">Select…</option>
                      {lookups?.revenue_types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Project Type</label>
                    <select value={form.project_type_id} onChange={e => setForm({ ...form, project_type_id: e.target.value })}>
                      <option value="">Select…</option>
                      {lookups?.project_types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Cloud OEM</label>
                    <select value={form.cloud_provider} onChange={e => setForm({ ...form, cloud_provider: e.target.value })}>
                      <option value="">— Not specified —</option>
                      {CLOUD_PROVIDERS.map(cp => <option key={cp} value={cp}>{CLOUD_ICON[cp]} {cp}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Incentive</label>
                    <select value={form.incentive} onChange={e => setForm({ ...form, incentive: e.target.value })}>
                      <option value="">— None —</option>
                      {INCENTIVE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>TCV (₹)</label>
                    <input type="number" value={form.tcv} onChange={e => setForm({ ...form, tcv: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Stage</label>
                    <select value={form.stage} onChange={e => setForm({ ...form, stage: e.target.value })}>
                      {stages.map(s => <option key={s.code} value={s.code}>{s.label}</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Start Date</label>
                    <input type="date" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>End Date</label>
                    <input type="date" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Lead Gen Date</label>
                    <input type="date" value={form.lead_gen_date} onChange={e => setForm({ ...form, lead_gen_date: e.target.value })} />
                  </div>
                  <div className="form-group" />
                </div>
                <div className="form-group">
                  <label>Notes</label>
                  <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inline docs modal */}
      {docsProjectId != null && (() => {
        const proj = projects.find(p => p.id === docsProjectId)
        return (
          <div className="modal-overlay" onClick={() => setDocsProjectId(null)}>
            <div className="modal" style={{ maxWidth: 960, width: '96vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
              onClick={e => e.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <h3 style={{ marginBottom: 2 }}>Documents</h3>
                  {proj && <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400 }}>{proj.customer_name} — {proj.name}</div>}
                </div>
                <button className="modal-close" onClick={() => setDocsProjectId(null)}>×</button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px' }}>
                <ProjectDocsPanel projectId={String(docsProjectId)} />
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
