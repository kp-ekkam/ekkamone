import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

interface LineItem {
  id: number; name: string; section: 'opex' | 'capex'
  vendor_name: string | null; notes: string | null
  is_active: number; sort_order: number
}

const EMPTY = { name: '', section: 'opex' as 'opex'|'capex', vendor_name: '', notes: '' }

export default function ExpenseMasters() {
  const qc = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<LineItem | null>(null)
  const [form, setForm] = useState<typeof EMPTY>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [filterSection, setFilterSection] = useState<'all'|'opex'|'capex'>('all')

  const { data: items = [], isLoading } = useQuery<LineItem[]>({
    queryKey: ['expense-line-items'],
    queryFn: () => api.get('/expenses/line-items').then(r => r.data),
  })

  const filtered = filterSection === 'all' ? items : items.filter(i => i.section === filterSection)
  const opexCount  = items.filter(i => i.section === 'opex'  && i.is_active).length
  const capexCount = items.filter(i => i.section === 'capex' && i.is_active).length

  function openAdd(section?: 'opex'|'capex') {
    setEditing(null)
    setForm({ ...EMPTY, section: section || 'opex' })
    setError(''); setShowModal(true)
  }

  function openEdit(item: LineItem) {
    setEditing(item)
    setForm({
      name:        item.name,
      section:     item.section,
      vendor_name: item.vendor_name || '',
      notes:       item.notes || '',
    })
    setError(''); setShowModal(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) { setError('Name is required'); return }
    setSaving(true); setError('')
    try {
      if (editing) await api.put(`/expenses/line-items/${editing.id}`, form)
      else         await api.post('/expenses/line-items', form)
      qc.invalidateQueries({ queryKey: ['expense-line-items'] })
      qc.invalidateQueries({ queryKey: ['expenses-grid'] })
      setShowModal(false)
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  async function toggleActive(item: LineItem) {
    await api.put(`/expenses/line-items/${item.id}`, { is_active: item.is_active ? 0 : 1 })
    qc.invalidateQueries({ queryKey: ['expense-line-items'] })
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div className="tab-bar">
          {(['all','opex','capex'] as const).map(s => (
            <button key={s} className={`tab-btn${filterSection === s ? ' active' : ''}`}
              onClick={() => setFilterSection(s)}>
              {s === 'all' ? 'All' : s.toUpperCase()}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => openAdd('opex')}>+ Add OPEX Item</button>
          <button className="btn btn-secondary" onClick={() => openAdd('capex')}>+ Add CAPEX Item</button>
        </div>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 20 }}>
        <div className="stat-card accent">
          <div className="label">Total Line Items</div>
          <div className="value" style={{fontSize:28}}>{items.filter(i=>i.is_active).length}</div>
          <div className="sub">Active items</div>
        </div>
        <div className="stat-card">
          <div className="label">OPEX Categories</div>
          <div className="value" style={{fontSize:28}}>{opexCount}</div>
          <div className="sub">Operating expenses</div>
        </div>
        <div className="stat-card warning">
          <div className="label">CAPEX Categories</div>
          <div className="value" style={{fontSize:28}}>{capexCount}</div>
          <div className="sub">Capital expenditures</div>
        </div>
      </div>

      {/* OPEX Section */}
      {(filterSection === 'all' || filterSection === 'opex') && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="card-header">
            <h3>OPEX — Operating Expenses</h3>
            <button className="btn btn-sm btn-secondary" onClick={() => openAdd('opex')}>+ Add</button>
          </div>
          {isLoading ? <div className="empty">Loading…</div> : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Item Name</th><th>Vendor / Provider</th><th>Notes</th>
                    <th style={{textAlign:'center'}}>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.filter(i => i.section === 'opex').map(item => (
                    <tr key={item.id} style={{ opacity: item.is_active ? 1 : 0.5 }}>
                      <td style={{ fontWeight: 600 }}>{item.name}</td>
                      <td>{item.vendor_name || '—'}</td>
                      <td style={{ fontSize: 12, color: '#64748b' }}>{item.notes || '—'}</td>
                      <td style={{ textAlign: 'center' }}>
                        <span className={`badge badge-${item.is_active ? 'success' : 'neutral'}`}>
                          {item.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-sm btn-secondary" onClick={() => openEdit(item)}>Edit</button>
                        <button className="btn btn-sm" onClick={() => toggleActive(item)}
                          style={{ background: 'transparent', border: '1px solid #e2e8f0', color: '#64748b', fontSize: 12 }}>
                          {item.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filtered.filter(i => i.section === 'opex').length === 0 && (
                    <tr><td colSpan={5} style={{ textAlign: 'center', padding: 24, color: '#94a3b8' }}>No OPEX items. Add one above.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CAPEX Section */}
      {(filterSection === 'all' || filterSection === 'capex') && (
        <div className="card">
          <div className="card-header">
            <h3>CAPEX — Capital Expenditures</h3>
            <button className="btn btn-sm btn-secondary" onClick={() => openAdd('capex')}>+ Add</button>
          </div>
          {isLoading ? <div className="empty">Loading…</div> : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Item Name</th><th>Vendor / Provider</th><th>Notes</th>
                    <th style={{textAlign:'center'}}>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.filter(i => i.section === 'capex').map(item => (
                    <tr key={item.id} style={{ opacity: item.is_active ? 1 : 0.5 }}>
                      <td style={{ fontWeight: 600 }}>{item.name}</td>
                      <td>{item.vendor_name || '—'}</td>
                      <td style={{ fontSize: 12, color: '#64748b' }}>{item.notes || '—'}</td>
                      <td style={{ textAlign: 'center' }}>
                        <span className={`badge badge-${item.is_active ? 'success' : 'neutral'}`}>
                          {item.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-sm btn-secondary" onClick={() => openEdit(item)}>Edit</button>
                        <button className="btn btn-sm" onClick={() => toggleActive(item)}
                          style={{ background: 'transparent', border: '1px solid #e2e8f0', color: '#64748b', fontSize: 12 }}>
                          {item.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filtered.filter(i => i.section === 'capex').length === 0 && (
                    <tr><td colSpan={5} style={{ textAlign: 'center', padding: 24, color: '#94a3b8' }}>No CAPEX items. Add one above.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editing ? 'Edit Expense Item' : 'Add Expense Item'}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {error && <div className="error-msg">{error}</div>}
                <div className="form-row">
                  <div className="form-group">
                    <label>Item Name *</label>
                    <input value={form.name} onChange={e => setForm({...form, name: e.target.value})}
                      placeholder="e.g. Office Rent" required/>
                  </div>
                  <div className="form-group">
                    <label>Section *</label>
                    <select value={form.section} onChange={e => setForm({...form, section: e.target.value as 'opex'|'capex'})}>
                      <option value="opex">OPEX — Operating Expense</option>
                      <option value="capex">CAPEX — Capital Expenditure</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>Vendor / Provider</label>
                  <input value={form.vendor_name} onChange={e => setForm({...form, vendor_name: e.target.value})}
                    placeholder="e.g. AWS, Zoho, WeWork"/>
                </div>
                <div className="form-group">
                  <label>Notes</label>
                  <textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})}
                    rows={2} placeholder="Any additional details…"/>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : editing ? 'Save' : 'Add Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
