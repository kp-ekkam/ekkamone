import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Paperclip, X, AlertTriangle } from 'lucide-react'
import api from '../../lib/api'
import { FilesSection } from '../FilesSection'
import SearchSelect, { type SearchOption } from '../SearchSelect'
import {
  LINE_TYPE_LABEL, fmtMoney, fmtINRShort, today, addDays, num, apiError,
  type POLine, type InvoiceDetail, type PO,
} from '../../lib/billing'

const TH: React.CSSProperties = {
  textAlign: 'left', padding: '8px 8px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
  letterSpacing: '0.04em', color: 'var(--text-muted)', whiteSpace: 'nowrap',
}
const TD: React.CSSProperties = { padding: '6px 8px', fontSize: 13 }
const r2 = (v: number) => Math.round(v * 100) / 100

export default function InvoiceModal({ invoiceId, presetCustomerId, onClose, onSaved }: {
  invoiceId: number | null; presetCustomerId?: number; onClose: () => void; onSaved: () => void
}) {
  const editing = invoiceId != null
  const [loaded, setLoaded] = useState(!editing)
  const [customerId, setCustomerId] = useState(presetCustomerId ? String(presetCustomerId) : '')
  const [form, setForm] = useState({ invoice_number: '', invoice_date: today(), due_date: '', exchange_rate: '', notes: '', is_cancelled: false })
  const [dueTouched, setDueTouched] = useState(false)
  const [alloc, setAlloc] = useState<Record<number, string>>({})       // po_line_id → amount text
  const [prior, setPrior] = useState<Record<number, number>>({})       // this invoice's saved allocations (for edit)
  const [gstPct, setGstPct] = useState<string>('18')
  const [gstAmount, setGstAmount] = useState<string>('')                // set when the user types a custom GST amount
  const [hasPayments, setHasPayments] = useState(false)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [overBill, setOverBill] = useState<string[] | null>(null)

  const [editCustomerName, setEditCustomerName] = useState('')
  const { data: pos = [] } = useQuery<PO[]>({ queryKey: ['billing', 'pos'], queryFn: () => api.get('/billing/pos').then(r => r.data) })
  const { data: lines = [], isFetching: linesLoading } = useQuery<POLine[]>({
    queryKey: ['billing', 'open-lines', customerId],
    queryFn: () => api.get('/billing/open-lines', { params: { customer_id: customerId } }).then(r => r.data),
    enabled: !!customerId,
  })

  // Load the invoice being edited
  useEffect(() => {
    if (!editing) return
    api.get<InvoiceDetail>(`/billing/invoices/${invoiceId}`).then(({ data }) => {
      setCustomerId(String(data.customer_id))
      setEditCustomerName(data.customer_name)
      setForm({
        invoice_number: data.invoice_number, invoice_date: data.invoice_date, due_date: data.due_date ?? '',
        exchange_rate: data.currency !== 'INR' ? String(data.exchange_rate) : '', notes: data.notes ?? '', is_cancelled: data.is_cancelled,
      })
      setDueTouched(true)
      const a: Record<number, string> = {}, p: Record<number, number> = {}
      for (const x of data.allocations) { a[x.po_line_id] = String(x.amount); p[x.po_line_id] = x.amount }
      setAlloc(a); setPrior(p)
      // A whole-number rate (e.g. 18%) stays a rate so GST follows amount changes; anything else is a custom amount
      const pct = data.base_amount ? data.gst_amount / data.base_amount * 100 : 0
      if (Math.abs(pct - Math.round(pct)) < 0.01) { setGstPct(String(Math.round(pct))); setGstAmount('') }
      else { setGstPct(String(r2(pct))); setGstAmount(String(data.gst_amount)) }
      setHasPayments(data.payment_count > 0)
      setLoaded(true)
    }).catch(e => { setError(apiError(e, 'Could not load the invoice')); setLoaded(true) })
  }, [editing, invoiceId])

  // Lines usable on this invoice: active POs, plus anything already allocated (even if the PO was closed since)
  const visibleLines = useMemo(
    () => lines.filter(l => l.po_status === 'active' || prior[l.id] != null),
    [lines, prior])

  const used = visibleLines.filter(l => num(alloc[l.id] ?? '') != null && num(alloc[l.id] ?? '')! !== 0)
  const currency = used[0]?.currency ?? (visibleLines.length && new Set(visibleLines.map(l => l.currency)).size === 1 ? visibleLines[0].currency : 'INR')
  const base = r2(used.reduce((s, l) => s + (num(alloc[l.id]) ?? 0), 0))
  const gst = gstAmount !== '' ? (num(gstAmount) ?? 0) : r2(base * (Number(gstPct) || 0) / 100)
  const total = r2(base + gst)
  const terms = used.length ? Math.max(...used.map(l => l.payment_terms_days || 0)) : 30
  const autoDue = form.invoice_date ? addDays(form.invoice_date, terms || 30) : ''
  const dueDate = dueTouched ? form.due_date : autoDue

  // Foreign-currency invoices are usually zero-rated exports
  useEffect(() => { if (!editing && currency !== 'INR') { setGstPct('0'); setGstAmount('') } }, [currency, editing])

  function changeCustomer(id: string) {
    setCustomerId(id); setAlloc({}); setOverBill(null)
  }

  // Unbilled on a line, ignoring what this invoice already had on it
  const lineRoom = (l: POLine) => l.open_ended ? null : r2((l.committed_amount ?? 0) - (l.invoiced - (prior[l.id] ?? 0)))

  async function save(allowOverbill = false) {
    setError(''); setOverBill(null)
    if (!customerId) return setError('Choose the customer')
    if (!form.invoice_number.trim()) return setError('Enter the invoice number')
    if (!form.invoice_date) return setError('Enter the invoice date')
    if (!used.length) return setError('Enter the amount billed against at least one PO line')
    if (currency !== 'INR' && !(Number(form.exchange_rate) > 0)) return setError(`Enter the ${currency} → INR exchange rate`)
    setSaving(true)
    try {
      const payload = {
        customer_id: Number(customerId), invoice_number: form.invoice_number.trim(), invoice_date: form.invoice_date,
        due_date: dueDate || null, exchange_rate: currency === 'INR' ? 1 : Number(form.exchange_rate),
        gst_amount: gst, notes: form.notes || null, is_cancelled: form.is_cancelled,
        allocations: used.map(l => ({ po_line_id: l.id, amount: num(alloc[l.id]) })),
        allow_overbill: allowOverbill,
      }
      const { data } = editing ? await api.put(`/billing/invoices/${invoiceId}`, payload) : await api.post('/billing/invoices', payload)
      if (pendingFile) {
        const fd = new FormData(); fd.append('file', pendingFile)
        try {
          await api.post(`/uploads/entity/invoice/${data.id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
        } catch (e) {
          onSaved(); setSaving(false)
          return setError(`Invoice saved, but the PDF didn't upload: ${apiError(e, 'upload failed')}. Open the invoice again to attach it.`)
        }
      }
      onSaved()
      onClose()
    } catch (e: any) {
      if (e?.response?.status === 409 && e.response.data?.error === 'over_billed') setOverBill(e.response.data.details || [])
      else setError(apiError(e, 'Could not save the invoice'))
    } finally { setSaving(false) }
  }

  // Invoices are raised against POs: list customers that have an active PO.
  // The invoice's own customer stays in the list when editing.
  const customerOptions = useMemo<SearchOption[]>(() => {
    const m = new Map<number, { name: string; count: number; unbilled: number }>()
    for (const p of pos) {
      if (p.status !== 'active') continue
      const c = m.get(p.customer_id) || { name: p.customer_name, count: 0, unbilled: 0 }
      c.count++; c.unbilled += p.unbilled_inr; m.set(p.customer_id, c)
    }
    const opts = [...m].map(([id, c]) => ({
      value: String(id), label: c.name,
      hint: `${c.count} active PO${c.count !== 1 ? 's' : ''}${c.unbilled > 0 ? ` · ${fmtINRShort(c.unbilled)} to bill` : ''}`,
    }))
    if (customerId && !m.has(Number(customerId))) {
      const name = editCustomerName || pos.find(p => String(p.customer_id) === customerId)?.customer_name
      if (name) opts.push({ value: customerId, label: name, hint: 'no active PO' })
    }
    return opts.sort((a, b) => a.label.localeCompare(b.label))
  }, [pos, customerId, editCustomerName])

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 1100, width: '94vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{editing ? `Edit invoice ${form.invoice_number}` : 'Record invoice'}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body" style={{ flex: 1, overflowY: 'auto' }}>
          {!loaded ? <div className="empty">Loading…</div> : (<>
            {error && <div className="error-msg">{error}</div>}
            {overBill && (
              <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 13 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#92400e', marginBottom: 4 }}>
                  <AlertTriangle size={14} /> This invoice takes a PO line past its committed value
                </div>
                <ul style={{ margin: '4px 0 8px 18px', color: '#92400e' }}>{overBill.map(d => <li key={d}>{d}</li>)}</ul>
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => save(true)} disabled={saving}>Save anyway</button>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '0 14px' }}>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label>Customer *</label>
                <SearchSelect value={customerId} options={customerOptions} onChange={changeCustomer}
                  placeholder="Type to search customers with an active PO…" disabled={editing}
                  emptyText="No customer with an active PO matches"
                  autoFocus={!editing && !presetCustomerId} />
              </div>
              <div className="form-group">
                <label>Invoice no. *</label>
                <input value={form.invoice_number} onChange={e => setForm({ ...form, invoice_number: e.target.value })} placeholder="As on the invoice" />
              </div>
              <div className="form-group">
                <label>Invoice date *</label>
                <input type="date" value={form.invoice_date} onChange={e => setForm({ ...form, invoice_date: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Due date {!dueTouched && used.length > 0 && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>({terms} days)</span>}</label>
                <input type="date" value={dueDate} onChange={e => { setDueTouched(true); setForm({ ...form, due_date: e.target.value }) }} />
              </div>
              {currency !== 'INR' && (
                <div className="form-group">
                  <label>1 {currency} = ₹ *</label>
                  <input type="number" step="0.0001" value={form.exchange_rate} onChange={e => setForm({ ...form, exchange_rate: e.target.value })} placeholder="Rate on invoice date" />
                </div>
              )}
            </div>

            {/* Allocation against PO lines */}
            <div style={{ fontWeight: 700, fontSize: 14, margin: '6px 0 8px' }}>
              Billed against <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--text-muted)' }}>— enter the pre-tax amount for each PO line this invoice covers</span>
            </div>
            {!customerId ? (
              <div className="empty" style={{ padding: 20 }}>Choose a customer to see their PO lines.</div>
            ) : linesLoading ? (
              <div className="empty" style={{ padding: 20 }}>Loading PO lines…</div>
            ) : !visibleLines.length ? (
              <div className="empty" style={{ padding: 20 }}>This customer has no active PO. Create the PO / commitment first, then record the invoice against it.</div>
            ) : (
              <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 860 }}>
                  <thead>
                    <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
                      <th style={TH}>PO</th><th style={TH}>Project</th><th style={TH}>Line</th>
                      <th style={{ ...TH, textAlign: 'right' }}>Committed</th>
                      <th style={{ ...TH, textAlign: 'right' }}>Billed before</th>
                      <th style={{ ...TH, textAlign: 'right' }}>Unbilled</th>
                      <th style={{ ...TH, textAlign: 'right', width: 170 }}>This invoice</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLines.map(l => {
                      const room = lineRoom(l)
                      const val = num(alloc[l.id] ?? '')
                      const wrongCurrency = used.length > 0 && l.currency !== currency
                      const over = room != null && val != null && val > room + 0.5
                      return (
                        <tr key={l.id} style={{ borderBottom: '1px solid var(--border)', opacity: wrongCurrency ? 0.45 : 1 }}>
                          <td style={{ ...TD, fontFamily: 'monospace', fontSize: 12 }}>{l.po_number}{l.po_status !== 'active' && <span className="badge badge-neutral" style={{ marginLeft: 6 }}>{l.po_status}</span>}</td>
                          <td style={TD}>{l.project_name ?? '—'}</td>
                          <td style={TD}>
                            <div>{l.description || LINE_TYPE_LABEL[l.line_type]}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{LINE_TYPE_LABEL[l.line_type]}{l.currency !== 'INR' ? ` · ${l.currency}` : ''}</div>
                          </td>
                          <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace' }}>{l.open_ended ? <span style={{ color: 'var(--text-muted)' }}>open-ended</span> : fmtMoney(l.committed_amount, l.currency)}</td>
                          <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace' }}>{fmtMoney(r2(l.invoiced - (prior[l.id] ?? 0)), l.currency)}</td>
                          <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace', color: room != null && room <= 0 ? '#dc2626' : undefined }}>
                            {room == null ? '—' : fmtMoney(room, l.currency)}
                          </td>
                          <td style={{ ...TD, textAlign: 'right' }}>
                            <input type="number" value={alloc[l.id] ?? ''} disabled={wrongCurrency}
                              title={wrongCurrency ? `This invoice is in ${currency}; this line is ${l.currency}` : undefined}
                              onChange={e => setAlloc(a => ({ ...a, [l.id]: e.target.value }))}
                              placeholder={room != null && room > 0 ? String(room) : '0'}
                              style={{ width: '100%', textAlign: 'right', fontFamily: 'monospace', borderColor: over ? '#f59e0b' : undefined }} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Totals */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <table style={{ fontSize: 13, borderCollapse: 'collapse' }}>
                <tbody>
                  <tr><td style={{ padding: '4px 12px', color: 'var(--text-muted)' }}>Base (pre-tax)</td>
                      <td style={{ padding: '4px 0', textAlign: 'right', fontFamily: 'monospace', minWidth: 150 }}>{fmtMoney(base, currency)}</td></tr>
                  <tr>
                    <td style={{ padding: '4px 12px', color: 'var(--text-muted)' }}>
                      GST&nbsp;
                      <input type="number" value={gstAmount !== '' ? '' : gstPct} placeholder={gstAmount !== '' ? 'custom' : ''}
                        onChange={e => { setGstPct(e.target.value); setGstAmount('') }}
                        style={{ width: 64, height: 28, textAlign: 'right' }} /> %
                    </td>
                    <td style={{ padding: '4px 0', textAlign: 'right' }}>
                      <input type="number" value={gstAmount !== '' ? gstAmount : String(gst)}
                        onChange={e => setGstAmount(e.target.value)}
                        style={{ width: 150, height: 28, textAlign: 'right', fontFamily: 'monospace' }} />
                    </td>
                  </tr>
                  <tr style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ padding: '6px 12px', fontWeight: 700 }}>Invoice total</td>
                    <td style={{ padding: '6px 0', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>
                      {fmtMoney(total, currency)}
                      {currency !== 'INR' && Number(form.exchange_rate) > 0 && <div style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-muted)' }}>≈ {fmtMoney(total * Number(form.exchange_rate), 'INR')}</div>}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="form-group" style={{ marginTop: 10 }}>
              <label>Notes</label>
              <textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} style={{ resize: 'vertical' }} />
            </div>
            {editing && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: hasPayments ? 'not-allowed' : 'pointer' }}
                title={hasPayments ? 'Remove the payments first to cancel this invoice' : undefined}>
                <input type="checkbox" checked={form.is_cancelled} disabled={hasPayments && !form.is_cancelled}
                  onChange={e => setForm({ ...form, is_cancelled: e.target.checked })} style={{ width: 16, height: 16 }} />
                Cancelled — keep for record but exclude from PO billing and receivables
              </label>
            )}

            {editing ? (
              <FilesSection entityType="invoice" entityId={invoiceId!} label="Invoice PDF" />
            ) : (
              <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
                <Paperclip size={13} style={{ color: 'var(--text-muted)' }} />
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Invoice PDF</span>
                <input ref={fileRef} type="file" accept="application/pdf,.pdf" style={{ display: 'none' }}
                  onChange={e => {
                    const f = e.target.files?.[0] ?? null
                    if (f && !f.name.toLowerCase().endsWith('.pdf')) { setError('Please choose a PDF file'); e.target.value = ''; return }
                    setPendingFile(f)
                  }} />
                {pendingFile ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {pendingFile.name}
                    <button type="button" className="btn btn-sm" style={{ height: 22, padding: '0 6px', background: 'transparent', border: 'none', color: '#dc2626' }}
                      onClick={() => { setPendingFile(null); if (fileRef.current) fileRef.current.value = '' }}><X size={12} /></button>
                  </span>
                ) : (
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => fileRef.current?.click()}>Choose PDF</button>
                )}
                <span style={{ color: 'var(--text-muted)' }}>— uploaded when you save</span>
              </div>
            )}
          </>)}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={saving || !loaded} onClick={() => save(false)}>
            {saving ? 'Saving…' : editing ? 'Save invoice' : 'Record invoice'}
          </button>
        </div>
      </div>
    </div>
  )
}
