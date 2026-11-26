import { useState, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'

interface Employee {
  id: number; name: string; designation: string | null; role_type: string
  annual_ctc: number | null; join_date: string | null; exit_date: string | null
  status: string; is_tbh: number
}

type SortDir = 'asc' | 'desc'

const ROLE_TYPES = ['regular', 'consultant', 'part-time', 'intern', 'contract']
const EMPTY = { name: '', designation: '', role_type: 'regular', annual_ctc: '', join_date: '', exit_date: '', status: 'active', sort_order: '0', is_tbh: false }

export default function Employees() {
  const qc = useQueryClient()
  const { hasRole } = useAuth()
  const canSeeCTC = hasRole('admin', 'finance')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Employee | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [sortCol, setSortCol] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<SortDir>('asc')

  const { data: employees = [], isLoading } = useQuery<Employee[]>({
    queryKey: ['employees'],
    queryFn: () => api.get('/employees').then(r => r.data),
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
    let rows = q
      ? employees.filter(e =>
          e.name.toLowerCase().includes(q) ||
          (e.designation || '').toLowerCase().includes(q) ||
          e.role_type.toLowerCase().includes(q)
        )
      : employees

    if (sortCol) {
      rows = [...rows].sort((a: any, b: any) => {
        const av = a[sortCol] ?? '', bv = b[sortCol] ?? ''
        const cmp = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv))
        return sortDir === 'asc' ? cmp : -cmp
      })
    }
    return rows
  }, [employees, search, sortCol, sortDir])

  function openAdd() { setEditing(null); setForm(EMPTY); setError(''); setShowModal(true) }
  function openEdit(e: Employee) {
    setEditing(e)
    setForm({ name: e.name, designation: e.designation||'', role_type: e.role_type,
      annual_ctc: e.annual_ctc ? String(e.annual_ctc) : '', join_date: e.join_date?.slice(0,10)||'',
      exit_date: e.exit_date?.slice(0,10)||'', status: e.status, sort_order: '0', is_tbh: !!e.is_tbh })
    setError(''); setShowModal(true)
  }

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault()
    if (!form.name.trim()) { setError('Name is required'); return }
    setSaving(true); setError('')
    try {
      const payload = { ...form, annual_ctc: form.annual_ctc ? parseFloat(form.annual_ctc) : null, is_tbh: form.is_tbh ? 1 : 0 }
      if (editing) await api.put(`/employees/${editing.id}`, payload)
      else await api.post('/employees', payload)
      qc.invalidateQueries({ queryKey: ['employees'] })
      qc.invalidateQueries({ queryKey: ['expenses-grid'] })
      setShowModal(false)
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  const active  = employees.filter(e => e.status === 'active' && !e.is_tbh).length
  const tbhCount = employees.filter(e => e.is_tbh).length
  const fmtINR = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 })

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 0 }}>
          <div className="stat-card accent" style={{ padding: '12px 20px' }}>
            <div className="label">Active Headcount</div><div className="value" style={{ fontSize: 28 }}>{active}</div>
          </div>
          <div className="stat-card" style={{ padding: '12px 20px', borderLeft: '3px solid #a855f7' }}>
            <div className="label">To Be Hired (TBH)</div><div className="value" style={{ fontSize: 28, color: '#a855f7' }}>{tbhCount}</div>
          </div>
          <div className="stat-card" style={{ padding: '12px 20px' }}>
            <div className="label">Total</div><div className="value" style={{ fontSize: 28, color: '#94a3b8' }}>{employees.length}</div>
          </div>
        </div>
        <button className="btn btn-primary" onClick={openAdd}>+ Add Employee</button>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3>Employee Master ({visible.length})</h3>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Monthly salaries are entered on the Expenses screen</span>
          </div>
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search name, designation…"
            style={{ width: 240, padding: '6px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, background: 'var(--bg)', color: 'var(--text)' }}
          />
        </div>
        {isLoading ? <div className="empty">Loading…</div> : employees.length === 0 ? (
          <div className="empty"><p>No employees yet.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <SortTh col="id" style={{ width: 56 }}>ID</SortTh>
                  <SortTh col="name">Name</SortTh>
                  <SortTh col="designation">Designation</SortTh>
                  <SortTh col="role_type">Role Type</SortTh>
                  {canSeeCTC && <SortTh col="annual_ctc" style={{ textAlign: 'right' }}>Annual CTC</SortTh>}
                  <SortTh col="join_date">Join Date</SortTh>
                  <SortTh col="exit_date">Exit Date</SortTh>
                  <SortTh col="status">Status</SortTh>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(emp => (
                  <tr key={emp.id} style={emp.is_tbh ? { background: '#faf5ff', opacity: 0.85 } : undefined}>
                    <td style={{ color: '#94a3b8', fontSize: 12, fontFamily: 'monospace' }}>{emp.id}</td>
                    <td style={{ fontWeight: 600 }}>
                      {emp.name}
                      {!!emp.is_tbh && (
                        <span style={{ marginLeft: 7, fontSize: 10, fontWeight: 700, background: '#ede9fe', color: '#7c3aed', borderRadius: 4, padding: '2px 6px', verticalAlign: 'middle', letterSpacing: '0.03em' }}>
                          TBH
                        </span>
                      )}
                    </td>
                    <td>{emp.designation || '—'}</td>
                    <td><span className="badge badge-neutral" style={{ textTransform: 'capitalize', fontSize: 11 }}>{emp.role_type}</span></td>
                    {canSeeCTC && <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: 13 }}>{emp.annual_ctc ? fmtINR(emp.annual_ctc) : '—'}</td>}
                    <td>{emp.join_date ? new Date(emp.join_date).toLocaleDateString('en-IN') : '—'}</td>
                    <td>{emp.exit_date ? new Date(emp.exit_date).toLocaleDateString('en-IN') : '—'}</td>
                    <td>
                      {emp.is_tbh
                        ? <span className="badge" style={{ background: '#ede9fe', color: '#7c3aed', fontSize: 11 }}>TBH</span>
                        : <span className={`badge badge-${emp.status === 'active' ? 'success' : 'neutral'}`}>{emp.status}</span>
                      }
                    </td>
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
              <h3>{editing ? `Edit Employee #${editing.id}` : 'Add Employee'}</h3>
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
                <div className="form-row" style={{ alignItems: 'flex-end' }}>
                  <div className="form-group">
                    <label>Status</label>
                    <select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive / Exited</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 6 }}>
                    <input
                      id="tbh-check" type="checkbox"
                      checked={form.is_tbh}
                      onChange={e => setForm({ ...form, is_tbh: e.target.checked })}
                      style={{ width: 16, height: 16, accentColor: '#7c3aed', cursor: 'pointer' }}
                    />
                    <label htmlFor="tbh-check" style={{ marginBottom: 0, cursor: 'pointer', color: form.is_tbh ? '#7c3aed' : undefined, fontWeight: form.is_tbh ? 600 : undefined }}>
                      To Be Hired (TBH)
                    </label>
                  </div>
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
