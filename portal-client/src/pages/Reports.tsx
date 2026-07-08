import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend,
  PieChart, Pie, Cell, ResponsiveContainer, CartesianGrid,
  LineChart, Line, Area, AreaChart,
} from 'recharts'
import api from '../lib/api'
import { formatINR, currentFY } from '../lib/format'

const FY_MONTHS = [
  { month: 4, label: 'Apr' }, { month: 5, label: 'May' }, { month: 6, label: 'Jun' },
  { month: 7, label: 'Jul' }, { month: 8, label: 'Aug' }, { month: 9, label: 'Sep' },
  { month: 10, label: 'Oct' }, { month: 11, label: 'Nov' }, { month: 12, label: 'Dec' },
  { month: 1, label: 'Jan' }, { month: 2, label: 'Feb' }, { month: 3, label: 'Mar' },
]

const PALETTE = ['#2563eb','#7c3aed','#059669','#d97706','#dc2626','#0891b2','#db2777','#65a30d']

function fmt(v: number) {
  if (v >= 10000000) return '₹' + (v/10000000).toFixed(1) + 'Cr'
  if (v >= 100000)   return '₹' + (v/100000).toFixed(1) + 'L'
  if (v >= 1000)     return '₹' + (v/1000).toFixed(0) + 'K'
  return '₹' + v.toLocaleString('en-IN')
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 14px', boxShadow: '0 4px 12px rgba(0,0,0,.08)', fontSize: 12 }}>
      <div style={{ fontWeight: 700, marginBottom: 6, color: '#111827' }}>{label}</div>
      {payload.map((p: any) => (
        <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: p.color, display: 'inline-block' }}/>
          <span style={{ color: '#6b7280' }}>{p.name}:</span>
          <span style={{ fontWeight: 600, color: '#111827' }}>{formatINR(p.value)}</span>
        </div>
      ))}
    </div>
  )
}

export default function Reports() {
  const [fy, setFy] = useState(currentFY())
  const fyOptions = [2023, 2024, 2025, 2026]

  const { data: kpis, isLoading } = useQuery({
    queryKey: ['kpis', fy],
    queryFn: () => api.get(`/reports/kpis?fy_year=${fy}`).then(r => r.data),
  })

  const s = kpis?.summary

  // Monthly revenue — map to FY month order
  const monthlyData = FY_MONTHS.map(({ month, label }) => {
    const row = (kpis?.monthlyRevenue ?? []).find((r: any) => parseInt(r.month) === month)
    return {
      name: label,
      Actuals:   row ? parseFloat(row.actuals)   : 0,
      Projected: row ? parseFloat(row.projected) : 0,
    }
  })

  // Revenue by customer
  const customerData = (kpis?.revenueByCustomer ?? []).map((r: any) => ({
    name:  r.customer,
    value: parseFloat(r.total),
  }))

  // Revenue by type (pie)
  const typeData = (kpis?.revenueByType ?? []).map((r: any) => ({
    name:  r.revenue_type || 'Other',
    value: parseFloat(r.total),
  }))

  // Expense breakdown
  const expenseData = [
    { name: 'Payroll',  value: s?.totalSalary  ?? 0 },
    { name: 'OPEX',     value: s?.opexTotal    ?? 0 },
    { name: 'CAPEX',    value: s?.capexTotal   ?? 0 },
  ].filter(d => d.value > 0)

  return (
    <div>
      {/* FY Selector */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
        <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 500 }}>Financial Year:</span>
        <div style={{ display: 'flex', gap: 4 }}>
          {fyOptions.map(y => (
            <button key={y} onClick={() => setFy(y)} className={`btn btn-sm ${y === fy ? 'btn-primary' : 'btn-secondary'}`}>
              FY {y}–{(y+1).toString().slice(2)}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="empty">Loading report data…</div>
      ) : !s ? (
        <div className="empty">No data available for FY {fy}–{(fy+1).toString().slice(2)}</div>
      ) : (
        <>
          {/* KPI Row */}
          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
            <div className="stat-card accent">
              <div className="label">Total Revenue</div>
              <div className="value">{formatINR(s.totalRevenue)}</div>
              <div className="sub">Actuals + Projected</div>
            </div>
            <div className="stat-card">
              <div className="label">Actuals YTD</div>
              <div className="value" style={{ color: 'var(--success)' }}>{formatINR(s.actualsYTD)}</div>
              <div className="sub">Confirmed revenue</div>
            </div>
            <div className="stat-card">
              <div className="label">Total Expenses</div>
              <div className="value">{formatINR(s.totalExpenses)}</div>
              <div className="sub">Payroll + OPEX + CAPEX</div>
            </div>
            <div className={`stat-card ${s.netProfit >= 0 ? 'success' : 'warning'}`}>
              <div className="label">Net Profit</div>
              <div className="value">{formatINR(s.netProfit)}</div>
              <div className="sub">{s.netMarginPct}% net margin</div>
            </div>
          </div>

          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 24 }}>
            <div className="stat-card">
              <div className="label">Gross Margin</div>
              <div className="value" style={{ fontSize: 22 }}>
                {s.totalRevenue > 0
                  ? ((( s.totalRevenue - s.totalSalary) / s.totalRevenue) * 100).toFixed(1) + '%'
                  : '—'}
              </div>
              <div className="sub">After payroll costs</div>
            </div>
            <div className="stat-card">
              <div className="label">Total Payroll</div>
              <div className="value" style={{ fontSize: 22 }}>{formatINR(s.totalSalary)}</div>
              <div className="sub">{s.totalRevenue > 0 ? ((s.totalSalary/s.totalRevenue)*100).toFixed(0) : 0}% of revenue</div>
            </div>
            <div className="stat-card">
              <div className="label">Rev / Employee</div>
              <div className="value" style={{ fontSize: 22 }}>
                {s.activeEmployees > 0 ? formatINR(Math.round(s.totalRevenue / s.activeEmployees)) : '—'}
              </div>
              <div className="sub">{s.activeEmployees} active employees</div>
            </div>
            <div className="stat-card">
              <div className="label">Pipeline</div>
              <div className="value" style={{ fontSize: 22 }}>{s.customerCount} / {s.prospectCount}</div>
              <div className="sub">Customers / Prospects</div>
            </div>
          </div>

          {/* Monthly Revenue Bar Chart */}
          <div className="chart-card" style={{ marginBottom: 16 }}>
            <h4>Monthly Revenue — FY {fy}–{(fy+1).toString().slice(2)}</h4>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={monthlyData} barCategoryGap="30%" barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={fmt} tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} width={72} />
                <Tooltip content={<CustomTooltip />} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: '#6b7280' }} />
                <Bar dataKey="Actuals"   fill="#2563eb" radius={[3,3,0,0]} />
                <Bar dataKey="Projected" fill="#93c5fd" radius={[3,3,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Bottom row: 3 charts */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>

            {/* Revenue by Customer */}
            <div className="chart-card">
              <h4>Revenue by Customer</h4>
              {customerData.length === 0 ? (
                <div className="empty" style={{ padding: 32 }}>No data</div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height={200}>
                    <PieChart>
                      <Pie data={customerData} dataKey="value" nameKey="name"
                        cx="50%" cy="50%" outerRadius={75} innerRadius={40}>
                        {customerData.map((_: any, i: number) => (
                          <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatINR(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{ marginTop: 8 }}>
                    {customerData.slice(0, 5).map((d: any, i: number) => (
                      <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, fontSize: 12 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: PALETTE[i % PALETTE.length], flexShrink: 0, display: 'inline-block' }} />
                        <span style={{ flex: 1, color: '#374151', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
                        <span style={{ fontWeight: 600, color: '#111827', flexShrink: 0 }}>{fmt(d.value)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Revenue by Type */}
            <div className="chart-card">
              <h4>Revenue by Type</h4>
              {typeData.length === 0 ? (
                <div className="empty" style={{ padding: 32 }}>No data</div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height={200}>
                    <PieChart>
                      <Pie data={typeData} dataKey="value" nameKey="name"
                        cx="50%" cy="50%" outerRadius={75} innerRadius={40}>
                        {typeData.map((_: any, i: number) => (
                          <Cell key={i} fill={PALETTE[(i + 3) % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatINR(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{ marginTop: 8 }}>
                    {typeData.map((d: any, i: number) => (
                      <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, fontSize: 12 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: PALETTE[(i+3) % PALETTE.length], flexShrink: 0, display: 'inline-block' }} />
                        <span style={{ flex: 1, color: '#374151' }}>{d.name}</span>
                        <span style={{ fontWeight: 600, color: '#111827' }}>{fmt(d.value)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Expense Mix */}
            <div className="chart-card">
              <h4>Expense Mix</h4>
              {expenseData.length === 0 ? (
                <div className="empty" style={{ padding: 32 }}>No data</div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height={200}>
                    <PieChart>
                      <Pie data={expenseData} dataKey="value" nameKey="name"
                        cx="50%" cy="50%" outerRadius={75} innerRadius={40}>
                        <Cell fill="#fbbf24" />
                        <Cell fill="#60a5fa" />
                        <Cell fill="#f87171" />
                      </Pie>
                      <Tooltip formatter={(v: any) => formatINR(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{ marginTop: 8 }}>
                    {expenseData.map((d, i) => {
                      const colors = ['#fbbf24','#60a5fa','#f87171']
                      const total = s.totalExpenses || 1
                      return (
                        <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, fontSize: 12 }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: colors[i], flexShrink: 0, display: 'inline-block' }} />
                          <span style={{ flex: 1, color: '#374151' }}>{d.name}</span>
                          <span style={{ color: '#6b7280', marginRight: 4 }}>{((d.value/total)*100).toFixed(0)}%</span>
                          <span style={{ fontWeight: 600, color: '#111827' }}>{fmt(d.value)}</span>
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </div>

          </div>
        </>
      )}
    </div>
  )
}
