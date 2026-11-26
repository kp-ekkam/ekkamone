import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend,
  PieChart, Pie, Cell, ResponsiveContainer, CartesianGrid,
} from 'recharts'
import api from '../lib/api'
import { formatINR } from '../lib/format'

const FY = 2026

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

// ── Distribution report (Distributor + OEM) ───────────────────────────────

interface DistRow {
  name: string; total_count: number; won_count: number; lost_count: number
  prospect_count: number; win_ratio: number; won_tcv: number; pipeline_tcv: number
}

const DIST_COLORS: Record<string, string> = {
  Savex:       '#0d9488', Redington: '#6366f1', Crayon:  '#ec4899', None: '#94a3b8',
  AWS:         '#f97316', Azure:     '#0ea5e9', GCP:     '#22c55e',
  'Multi-Cloud':'#8b5cf6', Other:    '#64748b', Unspecified: '#cbd5e1',
}
function distColor(name: string, idx: number) {
  return DIST_COLORS[name] ?? PALETTE[idx % PALETTE.length]
}

function DistSection({ title, data }: { title: string; data: DistRow[] }) {
  const total = data.reduce((s, r) => s + r.total_count, 0)
  if (!data.length) return <div className="empty" style={{ padding: 24 }}>No data</div>

  const piePct = ({ cx, cy, midAngle, outerRadius, value }: any) => {
    if (!total || value === 0) return null
    const RADIAN = Math.PI / 180
    const r = outerRadius + 18
    const x = cx + r * Math.cos(-midAngle * RADIAN)
    const y = cy + r * Math.sin(-midAngle * RADIAN)
    const pct = ((value / total) * 100).toFixed(0)
    return <text x={x} y={y} textAnchor={x > cx ? 'start' : 'end'} dominantBaseline="central" style={{ fontSize: 10, fill: '#374151' }}>{pct}%</text>
  }

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="card-header"><h3>{title}</h3></div>
      <div style={{ padding: '16px 20px' }}>
        {/* Charts row */}
        <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 24, marginBottom: 16 }}>
          {/* Donut — count distribution */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8 }}>Opportunities (count)</div>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={data} dataKey="total_count" nameKey="name"
                  cx="50%" cy="50%" outerRadius={78} innerRadius={40}
                  labelLine={false} label={piePct}>
                  {data.map((r, i) => <Cell key={r.name} fill={distColor(r.name, i)} />)}
                </Pie>
                <Tooltip formatter={(v: any) => [v, 'Opportunities']} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
              {data.map((r, i) => (
                <div key={r.name} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: distColor(r.name, i), flexShrink: 0, display: 'inline-block' }} />
                  <span style={{ flex: 1, color: '#374151' }}>{r.name}</span>
                  <span style={{ color: '#6b7280' }}>{r.total_count}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Horizontal bars — won TCV + pipeline TCV */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8 }}>TCV Breakdown</div>
            <ResponsiveContainer width="100%" height={Math.max(180, data.length * 48)}>
              <BarChart data={data} layout="vertical" barCategoryGap="30%" barGap={3}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                <XAxis type="number" tickFormatter={fmt} tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#374151' }} axisLine={false} tickLine={false} width={90} />
                <Tooltip formatter={(v: any, name: any) => [fmt(Number(v)), name]} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: '#6b7280' }} />
                <Bar dataKey="won_tcv" name="Won TCV" radius={[0, 3, 3, 0]}>
                  {data.map((r, i) => <Cell key={r.name} fill={distColor(r.name, i)} />)}
                </Bar>
                <Bar dataKey="pipeline_tcv" name="Pipeline TCV" radius={[0, 3, 3, 0]} fill="#e2e8f0">
                  {data.map((r, i) => <Cell key={r.name} fill={distColor(r.name, i) + '55'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Detail table */}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{title.replace('By ', '')}</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th style={{ textAlign: 'right' }}>Prospects</th>
                <th style={{ textAlign: 'right' }}>Won</th>
                <th style={{ textAlign: 'right' }}>Lost</th>
                <th style={{ textAlign: 'right' }}>Win Rate</th>
                <th style={{ textAlign: 'right' }}>Won TCV</th>
                <th style={{ textAlign: 'right' }}>Pipeline TCV</th>
              </tr>
            </thead>
            <tbody>
              {data.map((r, i) => (
                <tr key={r.name}>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: distColor(r.name, i), display: 'inline-block', flexShrink: 0 }} />
                      <span style={{ fontWeight: 600 }}>{r.name}</span>
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>{r.total_count}</td>
                  <td style={{ textAlign: 'right', color: '#d97706' }}>{r.prospect_count}</td>
                  <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.won_count}</td>
                  <td style={{ textAlign: 'right', color: '#dc2626' }}>{r.lost_count}</td>
                  <td style={{ textAlign: 'right' }}>
                    <span style={{ fontWeight: 600, color: r.win_ratio >= 50 ? '#059669' : r.win_ratio >= 25 ? '#d97706' : '#dc2626' }}>
                      {r.win_ratio.toFixed(1)}%
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{fmt(r.won_tcv)}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#64748b' }}>{fmt(r.pipeline_tcv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function DistributionReport() {
  const { data, isLoading } = useQuery<{ byDistributor: DistRow[]; byOEM: DistRow[] }>({
    queryKey: ['distribution'],
    queryFn: () => api.get('/reports/distribution').then(r => r.data),
  })

  if (isLoading) return <div className="empty">Loading…</div>
  if (!data) return <div className="empty">No data available.</div>

  const totalProjects = data.byDistributor.reduce((s, r) => s + r.total_count, 0)
  const totalWon      = data.byDistributor.reduce((s, r) => s + r.won_count, 0)
  const totalWonTCV   = data.byDistributor.reduce((s, r) => s + r.won_tcv, 0)

  return (
    <div>
      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 20 }}>
        <div className="stat-card accent">
          <div className="label">Total Opportunities</div>
          <div className="value">{totalProjects}</div>
        </div>
        <div className="stat-card success">
          <div className="label">Won</div>
          <div className="value">{totalWon}</div>
          <div className="sub">{totalProjects > 0 ? ((totalWon / totalProjects) * 100).toFixed(1) : 0}% win rate</div>
        </div>
        <div className="stat-card">
          <div className="label">Won TCV</div>
          <div className="value" style={{ fontSize: 20 }}>{fmt(totalWonTCV)}</div>
        </div>
      </div>
      <DistSection title="By Distributor" data={data.byDistributor} />
      <DistSection title="By OEM / Cloud Provider" data={data.byOEM} />
    </div>
  )
}

// ── Lead Sources report ────────────────────────────────────────────────────

interface LeadSourceRow {
  source: string; total_count: number; won_count: number; lost_count: number
  prospect_count: number; win_ratio: number; won_revenue: number; total_pipeline: number
}

// MySQL aggregate functions return strings — coerce everything to numbers
function normaliseLeadRows(raw: any[]): LeadSourceRow[] {
  return raw.map(r => ({
    source:        r.source,
    total_count:   Number(r.total_count)   || 0,
    won_count:     Number(r.won_count)     || 0,
    lost_count:    Number(r.lost_count)    || 0,
    prospect_count:Number(r.prospect_count)|| 0,
    win_ratio:     Number(r.win_ratio)     || 0,
    won_revenue:   Number(r.won_revenue)   || 0,
    total_pipeline:Number(r.total_pipeline)|| 0,
  }))
}

const SOURCE_COLORS = ['#2563eb', '#d97706', '#059669', '#dc2626', '#7c3aed', '#0891b2']

function LeadSourcesReport() {
  const { data: raw = [], isLoading } = useQuery<any[]>({
    queryKey: ['lead-sources'],
    queryFn: () => api.get('/reports/lead-sources').then(r => r.data),
  })

  const data = normaliseLeadRows(raw)

  // Pie: opportunities count by source
  const oppPieData = data.map(r => ({ name: r.source, value: r.total_count }))

  // Bar: won revenue by source
  const revBarData = data.map(r => ({ name: r.source, 'Won Revenue': r.won_revenue }))

  const total       = data.reduce((s, r) => s + r.total_count,  0)
  const totalWon    = data.reduce((s, r) => s + r.won_count,     0)
  const totalRev    = data.reduce((s, r) => s + r.won_revenue,   0)
  const overallRatio = total > 0 ? ((totalWon / total) * 100).toFixed(1) : '0'

  const PieLabel = ({ cx, cy, midAngle, outerRadius, name, value }: any) => {
    const RADIAN = Math.PI / 180
    const r = outerRadius + 22
    const x = cx + r * Math.cos(-midAngle * RADIAN)
    const y = cy + r * Math.sin(-midAngle * RADIAN)
    if (value === 0) return null
    return (
      <text x={x} y={y} textAnchor={x > cx ? 'start' : 'end'} dominantBaseline="central"
        style={{ fontSize: 11, fill: '#374151' }}>
        {name} ({value})
      </text>
    )
  }

  return (
    <div>
      {/* Summary stats */}
      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 20 }}>
        <div className="stat-card accent">
          <div className="label">Total Opportunities</div>
          <div className="value">{total}</div>
        </div>
        <div className="stat-card success">
          <div className="label">Won</div>
          <div className="value">{totalWon}</div>
          <div className="sub">{overallRatio}% overall win rate</div>
        </div>
        <div className="stat-card">
          <div className="label">Won Revenue (TCV)</div>
          <div className="value" style={{ fontSize: 20 }}>{fmt(totalRev)}</div>
        </div>
      </div>

      {data.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>

          {/* Pie: Opportunities by Source */}
          <div className="chart-card">
            <h4>Opportunities by Source</h4>
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={oppPieData} dataKey="value" nameKey="name"
                  cx="50%" cy="50%" outerRadius={85} innerRadius={42}
                  labelLine={false} label={PieLabel}>
                  {oppPieData.map((_: any, i: number) => (
                    <Cell key={i} fill={SOURCE_COLORS[i % SOURCE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: any) => [v, 'Opportunities']} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: 4 }}>
              {data.map((r, i) => (
                <div key={r.source} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: SOURCE_COLORS[i % SOURCE_COLORS.length], display: 'inline-block', flexShrink: 0 }} />
                  <span style={{ color: '#374151' }}>{r.source}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Bar: Won Revenue by Source */}
          <div className="chart-card">
            <h4>Won Revenue by Source</h4>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={revBarData} barCategoryGap="40%" layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                <XAxis type="number" tickFormatter={fmt} tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#374151' }} axisLine={false} tickLine={false} width={90} />
                <Tooltip formatter={(v: any) => [fmt(v), 'Won Revenue']} />
                <Bar dataKey="Won Revenue" radius={[0,4,4,0]}>
                  {revBarData.map((_: any, i: number) => (
                    <Cell key={i} fill={SOURCE_COLORS[i % SOURCE_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

        </div>
      )}

      {/* Detail table */}
      <div className="card">
        <div className="card-header"><h3>Source of Lead — Detail</h3></div>
        {isLoading ? <div className="empty">Loading…</div> : data.length === 0 ? (
          <div className="empty">No project data yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Source</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ textAlign: 'right' }}>Prospects</th>
                  <th style={{ textAlign: 'right' }}>Won</th>
                  <th style={{ textAlign: 'right' }}>Lost</th>
                  <th style={{ textAlign: 'right' }}>Win Rate</th>
                  <th style={{ textAlign: 'right' }}>Won Revenue</th>
                  <th style={{ textAlign: 'right' }}>Pipeline TCV</th>
                </tr>
              </thead>
              <tbody>
                {data.map(r => (
                  <tr key={r.source}>
                    <td style={{ fontWeight: 600 }}>{r.source}</td>
                    <td style={{ textAlign: 'right' }}>{r.total_count}</td>
                    <td style={{ textAlign: 'right', color: '#d97706' }}>{r.prospect_count}</td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.won_count}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626' }}>{r.lost_count}</td>
                    <td style={{ textAlign: 'right' }}>
                      <span style={{ fontWeight: 600, color: r.win_ratio >= 50 ? '#059669' : r.win_ratio >= 25 ? '#d97706' : '#dc2626' }}>
                        {r.win_ratio.toFixed(1)}%
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{fmt(r.won_revenue)}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#64748b' }}>{fmt(r.total_pipeline)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Main Reports page ──────────────────────────────────────────────────────

export default function Reports() {
  const fy = FY
  const [activeTab, setActiveTab] = useState<'financials' | 'lead-sources' | 'distribution'>('financials')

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
      {/* Tab strip */}
      <div style={{ display: 'flex', borderBottom: '2px solid var(--border)', marginBottom: 20 }}>
        {([['financials','Financial Reports'],['lead-sources','Lead Sources'],['distribution','Distribution']] as const).map(([key, label]) => (
          <button key={key} onClick={() => setActiveTab(key as any)}
            style={{ padding: '9px 20px', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, background: 'transparent',
              borderBottom: activeTab === key ? '2px solid var(--amber)' : '2px solid transparent',
              color: activeTab === key ? 'var(--amber)' : 'var(--text-muted)', marginBottom: -2 }}>
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'lead-sources'  && <LeadSourcesReport />}
      {activeTab === 'distribution'  && <DistributionReport />}

      {activeTab === 'financials' && <>
      <div style={{ marginBottom: 16 }}>
        <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>FY 2026–27</span>
      </div>

      {isLoading ? (
        <div className="empty">Loading report data…</div>
      ) : !s ? (
        <div className="empty">No data available for FY 2026–27</div>
      ) : (
        <>
          {/* KPI Row */}
          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
            <div className="stat-card accent">
              <div className="label">Won Revenue (TCV)</div>
              <div className="value">{formatINR(s.wonTCV ?? 0)}</div>
              <div className="sub">{s.wonCount ?? 0} won project{s.wonCount !== 1 ? 's' : ''}</div>
            </div>
            <div className="stat-card success">
              <div className="label">Actuals YTD</div>
              <div className="value">{formatINR(s.actualsYTD)}</div>
              <div className="sub">Confirmed via revenue entries</div>
            </div>
            <div className="stat-card">
              <div className="label">Total Expenses</div>
              <div className="value">{formatINR(s.totalExpenses)}</div>
              <div className="sub">Payroll + OPEX + CAPEX</div>
            </div>
            <div className={`stat-card ${(s.wonTCV ?? 0) - s.totalExpenses >= 0 ? 'success' : 'warning'}`}>
              <div className="label">Net Profit (Est.)</div>
              <div className="value">{formatINR((s.wonTCV ?? 0) - s.totalExpenses)}</div>
              <div className="sub">{(s.wonTCV ?? 0) > 0 ? ((((s.wonTCV ?? 0) - s.totalExpenses) / (s.wonTCV ?? 1)) * 100).toFixed(1) + '% margin' : '—'}</div>
            </div>
          </div>

          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 24 }}>
            <div className="stat-card">
              <div className="label">Gross Margin</div>
              <div className="value" style={{ fontSize: 22 }}>
                {(s.wonTCV ?? 0) > 0
                  ? (((s.wonTCV - s.totalSalary) / s.wonTCV) * 100).toFixed(1) + '%'
                  : '—'}
              </div>
              <div className="sub">After payroll costs</div>
            </div>
            <div className="stat-card">
              <div className="label">Total Payroll</div>
              <div className="value" style={{ fontSize: 22 }}>{formatINR(s.totalSalary)}</div>
              <div className="sub">{(s.wonTCV ?? 0) > 0 ? ((s.totalSalary / (s.wonTCV ?? 1)) * 100).toFixed(0) : 0}% of won revenue</div>
            </div>
            <div className="stat-card">
              <div className="label">Rev / Employee</div>
              <div className="value" style={{ fontSize: 22 }}>
                {s.activeEmployees > 0 && (s.wonTCV ?? 0) > 0 ? formatINR(Math.round((s.wonTCV ?? 0) / s.activeEmployees)) : '—'}
              </div>
              <div className="sub">{s.activeEmployees} active employees</div>
            </div>
            <div className="stat-card">
              <div className="label">Pipeline TCV</div>
              <div className="value" style={{ fontSize: 22 }}>{formatINR(s.pipelineTCV ?? 0)}</div>
              <div className="sub">{s.prospectCount ?? 0} prospects</div>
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
      </>}
    </div>
  )
}
