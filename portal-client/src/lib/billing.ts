// Shared types + formatting for the POs & Invoices (Billing) module.

export const CURRENCIES = ['INR', 'USD', 'AED', 'SGD', 'EUR', 'GBP'] as const
export const COMMITMENT_LABEL: Record<string, string> = { po: 'PO', sow: 'SOW', email: 'Email', contract: 'Contract' }
export const LINE_TYPE_LABEL: Record<string, string> = { services: 'Services', cloud: 'Cloud consumption', license: 'License' }
export const FREQ_LABEL: Record<string, string> = { one_time: 'One-time', monthly: 'Monthly', annual: 'Annual' }
export const PAY_MODES = ['bank_transfer', 'cheque', 'upi', 'other'] as const

export interface POLine {
  id: number; po_id: number; po_number: string; customer_id: number
  project_id: number | null; project_name: string | null
  line_type: 'services' | 'cloud' | 'license'; description: string | null
  committed_amount: number | null; open_ended: boolean
  product: string | null; quantity: number | null; unit_price: number | null
  billing_frequency: 'one_time' | 'monthly' | 'annual' | null; term_months: number | null
  start_date: string | null; end_date: string | null
  currency: string; exchange_rate: number; po_status: string; payment_terms_days: number
  invoiced: number; unbilled: number | null; over_billed: boolean
  committed_inr: number | null; invoiced_inr: number; unbilled_inr: number | null
}

export interface PO {
  id: number; customer_id: number; customer_name: string
  po_number: string; commitment_type: string
  po_date: string | null; valid_from: string | null; valid_to: string | null
  currency: string; exchange_rate: number; payment_terms_days: number
  status: 'active' | 'closed' | 'cancelled'; notes: string | null; file_count: number
  value: number; invoiced: number; unbilled: number
  has_open_ended: boolean; over_billed: boolean; expired: boolean
  value_inr: number; invoiced_inr: number; unbilled_inr: number
  lines: POLine[]
  invoices?: (Invoice & { allocations: { po_line_id: number; amount: number }[] })[]
}

export type InvoiceStatus = 'unpaid' | 'part_paid' | 'overdue' | 'paid' | 'cancelled'

export interface Invoice {
  id: number; customer_id: number; customer_name: string
  invoice_number: string; invoice_date: string; due_date: string | null
  currency: string; exchange_rate: number
  base_amount: number; gst_amount: number; total_amount: number
  received: number; tds: number; balance: number
  is_cancelled: boolean; notes: string | null
  po_numbers: string; project_names: string
  payment_count: number; file_count: number
  status: InvoiceStatus; part_paid: boolean
  age_days: number | null; overdue_days: number
  total_inr: number; balance_inr: number
  project_amount?: number; project_amount_inr?: number
}

export interface Payment {
  id: number; invoice_id: number; payment_date: string
  amount_received: number; tds_amount: number
  mode: string | null; reference: string | null; notes: string | null
}

export interface InvoiceDetail extends Invoice {
  allocations: { po_line_id: number; amount: number; description: string | null; line_type: string; po_number: string; project_name: string | null }[]
  payments: Payment[]
}

export const STATUS_META: Record<InvoiceStatus, { label: string; badge: string }> = {
  unpaid:    { label: 'Unpaid',    badge: 'blue' },
  part_paid: { label: 'Part-paid', badge: 'warning' },
  overdue:   { label: 'Overdue',   badge: 'danger' },
  paid:      { label: 'Paid',      badge: 'success' },
  cancelled: { label: 'Cancelled', badge: 'neutral' },
}

const SYMBOL: Record<string, string> = { INR: '₹', USD: '$', AED: 'AED ', SGD: 'S$', EUR: '€', GBP: '£' }

/** Money in its own currency; INR uses Indian grouping. */
export function fmtMoney(v: number | null | undefined, currency = 'INR') {
  if (v == null) return '—'
  const locale = currency === 'INR' ? 'en-IN' : 'en-US'
  const digits = currency === 'INR' ? 0 : 2
  return (SYMBOL[currency] ?? currency + ' ') + v.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: digits })
}
export const fmtINR = (v: number | null | undefined) => fmtMoney(v, 'INR')

/** ₹ in lakhs / crores for tiles. */
export function fmtINRShort(v: number) {
  const a = Math.abs(v)
  if (a >= 1e7) return '₹' + (v / 1e7).toFixed(2) + ' Cr'
  if (a >= 1e5) return '₹' + (v / 1e5).toFixed(2) + ' L'
  return fmtINR(v)
}

export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d + (d.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function addDays(ymd: string, days: number) {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(y, m - 1, d + days)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

/** Mirror of the server's licence rule: qty × unit price × billing periods. */
export function licenseCommitted(qty: number | null, price: number | null, freq: string | null, term: number | null) {
  if (qty == null || price == null || isNaN(qty) || isNaN(price)) return null
  const t = term || 12
  const periods = freq === 'monthly' ? t : freq === 'annual' ? Math.max(1, Math.ceil(t / 12)) : 1
  return Math.round(qty * price * periods * 100) / 100
}

export const num = (s: string) => (s.trim() === '' ? null : Number(s))
export const apiError = (e: any, fallback = 'Something went wrong') => e?.response?.data?.error || fallback
