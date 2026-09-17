import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { FileText } from 'lucide-react'
import api from '../lib/api'

interface Project {
  id: number; customer_id: number; customer_name: string
  name: string; revenue_type: string | null; project_type: string | null
  revenue_type_id: number | null; project_type_id: number | null
  cloud_provider: string | null
  stage: string; tcv: number | null; start_date: string | null; end_date: string | null; notes: string | null
}
interface Lookup { id: number; name: string }
interface Lookups { revenue_types: Lookup[]; project_types: Lookup[]; customers: Lookup[] }

const CLOUD_PROVIDERS = ['AWS', 'Azure', 'GCP', 'Multi-Cloud', 'Other']

const CLOUD_ICON: Record<string, string> = {
  AWS: '🟠', Azure: '🔵', GCP: '🟢', 'Multi-Cloud': '🌐', Other: '☁️',
}

const EMPTY = { customer_id: '', name: '', revenue_type_id: '', project_type_id: '', cloud_provider: '', stage: 'prospect', tcv: '', start_date: '', end_date: '', notes: '' }

export default function Projects() {
  const qc = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [form, setForm] = useState<typeof EMPTY>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [filterStage, setFilterStage] = useState('all')
  const [newTypeName, setNewTypeName] = useState('')
  const [showTypeModal, setShowTypeModal] = useState<'revenue_types' | 'project_types' | null>(null)

  const { data: projects = [], isLoading } = useQuery<Project[]>({
    queryKey: ['projects'],
    queryFn: () => api.get('/projects').then(r => r.data),
  })
  const { data: lookups } = useQuery<Lookups>({
    queryKey: ['project-lookups'],
    queryFn: () => api.get('/projects/lookups').then(r => r.data),
  })

  const filtered = filterStage === 'all' ? projects : projects.filter(p => p.stage === filterStage)

  function openAdd() { setEditing(null); setForm(EMPTY); setError(''); setShowModal(true) }
  function openEdit(p: Project) {
    setEditing(p)
    setForm({
      customer_id: String(p.customer_id), name: p.name,
      revenue_type_id: p.revenue_type_id ? String(p.revenue_type_id) : '',
      project_type_id: p.project_type_id ? String(p.project_type_id) : '',
      cloud_provider: p.cloud_provider || '',
      stage: p.stage, tcv: p.tcv ? String(p.tcv) : '',
      start_date: p.start_date?.slice(0,10) || '', end_date: p.end_date?.slice(0,10) || '',
      notes: p.notes || '',
    })
    setError(''); setShowModal(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.customer_id || !form.name.trim()) { setError('Customer and project name are required'); return }
    setSaving(true); setError('')
    try {
      const payload = { ...form, tcv: form.tcv ? parseFloat(form.tcv) : null,
        customer_id: parseInt(form.customer_id),
        revenue_type_id: form.revenue_type_id ? parseInt(form.revenue_type_id) : null,
        project_type_id: form.project_type_id ? parseInt(form.project_type_id) : null }
      if (editing) await api.put(`/projects/${editing.id}`, payload)
      else await api.post('/projects', payload)
      qc.invalidateQueries({ queryKey: ['projects'] })
      qc.invalidateQueries({ queryKey: ['revenue-grid'] })
      setShowModal(false)
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  async function addLookup() {
    if (!showTypeModal || !newTypeName.trim()) return
    await api.post(`/projects/lookups/${showTypeModal}`, { name: newTypeName.trim() })
    qc.invalidateQueries({ queryKey: ['project-lookups'] })
    setNewTypeName(''); setShowTypeModal(null)
  }

  async function deleteLookup(table: string, id: number) {
    if (!confirm('Delete this type? It will be removed from all projects.')) return
    await api.delete(`/projects/lookups/${table}/${id}`)
    qc.invalidateQueries({ queryKey: ['project-lookups'] })
  }

  const customerList = lookups?.customers || []
  const prospects  = projects.filter(p => p.stage === 'prospect').length
  const active     = projects.filter(p => p.stage === 'customer').length
  const totalTCV   = projects.reduce((s, p) => s + (parseFloat(String(p.tcv)) || 0), 0)
  const fmtINR = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 })

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="tab-bar">
          {(['all','prospect','customer'] as const).map(s => (
            <button key={s} className={`tab-btn${filterStage === s ? ' active' : ''}`} onClick={() => setFilterStage(s)}>
              {s === 'all' ? 'All' : s === 'prospect' ? 'Prospects' : 'Customers'}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => setShowTypeModal('revenue_types')}>Rev Types</button>
          <button className="btn btn-secondary" onClick={() => setShowTypeModal('project_types')}>Proj Types</button>
          <button className="btn btn-primary" onClick={openAdd}>+ Add Project</button>
        </div>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 20 }}>
        <div className="stat-card accent"><div className="label">Active Customers</div><div className="value">{active}</div></div>
        <div className="stat-card warning"><div className="label">Prospects</div><div className="value">{prospects}</div></div>
        <div className="stat-card success"><div className="label">Total TCV</div><div className="value">{fmtINR(totalTCV)}</div></div>
      </div>

      <div className="card">
        <div className="card-header"><h3>Projects ({filtered.length})</h3></div>
        {isLoading ? <div className="empty">Loading…</div> : filtered.length === 0 ? (
          <div className="empty"><p>No projects found. Add one to get started.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Customer</th><th>Project Name</th><th>Revenue Type</th><th>Project Type</th><th>Cloud</th><th>Stage</th><th style={{ textAlign: 'right' }}>TCV</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {filtered.map(p => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 600 }}>{p.customer_name}</td>
                    <td>{p.name}</td>
                    <td>{p.revenue_type || '—'}</td>
                    <td>{p.project_type || '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {p.cloud_provider
                        ? <span title={p.cloud_provider}>{CLOUD_ICON[p.cloud_provider] ?? '☁️'} {p.cloud_provider}</span>
                        : <span style={{ color: '#94a3b8' }}>—</span>}
                    </td>
                    <td><span className={`badge badge-${p.stage === 'customer' ? 'success' : 'warning'}`}>{p.stage === 'customer' ? 'Customer' : 'Prospect'}</span></td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: 13 }}>{p.tcv ? fmtINR(parseFloat(String(p.tcv))) : '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-sm btn-secondary" onClick={() => openEdit(p)}>Edit</button>
                        <Link to={`/projects/${p.id}/docs`} className="btn btn-sm btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}>
                          <FileText size={12} />Docs
                        </Link>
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
              <h3>{editing ? 'Edit Project' : 'Add Project'}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {error && <div className="error-msg">{error}</div>}
                <div className="form-row">
                  <div className="form-group">
                    <label>Customer *</label>
                    <select value={form.customer_id} onChange={e => setForm({...form, customer_id: e.target.value})} required>
                      <option value="">Select customer…</option>
                      {customerList.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Project Name *</label>
                    <input value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="Cloud Migration Phase 1" required />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Revenue Type</label>
                    <select value={form.revenue_type_id} onChange={e => setForm({...form, revenue_type_id: e.target.value})}>
                      <option value="">Select…</option>
                      {lookups?.revenue_types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Project Type</label>
                    <select value={form.project_type_id} onChange={e => setForm({...form, project_type_id: e.target.value})}>
                      <option value="">Select…</option>
                      {lookups?.project_types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Cloud Provider</label>
                    <select value={form.cloud_provider} onChange={e => setForm({...form, cloud_provider: e.target.value})}>
                      <option value="">— Not specified —</option>
                      {CLOUD_PROVIDERS.map(cp => (
                        <option key={cp} value={cp}>{CLOUD_ICON[cp]} {cp}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Stage</label>
                    <select value={form.stage} onChange={e => setForm({...form, stage: e.target.value})}>
                      <option value="prospect">Prospect</option>
                      <option value="customer">Customer</option>
                    </select>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>TCV (₹)</label>
                    <input type="number" value={form.tcv} onChange={e => setForm({...form, tcv: e.target.value})} placeholder="5000000" />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Start Date</label>
                    <input type="date" value={form.start_date} onChange={e => setForm({...form, start_date: e.target.value})} />
                  </div>
                  <div className="form-group">
                    <label>End Date</label>
                    <input type="date" value={form.end_date} onChange={e => setForm({...form, end_date: e.target.value})} />
                  </div>
                </div>
                <div className="form-group">
                  <label>Notes</label>
                  <textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} />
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

      {/* Add lookup type modal */}
      {showTypeModal && (
        <div className="modal-overlay" onClick={() => setShowTypeModal(null)}>
          <div className="modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Manage {showTypeModal === 'revenue_types' ? 'Revenue Types' : 'Project Types'}</h3>
              <button className="modal-close" onClick={() => setShowTypeModal(null)}>×</button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <input value={newTypeName} onChange={e => setNewTypeName(e.target.value)}
                  placeholder="Add new type…" style={{ flex: 1 }}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLookup() } }} />
                <button className="btn btn-primary" onClick={addLookup}>Add</button>
              </div>
              <table>
                <tbody>
                  {(showTypeModal === 'revenue_types' ? lookups?.revenue_types : lookups?.project_types)?.map(t => (
                    <tr key={t.id}>
                      <td style={{ padding: '6px 0' }}>{t.name}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button className="btn btn-sm" style={{ color: '#ef4444', background: 'transparent', border: 'none' }}
                          onClick={() => deleteLookup(showTypeModal!, t.id)}>Remove</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowTypeModal(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
