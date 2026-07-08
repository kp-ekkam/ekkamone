import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { formatINR, currentFY } from '../lib/format'
import { TrendingUp, Users, Target, Award } from 'lucide-react'

const STAGES = [
  { key: 'prospect',    label: 'Prospect',    color: '#94a3b8', prob: 10 },
  { key: 'qualified',   label: 'Qualified',   color: '#f59e0b', prob: 30 },
  { key: 'proposal',    label: 'Proposal',    color: '#3b82f6', prob: 50 },
  { key: 'negotiation', label: 'Negotiation', color: '#8b5cf6', prob: 80 },
  { key: 'won',         label: 'Won',         color: '#10b981', prob: 100 },
  { key: 'lost',        label: 'Lost',        color: '#ef4444', prob: 0 },
]

const SOURCES = [
  { key: 'direct',    label: 'Direct' },
  { key: 'referral',  label: 'Referral' },
  { key: 'partner',   label: 'Partner' },
  { key: 'inbound',   label: 'Inbound' },
  { key: 'expansion', label: 'Expansion' },
]

const LOST_REASONS = [
  { key: 'price',      label: 'Price' },
  { key: 'competitor', label: 'Competitor' },
  { key: 'no_budget',  label: 'No Budget' },
  { key: 'timing',     label: 'Timing' },
  { key: 'other',      label: 'Other' },
]

function stageMeta(key: string) {
  return STAGES.find(s => s.key === key) || STAGES[0]
}

function fmtINR(v: number) {
  if (v >= 10000000) return '₹' + (v / 10000000).toFixed(1) + 'Cr'
  if (v >= 100000)   return '₹' + (v / 100000).toFixed(1) + 'L'
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

interface Project {
  id: number; name: string; customer_name: string
  revenue_type: string | null; project_type: string | null
  pipeline_stage: string; stage: string
  tcv: number | null; probability: number | null
  close_date: string | null; lost_reason: string | null
  deal_source: string | null
  account_owner: string | null; account_owner_id: number | null
  sourced_by: string | null; sourced_by_id: number | null
  notes: string | null
  revenue_type_id: number | null; project_type_id: number | null; customer_id: number
}

interface Leader {
  employee_id: number; name: string
  actuals: number; projected: number; total_tcv: number
  total_deals: number; won: number; lost: number; open_deals: number
  weighted_pipeline: number; win_rate: number | null
}

interface FunnelStage {
  stage: string; deal_count: number; total_tcv: number
  weighted_value: number; avg_probability: number
}

interface Lookups { revenue_types: any[]; project_types: any[]; customers: any[]; employees: any[] }

const EMPTY_FORM = {
  customer_id: '', name: '', revenue_type_id: '', project_type_id: '',
  pipeline_stage: 'prospect', tcv: '', probability: '10',
  close_date: '', deal_source: '', account_owner_id: '', sourced_by_id: '',
  lost_reason: '', notes: '',
}

export default function Sales() {
  const qc = useQueryClient()
  const [fy, setFy] = useState(currentFY())
  const [tab, setTab] = useState<'pipeline' | 'leaderboard' | 'funnel'>('pipeline')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [form, setForm] = useState<typeof EMPTY_FORM>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [filterStage, setFilterStage] = useState('all')

  const { data: projects = [], isLoading: loadingPipeline } = useQuery<Project[]>({
    queryKey: ['sales-pipeline'],
    queryFn: () => api.get('/sales/pipeline').then(r => r.data),
  })

  const { data: leaders = [], isLoading: loadingLeaders } = useQuery<Leader[]>({
    queryKey: ['sales-leaderboard', fy],
    queryFn: () => api.get(`/sales/leaderboard?fy_year=${fy}`).then(r => r.data),
  })

  const { data: funnelData } = useQuery<{ funnel: FunnelStage[]; sources: any[] }>({
    queryKey: ['sales-funnel'],
    queryFn: () => api.get('/sales/funnel').then(r => r.data),
  })

  const { data: lookups } = useQuery<Lookups>({
    queryKey: ['project-lookups'],
    queryFn: () => api.get('/projects/lookups').then(r => r.data),
  })

  const filtered = filterStage === 'all'
    ? projects
    : projects.filter(p => p.pipeline_stage === filterStage)

  const openPipeline  = projects.filter(p => !['won','lost'].includes(p.pipeline_stage))
  const weightedTotal = openPipeline.reduce((s, p) => s + (parseFloat(String(p.tcv||0)) * (p.probability??10)/100), 0)
  const wonTotal      = projects.filter(p => p.pipeline_stage === 'won').reduce((s,p) => s + parseFloat(String(p.tcv||0)), 0)
  const wonCount      = projects.filter(p => p.pipeline_stage === 'won').length
  const openCount     = openPipeline.length

  function openEdit(p: Project) {
    setEditing(p)
    setForm({
      customer_id:      String(p.customer_id),
      name:             p.name,
      revenue_type_id:  p.revenue_type_id ? String(p.revenue_type_id) : '',
      project_type_id:  p.project_type_id ? String(p.project_type_id) : '',
      pipeline_stage:   p.pipeline_stage,
      tcv:              p.tcv ? String(p.tcv) : '',
      probability:      p.probability != null ? String(p.probability) : '10',
      close_date:       p.close_date?.slice(0,10) || '',
      deal_source:      p.deal_source || '',
      account_owner_id: p.account_owner_id ? String(p.account_owner_id) : '',
      sourced_by_id:    p.sourced_by_id ? String(p.sourced_by_id) : '',
      lost_reason:      p.lost_reason || '',
      notes:            p.notes || '',
    })
    setError(''); setShowModal(true)
  }

  function openAdd() {
    setEditing(null); setForm(EMPTY_FORM); setError(''); setShowModal(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.customer_id || !form.name.trim()) { setError('Customer and project name are required'); return }
    setSaving(true); setError('')
    try {
      const payload = {
        ...form,
        tcv:             form.tcv ? parseFloat(form.tcv) : null,
        probability:     form.probability ? parseInt(form.probability) : null,
        customer_id:     parseInt(form.customer_id),
        revenue_type_id: form.revenue_type_id ? parseInt(form.revenue_type_id) : null,
        project_type_id: form.project_type_id ? parseInt(form.project_type_id) : null,
        account_owner_id: form.account_owner_id ? parseInt(form.account_owner_id) : null,
        sourced_by_id:   form.sourced_by_id ? parseInt(form.sourced_by_id) : null,
      }
      if (editing) await api.put(`/projects/${editing.id}`, payload)
      else         await api.post('/projects', payload)
      qc.invalidateQueries({ queryKey: ['sales-pipeline'] })
      qc.invalidateQueries({ queryKey: ['sales-funnel'] })
      qc.invalidateQueries({ queryKey: ['projects'] })
      setShowModal(false)
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  // Auto-set probability when stage changes
  function setStage(s: string) {
    const prob = STAGES.find(x => x.key === s)?.prob ?? 10
    setForm(f => ({ ...f, pipeline_stage: s, probability: String(prob) }))
  }

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          {(['pipeline','leaderboard','funnel'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              padding: '6px 18px', borderRadius: 6, fontWeight: 600, fontSize: 13, cursor: 'pointer',
              border: tab === t ? '2px solid #2563eb' : '1.5px solid #e2e8f0',
              background: tab === t ? '#eff6ff' : '#fff',
              color: tab === t ? '#2563eb' : '#64748b',
            }}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        {tab === 'pipeline' && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select value={filterStage} onChange={e => setFilterStage(e.target.value)}
              style={{ fontSize: 13, padding: '5px 10px', borderRadius: 6, border: '1.5px solid #e2e8f0' }}>
              <option value="all">All Stages</option>
              {STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            <button className="btn btn-primary" onClick={openAdd}>+ Add Deal</button>
          </div>
        )}
        {tab === 'leaderboard' && (
          <div style={{ display: 'flex', gap: 4 }}>
            {[2023,2024,2025,2026].map(y => (
              <button key={y} onClick={() => setFy(y)} style={{
                padding: '4px 12px', fontSize: 12, borderRadius: 6, cursor: 'pointer', fontWeight: 600,
                border: y === fy ? '2px solid #2563eb' : '1.5px solid #e2e8f0',
                background: y === fy ? '#eff6ff' : '#fff', color: y === fy ? '#2563eb' : '#64748b',
              }}>FY {y}–{(y+1).toString().slice(2)}</button>
            ))}
          </div>
        )}
      </div>

      {/* ── PIPELINE TAB ── */}
      {tab === 'pipeline' && (
        <>
          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 20 }}>
            <div className="stat-card accent">
              <div className="label"><TrendingUp size={12} style={{marginRight:4}}/>Weighted Pipeline</div>
              <div className="value">{fmtINR(weightedTotal)}</div>
              <div className="sub">{openCount} open deals</div>
            </div>
            <div className="stat-card success">
              <div className="label"><Award size={12} style={{marginRight:4}}/>Won (Total)</div>
              <div className="value">{fmtINR(wonTotal)}</div>
              <div className="sub">{wonCount} deals closed</div>
            </div>
            <div className="stat-card">
              <div className="label"><Target size={12} style={{marginRight:4}}/>Prospect</div>
              <div className="value" style={{fontSize:28}}>{projects.filter(p=>p.pipeline_stage==='prospect').length}</div>
              <div className="sub">Top of funnel</div>
            </div>
            <div className="stat-card warning">
              <div className="label"><Users size={12} style={{marginRight:4}}/>In Negotiation</div>
              <div className="value" style={{fontSize:28}}>{projects.filter(p=>p.pipeline_stage==='negotiation').length}</div>
              <div className="sub">Nearly there</div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h3>Deal Pipeline ({filtered.length})</h3></div>
            {loadingPipeline ? <div className="empty">Loading…</div> : filtered.length === 0 ? (
              <div className="empty"><p>No deals in this stage.</p></div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Customer</th><th>Deal / Project</th><th>Stage</th>
                      <th style={{textAlign:'right'}}>TCV</th><th style={{textAlign:'right'}}>Prob %</th>
                      <th style={{textAlign:'right'}}>Weighted</th>
                      <th>Owner</th><th>Source</th><th>Close Date</th><th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(p => {
                      const sm = stageMeta(p.pipeline_stage)
                      const tcv = parseFloat(String(p.tcv||0))
                      const weighted = tcv * (p.probability??10)/100
                      return (
                        <tr key={p.id}>
                          <td style={{fontWeight:600}}>{p.customer_name}</td>
                          <td>
                            <div style={{fontWeight:500}}>{p.name}</div>
                            {p.revenue_type && <div style={{fontSize:11,color:'#94a3b8'}}>{p.revenue_type}</div>}
                          </td>
                          <td>
                            <span style={{
                              background: sm.color+'22', color: sm.color,
                              fontWeight:700, fontSize:11, padding:'3px 8px', borderRadius:20
                            }}>{sm.label}</span>
                          </td>
                          <td style={{textAlign:'right',fontFamily:'monospace',fontSize:13}}>{p.tcv ? fmtINR(tcv) : '—'}</td>
                          <td style={{textAlign:'right',fontWeight:600,color:'#64748b'}}>{p.probability ?? '—'}%</td>
                          <td style={{textAlign:'right',fontFamily:'monospace',fontSize:13,color:'#2563eb',fontWeight:600}}>
                            {p.pipeline_stage !== 'lost' ? fmtINR(weighted) : '—'}
                          </td>
                          <td style={{fontSize:12}}>{p.account_owner || <span style={{color:'#cbd5e1'}}>—</span>}</td>
                          <td style={{fontSize:12}}>{SOURCES.find(s=>s.key===p.deal_source)?.label || '—'}</td>
                          <td style={{fontSize:12,color:'#64748b'}}>{p.close_date ? new Date(p.close_date).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : '—'}</td>
                          <td><button className="btn btn-sm btn-secondary" onClick={() => openEdit(p)}>Edit</button></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── LEADERBOARD TAB ── */}
      {tab === 'leaderboard' && (
        <>
          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 20 }}>
            <div className="stat-card accent">
              <div className="label">Total Actuals (FY {fy}–{(fy+1).toString().slice(2)})</div>
              <div className="value">{fmtINR(leaders.reduce((s,l)=>s+l.actuals,0))}</div>
              <div className="sub">Across all owners</div>
            </div>
            <div className="stat-card">
              <div className="label">Total Deals (All time)</div>
              <div className="value" style={{fontSize:28}}>{leaders.reduce((s,l)=>s+l.total_deals,0)}</div>
              <div className="sub">{leaders.reduce((s,l)=>s+l.won,0)} won · {leaders.reduce((s,l)=>s+l.lost,0)} lost</div>
            </div>
            <div className="stat-card success">
              <div className="label">Avg Win Rate</div>
              <div className="value" style={{fontSize:28}}>
                {(() => {
                  const rates = leaders.filter(l=>l.win_rate!=null).map(l=>l.win_rate as number)
                  return rates.length ? Math.round(rates.reduce((s,r)=>s+r,0)/rates.length)+'%' : '—'
                })()}
              </div>
              <div className="sub">Across active salespeople</div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h3>Sales Leaderboard — FY {fy}–{(fy+1).toString().slice(2)}</h3></div>
            {loadingLeaders ? <div className="empty">Loading…</div> : leaders.length === 0 ? (
              <div className="empty"><p>No sales data yet. Assign account owners to deals.</p></div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th style={{width:32}}>#</th>
                      <th>Name</th>
                      <th style={{textAlign:'right'}}>Actuals (FY)</th>
                      <th style={{textAlign:'right'}}>Weighted Pipeline</th>
                      <th style={{textAlign:'right'}}>Total TCV</th>
                      <th style={{textAlign:'center'}}>Deals</th>
                      <th style={{textAlign:'center'}}>Won</th>
                      <th style={{textAlign:'center'}}>Lost</th>
                      <th style={{textAlign:'center'}}>Win Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaders.map((l, i) => (
                      <tr key={l.employee_id} style={i === 0 ? {background:'#fefce8'} : undefined}>
                        <td style={{fontWeight:700,color: i===0?'#ca8a04':'#94a3b8',fontSize:13}}>
                          {i===0 ? '🥇' : i===1 ? '🥈' : i===2 ? '🥉' : i+1}
                        </td>
                        <td style={{fontWeight:700}}>{l.name}</td>
                        <td style={{textAlign:'right',fontFamily:'monospace',fontSize:13,fontWeight:600,color:'#059669'}}>
                          {formatINR(l.actuals)}
                        </td>
                        <td style={{textAlign:'right',fontFamily:'monospace',fontSize:13,color:'#2563eb'}}>
                          {formatINR(l.weighted_pipeline)}
                        </td>
                        <td style={{textAlign:'right',fontFamily:'monospace',fontSize:13}}>{formatINR(l.total_tcv)}</td>
                        <td style={{textAlign:'center'}}>{l.total_deals}</td>
                        <td style={{textAlign:'center',color:'#10b981',fontWeight:600}}>{l.won}</td>
                        <td style={{textAlign:'center',color:'#ef4444',fontWeight:600}}>{l.lost}</td>
                        <td style={{textAlign:'center'}}>
                          {l.win_rate != null ? (
                            <span style={{
                              fontWeight:700, fontSize:12, padding:'2px 8px', borderRadius:20,
                              background: l.win_rate>=60?'#dcfce7':l.win_rate>=40?'#fef9c3':'#fee2e2',
                              color: l.win_rate>=60?'#15803d':l.win_rate>=40?'#854d0e':'#b91c1c',
                            }}>{l.win_rate}%</span>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── FUNNEL TAB ── */}
      {tab === 'funnel' && (
        <>
          <div className="card" style={{marginBottom:20}}>
            <div className="card-header"><h3>Pipeline Funnel</h3></div>
            <div className="card-body">
              {(funnelData?.funnel || []).filter(s => s.stage !== 'lost').map((s, i, arr) => {
                const sm = stageMeta(s.stage)
                const maxCount = Math.max(...arr.map(x=>x.deal_count), 1)
                const barW = Math.max((s.deal_count / maxCount) * 100, s.deal_count > 0 ? 8 : 0)
                return (
                  <div key={s.stage} style={{marginBottom:12}}>
                    <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:4}}>
                      <div style={{width:100,fontSize:12,fontWeight:700,color:sm.color}}>{sm.label}</div>
                      <div style={{flex:1,background:'#f1f5f9',borderRadius:6,height:28,overflow:'hidden'}}>
                        <div style={{
                          width:`${barW}%`, height:'100%', background:sm.color,
                          borderRadius:6, display:'flex', alignItems:'center', paddingLeft:10,
                          transition:'width .4s ease',
                        }}>
                          {s.deal_count > 0 && <span style={{fontSize:12,fontWeight:700,color:'#fff'}}>{s.deal_count}</span>}
                        </div>
                      </div>
                      <div style={{width:100,textAlign:'right',fontSize:12,color:'#64748b'}}>{fmtINR(s.total_tcv)}</div>
                      <div style={{width:90,textAlign:'right',fontSize:12,fontWeight:600,color:'#2563eb'}}>{fmtINR(s.weighted_value)}</div>
                    </div>
                  </div>
                )
              })}
              <div style={{display:'flex',justifyContent:'flex-end',gap:32,marginTop:8,fontSize:12,color:'#94a3b8',paddingRight:0}}>
                <span style={{width:100,textAlign:'right'}}>Total TCV</span>
                <span style={{width:90,textAlign:'right'}}>Weighted</span>
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="card-header"><h3>Deal Source Mix</h3></div>
              <div className="card-body" style={{padding:0}}>
                {(funnelData?.sources || []).map((s: any) => {
                  const total = funnelData?.sources.reduce((x:number,r:any)=>x+parseInt(r.deals),0) || 1
                  const pct = Math.round(parseInt(s.deals)/total*100)
                  const label = SOURCES.find(x=>x.key===s.source)?.label || s.source
                  return (
                    <div key={s.source} style={{padding:'10px 16px',borderBottom:'1px solid #f1f5f9',display:'flex',alignItems:'center',gap:12}}>
                      <div style={{flex:1,fontSize:13,fontWeight:500}}>{label}</div>
                      <div style={{width:80}}>
                        <div style={{background:'#f1f5f9',borderRadius:4,height:6,overflow:'hidden'}}>
                          <div style={{width:`${pct}%`,height:'100%',background:'#7c3aed',borderRadius:4}}/>
                        </div>
                      </div>
                      <div style={{width:30,textAlign:'right',fontSize:12,fontWeight:700}}>{s.deals}</div>
                      <div style={{width:36,textAlign:'right',fontSize:12,color:'#94a3b8'}}>{pct}%</div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="card">
              <div className="card-header"><h3>Lost Deals</h3></div>
              <div className="card-body" style={{padding:0}}>
                {projects.filter(p=>p.pipeline_stage==='lost').length === 0 ? (
                  <div className="empty">No lost deals recorded.</div>
                ) : projects.filter(p=>p.pipeline_stage==='lost').map(p => (
                  <div key={p.id} style={{padding:'10px 16px',borderBottom:'1px solid #f1f5f9'}}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                      <div>
                        <div style={{fontSize:13,fontWeight:600}}>{p.name}</div>
                        <div style={{fontSize:11,color:'#94a3b8'}}>{p.customer_name}</div>
                      </div>
                      <div style={{textAlign:'right'}}>
                        <div style={{fontSize:13,fontFamily:'monospace'}}>{p.tcv ? fmtINR(parseFloat(String(p.tcv))) : '—'}</div>
                        {p.lost_reason && <div style={{fontSize:11,color:'#ef4444',fontWeight:600}}>
                          {LOST_REASONS.find(r=>r.key===p.lost_reason)?.label || p.lost_reason}
                        </div>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── ADD/EDIT MODAL ── */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" style={{maxWidth:640}} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editing ? 'Edit Deal' : 'Add Deal'}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {error && <div className="error-msg">{error}</div>}
                <div className="form-row">
                  <div className="form-group">
                    <label>Customer *</label>
                    <select value={form.customer_id} onChange={e=>setForm({...form,customer_id:e.target.value})} required>
                      <option value="">Select customer…</option>
                      {lookups?.customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Project / Deal Name *</label>
                    <input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Cloud Migration Phase 1" required/>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Revenue Type</label>
                    <select value={form.revenue_type_id} onChange={e=>setForm({...form,revenue_type_id:e.target.value})}>
                      <option value="">Select…</option>
                      {lookups?.revenue_types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Project Type</label>
                    <select value={form.project_type_id} onChange={e=>setForm({...form,project_type_id:e.target.value})}>
                      <option value="">Select…</option>
                      {lookups?.project_types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                </div>

                <div style={{background:'#f8fafc',borderRadius:8,padding:'12px 14px',marginBottom:12}}>
                  <div style={{fontSize:11,fontWeight:700,color:'#64748b',textTransform:'uppercase',letterSpacing:'.5px',marginBottom:10}}>Sales Intelligence</div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Pipeline Stage</label>
                      <select value={form.pipeline_stage} onChange={e=>setStage(e.target.value)}>
                        {STAGES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Probability %</label>
                      <input type="number" min="0" max="100" value={form.probability}
                        onChange={e=>setForm({...form,probability:e.target.value})} placeholder="50"/>
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Account Owner</label>
                      <select value={form.account_owner_id} onChange={e=>setForm({...form,account_owner_id:e.target.value})}>
                        <option value="">Unassigned</option>
                        {lookups?.employees.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Sourced By</label>
                      <select value={form.sourced_by_id} onChange={e=>setForm({...form,sourced_by_id:e.target.value})}>
                        <option value="">—</option>
                        {lookups?.employees.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Deal Source</label>
                      <select value={form.deal_source} onChange={e=>setForm({...form,deal_source:e.target.value})}>
                        <option value="">Select…</option>
                        {SOURCES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Expected Close Date</label>
                      <input type="date" value={form.close_date} onChange={e=>setForm({...form,close_date:e.target.value})}/>
                    </div>
                  </div>
                  {form.pipeline_stage === 'lost' && (
                    <div className="form-group">
                      <label>Lost Reason</label>
                      <select value={form.lost_reason} onChange={e=>setForm({...form,lost_reason:e.target.value})}>
                        <option value="">Select reason…</option>
                        {LOST_REASONS.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}
                      </select>
                    </div>
                  )}
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>TCV (₹)</label>
                    <input type="number" value={form.tcv} onChange={e=>setForm({...form,tcv:e.target.value})} placeholder="5000000"/>
                  </div>
                </div>
                <div className="form-group">
                  <label>Notes</label>
                  <textarea value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} rows={2}/>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving?'Saving…':editing?'Save':'Add Deal'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
