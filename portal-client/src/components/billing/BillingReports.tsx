/**
 * Billing reports:
 *   - Collections   — what was invoiced in a period and how much of it has been collected
 *   - PO balance    — per PO / line: committed, invoiced, still to bill, collected
 */
import { Fragment, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Download } from 'lucide-react'
import api from '../../lib/api'
import {
  COMMITMENT_LABEL, LINE_TYPE_LABEL, STATUS_META, fmtMoney, fmtINR, fmtINRShort, fmtDate, today,
  type PO, type POLine, type Invoice, type InvoiceStatus,
} from '../../lib/billing'

const money: React.CSSProperties = { textAlign: 'right', fontFamily: 'monospace', whiteSpace: 'nowrap' }
const SEL: React.CSSProperties = { height: 30, fontSize: 12, width: 'auto' }
const muted = 'var(--text-muted)'

// ── helpers ─────────────────────────────────────────────────────────────────

function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [headers, ...rows].map(r => r.map(esc).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v)}%`)

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="tab-bar" style={{ flexShrink: 0 }}>
      {options.map(([k, label]) => (
        <button key={k} className={`tab-btn${value === k ? ' active' : ''}`} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  )
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'accent' | 'warning' | 'success' }) {
  return (
    <div className={`stat-card${tone ? ' ' + tone : ''}`}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  )
}

function ProjectLinks({ lines }: { lines: { project_id: number | null; project_name: string | null }[] }) {
  const seen = new Map<number, string>()
  for (const l of lines) if (l.project_id != null && !seen.has(l.project_id)) seen.set(l.project_id, l.project_name ?? `#${l.project_id}`)
  if (!seen.size) return <>—</>
  return <>{[...seen].map(([id, name], i) => (
    <Fragment key={id}>{i > 0 && ', '}<Link to={`/projects/${id}`} className="entity-link">{name}</Link></Fragment>
  ))}</>
}

/** Customers that have POs — the only ones that can have invoices. */
function useBillingCustomers() {
  const { data: pos = [] } = useQuery<PO[]>({ queryKey: ['billing', 'pos'], queryFn: () => api.get('/billing/pos').then(r => r.data) })
  return useMemo(() => {
    const m = new Map<number, string>()
    for (const p of pos) m.set(p.customer_id, p.customer_name)
    return [...m].sort((a, b) => a[1].localeCompare(b[1]))
  }, [pos])
}

// Financial-year periods (Apr–Mar)
type Period = 'this_fy' | 'last_fy' | 'this_q' | 'last_q' | 'all' | 'custom'
function periodRange(p: Period, from: string, to: string): [string, string] {
  const d = new Date()
  const fy = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1
  const ymd = (y: number, m: number, day: number) => {
    const x = new Date(y, m, day)
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  }
  // FY quarters (Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar) line up with calendar quarters
  const y = d.getFullYear(), q = Math.floor(d.getMonth() / 3) * 3
  switch (p) {
    case 'this_fy': return [ymd(fy, 3, 1), ymd(fy + 1, 3, 0)]
    case 'last_fy': return [ymd(fy - 1, 3, 1), ymd(fy, 3, 0)]
    case 'this_q':  return [ymd(y, q, 1), ymd(y, q + 3, 0)]
    case 'last_q':  return [ymd(y, q - 3, 1), ymd(y, q, 0)]
    case 'custom':  return [from, to]
    default:        return ['', '']
  }
}

// ── Collections ─────────────────────────────────────────────────────────────

interface CollInvoice extends Invoice {
  settled: number; collected_pct: number; days_to_collect: number | null
  received_inr: number; tds_inr: number; last_payment_date: string | null
}
interface CollCustomer {
  customer_id: number; customer_name: string; invoice_count: number; paid_count: number
  invoiced_inr: number; received_inr: number; tds_inr: number; balance_inr: number; overdue_inr: number
  collected_pct: number; avg_days_to_collect: number | null
}
interface CollPayment {
  id: number; invoice_id: number; invoice_number: string; invoice_date: string
  customer_id: number; customer_name: string; currency: string
  payment_date: string; amount_received: number; tds_amount: number; mode: string | null; reference: string | null
  received_inr: number; tds_inr: number; days_from_invoice: number | null
}
interface CollectionsData {
  totals: {
    invoice_count: number; invoiced_inr: number; received_inr: number; tds_inr: number; balance_inr: number
    overdue_inr: number; avg_days_to_collect: number | null; cash_in_period_inr: number; tds_in_period_inr: number; collected_pct: number
  }
  byCustomer: CollCustomer[]; invoices: CollInvoice[]; payments: CollPayment[]
}

export function CollectionsReport({ onOpenPayments }: { onOpenPayments?: (invoiceId: number) => void }) {
  const customers = useBillingCustomers()
  const [period, setPeriod] = useState<Period>('this_fy')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState(today())
  const [customer, setCustomer] = useState('')
  const [view, setView] = useState<'customer' | 'invoice' | 'payments'>('customer')
  const [onlyOpen, setOnlyOpen] = useState(false)

  const [f, t] = periodRange(period, from, to)
  const qs = new URLSearchParams()
  if (f) qs.set('from', f)
  if (t) qs.set('to', t)
  if (customer) qs.set('customer_id', customer)

  const { data, isLoading } = useQuery<CollectionsData>({
    queryKey: ['billing', 'report', 'collections', qs.toString()],
    queryFn: () => api.get(`/billing/reports/collections?${qs}`).then(r => r.data),
  })
  const T = data?.totals
  const invoices = (data?.invoices ?? []).filter(i => !onlyOpen || i.balance > 0)
  const periodLabel = f || t ? `${f ? fmtDate(f) : '…'} – ${t ? fmtDate(t) : '…'}` : 'all dates'

  function exportCsv() {
    if (!data) return
    const stamp = `${f || 'all'}_${t || 'all'}`
    if (view === 'customer') {
      downloadCsv(`collections-by-customer_${stamp}.csv`,
        ['Customer', 'Invoices', 'Invoiced (INR, incl GST)', 'Received (INR)', 'TDS (INR)', 'Collected %', 'Outstanding (INR)', 'Overdue (INR)', 'Avg days to collect'],
        data.byCustomer.map(r => [r.customer_name, r.invoice_count, r.invoiced_inr, r.received_inr, r.tds_inr, Math.round(r.collected_pct), r.balance_inr, r.overdue_inr, r.avg_days_to_collect]))
    } else if (view === 'invoice') {
      downloadCsv(`collections-by-invoice_${stamp}.csv`,
        ['Invoice', 'Customer', 'PO', 'Projects', 'Invoice date', 'Due date', 'Currency', 'Total', 'Received', 'TDS', 'Balance', 'Collected %', 'Last payment', 'Days to collect', 'Status', 'Total (INR)', 'Balance (INR)'],
        invoices.map(i => [i.invoice_number, i.customer_name, i.po_numbers, i.project_names, i.invoice_date, i.due_date, i.currency, i.total_amount, i.received, i.tds, i.balance, Math.round(i.collected_pct), i.last_payment_date, i.days_to_collect, STATUS_META[i.status].label, i.total_inr, i.balance_inr]))
    } else {
      downloadCsv(`payments-received_${stamp}.csv`,
        ['Payment date', 'Customer', 'Invoice', 'Invoice date', 'Currency', 'Received', 'TDS', 'Received (INR)', 'TDS (INR)', 'Days from invoice', 'Mode', 'Reference'],
        data.payments.map(p => [p.payment_date, p.customer_name, p.invoice_number, p.invoice_date, p.currency, p.amount_received, p.tds_amount, p.received_inr, p.tds_inr, p.days_from_invoice, p.mode, p.reference]))
    }
  }

  return (
    <div>
      {/* Filters */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <select value={period} onChange={e => setPeriod(e.target.value as Period)} style={SEL}>
          <option value="this_fy">This FY</option><option value="last_fy">Last FY</option>
          <option value="this_q">This quarter</option><option value="last_q">Last quarter</option>
          <option value="all">All dates</option><option value="custom">Custom…</option>
        </select>
        {period === 'custom' && <>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} style={SEL} />
          <span style={{ color: muted }}>to</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} style={SEL} />
        </>}
        <select value={customer} onChange={e => setCustomer(e.target.value)} style={SEL}>
          <option value="">All customers</option>
          {customers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <span style={{ fontSize: 12, color: muted }}>Invoices dated {periodLabel}</span>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', marginBottom: 16 }}>
        <Tile tone="accent" label="Invoiced" value={T ? fmtINRShort(T.invoiced_inr) : '—'} sub={T ? `${T.invoice_count} invoice${T.invoice_count !== 1 ? 's' : ''} · incl. GST` : ''} />
        <Tile tone="success" label="Collected against them" value={T ? fmtINRShort(T.received_inr + T.tds_inr) : '—'}
          sub={T ? `${pct(T.collected_pct)} · ${fmtINRShort(T.received_inr)} cash + ${fmtINRShort(T.tds_inr)} TDS` : ''} />
        <Tile tone="warning" label="Still to collect" value={T ? fmtINRShort(T.balance_inr) : '—'} sub={T ? `${fmtINRShort(T.overdue_inr)} overdue` : ''} />
        <Tile label="Avg days to collect" value={T?.avg_days_to_collect != null ? `${T.avg_days_to_collect} days` : '—'} sub="invoice date → final payment, fully paid invoices" />
        <Tile label="Cash received in period" value={T ? fmtINRShort(T.cash_in_period_inr) : '—'} sub={T ? `by payment date, any invoice · TDS ${fmtINRShort(T.tds_in_period_inr)}` : ''} />
      </div>

      <div className="card">
        <div className="card-header">
          <Seg value={view} onChange={setView} options={[['customer', 'By customer'], ['invoice', 'By invoice'], ['payments', 'Payments received']]} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {view === 'invoice' && (
              <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} /> Outstanding only
              </label>
            )}
            <button className="btn btn-sm btn-secondary" onClick={exportCsv} disabled={!data}><Download size={12} /> CSV</button>
          </div>
        </div>
        {isLoading || !data ? <div className="empty">Loading…</div> : (
          <div className="table-wrap">
            {view === 'customer' && (data.byCustomer.length === 0 ? <div className="empty"><p>No invoices in this period.</p></div> : (
              <table>
                <thead>
                  <tr>
                    <th>Customer</th><th style={{ textAlign: 'right' }}>Invoices</th>
                    <th style={{ textAlign: 'right' }}>Invoiced</th><th style={{ textAlign: 'right' }}>Received</th>
                    <th style={{ textAlign: 'right' }}>TDS</th><th style={{ textAlign: 'right' }}>Collected</th>
                    <th style={{ textAlign: 'right' }}>Outstanding</th><th style={{ textAlign: 'right' }}>Overdue</th>
                    <th style={{ textAlign: 'right' }}>Avg days</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byCustomer.map(r => (
                    <tr key={r.customer_id} style={{ cursor: 'pointer' }} title="Show this customer's invoices"
                      onClick={() => { setCustomer(String(r.customer_id)); setView('invoice') }}>
                      <td style={{ fontWeight: 600 }}>{r.customer_name}</td>
                      <td style={money}>{r.invoice_count}</td>
                      <td style={money}>{fmtINR(r.invoiced_inr)}</td>
                      <td style={{ ...money, color: '#059669' }}>{r.received_inr ? fmtINR(r.received_inr) : '—'}</td>
                      <td style={{ ...money, color: muted }}>{r.tds_inr ? fmtINR(r.tds_inr) : '—'}</td>
                      <td style={money}>{pct(r.collected_pct)}</td>
                      <td style={{ ...money, fontWeight: 700, color: r.balance_inr ? '#d97706' : muted }}>{r.balance_inr ? fmtINR(r.balance_inr) : '—'}</td>
                      <td style={{ ...money, color: r.overdue_inr ? '#dc2626' : muted }}>{r.overdue_inr ? fmtINR(r.overdue_inr) : '—'}</td>
                      <td style={money}>{r.avg_days_to_collect ?? '—'}</td>
                    </tr>
                  ))}
                  <tr style={{ background: 'var(--bg)', fontWeight: 700 }}>
                    <td>Total</td>
                    <td style={money}>{data.totals.invoice_count}</td>
                    <td style={money}>{fmtINR(data.totals.invoiced_inr)}</td>
                    <td style={money}>{fmtINR(data.totals.received_inr)}</td>
                    <td style={money}>{fmtINR(data.totals.tds_inr)}</td>
                    <td style={money}>{pct(data.totals.collected_pct)}</td>
                    <td style={money}>{fmtINR(data.totals.balance_inr)}</td>
                    <td style={money}>{fmtINR(data.totals.overdue_inr)}</td>
                    <td style={money}>{data.totals.avg_days_to_collect ?? '—'}</td>
                  </tr>
                </tbody>
              </table>
            ))}

            {view === 'invoice' && (invoices.length === 0 ? <div className="empty"><p>No invoices match.</p></div> : (
              <table>
                <thead>
                  <tr>
                    <th>Invoice</th><th>Customer</th><th>Date</th><th>Due</th>
                    <th style={{ textAlign: 'right' }}>Total</th><th style={{ textAlign: 'right' }}>Received</th>
                    <th style={{ textAlign: 'right' }}>TDS</th><th style={{ textAlign: 'right' }}>Balance</th>
                    <th style={{ textAlign: 'right' }}>Collected</th><th>Last payment</th>
                    <th style={{ textAlign: 'right' }}>Days</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map(i => (
                    <tr key={i.id}>
                      <td style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {onOpenPayments
                          ? <a className="entity-link" onClick={() => onOpenPayments(i.id)} title="Payments">{i.invoice_number}</a>
                          : i.invoice_number}
                        {i.po_numbers && <div style={{ fontSize: 10, color: muted, fontWeight: 400 }}>PO {i.po_numbers}</div>}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{i.customer_name}</div>
                        {i.project_names && <div style={{ fontSize: 11, color: muted }}>{i.project_names}</div>}
                      </td>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDate(i.invoice_date)}</td>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap', color: i.status === 'overdue' ? '#dc2626' : undefined }}>{fmtDate(i.due_date)}</td>
                      <td style={money}>{fmtMoney(i.total_amount, i.currency)}</td>
                      <td style={{ ...money, color: i.received ? '#059669' : muted }}>{i.received ? fmtMoney(i.received, i.currency) : '—'}</td>
                      <td style={{ ...money, color: muted }}>{i.tds ? fmtMoney(i.tds, i.currency) : '—'}</td>
                      <td style={{ ...money, fontWeight: 700, color: i.balance > 0 ? '#d97706' : muted }}>{i.balance > 0 ? fmtMoney(i.balance, i.currency) : '—'}</td>
                      <td style={{ ...money, fontSize: 11 }}>
                        <div style={{ width: 60, height: 5, background: 'var(--border)', borderRadius: 3, overflow: 'hidden', display: 'inline-block', verticalAlign: 'middle', marginRight: 6 }}>
                          <div style={{ width: `${i.collected_pct}%`, height: '100%', background: i.collected_pct >= 100 ? '#059669' : '#2563eb' }} />
                        </div>
                        {pct(i.collected_pct)}
                      </td>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDate(i.last_payment_date)}</td>
                      <td style={money} title={i.days_to_collect != null ? 'Days from invoice to final payment' : 'Age (days since invoice)'}>
                        {i.days_to_collect != null ? i.days_to_collect : i.age_days != null ? <span style={{ color: muted }}>{i.age_days} open</span> : '—'}
                      </td>
                      <td><span className={`badge badge-${STATUS_META[i.status as InvoiceStatus].badge}`}>{STATUS_META[i.status as InvoiceStatus].label}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}

            {view === 'payments' && (data.payments.length === 0 ? <div className="empty"><p>No payments received in this period.</p></div> : (
              <table>
                <thead>
                  <tr>
                    <th>Payment date</th><th>Customer</th><th>Invoice</th><th>Invoice date</th>
                    <th style={{ textAlign: 'right' }}>Received</th><th style={{ textAlign: 'right' }}>TDS</th>
                    <th style={{ textAlign: 'right' }}>Received (₹)</th>
                    <th style={{ textAlign: 'right' }}>Days from invoice</th><th>Mode / ref</th>
                  </tr>
                </thead>
                <tbody>
                  {data.payments.map(p => (
                    <tr key={p.id}>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDate(p.payment_date)}</td>
                      <td style={{ fontWeight: 600 }}>{p.customer_name}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: 12 }}>
                        {onOpenPayments ? <a className="entity-link" onClick={() => onOpenPayments(p.invoice_id)}>{p.invoice_number}</a> : p.invoice_number}
                      </td>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDate(p.invoice_date)}</td>
                      <td style={{ ...money, color: '#059669' }}>{p.amount_received ? fmtMoney(p.amount_received, p.currency) : '—'}</td>
                      <td style={{ ...money, color: muted }}>{p.tds_amount ? fmtMoney(p.tds_amount, p.currency) : '—'}</td>
                      <td style={money}>{fmtINR(p.received_inr)}</td>
                      <td style={money}>{p.days_from_invoice ?? '—'}</td>
                      <td style={{ fontSize: 12, color: muted }}>{[p.mode?.replace('_', ' '), p.reference].filter(Boolean).join(' · ') || '—'}</td>
                    </tr>
                  ))}
                  <tr style={{ background: 'var(--bg)', fontWeight: 700 }}>
                    <td colSpan={6}>Total</td>
                    <td style={money}>{fmtINR(data.totals.cash_in_period_inr)}</td>
                    <td colSpan={2} style={{ fontSize: 12, fontWeight: 400, color: muted }}>+ TDS {fmtINR(data.totals.tds_in_period_inr)}</td>
                  </tr>
                </tbody>
              </table>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── PO balance ──────────────────────────────────────────────────────────────

interface BalLine extends POLine { collected: number; receivable: number; collected_inr: number; receivable_inr: number; billed_pct: number | null }
interface BalPO extends Omit<PO, 'lines'> {
  lines: BalLine[]; collected: number; receivable: number; collected_inr: number; receivable_inr: number
  billed_pct: number | null; collected_pct: number | null
}
interface BalCustomer { customer_id: number; customer_name: string; po_count: number; value_inr: number; invoiced_inr: number; unbilled_inr: number; collected_inr: number; receivable_inr: number }
interface PoBalanceData {
  totals: { po_count: number; value_inr: number; invoiced_inr: number; unbilled_inr: number; collected_inr: number; receivable_inr: number }
  byCustomer: BalCustomer[]; pos: BalPO[]
}

export function PoBalanceReport() {
  const customers = useBillingCustomers()
  const [status, setStatus] = useState('active')
  const [customer, setCustomer] = useState('')
  const [view, setView] = useState<'po' | 'customer'>('po')
  const [onlyBalance, setOnlyBalance] = useState(false)

  const qs = new URLSearchParams({ status })
  if (customer) qs.set('customer_id', customer)
  const { data, isLoading } = useQuery<PoBalanceData>({
    queryKey: ['billing', 'report', 'po-balance', qs.toString()],
    queryFn: () => api.get(`/billing/reports/po-balance?${qs}`).then(r => r.data),
  })
  const T = data?.totals
  const pos = (data?.pos ?? []).filter(p => !onlyBalance || p.unbilled > 0 || p.has_open_ended)

  function exportCsv() {
    if (!data) return
    if (view === 'customer') {
      downloadCsv(`po-balance-by-customer.csv`,
        ['Customer', 'POs', 'PO value (INR)', 'Invoiced (INR)', 'Still to bill (INR)', 'Collected (INR)', 'Invoiced, not collected (INR)'],
        data.byCustomer.map(r => [r.customer_name, r.po_count, r.value_inr, r.invoiced_inr, r.unbilled_inr, r.collected_inr, r.receivable_inr]))
    } else {
      downloadCsv(`po-balance-by-line.csv`,
        ['Customer', 'PO / ref', 'Type', 'PO date', 'Valid to', 'PO status', 'Project', 'Line', 'Line type', 'Currency', 'Committed', 'Invoiced', 'Still to bill', 'Billed %', 'Collected', 'Invoiced, not collected', 'Still to bill (INR)'],
        pos.flatMap(p => p.lines.map(l => [
          p.customer_name, p.po_number, COMMITMENT_LABEL[p.commitment_type], p.po_date, p.valid_to, p.status,
          l.project_name, l.description, LINE_TYPE_LABEL[l.line_type], p.currency,
          l.open_ended ? 'open-ended' : l.committed_amount, l.invoiced, l.unbilled, l.billed_pct != null ? Math.round(l.billed_pct) : null,
          l.collected, l.receivable, l.unbilled_inr,
        ])))
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <select value={status} onChange={e => setStatus(e.target.value)} style={SEL}>
          <option value="active">Active POs</option><option value="closed">Closed</option>
          <option value="cancelled">Cancelled</option><option value="all">All POs</option>
        </select>
        <select value={customer} onChange={e => setCustomer(e.target.value)} style={SEL}>
          <option value="">All customers</option>
          {customers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <span style={{ fontSize: 12, color: muted }}>All amounts pre-tax · converted to INR at the PO rate</span>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', marginBottom: 16 }}>
        <Tile tone="accent" label="PO value" value={T ? fmtINRShort(T.value_inr) : '—'} sub={T ? `${T.po_count} PO${T.po_count !== 1 ? 's' : ''} · fixed lines` : ''} />
        <Tile label="Invoiced" value={T ? fmtINRShort(T.invoiced_inr) : '—'} sub={T && T.value_inr ? `${pct(T.invoiced_inr / T.value_inr * 100)} of PO value` : ''} />
        <Tile tone="warning" label="PO balance (still to bill)" value={T ? fmtINRShort(T.unbilled_inr) : '—'} />
        <Tile tone="success" label="Collected" value={T ? fmtINRShort(T.collected_inr) : '—'} sub={T && T.invoiced_inr ? `${pct(T.collected_inr / T.invoiced_inr * 100)} of invoiced` : ''} />
        <Tile label="Invoiced, not collected" value={T ? fmtINRShort(T.receivable_inr) : '—'} sub="pre-tax share of open invoices" />
      </div>

      <div className="card">
        <div className="card-header">
          <Seg value={view} onChange={setView} options={[['po', 'By PO & line'], ['customer', 'By customer']]} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {view === 'po' && (
              <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input type="checkbox" checked={onlyBalance} onChange={e => setOnlyBalance(e.target.checked)} /> With balance only
              </label>
            )}
            <button className="btn btn-sm btn-secondary" onClick={exportCsv} disabled={!data}><Download size={12} /> CSV</button>
          </div>
        </div>
        {isLoading || !data ? <div className="empty">Loading…</div> : (
          <div className="table-wrap">
            {view === 'customer' && (data.byCustomer.length === 0 ? <div className="empty"><p>No POs.</p></div> : (
              <table>
                <thead>
                  <tr>
                    <th>Customer</th><th style={{ textAlign: 'right' }}>POs</th>
                    <th style={{ textAlign: 'right' }}>PO value</th><th style={{ textAlign: 'right' }}>Invoiced</th>
                    <th style={{ textAlign: 'right' }}>Still to bill</th><th style={{ textAlign: 'right' }}>Collected</th>
                    <th style={{ textAlign: 'right' }}>Invoiced, not collected</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byCustomer.map(r => (
                    <tr key={r.customer_id} style={{ cursor: 'pointer' }} title="Show this customer's POs"
                      onClick={() => { setCustomer(String(r.customer_id)); setView('po') }}>
                      <td style={{ fontWeight: 600 }}>{r.customer_name}</td>
                      <td style={money}>{r.po_count}</td>
                      <td style={money}>{fmtINR(r.value_inr)}</td>
                      <td style={money}>{fmtINR(r.invoiced_inr)}</td>
                      <td style={{ ...money, fontWeight: 700, color: r.unbilled_inr ? '#d97706' : muted }}>{r.unbilled_inr ? fmtINR(r.unbilled_inr) : '—'}</td>
                      <td style={{ ...money, color: '#059669' }}>{r.collected_inr ? fmtINR(r.collected_inr) : '—'}</td>
                      <td style={money}>{r.receivable_inr ? fmtINR(r.receivable_inr) : '—'}</td>
                    </tr>
                  ))}
                  <tr style={{ background: 'var(--bg)', fontWeight: 700 }}>
                    <td>Total</td><td style={money}>{data.totals.po_count}</td>
                    <td style={money}>{fmtINR(data.totals.value_inr)}</td>
                    <td style={money}>{fmtINR(data.totals.invoiced_inr)}</td>
                    <td style={money}>{fmtINR(data.totals.unbilled_inr)}</td>
                    <td style={money}>{fmtINR(data.totals.collected_inr)}</td>
                    <td style={money}>{fmtINR(data.totals.receivable_inr)}</td>
                  </tr>
                </tbody>
              </table>
            ))}

            {view === 'po' && (pos.length === 0 ? <div className="empty"><p>No POs match.</p></div> : (
              <table>
                <thead>
                  <tr>
                    <th>PO / line</th><th>Project</th>
                    <th style={{ textAlign: 'right' }}>Committed</th><th style={{ textAlign: 'right' }}>Invoiced</th>
                    <th style={{ textAlign: 'right' }}>Still to bill</th><th style={{ textAlign: 'right' }}>Billed</th>
                    <th style={{ textAlign: 'right' }}>Collected</th><th style={{ textAlign: 'right' }}>Not collected</th>
                  </tr>
                </thead>
                <tbody>
                  {pos.map(p => (
                    <Fragment key={p.id}>
                      <tr style={{ background: 'var(--bg)' }}>
                        <td>
                          <span style={{ fontWeight: 700 }}>{p.customer_name}</span>
                          <span style={{ fontFamily: 'monospace', fontSize: 12, marginLeft: 8 }}>{p.po_number}</span>
                          <span className="badge badge-neutral" style={{ marginLeft: 6, fontSize: 10 }}>{COMMITMENT_LABEL[p.commitment_type]}</span>
                          <div style={{ fontSize: 11, color: muted }}>
                            {fmtDate(p.po_date)}{p.valid_to && ` · valid to ${fmtDate(p.valid_to)}`}{p.expired && ' ⚠ expired'}
                            {p.status !== 'active' && ` · ${p.status}`}
                          </div>
                        </td>
                        <td style={{ fontSize: 12 }}><ProjectLinks lines={p.lines} /></td>
                        <td style={{ ...money, fontWeight: 700 }}>
                          {fmtMoney(p.value, p.currency)}
                          {p.has_open_ended && <div style={{ fontSize: 10, color: muted, fontWeight: 400 }}>+ open-ended</div>}
                        </td>
                        <td style={{ ...money, fontWeight: 700 }}>{fmtMoney(p.invoiced, p.currency)}</td>
                        <td style={{ ...money, fontWeight: 700, color: p.unbilled > 0 ? '#d97706' : muted }}>{fmtMoney(p.unbilled, p.currency)}</td>
                        <td style={{ ...money, fontWeight: 700, color: p.over_billed ? '#dc2626' : undefined }}>{pct(p.billed_pct)}</td>
                        <td style={{ ...money, fontWeight: 700, color: '#059669' }}>{p.collected ? fmtMoney(p.collected, p.currency) : '—'}</td>
                        <td style={{ ...money, fontWeight: 700 }}>{p.receivable ? fmtMoney(p.receivable, p.currency) : '—'}</td>
                      </tr>
                      {p.lines.map(l => (
                        <tr key={l.id} style={{ fontSize: 12 }}>
                          <td style={{ paddingLeft: 28 }}>
                            {l.description || LINE_TYPE_LABEL[l.line_type]}
                            <span style={{ color: muted }}> · {LINE_TYPE_LABEL[l.line_type]}</span>
                          </td>
                          <td>{l.project_id ? <Link to={`/projects/${l.project_id}`} className="entity-link">{l.project_name}</Link> : '—'}</td>
                          <td style={money}>{l.open_ended ? <span style={{ color: muted }}>open-ended</span> : fmtMoney(l.committed_amount, p.currency)}</td>
                          <td style={money}>{fmtMoney(l.invoiced, p.currency)}</td>
                          <td style={{ ...money, color: l.over_billed ? '#dc2626' : l.unbilled ? '#d97706' : muted }}>
                            {l.unbilled == null ? '—' : l.over_billed ? `${fmtMoney(-l.unbilled, p.currency)} over` : fmtMoney(l.unbilled, p.currency)}
                          </td>
                          <td style={money}>{pct(l.billed_pct)}</td>
                          <td style={{ ...money, color: '#059669' }}>{l.collected ? fmtMoney(l.collected, p.currency) : '—'}</td>
                          <td style={money}>{l.receivable ? fmtMoney(l.receivable, p.currency) : '—'}</td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
