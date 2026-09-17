import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'

interface Employee {
  id: number; name: string; designation: string | null; role_type: string
  annual_ctc: number | null; join_date: string | null; exit_date: string | null; status: string
}

const ROLE_TYPES = ['regular', 'consultant', 'part-time', 'intern', 'contract']
const EMPTY = { name: '', designation: '', role_type: 'regular', annual_ctc: '', join_date: '', exit_date: '', status: 'active', sort_order: '0' }

export default function Employees() {
  const qc = useQueryClient()
  const { hasRole } = useAuth()
  const canSeeCTC = hasRole('admin', 'finance')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Employee | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const { data: employees = [], isLoading } = useQuery<Employee[]>({
    queryKey: ['employees'],
    queryFn: () => api.get('/employees').then(r => r.data),
  })

  function openAdd() { setEditing(null); setForm(EMPTY); setError(''); setShowModal(true) }
  function openEdit(e: Employee) {
    setEditing(e)
    setForm({ name: e.name, designation: e.designation||'', role_type: e.role_type,
      annual_ctc: e.annual_ctc ? String(e.annual_ctc) : '', join_date: e.join_date?.slice(0,10)||'',
      exit_date: e.exit_date?.slice(0,10)||'', status: e.status, sort_order: '0' })
    setError(''); setShowModal(true)
  }

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault()
    if (!form.name.trim()) { setError('Name is required'); return }
    setSaving(true); setError('')
    try {
      const payload = { ...form, annual_ctc: form.annual_ctc ? parseFloat(form.annual_ctc) : null }
      if (editing) await api.put(`/employees/${editing.id}`, payload)
      else await api.post('/employees', payload)
      qc.invalidateQueries({ queryKey: ['employees'] })
      qc.invalidateQueries({ queryKey: ['expenses-grid'] })
      setShowModal(false)
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  const active = employees.filter(e => e.status === 'active').length
  const fmtINR = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 })

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(2,1fr)', gap: 12, marginBottom: 0 }}>
          <div className="stat-card accent" style={{ padding: '12px 20px' }}>
            <div className="label">Active Headcount</div><div className="value" style={{ fontSize: 28 }}>{active}</div>
          </div>
          <div className="stat-card" style={{ padding: '12px 20px' }}>
            <div className="label">Total</div><div className="value" style={{ fontSize: 28, color: '#94a3b8' }}>{employees.length}</div>
          </div>
        </div>
        <button className="btn btn-primary" onClick={openAdd}>+ Add Employee</button>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Employee Master</h3>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Monthly salaries are entered on the Expenses screen</span>
        </div>
        {isLoading ? <div className="empty">Loading…</div> : employees.length === 0 ? (
          <div className="empty"><p>No employees yet.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th><th>Designation</th><th>Role Type</th>
                  {canSeeCTC && <th style={{ textAlign: 'right' }}>Annual CTC</th>}
                  <th>Join Date</th><th>Exit Date</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {employees.map(emp => (
                  <tr key={emp.id}>
                    <td style={{ fontWeight: 600 }}>{emp.name}</td>
                    <td>{emp.designation || '—'}</td>
                    <td><span className="badge badge-neutral" style={{ textTransform: 'capitalize', fontSize: 11 }}>{emp.role_type}</span></td>
                    {canSeeCTC && <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: 13 }}>{emp.annual_ctc ? fmtINR(emp.annual_ctc) : '—'}</td>}
                    <td>{emp.join_date ? new Date(emp.join_date).toLocaleDateString('en-IN') : '—'}</td>
                    <td>{emp.exit_date ? new Date(emp.exit_date).toLocaleDateString('en-IN') : '—'}</td>
                    <td><span className={`badge badge-${emp.status === 'active' ? 'success' : 'neutral'}`}>{emp.status}</span></td>
                    <td><button className="btn btn-sm btn-secondary" onClick={() => openEdit(emp)}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editing ? 'Edit Employee' : 'Add Employee'}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {error && <div className="error-msg">{error}</div>}
                <div className="form-row">
                  <div className="form-group">
                    <label>Full Name *</label>
                    <input value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="Rahul Sharma" required />
                  </div>
                  <div className="form-group">
                    <label>Designation</label>
                    <input value={form.designation} onChange={e => setForm({...form, designation: e.target.value})} placeholder="Sr Cloud Engineer" />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Role Type</label>
                    <select value={form.role_type} onChange={e => setForm({...form, role_type: e.target.value})}>
                      {ROLE_TYPES.map(r => <option key={r} value={r} style={{ textTransform: 'capitalize' }}>{r}</option>)}
                    </select>
                  </div>
                  {canSeeCTC && (
                    <div className="form-group">
                      <label>Annual CTC (₹)</label>
                      <input type="number" value={form.annual_ctc} onChange={e => setForm({...form, annual_ctc: e.target.value})} placeholder="1200000" />
                    </div>
                  )}
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Join Date</label>
                    <input type="date" value={form.join_date} onChange={e => setForm({...form, join_date: e.target.value})} />
                  </div>
                  <div className="form-group">
                    <label>Exit Date</label>
                    <input type="date" value={form.exit_date} onChange={e => setForm({...form, exit_date: e.target.value})} />
                  </div>
                </div>
                <div className="form-group">
                  <label>Status</label>
                  <select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive / Exited</option>
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save' : 'Add Employee'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
