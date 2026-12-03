import { useState, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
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

const STAGES = ['all', 'won', 'strong_prospect', 'prospect'] as const
const STAGE_LABEL: Record<string, string> = { all: 'All', won: 'Won', strong_prospect: 'Strong Prospect', prospect: 'Prospect' }
type StageFilter = typeof STAGES[number]

export default function Revenue() {
  const qc = useQueryClient()
  const fy = FY
  const [saving, setSaving]     = useState<string | null>(null)
  const [error, setError]       = useState<string | null>(null)
  const [search, setSearch]     = useState('')
  const [stageFilter, setStageFilter] = useState<StageFilter>('all')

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

  // Filter
  const visible = projects.filter(p => {
    if (stageFilter !== 'all' && p.stage !== stageFilter) return false
    if (search.trim()) {
      const q = search.toLowerCase()
      return p.customer_name.toLowerCase().includes(q) || p.project_name.toLowerCase().includes(q)
    }
    return true
  })

  // Totals (from filtered rows)
  const colTotals: Record<number, number> = {}
  for (const { month } of FY_MONTHS) colTotals[month] = 0
  for (const p of visible) {
    for (const { month } of FY_MONTHS) {
      colTotals[month] += (p.months[month]?.actual ?? p.months[month]?.projected ?? 0)
    }
  }
  const grandTotal = Object.values(colTotals).reduce((s, v) => s + v, 0)

  // Split by past months (YTD) vs future months (remaining projected)
  // isMonthPast includes the current month, so YTD = Apr → current month
  let totalYTD = 0, totalRemaining = 0
  for (const { month } of FY_MONTHS) {
    if (isMonthPast(month, fy)) totalYTD       += colTotals[month]
    else                         totalRemaining += colTotals[month]
  }
  const fmtINR = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 })
  const W_NAME = 220

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center justify-between mb-4" style={{ gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 1 }}>
          {/* Stage filter */}
          <div className="tab-bar" style={{ flexShrink: 0 }}>
            {STAGES.map(s => (
              <button key={s} className={`tab-btn${stageFilter === s ? ' active' : ''}`}
                onClick={() => setStageFilter(s)}>
                {STAGE_LABEL[s]}
              </button>
            ))}
          </div>
          {/* Search */}
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search customer or project…"
            style={{ flex: 1, maxWidth: 300, padding: '6px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, background: 'var(--bg)', color: 'var(--text)' }}
          />
          {(search || stageFilter !== 'all') && (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {visible.length} of {projects.length} shown
            </span>
          )}
        </div>
        <Link to="/projects" className="btn btn-primary" style={{ textDecoration: 'none', flexShrink: 0 }}>+ Add Project</Link>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 20 }}>
        <div className="stat-card accent">
          <div className="label">YTD (Apr – Oct)</div>
          <div className="value">{fmtINR(totalYTD)}</div>
          <div className="sub">Actuals + projected fallback for unbooked months</div>
        </div>
        <div className="stat-card">
          <div className="label">Remaining (Nov – Mar)</div>
          <div className="value" style={{ color: '#2563eb' }}>{fmtINR(totalRemaining)}</div>
          <div className="sub">Projected revenue for future months</div>
        </div>
        <div className="stat-card success">
          <div className="label">FY Total</div>
          <div className="value">{fmtINR(grandTotal)}</div>
          <div className="sub">YTD + Remaining</div>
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
          ) : visible.length === 0 ? (
            <div className="empty"><p>No projects match the current filter.</p></div>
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
                  {visible.map(proj => {
                    const rowTotal = FY_MONTHS.reduce((s, { month }) =>
                      s + (proj.months[month]?.actual ?? proj.months[month]?.projected ?? 0), 0)
                    return (
                      <tr key={proj.id}>
                        <td style={{
                          position: 'sticky', left: 0, zIndex: 2,
                          background: 'var(--bg)', borderRight: '2px solid var(--border)',
                          padding: '5px 12px', minWidth: W_NAME,
                        }}>
                          <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {proj.customer_name}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            #{proj.id} · <Link to={`/projects/${proj.id}`} className="entity-link" title="Open project — view and edit details">{proj.project_name}</Link>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center', padding: '6px 4px' }}>
                          <span className={`badge badge-${proj.stage === 'won' ? 'success' : proj.stage === 'lost' ? 'danger' : proj.stage === 'strong_prospect' ? 'blue' : 'warning'}`} style={{ fontSize: 10, whiteSpace: 'nowrap' }}>
                            {STAGE_LABEL[proj.stage] ?? proj.stage}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', padding: '6px 8px', color: '#64748b', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                          {proj.tcv ? fmt(proj.tcv) : '—'}
                        </td>
                        {FY_MONTHS.map(({ month }) => {
                          const cell = proj.months[month]
                          const isPast     = isMonthPast(month, fy)
                          const value      = cell?.actual ?? cell?.projected ?? null
                          const isActual   = cell?.actual != null || isPast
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
                      {visible.length < projects.length ? `Total (${visible.length} filtered)` : 'Total'}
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
