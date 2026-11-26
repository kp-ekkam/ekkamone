import { useState, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { FY_MONTHS, fyYearForMonth, isMonthPast } from '../components/MonthGrid'

const FY = 2026

interface Employee {
  id: number; name: string; designation: string | null; role_type: string
  annual_ctc: number | null; status: string
  salaries: Record<number, number>
  salaryComputed: Record<number, boolean>
}
interface LineItem {
  id: number; name: string; section: string; vendor_name: string | null
  months: Record<number, { actual: number | null; budget: number | null }>
}
interface ExpenseGrid { employees: Employee[]; opex: LineItem[]; capex: LineItem[] }

type ViewMode = 'actual' | 'budget'

function fmt(v: number | null | undefined) {
  if (!v) return ''
  return Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

function EditCell({ value, isSaving, computed, onSave }: {
  value: number | null; isSaving: boolean; computed?: boolean; onSave: (v: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const ref = useRef<HTMLInputElement>(null)

  function startEdit() { setDraft(value != null ? String(value) : ''); setEditing(true); setTimeout(() => ref.current?.select(), 0) }
  function commit() { setEditing(false); onSave(draft) }

  if (editing) return (
    <input ref={ref} className="grid-cell-input" value={draft} type="number" min="0"
      onChange={e => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false) }} />
  )
  return (
    <div className="grid-cell" onClick={startEdit} title={computed ? 'Auto-filled from CTC — click to override' : undefined}
      style={{ color: value == null ? '#cbd5e1' : computed ? '#b45309' : '#1e293b',
               fontStyle: computed ? 'italic' : undefined, opacity: isSaving ? 0.5 : 1 }}>
      {isSaving ? '…' : value != null ? fmt(value) : <span className="grid-cell-empty">+</span>}
    </div>
  )
}

function SectionHeader({ label, colCount, wName }: { label: string; colCount: number; wName: number }) {
  return (
    <tr style={{ background: '#e2e8f0' }}>
      <td style={{ position: 'sticky', left: 0, zIndex: 2, background: '#e2e8f0', padding: '6px 12px', fontWeight: 700, fontSize: 13, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: wName }}>
        {label}
      </td>
      <td colSpan={colCount - 1} style={{ background: '#e2e8f0' }} />
    </tr>
  )
}

function SubtotalRow({ label, totals, months, wName }: { label: string; totals: Record<number, number>; months: typeof FY_MONTHS; wName: number }) {
  const grand = months.reduce((s, { month }) => s + (totals[month] || 0), 0)
  return (
    <tr style={{ background: '#f1f5f9', borderTop: '2px solid #e2e8f0' }}>
      <td style={{ position: 'sticky', left: 0, zIndex: 2, background: '#f1f5f9', padding: '7px 12px', fontWeight: 700, fontSize: 13, color: '#475569', minWidth: wName }}>{label}</td>
      <td style={{ background: '#f1f5f9' }} />
      {months.map(({ month }) => (
        <td key={month} style={{ textAlign: 'right', padding: '7px 8px', fontWeight: 700, fontSize: 13, color: totals[month] ? '#1e293b' : '#94a3b8' }}>
          {totals[month] ? fmt(totals[month]) : '—'}
        </td>
      ))}
      <td style={{ textAlign: 'right', padding: '7px 10px', fontWeight: 700, background: '#e2e8f0', color: '#1e293b' }}>
        {grand ? fmt(grand) : '—'}
      </td>
    </tr>
  )
}

export default function Expenses({ section }: { section?: 'payroll' | 'opex' | 'capex' }) {
  const qc = useQueryClient()
  const fy = FY
  const [view, setView] = useState<ViewMode>('actual')
  const [saving, setSaving] = useState<string | null>(null)
  const [showAddItem, setShowAddItem] = useState(false)
  const [newItem, setNewItem] = useState({ name: '', section: section === 'capex' ? 'capex' : 'opex', vendor_name: '' })

  const { data, isLoading } = useQuery<ExpenseGrid>({
    queryKey: ['expenses-grid', fy],
    queryFn: () => api.get(`/expenses/grid?fy_year=${fy}`).then(r => r.data),
  })

  const employees = data?.employees || []
  const opex      = data?.opex      || []
  const capex     = data?.capex     || []

  const showPayroll = !section || section === 'payroll'
  const showOpex    = !section || section === 'opex'
  const showCapex   = !section || section === 'capex'

  const currentMonth = new Date().getMonth() + 1
  const currentYear  = new Date().getFullYear()
  function isCurrentMonth(month: number) {
    return fyYearForMonth(month, fy) === currentYear && month === currentMonth
  }

  async function saveSalary(emp: Employee, month: number, raw: string) {
    const value = raw.trim() === '' ? 0 : parseFloat(raw)
    if (isNaN(value)) return
    const key = `sal-${emp.id}-${month}`
    setSaving(key)
    try {
      await api.put('/expenses/salary', { employee_id: emp.id, month, fy_year: fyYearForMonth(month, fy), amount: value })
      qc.invalidateQueries({ queryKey: ['expenses-grid', fy] })
    } finally { setSaving(null) }
  }

  async function saveEntry(item: LineItem, month: number, raw: string) {
    const value = raw.trim() === '' ? null : parseFloat(raw)
    if (raw.trim() !== '' && isNaN(value as number)) return
    const key = `li-${item.id}-${month}`
    setSaving(key)
    const isPast = isMonthPast(month, fy)
    try {
      await api.put('/expenses/entry', {
        line_item_id: item.id, month, fy_year: fyYearForMonth(month, fy),
        actual_amount:   (view === 'actual' || isPast) ? value : (item.months[month]?.actual ?? null),
        budgeted_amount: (view === 'budget' && !isPast) ? value : (item.months[month]?.budget ?? null),
      })
      qc.invalidateQueries({ queryKey: ['expenses-grid', fy] })
    } finally { setSaving(null) }
  }

  async function addLineItem() {
    if (!newItem.name.trim()) return
    await api.post('/expenses/line-items', newItem)
    qc.invalidateQueries({ queryKey: ['expenses-grid', fy] })
    setNewItem({ name: '', section: 'opex', vendor_name: '' })
    setShowAddItem(false)
  }

  // Column totals
  const salaryTotals: Record<number, number> = {}
  const opexTotals:   Record<number, number> = {}
  const capexTotals:  Record<number, number> = {}
  for (const { month } of FY_MONTHS) {
    salaryTotals[month] = employees.reduce((s, e) => s + (e.salaries[month] || 0), 0)
    opexTotals[month]   = opex.reduce((s, li) => s + ((view === 'actual' ? li.months[month]?.actual : li.months[month]?.budget) || 0), 0)
    capexTotals[month]  = capex.reduce((s, li) => s + ((view === 'actual' ? li.months[month]?.actual : li.months[month]?.budget) || 0), 0)
  }
  const grandTotals: Record<number, number> = {}
  for (const { month } of FY_MONTHS) {
    grandTotals[month] = (showPayroll ? salaryTotals[month] || 0 : 0)
      + (showOpex ? opexTotals[month] || 0 : 0)
      + (showCapex ? capexTotals[month] || 0 : 0)
  }

  const totalSalary = FY_MONTHS.reduce((s, { month }) => s + (salaryTotals[month] || 0), 0)
  const totalOPEX   = FY_MONTHS.reduce((s, { month }) => s + (opexTotals[month] || 0), 0)
  const totalCAPEX  = FY_MONTHS.reduce((s, { month }) => s + (capexTotals[month] || 0), 0)
  const totalGrand  = totalSalary + totalOPEX + totalCAPEX

  const sectionLabel = section === 'payroll' ? 'Payroll'
    : section === 'opex' ? 'Other OpEx'
    : section === 'capex' ? 'CapEx'
    : undefined

  const fmtINR = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 })
  const COL_COUNT = 2 + FY_MONTHS.length + 1  // name + ctc + months + total
  const W_NAME = 200

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        {section !== 'payroll' ? (
          <div className="tab-bar">
            <button className={`tab-btn${view === 'actual' ? ' active' : ''}`} onClick={() => setView('actual')}>Actuals</button>
            <button className={`tab-btn${view === 'budget' ? ' active' : ''}`} onClick={() => setView('budget')}>Budget / Projected</button>
          </div>
        ) : (
          <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>Actual monthly payroll</span>
        )}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>FY 2026–27</span>
          {section !== 'payroll' && (
            <button className="btn btn-secondary" onClick={() => setShowAddItem(true)}>+ Add Line Item</button>
          )}
        </div>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 20 }}>
        <div className="stat-card danger"><div className="label">Total Payroll</div><div className="value">{fmtINR(totalSalary)}</div></div>
        <div className="stat-card"><div className="label">OPEX</div><div className="value" style={{ color: '#7c3aed' }}>{fmtINR(totalOPEX)}</div></div>
        <div className="stat-card"><div className="label">CAPEX</div><div className="value" style={{ color: '#d97706' }}>{fmtINR(totalCAPEX)}</div></div>
        <div className="stat-card accent"><div className="label">Total Spend</div><div className="value">{fmtINR(totalGrand)}</div></div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>{sectionLabel ? `${sectionLabel} — ` : ''}{section !== 'payroll' ? (view === 'actual' ? 'Actuals' : 'Budget') : 'Actuals'} — FY 2026–27</h3>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>✏ Click any cell to edit</span>
        </div>
        <div style={{ padding: 0 }}>
          {isLoading ? <div className="empty">Loading…</div> : (
            <div className="table-wrap" style={{ overflowX: 'auto' }}>
              <table className="month-grid">
                <thead>
                  <tr>
                    <th style={{ position: 'sticky', left: 0, zIndex: 3, background: '#f8fafc', minWidth: W_NAME, textAlign: 'left' }}>
                      Name
                    </th>
                    <th style={{ minWidth: 82, textAlign: 'right' }}>Annual CTC</th>
                    {FY_MONTHS.map(({ month, label }) => (
                      <th key={month} style={{ minWidth: 68, textAlign: 'right', background: isCurrentMonth(month) ? '#eff6ff' : undefined }}>{label}</th>
                    ))}
                    <th style={{ minWidth: 85, textAlign: 'right', background: '#f8fafc' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {/* SALARY SECTION */}
                  {showPayroll && <>
                    <SectionHeader label="Payroll" colCount={COL_COUNT} wName={W_NAME} />
                    {employees.length === 0 ? (
                      <tr><td colSpan={COL_COUNT} style={{ padding: '10px 12px', color: '#94a3b8', fontSize: 13 }}>
                        No employees yet. <a href="/employees">Add employees →</a>
                      </td></tr>
                    ) : employees.map(emp => {
                      const rowTotal = FY_MONTHS.reduce((s, { month }) => s + (emp.salaries[month] || 0), 0)
                      return (
                        <tr key={emp.id}>
                          <td style={{
                            position: 'sticky', left: 0, zIndex: 2,
                            background: '#fefce8', borderRight: '2px solid var(--border)',
                            padding: '5px 12px', minWidth: W_NAME,
                          }}>
                            <div style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--text)' }}>{emp.name}</div>
                            {(emp.designation || emp.role_type) && (
                              <div style={{ fontSize: 11, color: '#64748b' }}>
                                {emp.designation || ''}{emp.designation && emp.role_type ? ' · ' : ''}{emp.role_type}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', padding: '6px 8px', fontSize: 12, color: '#64748b', background: '#fefce8', fontVariantNumeric: 'tabular-nums' }}>
                            {emp.annual_ctc ? fmt(emp.annual_ctc) : '—'}
                          </td>
                          {FY_MONTHS.map(({ month }) => {
                            const key = `sal-${emp.id}-${month}`
                            const isComputed = emp.salaryComputed?.[month]
                            return (
                              <td key={month} style={{ padding: 0, background: isCurrentMonth(month) ? '#fef9c3' : undefined }}>
                                <EditCell value={emp.salaries[month] ?? null} isSaving={saving === key}
                                  computed={isComputed} onSave={v => saveSalary(emp, month, v)} />
                              </td>
                            )
                          })}
                          <td style={{ textAlign: 'right', fontWeight: 700, padding: '6px 10px', background: '#fef9c3', color: rowTotal > 0 ? '#1e293b' : '#cbd5e1' }}>
                            {rowTotal > 0 ? fmt(rowTotal) : '—'}
                          </td>
                        </tr>
                      )
                    })}
                    <SubtotalRow label="Payroll Total" totals={salaryTotals} months={FY_MONTHS} wName={W_NAME} />
                  </>}

                  {/* OPEX SECTION */}
                  {showOpex && <>
                    <SectionHeader label="Other OpEx" colCount={COL_COUNT} wName={W_NAME} />
                    {opex.length === 0 ? (
                      <tr><td colSpan={COL_COUNT} style={{ padding: '10px 12px', color: '#94a3b8', fontSize: 13 }}>No OpEx items. Use "+ Add Line Item" to add.</td></tr>
                    ) : opex.map(item => {
                      const rowTotal = FY_MONTHS.reduce((s, { month }) => s + ((view === 'actual' ? item.months[month]?.actual : item.months[month]?.budget) || 0), 0)
                      return (
                        <tr key={item.id}>
                          <td style={{
                            position: 'sticky', left: 0, zIndex: 2,
                            background: 'var(--bg)', borderRight: '2px solid var(--border)',
                            padding: '5px 12px', minWidth: W_NAME,
                          }}>
                            <div style={{ fontWeight: 500, fontSize: 12.5, color: 'var(--text)' }}>{item.name}</div>
                            {item.vendor_name && <div style={{ fontSize: 11, color: '#94a3b8' }}>{item.vendor_name}</div>}
                          </td>
                          <td style={{ background: 'var(--bg)' }} />
                          {FY_MONTHS.map(({ month }) => {
                            const cell = item.months[month]
                            const value = view === 'actual' ? cell?.actual ?? null : cell?.budget ?? null
                            const key = `li-${item.id}-${month}`
                            return (
                              <td key={month} style={{ padding: 0, background: isCurrentMonth(month) ? '#eff6ff' : undefined }}>
                                <EditCell value={value} isSaving={saving === key} onSave={v => saveEntry(item, month, v)} />
                              </td>
                            )
                          })}
                          <td style={{ textAlign: 'right', fontWeight: 700, padding: '6px 10px', background: '#f8fafc', color: rowTotal > 0 ? '#1e293b' : '#cbd5e1' }}>
                            {rowTotal > 0 ? fmt(rowTotal) : '—'}
                          </td>
                        </tr>
                      )
                    })}
                    <SubtotalRow label="OpEx Total" totals={opexTotals} months={FY_MONTHS} wName={W_NAME} />
                  </>}

                  {/* CAPEX SECTION */}
                  {showCapex && <>
                    <SectionHeader label="CapEx" colCount={COL_COUNT} wName={W_NAME} />
                    {capex.length === 0 ? (
                      <tr><td colSpan={COL_COUNT} style={{ padding: '10px 12px', color: '#94a3b8', fontSize: 13 }}>No CapEx items. Use "+ Add Line Item" (section = capex) to add.</td></tr>
                    ) : capex.map(item => {
                      const rowTotal = FY_MONTHS.reduce((s, { month }) => s + ((view === 'actual' ? item.months[month]?.actual : item.months[month]?.budget) || 0), 0)
                      return (
                        <tr key={item.id} style={{ background: '#fff7ed' }}>
                          <td style={{
                            position: 'sticky', left: 0, zIndex: 2,
                            background: '#fff7ed', borderRight: '2px solid var(--border)',
                            padding: '5px 12px', minWidth: W_NAME,
                          }}>
                            <div style={{ fontWeight: 500, fontSize: 12.5, color: 'var(--text)' }}>{item.name}</div>
                            {item.vendor_name && <div style={{ fontSize: 11, color: '#94a3b8' }}>{item.vendor_name}</div>}
                          </td>
                          <td style={{ background: '#fff7ed' }} />
                          {FY_MONTHS.map(({ month }) => {
                            const cell = item.months[month]
                            const value = view === 'actual' ? cell?.actual ?? null : cell?.budget ?? null
                            const key = `li-${item.id}-${month}`
                            return (
                              <td key={month} style={{ padding: 0, background: isCurrentMonth(month) ? '#fff3e0' : undefined }}>
                                <EditCell value={value} isSaving={saving === key} onSave={v => saveEntry(item, month, v)} />
                              </td>
                            )
                          })}
                          <td style={{ textAlign: 'right', fontWeight: 700, padding: '6px 10px', background: '#fff3e0', color: rowTotal > 0 ? '#92400e' : '#cbd5e1' }}>
                            {rowTotal > 0 ? fmt(rowTotal) : '—'}
                          </td>
                        </tr>
                      )
                    })}
                    <SubtotalRow label="CapEx Total" totals={capexTotals} months={FY_MONTHS} wName={W_NAME} />
                  </>}
                </tbody>
                <tfoot>
                  <tr style={{ background: '#1e293b', color: '#fff' }}>
                    <td colSpan={2} style={{ position: 'sticky', left: 0, zIndex: 2, background: '#1e293b', fontWeight: 700, color: '#fff', padding: '10px 12px', fontSize: 14 }}>
                      {sectionLabel ? `${sectionLabel} Total` : 'Total Spend'}
                    </td>
                    {FY_MONTHS.map(({ month }) => (
                      <td key={month} style={{ textAlign: 'right', fontWeight: 700, padding: '10px 8px', fontSize: 13, background: isCurrentMonth(month) ? '#1e40af' : undefined }}>
                        {grandTotals[month] > 0 ? fmt(grandTotals[month]) : '—'}
                      </td>
                    ))}
                    <td style={{ textAlign: 'right', fontWeight: 700, padding: '10px 10px', background: '#0f172a', fontSize: 14 }}>
                      {fmt(totalGrand)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Add line item modal */}
      {showAddItem && (
        <div className="modal-overlay" onClick={() => setShowAddItem(false)}>
          <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add Expense Line Item</h3>
              <button className="modal-close" onClick={() => setShowAddItem(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Name *</label>
                <input value={newItem.name} onChange={e => setNewItem({...newItem, name: e.target.value})} placeholder="Office Rent" />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Section</label>
                  <select value={newItem.section} onChange={e => setNewItem({...newItem, section: e.target.value})}>
                    <option value="opex">OPEX</option>
                    <option value="capex">CAPEX</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Vendor</label>
                  <input value={newItem.vendor_name} onChange={e => setNewItem({...newItem, vendor_name: e.target.value})} placeholder="Optional" />
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowAddItem(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={addLineItem}>Add</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
