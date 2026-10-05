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
  funding_tags: string | null   // comma-separated SET from MySQL
  distributor: string | null
  stage: string; tcv: number | null; start_date: string | null; end_date: string | null
  notes: string | null; lead_gen_date: string | null; deal_source: string | null
}
interface Lookup { id: number; name: string }
interface Stage { code: string; label: string; sort_order: number }
interface Lookups { revenue_types: Lookup[]; project_types: Lookup[]; customers: Lookup[]; project_stages: Stage[]; deal_sources: Lookup[] }

type SortDir = 'asc' | 'desc'

const CLOUD_PROVIDERS = ['AWS', 'Azure', 'GCP', 'Multi-Cloud', 'Other']
const CLOUD_ICON: Record<string, string> = {
  AWS: '🟠', Azure: '🔵', GCP: '🟢', 'Multi-Cloud': '🌐', Other: '☁️',
}

const FUNDING_OPTIONS = ['ECIF', 'Pre-Assessment', 'Post-Assessment'] as const
const DISTRIBUTOR_OPTIONS = ['Savex', 'Redington', 'Crayon'] as const

const STAGE_BADGE: Record<string, string> = {
  prospect: 'warning',
  won: 'success',
  lost: 'danger',
}

const EMPTY = {
  customer_id: '', name: '', revenue_type_id: '', project_type_id: '',
  cloud_provider: '', funding_tags: [] as string[], distributor: '',
  stage: 'prospect', tcv: '', start_date: '', end_date: '',
  notes: '', lead_gen_date: '', deal_source: '',
}

export default function Projects() {
  const qc = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [form, setForm] = useState<typeof EMPTY>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [filterStage, setFilterStage] = useState('all')
  const [search, setSearch] = useState('')
  const [sortCol, setSortCol] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [docsProjectId, setDocsProjectId] = useState<number | null>(null)

  const { data: projects = [], isLoading } = useQuery<Project[]>({
    queryKey: ['projects'],
    queryFn: () => api.get('/projects').then(r => r.data),
  })
  const { data: lookups } = useQuery<Lookups>({
    queryKey: ['project-lookups'],
    queryFn: () => api.get('/projects/lookups').then(r => r.data),
  })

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
    let rows = filterStage === 'all' ? projects : projects.filter(p => p.stage === filterStage)

    if (q) {
      rows = rows.filter(p =>
        p.customer_name.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.deal_source || '').toLowerCase().includes(q) ||
        (p.revenue_type || '').toLowerCase().includes(q) ||
        (p.project_type || '').toLowerCase().includes(q) ||
        (p.cloud_provider || '').toLowerCase().includes(q)
      )
    }

    if (sortCol) {
      rows = [...rows].sort((a: any, b: any) => {
        const av = a[sortCol] ?? '', bv = b[sortCol] ?? ''
        const cmp = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv))
        return sortDir === 'asc' ? cmp : -cmp
      })
    }
    return rows
  }, [projects, filterStage, search, sortCol, sortDir])

  function openAdd() { setEditing(null); setForm(EMPTY); setError(''); setShowModal(true) }
  function openEdit(p: Project) {
    setEditing(p)
    setForm({
      customer_id: String(p.customer_id), name: p.name,
      revenue_type_id: p.revenue_type_id ? String(p.revenue_type_id) : '',
      project_type_id: p.project_type_id ? String(p.project_type_id) : '',
      cloud_provider: p.cloud_provider || '',
      funding_tags: p.funding_tags ? p.funding_tags.split(',').map(s => s.trim()).filter(Boolean) : [],
      distributor: p.distributor || '',
      stage: p.stage,
      tcv: p.tcv ? String(p.tcv) : '',
      start_date: p.start_date?.slice(0, 10) || '',
      end_date: p.end_date?.slice(0, 10) || '',
      notes: p.notes || '',
      lead_gen_date: p.lead_gen_date?.slice(0, 10) || '',
      deal_source: p.deal_source || '',
    })
    setError(''); setShowModal(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.customer_id || !form.name.trim()) { setError('Customer and project name are required'); return }
    setSaving(true); setError('')
    try {
      const payload = {
        ...form,
        tcv: form.tcv ? parseFloat(form.tcv) : null,
        customer_id: parseInt(form.customer_id),
        revenue_type_id: form.revenue_type_id ? parseInt(form.revenue_type_id) : null,
        project_type_id: form.project_type_id ? parseInt(form.project_type_id) : null,
        lead_gen_date: form.lead_gen_date || null,
        deal_source: form.deal_source || null,
        funding_tags: form.funding_tags.length ? form.funding_tags.join(',') : null,
        distributor: form.distributor || null,
      }
      if (editing) await api.put(`/projects/${editing.id}`, payload)
      else await api.post('/projects', payload)
      qc.invalidateQueries({ queryKey: ['projects'] })
      qc.invalidateQueries({ queryKey: ['revenue-grid'] })
      setShowModal(false)
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  const customerList = lookups?.customers || []
  const wonCount      = projects.filter(p => p.stage === 'won').length
  const prospectCount = projects.filter(p => p.stage === 'prospect').length
  const totalTCV      = projects.filter(p => p.stage !== 'lost').reduce((s, p) => s + (parseFloat(String(p.tcv)) || 0), 0)
  const fmtINR = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 })

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="tab-bar">
          {[{ value: 'all', label: 'All' }, ...(lookups?.project_stages ?? []).map(s => ({ value: s.code, label: s.label }))].map(s => (
            <button key={s.value} className={`tab-btn${filterStage === s.value ? ' active' : ''}`} onClick={() => setFilterStage(s.value)}>
              {s.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-primary" onClick={openAdd}>+ Add Project</button>
        </div>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 20 }}>
        <div className="stat-card success"><div className="label">Won</div><div className="value">{wonCount}</div></div>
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
                  <SortTh col="funding_tags">Funding</SortTh>
                  <SortTh col="distributor">Distributor</SortTh>
                  <SortTh col="deal_source">Lead Source</SortTh>
                  <SortTh col="lead_gen_date">Lead Gen Date</SortTh>
                  <SortTh col="stage">Stage</SortTh>
                  <SortTh col="tcv" style={{ textAlign: 'right' }}>TCV</SortTh>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(p => (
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
                      {p.funding_tags
                        ? <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                            {p.funding_tags.split(',').map(t => (
                              <span key={t} className="badge badge-blue" style={{ fontSize: 10, padding: '1px 5px' }}>{t.trim()}</span>
                            ))}
                          </div>
                        : <span style={{ color: '#94a3b8' }}>—</span>}
                    </td>
                    <td>
                      {p.distributor
                        ? <span className="badge badge-neutral" style={{ fontSize: 11 }}>{p.distributor}</span>
                        : <span style={{ color: '#94a3b8' }}>—</span>}
                    </td>
                    <td>{p.deal_source || <span style={{ color: '#94a3b8' }}>—</span>}</td>
                    <td>{p.lead_gen_date ? p.lead_gen_date.slice(0, 10) : <span style={{ color: '#94a3b8' }}>—</span>}</td>
                    <td>
                      <span className={`badge badge-${STAGE_BADGE[p.stage] ?? 'neutral'}`}>
                        {lookups?.project_stages.find(s => s.code === p.stage)?.label ?? p.stage}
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit project modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editing ? `Edit Project #${editing.id}` : 'Add Project'}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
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
                    <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Cloud Migration Phase 1" required />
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
                    <label>Stage</label>
                    <select value={form.stage} onChange={e => setForm({ ...form, stage: e.target.value })}>
                      {(lookups?.project_stages ?? []).map(s => <option key={s.code} value={s.code}>{s.label}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Source of Lead</label>
                    <select value={form.deal_source} onChange={e => setForm({ ...form, deal_source: e.target.value })}>
                      <option value="">— Not specified —</option>
                      {(lookups?.deal_sources ?? []).map(ls => <option key={ls.id} value={ls.name}>{ls.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Lead Gen Date</label>
                    <input type="date" value={form.lead_gen_date} onChange={e => setForm({ ...form, lead_gen_date: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Cloud Provider</label>
                    <select value={form.cloud_provider} onChange={e => setForm({ ...form, cloud_provider: e.target.value })}>
                      <option value="">— Not specified —</option>
                      {CLOUD_PROVIDERS.map(cp => <option key={cp} value={cp}>{CLOUD_ICON[cp]} {cp}</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>Funding Tags</label>
                  <div style={{ display: 'flex', gap: 20, paddingTop: 6 }}>
                    {FUNDING_OPTIONS.map(opt => (
                      <label key={opt} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, cursor: 'pointer', fontWeight: 400, whiteSpace: 'nowrap' }}>
                        <input
                          type="checkbox"
                          checked={form.funding_tags.includes(opt)}
                          onChange={e => {
                            const next = e.target.checked
                              ? [...form.funding_tags, opt]
                              : form.funding_tags.filter(t => t !== opt)
                            setForm({ ...form, funding_tags: next })
                          }}
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Distributor</label>
                    <select value={form.distributor} onChange={e => setForm({ ...form, distributor: e.target.value })}>
                      <option value="">— None —</option>
                      {DISTRIBUTOR_OPTIONS.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>TCV (₹)</label>
                    <input type="number" value={form.tcv} onChange={e => setForm({ ...form, tcv: e.target.value })} placeholder="5000000" />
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
                <div className="form-group">
                  <label>Notes</label>
                  <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save' : 'Add Project'}</button>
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
