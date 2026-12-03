import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import api from '../../lib/api'
import { PAY_MODES, STATUS_META, fmtMoney, fmtDate, today, num, apiError, type InvoiceDetail, type Payment } from '../../lib/billing'

const r2 = (v: number) => Math.round(v * 100) / 100
const EMPTY = { payment_date: today(), amount_received: '', tds_amount: '', mode: 'bank_transfer', reference: '', notes: '' }

export default function PaymentModal({ invoiceId, canEdit, onClose, onSaved }: {
  invoiceId: number; canEdit: boolean; onClose: () => void; onSaved: () => void
}) {
  const qc = useQueryClient()
  const key = ['billing', 'invoice', invoiceId]
  const { data: inv, isLoading } = useQuery<InvoiceDetail>({ queryKey: key, queryFn: () => api.get(`/billing/invoices/${invoiceId}`).then(r => r.data) })
  const [editing, setEditing] = useState<Payment | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const cur = inv?.currency ?? 'INR'
  // Balance available to this payment (when editing, add its own amounts back)
  const room = inv ? r2(inv.total_amount - inv.received - inv.tds + (editing ? editing.amount_received + editing.tds_amount : 0)) : 0
  const received = num(form.amount_received) ?? 0
  const tds = num(form.tds_amount) ?? 0
  const after = r2(room - received - tds)
  // Offer (don't assume) the shortfall as TDS — a genuine part-payment must stay outstanding
  const shortfall = received > 0 && after > 0.5 ? r2(room - received) : 0

  function startEdit(p: Payment) {
    setEditing(p); setError('')
    setForm({ payment_date: p.payment_date, amount_received: String(p.amount_received), tds_amount: String(p.tds_amount),
      mode: p.mode ?? 'bank_transfer', reference: p.reference ?? '', notes: p.notes ?? '' })
  }
  function reset() { setEditing(null); setForm(EMPTY) }

  async function refresh() {
    await qc.invalidateQueries({ queryKey: key })
    onSaved()
  }

  async function save() {
    setError('')
    if (!form.payment_date) return setError('Enter the payment date')
    if (received + tds <= 0) return setError('Enter the amount received and/or TDS')
    if (received + tds > room + 0.5) return setError(`That's more than the balance of ${fmtMoney(room, cur)}`)
    setSaving(true)
    try {
      const payload = { ...form, amount_received: received, tds_amount: tds }
      if (editing) await api.put(`/billing/payments/${editing.id}`, payload)
      else await api.post(`/billing/invoices/${invoiceId}/payments`, payload)
      reset()
      await refresh()
    } catch (e) { setError(apiError(e, 'Could not save the payment')) }
    finally { setSaving(false) }
  }

  async function remove(p: Payment) {
    if (!confirm(`Delete the payment of ${fmtMoney(p.amount_received + p.tds_amount, cur)} on ${fmtDate(p.payment_date)}?`)) return
    try { await api.delete(`/billing/payments/${p.id}`); if (editing?.id === p.id) reset(); await refresh() }
    catch (e) { setError(apiError(e, 'Could not delete the payment')) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 760, width: '94vw' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Payments — {inv?.invoice_number ?? '…'}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          {isLoading || !inv ? <div className="empty">Loading…</div> : (<>
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 14, fontSize: 13 }}>
              <div><div className="label" style={{ fontSize: 11, color: 'var(--text-muted)' }}>Customer</div><strong>{inv.customer_name}</strong></div>
              <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Invoice total</div><strong style={{ fontFamily: 'monospace' }}>{fmtMoney(inv.total_amount, cur)}</strong></div>
              <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Received</div><strong style={{ fontFamily: 'monospace', color: '#059669' }}>{fmtMoney(inv.received, cur)}</strong></div>
              <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>TDS</div><strong style={{ fontFamily: 'monospace' }}>{fmtMoney(inv.tds, cur)}</strong></div>
              <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Balance</div><strong style={{ fontFamily: 'monospace', color: inv.balance > 0 ? '#d97706' : undefined }}>{fmtMoney(inv.balance, cur)}</strong></div>
              <div style={{ alignSelf: 'center' }}><span className={`badge badge-${STATUS_META[inv.status].badge}`}>{STATUS_META[inv.status].label}</span></div>
            </div>

            {inv.payments.length > 0 && (
              <div className="table-wrap" style={{ marginBottom: 16 }}>
                <table>
                  <thead><tr><th>Date</th><th style={{ textAlign: 'right' }}>Received</th><th style={{ textAlign: 'right' }}>TDS</th><th>Mode</th><th>Reference</th>{canEdit && <th />}</tr></thead>
                  <tbody>
                    {inv.payments.map(p => (
                      <tr key={p.id} style={{ background: editing?.id === p.id ? 'var(--bg)' : undefined }}>
                        <td>{fmtDate(p.payment_date)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#059669' }}>{fmtMoney(p.amount_received, cur)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{p.tds_amount ? fmtMoney(p.tds_amount, cur) : '—'}</td>
                        <td style={{ textTransform: 'capitalize', fontSize: 12 }}>{p.mode?.replace(/_/g, ' ') ?? '—'}</td>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.reference || '—'}</td>
                        {canEdit && (
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <button className="btn btn-sm btn-secondary" onClick={() => startEdit(p)}><Pencil size={12} /></button>{' '}
                            <button className="btn btn-sm btn-danger" onClick={() => remove(p)}><Trash2 size={12} /></button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {canEdit && !inv.is_cancelled && (inv.balance > 0 || editing) && (
              <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '12px 14px' }}>
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>{editing ? 'Edit payment' : 'Record a payment'}</div>
                {error && <div className="error-msg">{error}</div>}
                <div className="form-row">
                  <div className="form-group">
                    <label>Payment date *</label>
                    <input type="date" value={form.payment_date} onChange={e => setForm({ ...form, payment_date: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Amount received ({cur})</label>
                    <input type="number" value={form.amount_received} placeholder={String(room)}
                      onChange={e => setForm({ ...form, amount_received: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>TDS deducted ({cur})</label>
                    <input type="number" value={form.tds_amount} placeholder="0"
                      onChange={e => setForm({ ...form, tds_amount: e.target.value })} />
                    {shortfall > 0 && !form.tds_amount && (
                      <button type="button" onClick={() => setForm({ ...form, tds_amount: String(shortfall) })}
                        style={{ marginTop: 4, background: 'none', border: 'none', padding: 0, fontSize: 11, color: '#2563eb', cursor: 'pointer', textAlign: 'left' }}>
                        Treat remaining {fmtMoney(shortfall, cur)} as TDS
                      </button>
                    )}
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Mode</label>
                    <select value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })}>
                      {PAY_MODES.map(m => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Reference / UTR</label>
                    <input value={form.reference} onChange={e => setForm({ ...form, reference: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Notes</label>
                    <input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: after < -0.5 ? '#dc2626' : 'var(--text-muted)' }}>
                    {received + tds > 0 && (after <= 0.5 ? 'Settles the invoice in full' : `Leaves ${fmtMoney(after, cur)} outstanding`)}
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {editing && <button type="button" className="btn btn-secondary btn-sm" onClick={reset}>Cancel edit</button>}
                    <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={save}>{saving ? 'Saving…' : editing ? 'Update payment' : 'Add payment'}</button>
                  </div>
                </div>
              </div>
            )}
            {!canEdit && inv.payments.length === 0 && <div className="empty">No payments recorded yet.</div>}
          </>)}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
