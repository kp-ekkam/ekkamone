import { useState, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { FY_MONTHS, fyYearForMonth, isMonthPast } from '../components/MonthGrid'

const FY = 2026

interface Project {
  id: number
  customer_name: string
  project_name: string
  revenue_type: string | null
  project_type: string | null
  stage: string
  tcv: number | null
  months: Record<number, { actual: number | null; projected: number | null }>
  computed: Record<number, boolean>
}

function fmt(v: number | null | undefined) {
  if (!v) return ''
  return Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

function EditCell({ value, isActual, isSaving, computed, onSave }: {
  value: number | null; isActual: boolean; isSaving: boolean; computed?: boolean; onSave: (v: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const ref = useRef<HTMLInputElement>(null)

  function startEdit() {
    setDraft(value != null ? String(value) : '')
    setEditing(true)
    setTimeout(() => ref.current?.select(), 0)
  }
  function commit() { setEditing(false); onSave(draft) }

  if (editing) return (
    <input ref={ref} className="grid-cell-input" value={draft} type="number" min="0"
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false) }} />
  )

  const cellColor = value == null ? '#cbd5e1'
    : isActual ? '#1e293b'
    : computed  ? '#b45309'
    : '#2563eb'

  return (
    <div className="grid-cell" onClick={startEdit}
      title={isActual ? 'Actual' : computed ? 'Auto-filled from ACV — click to override' : 'Projected — click to edit'}
      style={{ color: cellColor, fontStyle: (!isActual && value != null) ? 'italic' : undefined, opacity: isSaving ? 0.5 : 1 }}>
      {isSaving ? '…' : value != null ? fmt(value) : <span className="grid-cell-empty">+</span>}
    </div>
  )
}

export default function Revenue() {
  const qc = useQueryClient()
  const fy = FY
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { data: projects = [], isLoading } = useQuery<Project[]>({
    queryKey: ['revenue-grid', fy],
    queryFn: () => api.get(`/revenue/grid?fy_year=${fy}`).then(r => r.data),
  })

  const currentMonth = new Date().getMonth() + 1
  const currentYear  = new Date().getFullYear()
  function isCurrentMonth(month: number) {
    return fyYearForMonth(month, fy) === currentYear && month === currentMonth
  }

  async function handleSave(project: Project, month: number, raw: string) {
    const value = raw.trim() === '' ? null : parseFloat(raw.replace(/,/g, ''))
    if (raw.trim() !== '' && isNaN(value as number)) return
    const isPast = isMonthPast(month, fy)
    const fyYear = fyYearForMonth(month, fy)
    const key = `${project.id}-${month}`
    setSaving(key); setError(null)
    try {
      await api.put('/revenue/grid', {
        project_id: project.id, month, fy_year: fyYear,
        actual_amount:    isPast ? value : null,
        projected_amount: !isPast ? value : null,
      })
      qc.invalidateQueries({ queryKey: ['revenue-grid', fy] })
    } catch { setError('Save failed') }
    finally { setSaving(null) }
  }

  // Totals
  let totalActual = 0, totalProjected = 0
  const colTotals: Record<number, number> = {}
  for (const { month } of FY_MONTHS) colTotals[month] = 0
  for (const p of projects) {
    for (const { month } of FY_MONTHS) {
      totalActual    += p.months[month]?.actual    || 0
      totalProjected += p.months[month]?.projected || 0
      colTotals[month] += (p.months[month]?.actual ?? p.months[month]?.projected ?? 0)
    }
  }
  const grandTotal = Object.values(colTotals).reduce((s, v) => s + v, 0)
  const fmtINR = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 })

  // Sticky column widths
  const W_NAME = 220  // Customer + Project combined cell

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>FY 2026–27</span>
        <a href="/projects" className="btn btn-primary" style={{ textDecoration: 'none' }}>+ Add Project</a>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 20 }}>
        <div className="stat-card accent">
          <div className="label">Actuals (YTD)</div>
          <div className="value">{fmtINR(totalActual)}</div>
        </div>
        <div className="stat-card">
          <div className="label">Projected</div>
          <div className="value" style={{ color: '#2563eb' }}>{fmtINR(totalProjected)}</div>
        </div>
        <div className="stat-card success">
          <div className="label">FY Total</div>
          <div className="value">{fmtINR(totalActual + totalProjected)}</div>
        </div>
      </div>

      <div className="grid-legend mb-4">
        <span><span className="dot" style={{ background: '#1e293b' }} /> Actual</span>
        <span><span className="dot" style={{ background: '#2563eb' }} /> <em>Projected</em></span>
        <span><span className="dot" style={{ background: '#b45309' }} /> <em>Auto-distributed</em></span>
        <span><span className="badge badge-success" style={{ fontSize: 10 }}>Won</span></span>
        <span><span className="badge badge-warning" style={{ fontSize: 10 }}>Prospect</span></span>
        <span style={{ color: '#f59e0b' }}>✏ Click any cell to edit</span>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Revenue Projection — FY 2026–27</h3>
        </div>
        <div style={{ padding: 0 }}>
          {error && <div className="error-msg" style={{ margin: 8 }}>{error}</div>}
          {isLoading ? <div className="empty">Loading…</div> : projects.length === 0 ? (
            <div className="empty"><p>No projects yet. <a href="/projects">Add projects</a> to start tracking revenue.</p></div>
          ) : (
            <div className="table-wrap" style={{ overflowX: 'auto' }}>
              <table className="month-grid">
                <thead>
                  <tr>
                    <th style={{ position: 'sticky', left: 0, zIndex: 3, background: '#f8fafc', minWidth: W_NAME, textAlign: 'left' }}>
                      Customer / Project
                    </th>
                    <th style={{ minWidth: 62, textAlign: 'center' }}>Stage</th>
                    <th style={{ minWidth: 82, textAlign: 'right' }}>TCV</th>
                    {FY_MONTHS.map(({ month, label }) => (
                      <th key={month} style={{ minWidth: 68, textAlign: 'right', background: isCurrentMonth(month) ? '#eff6ff' : undefined }}>
                        {label}
                      </th>
                    ))}
                    <th style={{ minWidth: 85, textAlign: 'right', background: '#f8fafc' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map(proj => {
                    const rowTotal = FY_MONTHS.reduce((s, { month }) =>
                      s + (proj.months[month]?.actual ?? proj.months[month]?.projected ?? 0), 0)
                    return (
                      <tr key={proj.id}>
                        {/* Sticky combined Customer+Project cell */}
                        <td style={{
                          position: 'sticky', left: 0, zIndex: 2,
                          background: 'var(--bg)', borderRight: '2px solid var(--border)',
                          padding: '5px 12px', minWidth: W_NAME,
                        }}>
                          <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {proj.customer_name}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            #{proj.id} · {proj.project_name}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center', padding: '6px 4px' }}>
                          <span className={`badge badge-${proj.stage === 'won' ? 'success' : proj.stage === 'lost' ? 'danger' : 'warning'}`} style={{ fontSize: 10 }}>
                            {proj.stage.charAt(0).toUpperCase() + proj.stage.slice(1)}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', padding: '6px 8px', color: '#64748b', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                          {proj.tcv ? fmt(proj.tcv) : '—'}
                        </td>
                        {FY_MONTHS.map(({ month }) => {
                          const cell = proj.months[month]
                          const isPast   = isMonthPast(month, fy)
                          const value    = cell?.actual ?? cell?.projected ?? null
                          const isActual = cell?.actual != null || isPast
                          const isComputed = !!(proj.computed?.[month])
                          const key = `${proj.id}-${month}`
                          return (
                            <td key={month} style={{ padding: 0, background: isCurrentMonth(month) ? '#eff6ff' : undefined }}>
                              <EditCell value={value} isActual={isActual} isSaving={saving === key}
                                computed={isComputed} onSave={v => handleSave(proj, month, v)} />
                            </td>
                          )
                        })}
                        <td style={{ textAlign: 'right', fontWeight: 700, padding: '6px 10px', background: '#f8fafc', color: rowTotal > 0 ? '#1e293b' : '#cbd5e1' }}>
                          {rowTotal > 0 ? fmt(rowTotal) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ background: '#1e293b', color: '#fff' }}>
                    <td colSpan={3} style={{ position: 'sticky', left: 0, zIndex: 2, background: '#1e293b', fontWeight: 700, color: '#fff', padding: '8px 12px' }}>
                      Total
                    </td>
                    {FY_MONTHS.map(({ month }) => (
                      <td key={month} style={{ textAlign: 'right', fontWeight: 700, padding: '8px 8px', background: isCurrentMonth(month) ? '#1e40af' : undefined }}>
                        {colTotals[month] > 0 ? fmt(colTotals[month]) : '—'}
                      </td>
                    ))}
                    <td style={{ textAlign: 'right', fontWeight: 700, padding: '8px 10px', background: '#0f172a' }}>
                      {fmt(grandTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
