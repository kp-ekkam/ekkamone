import { Fragment, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, X, Paperclip } from 'lucide-react'
import api from '../../lib/api'
import { FilesSection } from '../FilesSection'
import SearchSelect, { type SearchOption } from '../SearchSelect'
import {
  CURRENCIES, COMMITMENT_LABEL, LINE_TYPE_LABEL, FREQ_LABEL,
  fmtMoney, licenseCommitted, num, apiError, type PO,
} from '../../lib/billing'

interface Project  { id: number; name: string; customer_id: number; customer_name: string; stage: string }

interface LineRow {
  key: number; id?: number
  project_id: string; line_type: 'services' | 'cloud' | 'license'; description: string
  committed_amount: string
  product: string; quantity: string; unit_price: string; billing_frequency: string; term_months: string
  start_date: string; end_date: string
  invoiced: number
}

let seq = 1
const blankLine = (from?: LineRow): LineRow => ({
  key: seq++, project_id: from?.project_id ?? '', line_type: 'services', description: '', committed_amount: '',
  product: '', quantity: '', unit_price: '', billing_frequency: 'monthly', term_months: '12',
  start_date: from?.start_date ?? '', end_date: from?.end_date ?? '', invoiced: 0,
})

const CELL: React.CSSProperties = {
  width: '100%', height: 34, padding: '0 8px', fontSize: 13, border: '1px solid var(--border)', borderRadius: 4,
  background: 'var(--surface)', color: 'var(--text)', fontFamily: 'inherit',
}
const TD: React.CSSProperties = { padding: '6px 4px', verticalAlign: 'top' }
const TH: React.CSSProperties = {
  textAlign: 'left', padding: '8px 4px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
  letterSpacing: '0.04em', color: 'var(--text-muted)', whiteSpace: 'nowrap',
}

export default function PoModal({ po, onClose, onSaved, readOnly = false }: {
  po: PO | null; onClose: () => void; onSaved: () => void; readOnly?: boolean
}) {
  const editing = !!po
  const hasInvoices = !!po && po.invoiced > 0
  const [form, setForm] = useState({
    customer_id: po ? String(po.customer_id) : '',
    po_number: po?.po_number ?? '', commitment_type: po?.commitment_type ?? 'po',
    po_date: po?.po_date ?? '', valid_from: po?.valid_from ?? '', valid_to: po?.valid_to ?? '',
    currency: po?.currency ?? 'INR', exchange_rate: po && po.currency !== 'INR' ? String(po.exchange_rate) : '',
    payment_terms_days: String(po?.payment_terms_days ?? 30),
    status: po?.status ?? 'active', notes: po?.notes ?? '',
  })
  const [lines, setLines] = useState<LineRow[]>(() => po?.lines.length
    ? po.lines.map(l => ({
        key: seq++, id: l.id, project_id: l.project_id ? String(l.project_id) : '', line_type: l.line_type,
        description: l.description ?? '', committed_amount: l.committed_amount != null ? String(l.committed_amount) : '',
        product: l.product ?? '', quantity: l.quantity != null ? String(l.quantity) : '',
        unit_price: l.unit_price != null ? String(l.unit_price) : '',
        billing_frequency: l.billing_frequency ?? 'monthly', term_months: l.term_months != null ? String(l.term_months) : '12',
        start_date: l.start_date ?? '', end_date: l.end_date ?? '', invoiced: l.invoiced,
      }))
    : [blankLine()])
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const { data: projects = [] }  = useQuery<Project[]>({ queryKey: ['projects'], queryFn: () => api.get('/projects').then(r => r.data) })

  // POs are only raised for won business: customers with at least one Won project.
  // The PO's current customer stays in the list when editing.
  const customerOptions = useMemo<SearchOption[]>(() => {
    const won = new Map<number, { name: string; count: number }>()
    for (const p of projects) {
      if (p.stage !== 'won') continue
      const c = won.get(p.customer_id) || { name: p.customer_name, count: 0 }
      c.count++; won.set(p.customer_id, c)
    }
    const opts = [...won].map(([id, c]) => ({ value: String(id), label: c.name, hint: `${c.count} won project${c.count !== 1 ? 's' : ''}` }))
    if (po && !won.has(po.customer_id)) opts.push({ value: String(po.customer_id), label: po.customer_name, hint: 'no won projects' })
    return opts.sort((a, b) => a.label.localeCompare(b.label))
  }, [projects, po])
  const custProjects = useMemo(
    () => projects.filter(p => String(p.customer_id) === form.customer_id && p.stage === 'won')
                  .sort((a, b) => a.name.localeCompare(b.name)),
    [projects, form.customer_id])
  // Projects already on this PO stay selectable even if they're under another customer or no longer Won
  const projectOptions = (row: LineRow) => {
    const list = [...custProjects]
    if (row.project_id && !list.some(p => String(p.id) === row.project_id)) {
      const p = projects.find(x => String(x.id) === row.project_id)
      if (p) list.unshift(p)
    }
    return list
  }

  const setLine = (key: number, patch: Partial<LineRow>) => setLines(ls => ls.map(l => l.key === key ? { ...l, ...patch } : l))
  const lineAmount = (l: LineRow) => {
    const explicit = num(l.committed_amount)
    if (explicit != null) return explicit
    return l.line_type === 'license'
      ? licenseCommitted(num(l.quantity), num(l.unit_price), l.billing_frequency, num(l.term_months))
      : null
  }
  const total = lines.reduce((s, l) => s + (lineAmount(l) ?? 0), 0)
  const openEnded = lines.filter(l => lineAmount(l) == null).length

  function changeCustomer(id: string) {
    setForm(f => ({ ...f, customer_id: id }))
    // Projects belong to a customer — clear picks that no longer fit
    setLines(ls => ls.map(l => {
      const p = projects.find(x => String(x.id) === l.project_id)
      return p && String(p.customer_id) !== id && !l.id ? { ...l, project_id: '' } : l
    }))
  }

  async function save() {
    setError('')
    if (!form.customer_id) return setError('Choose the customer')
    if (!form.po_number.trim()) return setError('Enter the PO / reference number')
    if (form.currency !== 'INR' && !(Number(form.exchange_rate) > 0)) return setError(`Enter the ${form.currency} → INR exchange rate`)
    for (const [i, l] of lines.entries()) {
      if (!l.project_id) return setError(`Line ${i + 1}: choose a project`)
      if (l.line_type !== 'cloud' && lineAmount(l) == null) return setError(`Line ${i + 1}: enter the committed value`)
    }
    setSaving(true)
    try {
      const payload = {
        ...form,
        exchange_rate: form.currency === 'INR' ? 1 : Number(form.exchange_rate),
        payment_terms_days: Number(form.payment_terms_days) || 0,
        lines: lines.map(l => ({
          id: l.id, project_id: Number(l.project_id), line_type: l.line_type, description: l.description || null,
          committed_amount: num(l.committed_amount),
          product: l.product || null, quantity: num(l.quantity), unit_price: num(l.unit_price),
          billing_frequency: l.line_type === 'license' ? l.billing_frequency : null, term_months: num(l.term_months),
          start_date: l.start_date || null, end_date: l.end_date || null,
        })),
      }
      const { data } = editing ? await api.put(`/billing/pos/${po!.id}`, payload) : await api.post('/billing/pos', payload)
      if (pendingFile) {
        const fd = new FormData(); fd.append('file', pendingFile)
        try {
          await api.post(`/uploads/entity/po/${data.id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
        } catch (e) {
          onSaved()
          setSaving(false)
          return setError(`PO saved, but the PDF didn't upload: ${apiError(e, 'upload failed')}. Open the PO again to attach it.`)
        }
      }
      onSaved()
      onClose()
    } catch (e) {
      setError(apiError(e, 'Could not save the PO'))
    } finally { setSaving(false) }
  }

  const cur = form.currency

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 'none', width: '96vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{editing ? `${readOnly ? '' : 'Edit '}${COMMITMENT_LABEL[po!.commitment_type]} ${po!.po_number}` : 'New PO / Commitment'}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body" style={{ flex: 1, overflowY: 'auto' }}>
          {error && <div className="error-msg">{error}</div>}

          {/* Header */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '0 14px' }}>
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label>Customer *</label>
              <SearchSelect value={form.customer_id} options={customerOptions} onChange={changeCustomer}
                placeholder="Type to search customers with won projects…" disabled={hasInvoices || readOnly}
                emptyText="No customer with a Won project matches"
                autoFocus={!editing}
                title={hasInvoices ? 'This PO has invoices — customer can no longer change' : undefined} />
            </div>
            <div className="form-group">
              <label>Commitment type</label>
              <select value={form.commitment_type} onChange={e => setForm({ ...form, commitment_type: e.target.value })}>
                {Object.entries(COMMITMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>{form.commitment_type === 'email' ? 'Reference (e.g. mail subject/date) *' : 'PO / reference no. *'}</label>
              <input value={form.po_number} onChange={e => setForm({ ...form, po_number: e.target.value })} placeholder="e.g. 4500012345" />
            </div>
            <div className="form-group">
              <label>PO date</label>
              <input type="date" value={form.po_date} onChange={e => setForm({ ...form, po_date: e.target.value })} />
            </div>
            <div className="form-group">
              <label>Valid from</label>
              <input type="date" value={form.valid_from} onChange={e => setForm({ ...form, valid_from: e.target.value })} />
            </div>
            <div className="form-group">
              <label>Valid to</label>
              <input type="date" value={form.valid_to} onChange={e => setForm({ ...form, valid_to: e.target.value })} />
            </div>
            <div className="form-group">
              <label>Currency</label>
              <select value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })} disabled={hasInvoices}
                title={hasInvoices ? 'This PO has invoices — currency can no longer change' : undefined}>
                {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {form.currency !== 'INR' && (
              <div className="form-group">
                <label>1 {form.currency} = ₹ *</label>
                <input type="number" step="0.0001" value={form.exchange_rate} onChange={e => setForm({ ...form, exchange_rate: e.target.value })} placeholder="e.g. 83.20" />
              </div>
            )}
            <div className="form-group">
              <label>Payment terms (days)</label>
              <input type="number" value={form.payment_terms_days} onChange={e => setForm({ ...form, payment_terms_days: e.target.value })} />
            </div>
            <div className="form-group">
              <label>Status</label>
              <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as any })}>
                <option value="active">Active</option>
                <option value="closed">Closed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          {/* Lines */}
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '8px 0 8px' }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Lines <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--text-muted)' }}>— one per project / billing stream (pre-tax amounts)</span></div>
            {!form.customer_id && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Choose a customer to pick its projects</span>}
          </div>
          <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1240 }}>
              <thead>
                <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
                  <th style={{ ...TH, width: 28, textAlign: 'center' }}>#</th>
                  <th style={{ ...TH, minWidth: 230 }}>Project *</th>
                  <th style={{ ...TH, minWidth: 170 }}>Type</th>
                  <th style={{ ...TH, minWidth: 220 }}>Description</th>
                  <th style={{ ...TH, minWidth: 160, textAlign: 'right' }}>Committed ({cur})</th>
                  <th style={{ ...TH, minWidth: 145 }}>Start</th>
                  <th style={{ ...TH, minWidth: 145 }}>End</th>
                  <th style={{ ...TH, minWidth: 110, textAlign: 'right' }}>Invoiced</th>
                  <th style={{ ...TH, width: 34 }} />
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const amt = lineAmount(l)
                  const lic = l.line_type === 'license'
                  const autoLic = lic && num(l.committed_amount) == null ? amt : null
                  return (
                    <Fragment key={l.key}>
                      <tr style={{ borderBottom: lic ? 'none' : '1px solid var(--border)' }}>
                        <td style={{ ...TD, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', paddingTop: 14 }}>{i + 1}</td>
                        <td style={TD}>
                          <select style={CELL} value={l.project_id} onChange={e => setLine(l.key, { project_id: e.target.value })} disabled={!form.customer_id}>
                            <option value="">{custProjects.length || !form.customer_id ? 'Select project…' : 'No Won projects for this customer'}</option>
                            {projectOptions(l).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </td>
                        <td style={TD}>
                          <select style={CELL} value={l.line_type} onChange={e => setLine(l.key, { line_type: e.target.value as LineRow['line_type'] })}>
                            {Object.entries(LINE_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select>
                        </td>
                        <td style={TD}>
                          <input style={CELL} value={l.description} onChange={e => setLine(l.key, { description: e.target.value })}
                            placeholder={l.line_type === 'services' ? 'e.g. One-time migration' : l.line_type === 'cloud' ? 'e.g. Azure consumption' : 'e.g. M365 E3 seats'} />
                        </td>
                        <td style={TD}>
                          <input style={{ ...CELL, textAlign: 'right', fontFamily: 'monospace' }} type="number"
                            value={l.committed_amount} onChange={e => setLine(l.key, { committed_amount: e.target.value })}
                            placeholder={l.line_type === 'cloud' ? 'Open-ended' : autoLic != null ? String(autoLic) : '0'} />
                          {l.line_type === 'cloud' && !l.committed_amount && (
                            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, textAlign: 'right' }}>blank = no cap</div>
                          )}
                        </td>
                        <td style={TD}><input style={CELL} type="date" value={l.start_date} onChange={e => setLine(l.key, { start_date: e.target.value })} /></td>
                        <td style={TD}><input style={CELL} type="date" value={l.end_date} onChange={e => setLine(l.key, { end_date: e.target.value })} /></td>
                        <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace', fontSize: 12, paddingTop: 14, color: l.invoiced ? 'var(--text)' : 'var(--text-muted)' }}>
                          {l.invoiced ? fmtMoney(l.invoiced, cur) : '—'}
                        </td>
                        <td style={{ ...TD, textAlign: 'center' }}>
                          <button type="button" className="btn btn-ghost btn-sm" title={l.invoiced ? 'Has invoices — can\'t remove' : 'Remove line'}
                            style={{ padding: '2px 8px', color: '#94a3b8' }} disabled={lines.length === 1 || l.invoiced > 0}
                            onClick={() => setLines(ls => ls.filter(x => x.key !== l.key))}>×</button>
                        </td>
                      </tr>
                      {lic && (
                        <tr style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}>
                          <td />
                          <td colSpan={8} style={{ padding: '2px 4px 10px' }}>
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: 'var(--text-muted)' }}>
                              <span style={{ fontWeight: 600 }}>License:</span>
                              <input style={{ ...CELL, width: 170 }} value={l.product} placeholder="Product (e.g. GitHub Enterprise)" onChange={e => setLine(l.key, { product: e.target.value })} />
                              <input style={{ ...CELL, width: 90, textAlign: 'right' }} type="number" value={l.quantity} placeholder="Qty" onChange={e => setLine(l.key, { quantity: e.target.value })} />
                              <span>×</span>
                              <input style={{ ...CELL, width: 120, textAlign: 'right' }} type="number" value={l.unit_price} placeholder={`Unit price (${cur})`} onChange={e => setLine(l.key, { unit_price: e.target.value })} />
                              <select style={{ ...CELL, width: 120 }} value={l.billing_frequency} onChange={e => setLine(l.key, { billing_frequency: e.target.value })}>
                                {Object.entries(FREQ_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                              </select>
                              {l.billing_frequency !== 'one_time' && (<>
                                <span>for</span>
                                <input style={{ ...CELL, width: 70, textAlign: 'right' }} type="number" value={l.term_months} onChange={e => setLine(l.key, { term_months: e.target.value })} />
                                <span>months</span>
                              </>)}
                              {autoLic != null && <span>= <strong style={{ color: 'var(--text)', fontFamily: 'monospace' }}>{fmtMoney(autoLic, cur)}</strong> committed</span>}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLines(ls => [...ls, blankLine(ls[ls.length - 1])])}>
              <Plus size={13} style={{ marginRight: 4 }} />Add line
            </button>
            <span style={{ fontSize: 13 }}>
              PO value <strong style={{ fontFamily: 'monospace' }}>{fmtMoney(total, cur)}</strong>
              {cur !== 'INR' && Number(form.exchange_rate) > 0 && <span style={{ color: 'var(--text-muted)' }}> ≈ {fmtMoney(total * Number(form.exchange_rate), 'INR')}</span>}
              {openEnded > 0 && <span style={{ color: 'var(--text-muted)' }}> + {openEnded} open-ended line{openEnded > 1 ? 's' : ''}</span>}
            </span>
          </div>

          <div className="form-group" style={{ marginTop: 14 }}>
            <label>Notes</label>
            <textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} style={{ resize: 'vertical' }} />
          </div>

          {editing ? (
            <FilesSection entityType="po" entityId={po!.id} label="PO document" readOnly={readOnly} />
          ) : (
            <div style={{ marginTop: 8, borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
              <Paperclip size={13} style={{ color: 'var(--text-muted)' }} />
              <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>PO document</span>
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
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{readOnly ? 'Close' : 'Cancel'}</button>
          {!readOnly && <button type="button" className="btn btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : editing ? 'Save PO' : 'Create PO'}</button>}
        </div>
      </div>
    </div>
  )
}
