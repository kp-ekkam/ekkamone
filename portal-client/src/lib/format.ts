export function formatINR(value: number | null | undefined): string {
  if (value == null) return '—'
  return '₹' + Number(value).toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

export function formatDate(date: string | null | undefined): string {
  if (!date) return '—'
  return new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

export function monthLabel(month: number): string {
  return MONTH_NAMES[month - 1]
}

// Returns current Indian FY year (e.g., April 2025 → 2025)
export function currentFY(): number {
  const now = new Date()
  return now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
}
