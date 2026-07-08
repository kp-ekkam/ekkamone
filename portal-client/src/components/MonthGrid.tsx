import { useState, useRef } from 'react'

export const FY_MONTHS = [
  { month: 4, label: 'Apr' }, { month: 5, label: 'May' }, { month: 6, label: 'Jun' },
  { month: 7, label: 'Jul' }, { month: 8, label: 'Aug' }, { month: 9, label: 'Sep' },
  { month: 10, label: 'Oct' }, { month: 11, label: 'Nov' }, { month: 12, label: 'Dec' },
  { month: 1, label: 'Jan' }, { month: 2, label: 'Feb' }, { month: 3, label: 'Mar' },
]

export function fyYearForMonth(month: number, fyYear: number) {
  return month <= 3 ? fyYear + 1 : fyYear
}

export function isMonthPast(month: number, fyYear: number) {
  const now = new Date()
  const entryYear = fyYearForMonth(month, fyYear)
  return entryYear < now.getFullYear() ||
    (entryYear === now.getFullYear() && month <= now.getMonth() + 1)
}

function fmt(val: number | null | undefined) {
  if (!val) return ''
  return Number(val).toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

function rowTotal(rowData: Record<number, number | null>) {
  return Object.values(rowData).reduce((s: number, v) => s + (v ?? 0), 0)
}

function colTotal(allRows: Record<string, Record<number, number | null>>, month: number) {
  return Object.values(allRows).reduce((s: number, row) => s + (row[month] ?? 0), 0)
}

interface GridCell {
  value: number | null
  isActual?: boolean
}

interface Props {
  rows: string[]                                          // row labels (categories / employees)
  // data[row][month] = { value, isActual }
  data: Record<string, Record<number, GridCell>>
  fyYear: number
  readOnly?: boolean
  rowColor?: (row: string) => string
  onSave?: (row: string, month: number, fyYear: number, value: number | null) => Promise<void>
  currency?: string
  highlightCurrent?: boolean
}

export default function MonthGrid({ rows, data, fyYear, readOnly, onSave, rowColor, highlightCurrent = true }: Props) {
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const currentMonth = new Date().getMonth() + 1
  const currentYear = new Date().getFullYear()

  function isCurrentMonth(month: number) {
    if (!highlightCurrent) return false
    const y = fyYearForMonth(month, fyYear)
    return y === currentYear && month === currentMonth
  }

  async function handleSave(row: string, month: number, raw: string) {
    if (!onSave) return
    const value = raw.trim() === '' ? null : parseFloat(raw.replace(/,/g, ''))
    if (raw.trim() !== '' && isNaN(value as number)) return
    const key = `${row}-${month}`
    setSaving(key)
    setError(null)
    try {
      await onSave(row, month, fyYearForMonth(month, fyYear), value)
    } catch {
      setError('Save failed')
    } finally {
      setSaving(null)
    }
  }

  // Compute column totals
  const flatData: Record<string, Record<number, number | null>> = {}
  for (const row of rows) {
    flatData[row] = {}
    for (const { month } of FY_MONTHS) {
      flatData[row][month] = data[row]?.[month]?.value ?? null
    }
  }

  return (
    <div>
      {error && <div className="error-msg" style={{ marginBottom: 8 }}>{error}</div>}
      <div className="table-wrap" style={{ overflowX: 'auto' }}>
        <table className="month-grid">
          <thead>
            <tr>
              <th className="row-header">Category</th>
              {FY_MONTHS.map(({ month, label }) => (
                <th key={month} style={{ minWidth: 88, textAlign: 'right', background: isCurrentMonth(month) ? '#eff6ff' : undefined }}>
                  {label}
                </th>
              ))}
              <th style={{ minWidth: 100, textAlign: 'right', background: '#f8fafc' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const total = Object.values(flatData[row]).reduce((s: number, v) => s + (v ?? 0), 0)
              return (
                <tr key={row}>
                  <td className="row-header" style={{ background: rowColor?.(row) || '#fafafa', fontWeight: 500, whiteSpace: 'nowrap' }}>
                    {row}
                  </td>
                  {FY_MONTHS.map(({ month }) => {
                    const cell = data[row]?.[month]
                    const isPast = isMonthPast(month, fyYear)
                    const isCurrent = isCurrentMonth(month)
                    const key = `${row}-${month}`
                    const isSaving = saving === key

                    return (
                      <td key={month} style={{ padding: 0, background: isCurrent ? '#eff6ff' : undefined }}>
                        {readOnly ? (
                          <div className="grid-cell-ro" style={{ color: cell?.isActual ? '#1e293b' : '#3b82f6' }}>
                            {cell?.value ? fmt(cell.value) : <span style={{ color: '#cbd5e1' }}>—</span>}
                          </div>
                        ) : (
                          <EditCell
                            value={cell?.value ?? null}
                            isActual={cell?.isActual ?? isPast}
                            isSaving={isSaving}
                            onSave={(v) => handleSave(row, month, v)}
                          />
                        )}
                      </td>
                    )
                  })}
                  <td style={{ textAlign: 'right', fontWeight: 700, padding: '6px 10px', background: '#f8fafc', color: total > 0 ? '#1e293b' : '#cbd5e1' }}>
                    {total > 0 ? fmt(total) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr style={{ background: '#1e293b', color: '#fff' }}>
              <td className="row-header" style={{ background: '#1e293b', fontWeight: 700, color: '#fff' }}>Total</td>
              {FY_MONTHS.map(({ month }) => {
                const total = colTotal(flatData, month)
                return (
                  <td key={month} style={{ textAlign: 'right', fontWeight: 700, padding: '8px 10px', background: isCurrentMonth(month) ? '#1e40af' : undefined }}>
                    {total > 0 ? fmt(total) : '—'}
                  </td>
                )
              })}
              <td style={{ textAlign: 'right', fontWeight: 700, padding: '8px 10px', background: '#0f172a' }}>
                {fmt(Object.values(flatData).reduce((s: number, row) => s + Object.values(row).reduce((rs: number, v) => rs + (v ?? 0), 0), 0))}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

function EditCell({ value, isActual, isSaving, onSave }: {
  value: number | null, isActual: boolean, isSaving: boolean, onSave: (v: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const ref = useRef<HTMLInputElement>(null)

  function startEdit() {
    setDraft(value != null ? String(value) : '')
    setEditing(true)
    setTimeout(() => ref.current?.select(), 0)
  }

  function commit() {
    setEditing(false)
    onSave(draft)
  }

  if (editing) return (
    <input
      ref={ref}
      className="grid-cell-input"
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }}
      type="number"
      min="0"
    />
  )

  return (
    <div
      className="grid-cell"
      onClick={startEdit}
      title={isActual ? 'Actual' : 'Projected — click to edit'}
      style={{
        color: value == null ? '#cbd5e1' : isActual ? '#1e293b' : '#2563eb',
        fontStyle: !isActual && value != null ? 'italic' : undefined,
        opacity: isSaving ? 0.5 : 1,
      }}
    >
      {isSaving ? '…' : value != null ? fmt(value) : <span className="grid-cell-empty">+</span>}
    </div>
  )
}
