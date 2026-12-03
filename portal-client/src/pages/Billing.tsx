import { Fragment, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, ChevronDown, Paperclip, AlertTriangle, Pencil, Trash2, Wallet, Plus } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import PoModal from '../components/billing/PoModal'
import InvoiceModal from '../components/billing/InvoiceModal'
import PaymentModal from '../components/billing/PaymentModal'
import { CollectionsReport, PoBalanceReport } from '../components/billing/BillingReports'
import { Link } from 'react-router-dom'
import {
  COMMITMENT_LABEL, LINE_TYPE_LABEL, FREQ_LABEL, STATUS_META,
  fmtMoney, fmtINR, fmtINRShort, fmtDate, apiError,
  type PO, type Invoice, type InvoiceStatus,
} from '../lib/billing'

type Tab = 'summary' | 'pos' | 'invoices' | 'collections' | 'po-balance'

interface Summary {
  tiles: {
    po_count: number; po_value_inr: number; invoiced_inr: number; po_outstanding_inr: number; open_ended_lines: number
    receivable_inr: number; overdue_inr: number; open_invoices: number; overdue_invoices: number
    over_billed_pos: number; expired_pos: number
  }
  ageing: { customer_id: number; customer_name: string; b0_30: number; b31_60: number; b61_90: number; b90_plus: number; total: number; overdue: number; po_outstanding: number }[]
}

const SEARCH: React.CSSProperties = {
  width: 240, padding: '6px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13,
  background: 'var(--bg)', color: 'var(--text)', height: 32,
}
const money: React.CSSProperties = { textAlign: 'right', fontFamily: 'monospace', whiteSpace: 'nowrap' }

function Bar({ pct, warn }: { pct: number; warn?: boolean }) {
  return (
    <div style={{ width: 80, height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden', display: 'inline-block', verticalAlign: 'middle' }}>
      <div style={{ width: `${Math.min(100, Math.max(0, pct))}%`, height: '100%', background: warn ? '#dc2626' : pct >= 100 ? '#059669' : '#2563eb' }} />
    </div>
  )
}

function StatusBadge({ status }: { status: InvoiceStatus }) {
  const m = STATUS_META[status]
  return <span className={`badge badge-${m.badge}`}>{m.label}</span>
}

export default function Billing() {
  const qc = useQueryClient()
  const { hasPermission } = useAuth()
  const canEdit = hasPermission('edit_billing')
  const [tab, setTab] = useState<Tab>('summary')

  // modals
  const [poModal, setPoModal] = useState<{ po: PO | null } | null>(null)
  const [invModal, setInvModal] = useState<{ id: number | null; customerId?: number } | null>(null)
  const [payInvoice, setPayInvoice] = useState<number | null>(null)

  // filters
  const [poSearch, setPoSearch] = useState('')
  const [poStatus, setPoStatus] = useState('active')
  const [invSearch, setInvSearch] = useState('')
  const [invStatus, setInvStatus] = useState<'open' | 'overdue' | 'all' | 'paid' | 'cancelled'>('open')
  const [invCustomer, setInvCustomer] = useState<number | null>(null)
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [err, setErr] = useState('')

  const { data: summary } = useQuery<Summary>({ queryKey: ['billing', 'summary'], queryFn: () => api.get('/billing/summary').then(r => r.data) })
  const { data: pos = [], isLoading: posLoading } = useQuery<PO[]>({ queryKey: ['billing', 'pos'], queryFn: () => api.get('/billing/pos').then(r => r.data) })
  const { data: invoices = [], isLoading: invLoading } = useQuery<Invoice[]>({ queryKey: ['billing', 'invoices'], queryFn: () => api.get('/billing/invoices').then(r => r.data) })

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['billing'] })
    qc.invalidateQueries({ queryKey: ['doc-summary'] })
  }

  const visiblePOs = useMemo(() => {
    const q = poSearch.trim().toLowerCase()
    return pos
      .filter(p => poStatus === 'all' || p.status === poStatus)
      .filter(p => !q || [p.customer_name, p.po_number, ...p.lines.map(l => `${l.project_name ?? ''} ${l.description ?? ''}`)].join(' ').toLowerCase().includes(q))
  }, [pos, poSearch, poStatus])

  const visibleInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase()
    return invoices
      .filter(i => invCustomer == null || i.customer_id === invCustomer)
      .filter(i =>
        invStatus === 'all' ? true :
        invStatus === 'open' ? i.balance > 0 :
        invStatus === 'overdue' ? i.status === 'overdue' :
        i.status === invStatus)
      .filter(i => !q || `${i.invoice_number} ${i.customer_name} ${i.po_numbers} ${i.project_names}`.toLowerCase().includes(q))
  }, [invoices, invSearch, invStatus, invCustomer])

  const toggle = (id: number) => setExpanded(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  async function deletePO(po: PO) {
    if (!confirm(`Delete ${COMMITMENT_LABEL[po.commitment_type]} ${po.po_number} (${po.customer_name})? This can't be undone.`)) return
    setErr('')
    try { await api.delete(`/billing/pos/${po.id}`); refresh() } catch (e) { setErr(apiError(e)) }
  }
  async function deleteInvoice(inv: Invoice) {
    if (!confirm(`Delete invoice ${inv.invoice_number}? This can't be undone.`)) return
    setErr('')
    try { await api.delete(`/billing/invoices/${inv.id}`); refresh() } catch (e) { setErr(apiError(e)) }
  }

  const t = summary?.tiles

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="tab-bar">
          {([['summary', 'Summary'], ['pos', `POs (${pos.filter(p => p.status === 'active').length})`], ['invoices', `Invoices (${invoices.filter(i => i.balance > 0).length} open)`],
             ['collections', 'Collections report'], ['po-balance', 'PO balance report']] as [Tab, string][]).map(([k, label]) => (
            <button key={k} className={`tab-btn${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
        {canEdit && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-secondary" onClick={() => setInvModal({ id: null })}>+ Record Invoice</button>
            <button className="btn btn-primary" onClick={() => setPoModal({ po: null })}>+ New PO</button>
          </div>
        )}
      </div>

      {err && <div className="error-msg" style={{ marginBottom: 12 }}>{err}</div>}

      {tab === 'collections' && <CollectionsReport onOpenPayments={setPayInvoice} />}
      {tab === 'po-balance' && <PoBalanceReport />}

      {/* Tiles — on the working tabs (reports have their own) */}
      {(tab === 'summary' || tab === 'pos' || tab === 'invoices') && <>
      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', marginBottom: 20 }}>
        <div className="stat-card accent">
          <div className="label">PO value (active)</div>
          <div className="value">{t ? fmtINRShort(t.po_value_inr) : '—'}</div>
          <div className="sub">{t ? `${t.po_count} PO${t.po_count !== 1 ? 's' : ''} · pre-tax${t.open_ended_lines ? ` · +${t.open_ended_lines} open-ended` : ''}` : ''}</div>
        </div>
        <div className="stat-card">
          <div className="label">Invoiced against POs</div>
          <div className="value">{t ? fmtINRShort(t.invoiced_inr) : '—'}</div>
          <div className="sub">pre-tax</div>
        </div>
        <div className="stat-card warning">
          <div className="label">PO outstanding</div>
          <div className="value">{t ? fmtINRShort(t.po_outstanding_inr) : '—'}</div>
          <div className="sub">committed, not yet invoiced</div>
        </div>
        <div className="stat-card">
          <div className="label">Payment outstanding</div>
          <div className="value">{t ? fmtINRShort(t.receivable_inr) : '—'}</div>
          <div className="sub">{t ? `${t.open_invoices} open invoice${t.open_invoices !== 1 ? 's' : ''} · incl. GST` : ''}</div>
        </div>
        <div className="stat-card" style={t?.overdue_inr ? { borderColor: '#fecaca' } : undefined}>
          <div className="label">Overdue</div>
          <div className="value" style={{ color: t?.overdue_inr ? '#dc2626' : undefined }}>{t ? fmtINRShort(t.overdue_inr) : '—'}</div>
          <div className="sub">{t ? `${t.overdue_invoices} invoice${t.overdue_invoices !== 1 ? 's' : ''} past due date` : ''}</div>
        </div>
      </div>
      {t && (t.over_billed_pos > 0 || t.expired_pos > 0) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#92400e', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, padding: '8px 12px', marginBottom: 16 }}>
          <AlertTriangle size={14} />
          {[t.over_billed_pos ? `${t.over_billed_pos} PO${t.over_billed_pos > 1 ? 's are' : ' is'} invoiced beyond the committed value` : '',
            t.expired_pos ? `${t.expired_pos} active PO${t.expired_pos > 1 ? 's have' : ' has'} passed the validity date` : ''].filter(Boolean).join(' · ')}
          <button className="btn btn-sm btn-secondary" style={{ marginLeft: 'auto' }} onClick={() => setTab('pos')}>Review POs</button>
        </div>
      )}
      </>}

      {/* ── Summary: ageing by customer ── */}
      {tab === 'summary' && (
        <div className="card">
          <div className="card-header">
            <h3>Outstanding by customer</h3>
            <span className="sub">Payment outstanding aged from invoice date (INR, incl. GST) · PO outstanding is pre-tax</span>
          </div>
          {!summary ? <div className="empty">Loading…</div> : summary.ageing.length === 0 ? (
            <div className="empty"><p>Nothing outstanding. Add a PO, then record invoices against it.</p></div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th style={{ textAlign: 'right' }}>0–30 days</th>
                    <th style={{ textAlign: 'right' }}>31–60</th>
                    <th style={{ textAlign: 'right' }}>61–90</th>
                    <th style={{ textAlign: 'right' }}>90+</th>
                    <th style={{ textAlign: 'right' }}>Payment outstanding</th>
                    <th style={{ textAlign: 'right' }}>of which overdue</th>
                    <th style={{ textAlign: 'right' }}>PO outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.ageing.map(r => (
                    <tr key={r.customer_id} style={{ cursor: 'pointer' }} title="Show this customer's open invoices"
                      onClick={() => { setInvCustomer(r.customer_id); setInvStatus('open'); setInvSearch(''); setTab('invoices') }}>
                      <td style={{ fontWeight: 600 }}>{r.customer_name}</td>
                      <td style={money}>{r.b0_30 ? fmtINR(r.b0_30) : '—'}</td>
                      <td style={money}>{r.b31_60 ? fmtINR(r.b31_60) : '—'}</td>
                      <td style={{ ...money, color: r.b61_90 ? '#d97706' : undefined }}>{r.b61_90 ? fmtINR(r.b61_90) : '—'}</td>
                      <td style={{ ...money, color: r.b90_plus ? '#dc2626' : undefined, fontWeight: r.b90_plus ? 700 : undefined }}>{r.b90_plus ? fmtINR(r.b90_plus) : '—'}</td>
                      <td style={{ ...money, fontWeight: 700 }}>{r.total ? fmtINR(r.total) : '—'}</td>
                      <td style={{ ...money, color: r.overdue ? '#dc2626' : undefined }}>{r.overdue ? fmtINR(r.overdue) : '—'}</td>
                      <td style={money}>{r.po_outstanding ? fmtINR(r.po_outstanding) : '—'}</td>
                    </tr>
                  ))}
                  <tr style={{ background: 'var(--bg)', fontWeight: 700 }}>
                    <td>Total</td>
                    {(['b0_30', 'b31_60', 'b61_90', 'b90_plus', 'total', 'overdue', 'po_outstanding'] as const).map(k => (
                      <td key={k} style={money}>{fmtINR(summary.ageing.reduce((s, r) => s + r[k], 0))}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── POs ── */}
      {tab === 'pos' && (
        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <h3>POs & commitments ({visiblePOs.length})</h3>
              <select value={poStatus} onChange={e => setPoStatus(e.target.value)} style={{ height: 30, fontSize: 12, width: 'auto' }}>
                <option value="active">Active</option><option value="closed">Closed</option>
                <option value="cancelled">Cancelled</option><option value="all">All</option>
              </select>
            </div>
            <input value={poSearch} onChange={e => setPoSearch(e.target.value)} placeholder="Search customer, PO, project…" style={SEARCH} />
          </div>
          {posLoading ? <div className="empty">Loading…</div> : visiblePOs.length === 0 ? (
            <div className="empty"><p>{pos.length ? 'No POs match.' : 'No POs yet.'}</p>
              {canEdit && !pos.length && <button className="btn btn-primary btn-sm" onClick={() => setPoModal({ po: null })}>+ New PO</button>}</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 28 }} />
                    <th>Customer</th><th>PO / ref</th><th>Type</th><th>PO date</th><th>Valid to</th>
                    <th style={{ textAlign: 'right' }}>Value</th>
                    <th style={{ textAlign: 'right' }}>Invoiced</th>
                    <th style={{ textAlign: 'right' }}>PO outstanding</th>
                    <th>Billed</th><th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visiblePOs.map(po => {
                    const open = expanded.has(po.id)
                    const pct = po.value ? po.invoiced / po.value * 100 : 0
                    return (
                      <Fragment key={po.id}>
                        <tr style={{ cursor: 'pointer' }} onClick={() => toggle(po.id)}>
                          <td style={{ color: 'var(--text-muted)' }}>{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                          <td style={{ fontWeight: 600 }}>{po.customer_name}</td>
                          <td style={{ fontFamily: 'monospace', fontSize: 12 }}>
                            {po.po_number}
                            {po.file_count > 0 && <Paperclip size={11} style={{ marginLeft: 6, color: '#2563eb', verticalAlign: 'middle' }} />}
                          </td>
                          <td><span className="badge badge-neutral">{COMMITMENT_LABEL[po.commitment_type]}</span></td>
                          <td style={{ fontSize: 12 }}>{fmtDate(po.po_date)}</td>
                          <td style={{ fontSize: 12, color: po.expired ? '#dc2626' : undefined }}>{fmtDate(po.valid_to)}{po.expired && ' ⚠'}</td>
                          <td style={money}>
                            {fmtMoney(po.value, po.currency)}
                            {po.has_open_ended && <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>+ open-ended</div>}
                          </td>
                          <td style={money}>{fmtMoney(po.invoiced, po.currency)}</td>
                          <td style={{ ...money, fontWeight: 700, color: po.unbilled > 0 ? '#d97706' : 'var(--text-muted)' }}>{fmtMoney(po.unbilled, po.currency)}</td>
                          <td style={{ whiteSpace: 'nowrap', fontSize: 11, color: 'var(--text-muted)' }}>
                            {po.value > 0 ? <><Bar pct={pct} warn={po.over_billed} /> {Math.round(pct)}%</> : '—'}
                            {po.over_billed && <div style={{ color: '#dc2626', fontWeight: 600 }}>over-billed</div>}
                          </td>
                          <td><span className={`badge badge-${po.status === 'active' ? 'success' : 'neutral'}`} style={{ textTransform: 'capitalize' }}>{po.status}</span></td>
                          <td onClick={e => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                            {canEdit && po.status === 'active' && (
                              <button className="btn btn-sm btn-secondary" title="Record an invoice against this PO"
                                onClick={() => setInvModal({ id: null, customerId: po.customer_id })}><Plus size={12} /> Invoice</button>
                            )}{' '}
                            <button className="btn btn-sm btn-secondary" title={canEdit ? 'Edit PO' : 'View PO'}
                              onClick={async () => { const { data } = await api.get(`/billing/pos/${po.id}`); setPoModal({ po: data }) }}>
                              <Pencil size={12} />
                            </button>{' '}
                            {canEdit && <button className="btn btn-sm btn-danger" title="Delete PO" onClick={() => deletePO(po)}><Trash2 size={12} /></button>}
                          </td>
                        </tr>
                        {open && (
                          <tr>
                            <td />
                            <td colSpan={11} style={{ padding: '4px 8px 14px', background: 'var(--bg)' }}>
                              <PODetail po={po} onPay={setPayInvoice} onEditInvoice={canEdit ? id => setInvModal({ id }) : undefined} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Invoices ── */}
      {tab === 'invoices' && (
        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h3>Invoices ({visibleInvoices.length})</h3>
              <select value={invStatus} onChange={e => setInvStatus(e.target.value as any)} style={{ height: 30, fontSize: 12, width: 'auto' }}>
                <option value="open">Open (unpaid / part-paid)</option>
                <option value="overdue">Overdue only</option>
                <option value="paid">Paid</option>
                <option value="cancelled">Cancelled</option>
                <option value="all">All</option>
              </select>
              {invCustomer != null && (
                <span className="badge badge-blue" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {invoices.find(i => i.customer_id === invCustomer)?.customer_name ?? 'Customer'}
                  <button onClick={() => setInvCustomer(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'inherit' }}>×</button>
                </span>
              )}
            </div>
            <input value={invSearch} onChange={e => setInvSearch(e.target.value)} placeholder="Search invoice, customer, PO, project…" style={SEARCH} />
          </div>
          {invLoading ? <div className="empty">Loading…</div> : visibleInvoices.length === 0 ? (
            <div className="empty"><p>{invoices.length ? 'No invoices match.' : 'No invoices yet.'}</p></div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Invoice</th><th>Customer</th><th>PO</th><th>Date</th><th>Due</th>
                    <th style={{ textAlign: 'right' }}>Total</th>
                    <th style={{ textAlign: 'right' }}>Received</th>
                    <th style={{ textAlign: 'right' }}>TDS</th>
                    <th style={{ textAlign: 'right' }}>Balance</th>
                    <th style={{ textAlign: 'right' }}>Age</th>
                    <th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleInvoices.map(i => (
                    <tr key={i.id} style={{ opacity: i.is_cancelled ? 0.55 : 1 }}>
                      <td style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {i.invoice_number}
                        {i.file_count > 0 && <Paperclip size={11} style={{ marginLeft: 6, color: '#2563eb', verticalAlign: 'middle' }} />}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{i.customer_name}</div>
                        {i.project_names && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{i.project_names}</div>}
                      </td>
                      <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{i.po_numbers || '—'}</td>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDate(i.invoice_date)}</td>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap', color: i.status === 'overdue' ? '#dc2626' : undefined }}>
                        {fmtDate(i.due_date)}
                        {i.overdue_days > 0 && <div style={{ fontSize: 10, fontWeight: 600 }}>{i.overdue_days}d overdue</div>}
                      </td>
                      <td style={money}>
                        {fmtMoney(i.total_amount, i.currency)}
                        {i.currency !== 'INR' && <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>≈ {fmtINR(i.total_inr)}</div>}
                      </td>
                      <td style={{ ...money, color: i.received ? '#059669' : 'var(--text-muted)' }}>{i.received ? fmtMoney(i.received, i.currency) : '—'}</td>
                      <td style={{ ...money, color: 'var(--text-muted)' }}>{i.tds ? fmtMoney(i.tds, i.currency) : '—'}</td>
                      <td style={{ ...money, fontWeight: 700, color: i.balance > 0 ? '#d97706' : 'var(--text-muted)' }}>{i.balance > 0 ? fmtMoney(i.balance, i.currency) : '—'}</td>
                      <td style={{ ...money, color: (i.age_days ?? 0) > 90 ? '#dc2626' : (i.age_days ?? 0) > 60 ? '#d97706' : undefined }}>
                        {i.age_days != null ? `${i.age_days}d` : '—'}
                      </td>
                      <td><StatusBadge status={i.status} /></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn btn-sm btn-secondary" title="Payments" onClick={() => setPayInvoice(i.id)}>
                          <Wallet size={12} /> {canEdit && i.balance > 0 ? 'Pay' : i.payment_count || ''}
                        </button>{' '}
                        {canEdit && <>
                          <button className="btn btn-sm btn-secondary" title="Edit invoice" onClick={() => setInvModal({ id: i.id })}><Pencil size={12} /></button>{' '}
                          <button className="btn btn-sm btn-danger" title="Delete invoice" onClick={() => deleteInvoice(i)}><Trash2 size={12} /></button>
                        </>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {poModal && <PoModal po={poModal.po} readOnly={!canEdit} onClose={() => setPoModal(null)} onSaved={refresh} />}
      {invModal && <InvoiceModal invoiceId={invModal.id} presetCustomerId={invModal.customerId} onClose={() => setInvModal(null)} onSaved={refresh} />}
      {payInvoice != null && <PaymentModal invoiceId={payInvoice} canEdit={canEdit} onClose={() => setPayInvoice(null)} onSaved={refresh} />}
    </div>
  )
}

/** Expanded PO row: its lines and the invoices raised against them. */
function PODetail({ po, onPay, onEditInvoice }: { po: PO; onPay: (id: number) => void; onEditInvoice?: (id: number) => void }) {
  const { data: full } = useQuery<PO>({ queryKey: ['billing', 'po', po.id], queryFn: () => api.get(`/billing/pos/${po.id}`).then(r => r.data) })
  const cur = po.currency
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <table style={{ fontSize: 12 }}>
        <thead>
          <tr>
            <th>Project</th><th>Line</th>
            <th style={{ textAlign: 'right' }}>Committed</th>
            <th style={{ textAlign: 'right' }}>Invoiced</th>
            <th style={{ textAlign: 'right' }}>Outstanding</th>
            <th>Period</th>
          </tr>
        </thead>
        <tbody>
          {po.lines.map(l => (
            <tr key={l.id}>
              <td style={{ fontWeight: 600 }}>
                {l.project_id ? <Link to={`/projects/${l.project_id}`} className="entity-link">{l.project_name}</Link> : '—'}
              </td>
              <td>
                {l.description || LINE_TYPE_LABEL[l.line_type]}
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {LINE_TYPE_LABEL[l.line_type]}
                  {l.line_type === 'license' && l.quantity != null && ` · ${l.product ?? ''} ${l.quantity} × ${fmtMoney(l.unit_price, cur)} ${l.billing_frequency ? FREQ_LABEL[l.billing_frequency].toLowerCase() : ''}${l.billing_frequency !== 'one_time' && l.term_months ? ` × ${l.term_months} mo` : ''}`}
                </div>
              </td>
              <td style={money}>{l.open_ended ? <span style={{ color: 'var(--text-muted)' }}>open-ended</span> : fmtMoney(l.committed_amount, cur)}</td>
              <td style={money}>{fmtMoney(l.invoiced, cur)}</td>
              <td style={{ ...money, color: l.over_billed ? '#dc2626' : l.unbilled ? '#d97706' : 'var(--text-muted)' }}>
                {l.unbilled == null ? '—' : l.over_billed ? `${fmtMoney(-l.unbilled, cur)} over` : fmtMoney(l.unbilled, cur)}
              </td>
              <td style={{ whiteSpace: 'nowrap' }}>{l.start_date || l.end_date ? `${fmtDate(l.start_date)} – ${fmtDate(l.end_date)}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {full?.invoices && full.invoices.length > 0 && (
        <table style={{ fontSize: 12 }}>
          <thead>
            <tr><th>Invoice</th><th>Date</th><th style={{ textAlign: 'right' }}>On this PO</th><th style={{ textAlign: 'right' }}>Invoice total</th><th style={{ textAlign: 'right' }}>Balance</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {full.invoices.map(i => (
              <tr key={i.id} style={{ opacity: i.is_cancelled ? 0.55 : 1 }}>
                <td style={{ fontFamily: 'monospace' }}>{i.invoice_number}</td>
                <td>{fmtDate(i.invoice_date)}</td>
                <td style={money}>{fmtMoney(i.allocations.reduce((s, a) => s + a.amount, 0), i.currency)} <span style={{ color: 'var(--text-muted)' }}>pre-tax</span></td>
                <td style={money}>{fmtMoney(i.total_amount, i.currency)}</td>
                <td style={{ ...money, color: i.balance > 0 ? '#d97706' : 'var(--text-muted)' }}>{i.balance > 0 ? fmtMoney(i.balance, i.currency) : '—'}</td>
                <td><StatusBadge status={i.status} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn btn-sm btn-secondary" onClick={() => onPay(i.id)}><Wallet size={12} /></button>{' '}
                  {onEditInvoice && <button className="btn btn-sm btn-secondary" onClick={() => onEditInvoice(i.id)}><Pencil size={12} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {po.notes && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Notes: {po.notes}</div>}
    </div>
  )
}
