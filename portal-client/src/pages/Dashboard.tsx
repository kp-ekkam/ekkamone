import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import { formatINR, currentFY } from '../lib/format'
import { TrendingUp, Receipt, TrendingDown, Users, Building2, Target } from 'lucide-react'

const FY_MONTHS = [
  { month: 4, label: 'Apr' }, { month: 5, label: 'May' }, { month: 6, label: 'Jun' },
  { month: 7, label: 'Jul' }, { month: 8, label: 'Aug' }, { month: 9, label: 'Sep' },
  { month: 10, label: 'Oct' }, { month: 11, label: 'Nov' }, { month: 12, label: 'Dec' },
  { month: 1, label: 'Jan' }, { month: 2, label: 'Feb' }, { month: 3, label: 'Mar' },
]

export default function Dashboard() {
  const [fy, setFy] = useState(currentFY())
  const fyOptions = [2023, 2024, 2025, 2026]

  const { data: kpis, isLoading } = useQuery({
    queryKey: ['kpis', fy],
    queryFn: () => api.get(`/reports/kpis?fy_year=${fy}`).then(r => r.data),
  })

  const s = kpis?.summary

  // Monthly revenue bar chart data
  const monthlyMap: Record<number, { actuals: number; projected: number }> = {}
  for (const row of kpis?.monthlyRevenue ?? []) {
    monthlyMap[row.month] = { actuals: parseFloat(row.actuals), projected: parseFloat(row.projected) }
  }
  const maxMonthly = Math.max(
    ...FY_MONTHS.map(({ month }) => (monthlyMap[month]?.actuals ?? 0) + (monthlyMap[month]?.projected ?? 0)),
    1
  )

  return (
    <div>
      {/* FY Selector */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
        <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 500 }}>Financial Year:</span>
        <div style={{ display: 'flex', gap: 4 }}>
          {fyOptions.map(y => (
            <button
              key={y}
              onClick={() => setFy(y)}
              style={{
                padding: '4px 14px', fontSize: 13, borderRadius: 6, cursor: 'pointer', fontWeight: 600,
                border: y === fy ? '2px solid #2563eb' : '1.5px solid #e2e8f0',
                background: y === fy ? '#eff6ff' : '#fff',
                color: y === fy ? '#2563eb' : '#64748b',
              }}
            >
              FY {y}–{(y + 1).toString().slice(2)}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 20 }}>
        <div className="stat-card accent">
          <div className="label"><TrendingUp size={12} style={{ marginRight: 4 }} />Total Revenue</div>
          <div className="value">{isLoading ? '…' : formatINR(s?.totalRevenue ?? 0)}</div>
          <div className="sub">Actuals + Projected · FY {fy}–{(fy+1).toString().slice(2)}</div>
        </div>
        <div className="stat-card">
          <div className="label"><TrendingUp size={12} style={{ marginRight: 4 }} />Actuals YTD</div>
          <div className="value" style={{ color: '#059669' }}>{isLoading ? '…' : formatINR(s?.actualsYTD ?? 0)}</div>
          <div className="sub">Confirmed revenue</div>
        </div>
        <div className={`stat-card ${!s || s.netProfit >= 0 ? 'success' : 'warning'}`}>
          <div className="label"><TrendingDown size={12} style={{ marginRight: 4 }} />Net P&L</div>
          <div className="value">{isLoading ? '…' : formatINR(s?.netProfit ?? 0)}</div>
          <div className="sub">{s?.netMarginPct ?? 0}% net margin</div>
        </div>
        <div className="stat-card">
          <div className="label"><Receipt size={12} style={{ marginRight: 4 }} />Total Expenses</div>
          <div className="value">{isLoading ? '…' : formatINR(s?.totalExpenses ?? 0)}</div>
          <div className="sub">Salary + OPEX + CAPEX</div>
        </div>
        <div className="stat-card">
          <div className="label"><Building2 size={12} style={{ marginRight: 4 }} />Customers / Prospects</div>
          <div className="value" style={{ fontSize: 28 }}>{isLoading ? '…' : `${s?.customerCount ?? 0} / ${s?.prospectCount ?? 0}`}</div>
          <div className="sub">Active engagements</div>
        </div>
        <div className="stat-card">
          <div className="label"><Users size={12} style={{ marginRight: 4 }} />Active Employees</div>
          <div className="value" style={{ fontSize: 28 }}>{isLoading ? '…' : s?.activeEmployees ?? 0}</div>
          <div className="sub">Headcount</div>
        </div>
      </div>

      <div className="grid-2" style={{ gap: 20, marginBottom: 20 }}>
        {/* Monthly Revenue Bar Chart */}
        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <div className="card-header"><h3>Monthly Revenue — FY {fy}–{(fy+1).toString().slice(2)}</h3></div>
          <div className="card-body" style={{ paddingBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 140, padding: '0 4px' }}>
              {FY_MONTHS.map(({ month, label }) => {
                const d = monthlyMap[month]
                const actual = d?.actuals ?? 0
                const proj   = d?.projected ?? 0
                const total  = actual + proj
                const pct    = (total / maxMonthly) * 100
                const actualPct = total > 0 ? (actual / total) * 100 : 0
                return (
                  <div key={month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <div style={{ fontSize: 10, color: '#64748b', fontWeight: 600 }}>
                      {total > 0 ? (total >= 100000 ? `${(total/100000).toFixed(1)}L` : `${(total/1000).toFixed(0)}K`) : ''}
                    </div>
                    <div style={{ width: '100%', height: 100, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', borderRadius: 4, overflow: 'hidden', background: '#f1f5f9' }}>
                      {total > 0 && (
                        <div style={{ height: `${pct}%`, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
                          {proj > 0 && <div style={{ height: `${100 - actualPct}%`, background: '#93c5fd', minHeight: proj > 0 ? 2 : 0 }} />}
                          {actual > 0 && <div style={{ height: `${actualPct}%`, background: '#2563eb', minHeight: actual > 0 ? 2 : 0 }} />}
                        </div>
                      )}
                    </div>
                    <div style={{ fontSize: 10, color: '#64748b' }}>{label}</div>
                  </div>
                )
              })}
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 8, justifyContent: 'flex-end' }}>
              <span style={{ fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: '#2563eb', display: 'inline-block' }} />Actuals
              </span>
              <span style={{ fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: '#93c5fd', display: 'inline-block' }} />Projected
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ gap: 20, marginBottom: 20 }}>
        {/* Revenue by Customer */}
        <div className="card">
          <div className="card-header"><h3>Revenue by Customer</h3></div>
          <div className="card-body" style={{ padding: 0 }}>
            {!kpis?.revenueByCustomer?.length ? (
              <div className="empty">No data for FY {fy}</div>
            ) : (
              <table>
                <tbody>
                  {kpis.revenueByCustomer.map((r: any) => {
                    const val = parseFloat(r.total)
                    const pct = s?.totalRevenue > 0 ? ((val / s.totalRevenue) * 100).toFixed(0) : 0
                    return (
                      <tr key={r.customer}>
                        <td style={{ fontWeight: 500 }}>{r.customer}</td>
                        <td style={{ width: 80 }}>
                          <div style={{ background: '#f1f5f9', borderRadius: 4, height: 6, overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: '#2563eb', borderRadius: 4 }} />
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600, fontFamily: 'monospace', fontSize: 13 }}>{formatINR(val)}</td>
                        <td style={{ textAlign: 'right', color: '#94a3b8', fontSize: 12 }}>{pct}%</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Revenue by Type */}
        <div className="card">
          <div className="card-header"><h3>Revenue by Type</h3></div>
          <div className="card-body" style={{ padding: 0 }}>
            {!kpis?.revenueByType?.length ? (
              <div className="empty">No data for FY {fy}</div>
            ) : (
              <table>
                <tbody>
                  {kpis.revenueByType.map((r: any) => {
                    const val = parseFloat(r.total)
                    const pct = s?.totalRevenue > 0 ? ((val / s.totalRevenue) * 100).toFixed(0) : 0
                    return (
                      <tr key={r.revenue_type}>
                        <td style={{ fontWeight: 500 }}>{r.revenue_type ?? 'Unclassified'}</td>
                        <td style={{ width: 80 }}>
                          <div style={{ background: '#f1f5f9', borderRadius: 4, height: 6, overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: '#7c3aed', borderRadius: 4 }} />
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600, fontFamily: 'monospace', fontSize: 13 }}>{formatINR(val)}</td>
                        <td style={{ textAlign: 'right', color: '#94a3b8', fontSize: 12 }}>{pct}%</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Expense Breakdown */}
        <div className="card">
          <div className="card-header"><h3>Expense Breakdown</h3></div>
          <div className="card-body" style={{ padding: 0 }}>
            {!s ? (
              <div className="empty">No data for FY {fy}</div>
            ) : (
              <table>
                <tbody>
                  <tr style={{ background: '#fefce8' }}>
                    <td style={{ fontWeight: 600 }}>💼 Total Payroll</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace', fontSize: 13 }}>{formatINR(s.totalSalary)}</td>
                    <td style={{ textAlign: 'right', color: '#94a3b8', fontSize: 12 }}>
                      {s.totalExpenses > 0 ? ((s.totalSalary / s.totalExpenses) * 100).toFixed(0) : 0}%
                    </td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 600 }}>📋 OPEX</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace', fontSize: 13 }}>{formatINR(s.opexTotal)}</td>
                    <td style={{ textAlign: 'right', color: '#94a3b8', fontSize: 12 }}>
                      {s.totalExpenses > 0 ? ((s.opexTotal / s.totalExpenses) * 100).toFixed(0) : 0}%
                    </td>
                  </tr>
                  <tr style={{ background: '#fff7ed' }}>
                    <td style={{ fontWeight: 600 }}>🖥 CAPEX</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace', fontSize: 13 }}>{formatINR(s.capexTotal)}</td>
                    <td style={{ textAlign: 'right', color: '#94a3b8', fontSize: 12 }}>
                      {s.totalExpenses > 0 ? ((s.capexTotal / s.totalExpenses) * 100).toFixed(0) : 0}%
                    </td>
                  </tr>
                  <tr style={{ background: '#f8fafc', borderTop: '2px solid #e2e8f0' }}>
                    <td style={{ fontWeight: 700 }}>Total</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace', fontSize: 13 }}>{formatINR(s.totalExpenses)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Pipeline */}
        <div className="card">
          <div className="card-header"><h3>Pipeline Summary</h3></div>
          <div className="card-body">
            <div style={{ display: 'flex', gap: 16, marginBottom: 20 }}>
              <div style={{ flex: 1, textAlign: 'center', padding: '16px 8px', background: '#eff6ff', borderRadius: 8 }}>
                <div style={{ fontSize: 32, fontWeight: 700, color: '#2563eb' }}>{s?.customerCount ?? '—'}</div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Active Customers</div>
              </div>
              <div style={{ flex: 1, textAlign: 'center', padding: '16px 8px', background: '#fef9c3', borderRadius: 8 }}>
                <div style={{ fontSize: 32, fontWeight: 700, color: '#ca8a04' }}>{s?.prospectCount ?? '—'}</div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Prospects</div>
              </div>
              <div style={{ flex: 1, textAlign: 'center', padding: '16px 8px', background: '#f0fdf4', borderRadius: 8 }}>
                <div style={{ fontSize: 32, fontWeight: 700, color: '#16a34a' }}>{s?.activeEmployees ?? '—'}</div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Headcount</div>
              </div>
            </div>
            <div style={{ padding: '12px 0', borderTop: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 13, color: '#64748b' }}>Revenue per Employee</span>
                <span style={{ fontSize: 13, fontWeight: 700 }}>
                  {s?.activeEmployees > 0 ? formatINR(Math.round(s.totalRevenue / s.activeEmployees)) : '—'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 13, color: '#64748b' }}>Salary as % of Revenue</span>
                <span style={{ fontSize: 13, fontWeight: 700 }}>
                  {s?.totalRevenue > 0 ? ((s.totalSalary / s.totalRevenue) * 100).toFixed(1) + '%' : '—'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
