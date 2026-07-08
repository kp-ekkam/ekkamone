import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import { formatINR, currentFY, monthLabel, MONTH_NAMES } from '../lib/format'

function Row({ label, value, bold, indent, muted }: any) {
  return (
    <tr>
      <td style={{ paddingLeft: indent ? 24 : 12, color: muted ? 'var(--text-muted)' : undefined, fontWeight: bold ? 700 : undefined }}>{label}</td>
      <td style={{ textAlign: 'right', fontWeight: bold ? 700 : undefined, color: value < 0 ? 'var(--danger)' : undefined }}>{formatINR(value)}</td>
    </tr>
  )
}

export default function PL() {
  const [fy, setFy] = useState(currentFY())
  const [view, setView] = useState<'full'|'ytd'>('full')

  const { data, isLoading } = useQuery({
    queryKey: ['pl', fy, view],
    queryFn: () => api.get(`/pl/summary?fy_year=${fy}&view=${view}`).then(r => r.data),
  })

  const totals = view === 'full' ? data?.totals : data
  const months: any[] = view === 'full' ? data?.months || [] : []

  return (
    <div>
      <div className="filters mb-4">
        <select value={fy} onChange={e=>setFy(+e.target.value)}>
          {[2023,2024,2025,2026].map(y=><option key={y} value={y}>FY {y}–{(y+1).toString().slice(2)}</option>)}
        </select>
        <select value={view} onChange={e=>setView(e.target.value as any)}>
          <option value="full">Full FY (Actuals + Projections)</option>
          <option value="ytd">Year to Date</option>
        </select>
      </div>

      {isLoading ? <div className="empty">Loading…</div> : !totals ? <div className="empty">No data</div> : (
        <>
          <div className="stat-grid" style={{gridTemplateColumns:'repeat(4,1fr)'}}>
            <div className="stat-card accent"><div className="label">Total Revenue</div><div className="value">{formatINR(totals.totalRevenue)}</div></div>
            <div className="stat-card"><div className="label">Gross Profit</div><div className="value">{formatINR(totals.grossProfit)}</div><div className="sub">{totals.grossMarginPct}% margin</div></div>
            <div className={`stat-card ${totals.netProfit>=0?'success':'warning'}`}><div className="label">Net Profit</div><div className="value">{formatINR(totals.netProfit)}</div><div className="sub">{totals.netMarginPct}% margin</div></div>
            <div className="stat-card"><div className="label">Total Costs</div><div className="value">{formatINR(totals.totalDirectCosts + (totals.totalIndirect ?? (totals.totalOpex + totals.totalCapex)))}</div></div>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="card-header"><h3>P&L Summary</h3></div>
              <div className="table-wrap">
                <table>
                  <tbody>
                    <tr><td colSpan={2} style={{fontWeight:700,padding:'10px 12px 4px',background:'#f8fafc',color:'var(--text-muted)',fontSize:11,textTransform:'uppercase',letterSpacing:'.5px'}}>Revenue</td></tr>
                    {Object.entries(totals.revenue||{}).map(([k,v]:any)=><Row key={k} label={k} value={v} indent />)}
                    <Row label="Total Revenue" value={totals.totalRevenue} bold />

                    <tr><td colSpan={2} style={{height:8}}></td></tr>
                    <tr><td colSpan={2} style={{fontWeight:700,padding:'10px 12px 4px',background:'#f8fafc',color:'var(--text-muted)',fontSize:11,textTransform:'uppercase',letterSpacing:'.5px'}}>Direct Costs</td></tr>
                    {Object.entries(totals.directCosts||{}).map(([k,v]:any)=><Row key={k} label={k} value={v} indent />)}
                    <Row label="Total Direct Costs" value={totals.totalDirectCosts} bold />
                    <Row label="Gross Profit" value={totals.grossProfit} bold />
                    <Row label={`Gross Margin %`} value={null} bold />
                    <tr><td style={{paddingLeft:24,fontStyle:'italic',color:'var(--text-muted)'}}></td><td style={{textAlign:'right',fontWeight:700,color:totals.grossMarginPct>0?'var(--success)':'var(--danger)'}}>{totals.grossMarginPct}%</td></tr>

                    <tr><td colSpan={2} style={{height:8}}></td></tr>
                    <tr><td colSpan={2} style={{fontWeight:700,padding:'10px 12px 4px',background:'#f8fafc',color:'var(--text-muted)',fontSize:11,textTransform:'uppercase',letterSpacing:'.5px'}}>OPEX</td></tr>
                    {Object.entries(totals.opex||{}).map(([k,v]:any)=><Row key={k} label={k} value={v} indent />)}
                    <Row label="Total OPEX" value={totals.totalOpex} bold />

                    <tr><td colSpan={2} style={{height:8}}></td></tr>
                    <tr><td colSpan={2} style={{fontWeight:700,padding:'10px 12px 4px',background:'#f8fafc',color:'var(--text-muted)',fontSize:11,textTransform:'uppercase',letterSpacing:'.5px'}}>CAPEX</td></tr>
                    {Object.entries(totals.capex||{}).map(([k,v]:any)=><Row key={k} label={k} value={v} indent />)}
                    <Row label="Total CAPEX" value={totals.totalCapex} bold />
                    <Row label="Total Indirect Costs" value={totals.totalIndirect} bold />

                    <tr><td colSpan={2} style={{height:8}}></td></tr>
                    <Row label="Net Profit" value={totals.netProfit} bold />
                    <tr><td style={{paddingLeft:12,fontWeight:700}}>Net Margin %</td><td style={{textAlign:'right',fontWeight:700,color:totals.netMarginPct>0?'var(--success)':'var(--danger)'}}>{totals.netMarginPct}%</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            {months.length > 0 && (
              <div className="card">
                <div className="card-header"><h3>Monthly Net Profit</h3></div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Month</th><th style={{textAlign:'right'}}>Revenue</th><th style={{textAlign:'right'}}>Net Profit</th><th style={{textAlign:'right'}}>Net Margin</th></tr></thead>
                    <tbody>
                      {months.map((m:any)=>(
                        <tr key={`${m.year}-${m.month}`}>
                          <td>{monthLabel(m.month)} {m.year}</td>
                          <td style={{textAlign:'right'}}>{formatINR(m.totalRevenue)}</td>
                          <td style={{textAlign:'right',color:m.netProfit>=0?'var(--success)':'var(--danger)',fontWeight:600}}>{formatINR(m.netProfit)}</td>
                          <td style={{textAlign:'right'}} className="text-muted">{m.netMarginPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
