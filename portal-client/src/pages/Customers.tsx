import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

interface Customer {
  id: number; name: string; industry: string | null
  contact_name: string | null; contact_email: string | null
  contact_phone: string | null; notes: string | null; status: string
}

const EMPTY = { name: '', industry: '', contact_name: '', contact_email: '', contact_phone: '', notes: '', status: 'active' }

export default function Customers() {
  const qc = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Customer | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const { data: customers = [], isLoading } = useQuery<Customer[]>({
    queryKey: ['customers'],
    queryFn: () => api.get('/customers').then(r => r.data),
  })

  function openAdd() { setEditing(null); setForm(EMPTY); setError(''); setShowModal(true) }
  function openEdit(c: Customer) {
    setEditing(c)
    setForm({ name: c.name, industry: c.industry||'', contact_name: c.contact_name||'',
              contact_email: c.contact_email||'', contact_phone: c.contact_phone||'',
              notes: c.notes||'', status: c.status })
    setError(''); setShowModal(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) { setError('Name is required'); return }
    setSaving(true); setError('')
    try {
      if (editing) await api.put(`/customers/${editing.id}`, form)
      else await api.post('/customers', form)
      qc.invalidateQueries({ queryKey: ['customers'] })
      setShowModal(false)
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  const active   = customers.filter(c => c.status === 'active').length
  const inactive = customers.filter(c => c.status !== 'active').length

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(2,1fr)', gap: 12, marginBottom: 0 }}>
          <div className="stat-card accent" style={{ padding: '12px 20px' }}>
            <div className="label">Active</div><div className="value" style={{ fontSize: 28 }}>{active}</div>
          </div>
          <div className="stat-card" style={{ padding: '12px 20px' }}>
            <div className="label">Inactive</div><div className="value" style={{ fontSize: 28, color: '#94a3b8' }}>{inactive}</div>
          </div>
        </div>
        <button className="btn btn-primary" onClick={openAdd}>+ Add Customer</button>
      </div>

      <div className="card">
        <div className="card-header"><h3>Customer Directory</h3></div>
        {isLoading ? <div className="empty">Loading…</div> : customers.length === 0 ? (
          <div className="empty"><p>No customers yet. Add your first customer to get started.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Customer Name</th><th>Industry</th><th>Contact</th>
                  <th>Email</th><th>Phone</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map(c => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 600 }}>{c.name}</td>
                    <td>{c.industry || '—'}</td>
                    <td>{c.contact_name || '—'}</td>
                    <td>{c.contact_email || '—'}</td>
                    <td>{c.contact_phone || '—'}</td>
                    <td><span className={`badge badge-${c.status === 'active' ? 'success' : 'neutral'}`}>{c.status}</span></td>
                    <td><button className="btn btn-sm btn-secondary" onClick={() => openEdit(c)}>Edit</button></td>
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
              <h3>{editing ? 'Edit Customer' : 'Add Customer'}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {error && <div className="error-msg">{error}</div>}
                <div className="form-row">
                  <div className="form-group">
                    <label>Customer Name *</label>
                    <input value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="Acme Corp" required />
                  </div>
                  <div className="form-group">
                    <label>Industry</label>
                    <input value={form.industry} onChange={e => setForm({...form, industry: e.target.value})} placeholder="Technology" />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Contact Name</label>
                    <input value={form.contact_name} onChange={e => setForm({...form, contact_name: e.target.value})} placeholder="Rajesh Kumar" />
                  </div>
                  <div className="form-group">
                    <label>Contact Email</label>
                    <input type="email" value={form.contact_email} onChange={e => setForm({...form, contact_email: e.target.value})} placeholder="rajesh@acme.com" />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Phone</label>
                    <input value={form.contact_phone} onChange={e => setForm({...form, contact_phone: e.target.value})} placeholder="+91 98765 43210" />
                  </div>
                  <div className="form-group">
                    <label>Status</label>
                    <select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>Notes</label>
                  <textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} placeholder="Optional notes…" />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save' : 'Add Customer'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
