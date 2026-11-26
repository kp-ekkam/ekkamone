import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import { formatINR, monthLabel } from '../lib/format'

const FY = 2026

const SH = ({ label }: { label: string }) => (
  <tr>
    <td colSpan={2} style={{ fontWeight: 700, padding: '10px 12px 4px', background: '#f8fafc', color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase' as const, letterSpacing: '.5px' }}>
      {label}
    </td>
  </tr>
)

function PLRow({ label, value, bold, indent, pct, positive }: { label: string; value?: number | null; bold?: boolean; indent?: boolean; pct?: string; positive?: boolean }) {
  const color = pct != null
    ? (positive ? 'var(--success)' : 'var(--danger)')
    : (value != null && value < 0 ? 'var(--danger)' : undefined)
  return (
    <tr>
      <td style={{ paddingLeft: indent ? 24 : 12, fontWeight: bold ? 700 : undefined, fontSize: 13, padding: '5px 12px', color: 'var(--text)' }}>
        {label}
      </td>
      <td style={{ textAlign: 'right', fontWeight: bold ? 700 : undefined, fontSize: 13, padding: '5px 12px', color, fontVariantNumeric: 'tabular-nums' }}>
        {pct != null ? pct : (value != null ? formatINR(value) : '—')}
      </td>
    </tr>
  )
}

const Divider = () => <tr><td colSpan={2}><div style={{ borderTop: '1px solid var(--border)', margin: '4px 0' }} /></td></tr>
const Spacer  = () => <tr><td colSpan={2} style={{ height: 8 }} /></tr>

const TotalRow = ({ label, value, pct, positive }: { label: string; value?: number; pct?: string; positive?: boolean }) => (
  <tr style={{ background: '#f1f5f9' }}>
    <td style={{ padding: '7px 12px', fontWeight: 700, fontSize: 13, color: 'var(--text)', borderTop: '2px solid var(--border)' }}>{label}</td>
    <td style={{ textAlign: 'right', padding: '7px 12px', fontWeight: 700, fontSize: 13, borderTop: '2px solid var(--border)', color: pct != null ? (positive ? 'var(--success)' : 'var(--danger)') : (value != null && value < 0 ? 'var(--danger)' : 'var(--text)'), fontVariantNumeric: 'tabular-nums' }}>
      {pct != null ? pct : (value != null ? formatINR(value) : '—')}
    </td>
  </tr>
)

const NetRow = ({ label, value, pct, positive }: { label: string; value: number; pct: string; positive: boolean }) => (
  <tr style={{ background: positive ? '#f0fdf4' : '#fff7ed' }}>
    <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 14, color: positive ? 'var(--success)' : 'var(--danger)', borderTop: '2px solid var(--border)' }}>{label}</td>
    <td style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 700, fontSize: 14, borderTop: '2px solid var(--border)', color: positive ? 'var(--success)' : 'var(--danger)', fontVariantNumeric: 'tabular-nums' }}>
      {formatINR(value)}&nbsp;<span style={{ fontSize: 12, opacity: 0.8 }}>({pct}%)</span>
    </td>
  </tr>
)

export default function PL() {
  const fy = FY
  const [view, setView] = useState<'full'|'ytd'>('full')

  const { data, isLoading } = useQuery({
    queryKey: ['pl', fy, view],
    queryFn: () => api.get(`/pl/summary?fy_year=${fy}&view=${view}`).then(r => r.data),
  })

  const totals = view === 'full' ? data?.totals : data
  const months: any[] = view === 'full' ? data?.months || [] : []
  const totalCosts = totals ? totals.totalDirectCosts + (totals.totalIndirect ?? (totals.totalOpex + totals.totalCapex)) : 0

  return (
    <div>
      <div className="filters mb-4">
        <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>FY 2026–27</span>
        <select value={view} onChange={e => setView(e.target.value as any)}>
          <option value="full">Full FY (Actuals + Projections)</option>
          <option value="ytd">Year to Date</option>
        </select>
      </div>

      {isLoading ? <div className="empty">Loading…</div> : !totals ? <div className="empty">No data</div> : (
        <>
          {/* KPI strip */}
          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 20 }}>
            <div className="stat-card accent"><div className="label">Total Revenue</div><div className="value">{formatINR(totals.totalRevenue)}</div></div>
            <div className="stat-card danger"><div className="label">Total Costs</div><div className="value">{formatINR(totalCosts)}</div><div className="sub">Payroll + OpEx + CapEx</div></div>
            <div className="stat-card"><div className="label">Gross Margin</div><div className="value" style={{ color: totals.grossMarginPct >= 0 ? 'var(--success)' : 'var(--danger)' }}>{totals.grossMarginPct}%</div><div className="sub">{formatINR(totals.grossProfit)}</div></div>
            <div className={`stat-card ${totals.netMarginPct >= 0 ? 'success' : 'warning'}`}><div className="label">Net Margin</div><div className="value">{totals.netMarginPct}%</div><div className="sub">{formatINR(totals.netProfit)}</div></div>
          </div>

          {/* Two-column P&L statement */}
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-header" style={{ borderBottom: '2px solid var(--border)' }}>
              <h3>Profit &amp; Loss Statement — FY 2026–27</h3>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{view === 'ytd' ? 'Year to Date' : 'Full Year — Actuals + Projections'}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0 }}>
              {/* LEFT: Income */}
              <div style={{ borderRight: '2px solid var(--border)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#0f172a' }}>
                      <th colSpan={2} style={{ padding: '8px 12px', color: '#fff', fontWeight: 700, fontSize: 12, textAlign: 'left', textTransform: 'uppercase', letterSpacing: '.05em' }}>
                        Income / Revenue
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <Spacer />
                    <SH label="Revenue by Type" />
                    {Object.entries(totals.revenue || {}).map(([k, v]: any) => (
                      <PLRow key={k} label={k} value={v} indent />
                    ))}
                    {Object.keys(totals.revenue || {}).length === 0 && (
                      <PLRow label="No revenue entries" indent />
                    )}
                    <TotalRow label="Total Revenue" value={totals.totalRevenue} />

                    <Spacer />
                    <Divider />
                    <PLRow label="Less: Direct Costs (Payroll)" value={totals.totalDirectCosts} indent />
                    <Divider />
                    <TotalRow label="Gross Profit" value={totals.grossProfit} positive={totals.grossProfit >= 0} pct={totals.grossMarginPct >= 0 ? undefined : undefined} />
                    <tr style={{ background: '#f8fafc' }}>
                      <td style={{ paddingLeft: 12, fontSize: 12, color: 'var(--text-muted)', padding: '3px 12px' }}>Gross Margin</td>
                      <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 600, padding: '3px 12px', color: totals.grossMarginPct >= 0 ? 'var(--success)' : 'var(--danger)' }}>{totals.grossMarginPct}%</td>
                    </tr>

                    <Spacer />
                    <Divider />
                    <PLRow label="Less: Operating &amp; Capital Expenditure" value={totals.totalIndirect ?? (totals.totalOpex + totals.totalCapex)} indent />
                    <Divider />
                  </tbody>
                  <tfoot>
                    <NetRow
                      label={totals.netProfit >= 0 ? 'Net Profit' : 'Net Loss'}
                      value={totals.netProfit}
                      pct={totals.netMarginPct}
                      positive={totals.netProfit >= 0}
                    />
                  </tfoot>
                </table>
              </div>

              {/* RIGHT: Expenditure */}
              <div>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#7c3aed' }}>
                      <th colSpan={2} style={{ padding: '8px 12px', color: '#fff', fontWeight: 700, fontSize: 12, textAlign: 'left', textTransform: 'uppercase', letterSpacing: '.05em' }}>
                        Expenditure
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <Spacer />
                    <SH label="Direct Costs — Payroll" />
                    {Object.entries(totals.directCosts || {}).map(([k, v]: any) => (
                      <PLRow key={k} label={k} value={v} indent />
                    ))}
                    <TotalRow label="Total Direct Costs" value={totals.totalDirectCosts} />

                    <Spacer />
                    <SH label="Operating Expenses (OpEx)" />
                    {Object.entries(totals.opex || {}).map(([k, v]: any) => (
                      <PLRow key={k} label={k} value={v} indent />
                    ))}
                    {Object.keys(totals.opex || {}).length === 0 && (
                      <PLRow label="No OpEx entries" indent />
                    )}
                    <TotalRow label="Total OpEx" value={totals.totalOpex} />

                    <Spacer />
                    <SH label="Capital Expenditure (CapEx)" />
                    {Object.entries(totals.capex || {}).map(([k, v]: any) => (
                      <PLRow key={k} label={k} value={v} indent />
                    ))}
                    {Object.keys(totals.capex || {}).length === 0 && (
                      <PLRow label="No CapEx entries" indent />
                    )}
                    <TotalRow label="Total CapEx" value={totals.totalCapex} />
                  </tbody>
                  <tfoot>
                    <NetRow
                      label="Total Expenditure"
                      value={totalCosts}
                      pct={totals.totalRevenue ? ((totalCosts / totals.totalRevenue) * 100).toFixed(2) : '0'}
                      positive={false}
                    />
                  </tfoot>
                </table>
              </div>
            </div>
          </div>

          {/* Monthly projections — bottom */}
          {months.length > 0 && (
            <div className="card">
              <div className="card-header"><h3>Monthly Revenue Projections</h3></div>
              <div className="table-wrap" style={{ overflowX: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left' }}>Month</th>
                      <th style={{ textAlign: 'right' }}>Revenue</th>
                      <th style={{ textAlign: 'right' }}>Direct Costs</th>
                      <th style={{ textAlign: 'right' }}>Gross Profit</th>
                      <th style={{ textAlign: 'right' }}>GM%</th>
                      <th style={{ textAlign: 'right' }}>OpEx + CapEx</th>
                      <th style={{ textAlign: 'right' }}>Net Profit</th>
                      <th style={{ textAlign: 'right' }}>NM%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {months.map((m: any) => {
                      const indirectM = m.totalIndirect ?? (m.totalOpex + m.totalCapex)
                      return (
                        <tr key={`${m.year}-${m.month}`}>
                          <td style={{ fontWeight: 600 }}>{monthLabel(m.month)} {m.year}</td>
                          <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatINR(m.totalRevenue)}</td>
                          <td style={{ textAlign: 'right', color: '#7c3aed', fontVariantNumeric: 'tabular-nums' }}>{formatINR(m.totalDirectCosts)}</td>
                          <td style={{ textAlign: 'right', color: m.grossProfit >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatINR(m.grossProfit)}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)', fontSize: 12 }}>{m.grossMarginPct}%</td>
                          <td style={{ textAlign: 'right', color: '#d97706', fontVariantNumeric: 'tabular-nums' }}>{formatINR(indirectM)}</td>
                          <td style={{ textAlign: 'right', color: m.netProfit >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatINR(m.netProfit)}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)', fontSize: 12 }}>{m.netMarginPct}%</td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#1e293b', color: '#fff' }}>
                      <td style={{ padding: '8px 12px', fontWeight: 700 }}>Total</td>
                      <td style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700 }}>{formatINR(totals.totalRevenue)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700 }}>{formatINR(totals.totalDirectCosts)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700, color: totals.grossProfit >= 0 ? '#86efac' : '#fca5a5' }}>{formatINR(totals.grossProfit)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 12px', fontSize: 12 }}>{totals.grossMarginPct}%</td>
                      <td style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700 }}>{formatINR(totals.totalIndirect ?? (totals.totalOpex + totals.totalCapex))}</td>
                      <td style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700, color: totals.netProfit >= 0 ? '#86efac' : '#fca5a5' }}>{formatINR(totals.netProfit)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 12px', fontSize: 12 }}>{totals.netMarginPct}%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
