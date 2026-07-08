import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import api from '../lib/api'
import { formatINR, formatDate } from '../lib/format'
import { Plus, Eye, Pencil, CheckCircle } from 'lucide-react'

const STAGES = ['Qualified Lead','Proposal Sent','Negotiation','Won','Lost']
const OPP_TYPES = ['Cloud Consulting','Cloud Migration','Cloud Greenfield Implementation','Data Engineering & Analytics','Application Development','Managed Services - Infra','Platform Services']
const SOURCES = ['Referral','Inbound','Outbound','Partner']

const stageBadge: Record<string,string> = {
  'Qualified Lead':'badge-blue','Proposal Sent':'badge-yellow',
  'Negotiation':'badge-purple','Won':'badge-green','Lost':'badge-gray',
}

const empty = { company_name:'',contact_name:'',contact_email:'',contact_phone:'',opportunity_title:'',opportunity_type:'',estimated_value:'',expected_close_date:'',stage:'Qualified Lead',source:'',notes:'' }

export default function Prospects() {
  const qc = useQueryClient()
  const [filterStage, setFilterStage] = useState('')
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState<any>(empty)
  const [editId, setEditId] = useState<number|null>(null)
  const [convertId, setConvertId] = useState<number|null>(null)
  const [convertForm, setConvertForm] = useState({ contract_start:'',contract_end:'',contract_value:'',contract_type:'Fixed' })

  const { data=[], isLoading } = useQuery({
    queryKey:['prospects', filterStage],
    queryFn: ()=>api.get(`/prospects${filterStage?`?stage=${encodeURIComponent(filterStage)}`:''}`).then(r=>r.data),
  })

  const save = useMutation({
    mutationFn: (body:any)=>editId?api.put(`/prospects/${editId}`,body):api.post('/prospects',body),
    onSuccess: ()=>{ qc.invalidateQueries({queryKey:['prospects']}); closeModal() },
  })
  const convert = useMutation({
    mutationFn: ({id,body}:{id:number,body:any})=>api.post(`/prospects/${id}/convert`,body),
    onSuccess: ()=>{ qc.invalidateQueries({queryKey:['prospects']}); qc.invalidateQueries({queryKey:['clients']}); setConvertId(null) },
  })

  function openCreate() { setForm({...empty}); setEditId(null); setModal(true) }
  function openEdit(r:any) { setForm({...r,estimated_value:r.estimated_value||'',expected_close_date:r.expected_close_date?.split('T')[0]||''}); setEditId(r.id); setModal(true) }
  function closeModal() { setModal(false); setForm(empty); setEditId(null) }

  function submit(e:any) {
    e.preventDefault()
    save.mutate({ ...form, estimated_value: form.estimated_value||null, expected_close_date: form.expected_close_date||null })
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="filters">
          <select value={filterStage} onChange={e=>setFilterStage(e.target.value)}>
            <option value="">All Stages</option>
            {STAGES.map(s=><option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={15}/>Add Prospect</button>
      </div>

      <div className="card">
        <div className="card-header"><h3>Prospects</h3><span className="badge badge-blue">{data.length}</span></div>
        <div className="table-wrap">
          {isLoading ? <div className="empty">Loading…</div> : data.length===0 ? (
            <div className="empty"><p>No prospects found.</p></div>
          ) : (
            <table>
              <thead><tr><th>Company</th><th>Opportunity</th><th>Type</th><th>Stage</th><th style={{textAlign:'right'}}>Est. Value</th><th>Close Date</th><th></th></tr></thead>
              <tbody>
                {data.map((r:any)=>(
                  <tr key={r.id}>
                    <td style={{fontWeight:600}}>{r.company_name}</td>
                    <td className="text-muted">{r.opportunity_title}</td>
                    <td><span className="badge badge-gray" style={{fontSize:10}}>{r.opportunity_type}</span></td>
                    <td><span className={`badge ${stageBadge[r.stage]||'badge-gray'}`}>{r.stage}</span></td>
                    <td style={{textAlign:'right'}}>{formatINR(r.estimated_value)}</td>
                    <td className="text-muted text-sm">{formatDate(r.expected_close_date)}</td>
                    <td>
                      <div className="flex gap-2">
                        <button className="btn btn-sm btn-secondary" onClick={()=>openEdit(r)}><Pencil size={12}/></button>
                        {!['Won','Lost'].includes(r.stage) && (
                          <button className="btn btn-sm btn-primary" title="Convert to Client" onClick={()=>{ setConvertId(r.id); setConvertForm({contract_start:'',contract_end:'',contract_value:r.estimated_value||'',contract_type:'Fixed'}) }}><CheckCircle size={12}/>Win</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {modal && (
        <div className="modal-overlay" onClick={e=>e.target===e.currentTarget&&closeModal()}>
          <div className="modal">
            <h2>{editId?'Edit':'Add'} Prospect</h2>
            <form onSubmit={submit} style={{display:'flex',flexDirection:'column',gap:14}}>
              <div className="form-row">
                <div className="form-group">
                  <label>Company Name *</label>
                  <input required value={form.company_name} onChange={e=>setForm({...form,company_name:e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Contact Name</label>
                  <input value={form.contact_name} onChange={e=>setForm({...form,contact_name:e.target.value})} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Contact Email</label>
                  <input type="email" value={form.contact_email} onChange={e=>setForm({...form,contact_email:e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Contact Phone</label>
                  <input value={form.contact_phone} onChange={e=>setForm({...form,contact_phone:e.target.value})} />
                </div>
              </div>
              <div className="form-group">
                <label>Opportunity Title *</label>
                <input required value={form.opportunity_title} onChange={e=>setForm({...form,opportunity_title:e.target.value})} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Opportunity Type *</label>
                  <select required value={form.opportunity_type} onChange={e=>setForm({...form,opportunity_type:e.target.value})}>
                    <option value="">Select…</option>
                    {OPP_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Stage</label>
                  <select value={form.stage} onChange={e=>setForm({...form,stage:e.target.value})}>
                    {STAGES.map(s=><option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Estimated Value (₹)</label>
                  <input type="number" min="0" value={form.estimated_value} onChange={e=>setForm({...form,estimated_value:e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Expected Close Date</label>
                  <input type="date" value={form.expected_close_date} onChange={e=>setForm({...form,expected_close_date:e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Source</label>
                  <select value={form.source} onChange={e=>setForm({...form,source:e.target.value})}>
                    <option value="">—</option>
                    {SOURCES.map(s=><option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label>Notes</label>
                <textarea value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} rows={3} />
              </div>
              <div className="form-actions">
                <button type="button" className="btn btn-secondary" onClick={closeModal}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending?'Saving…':'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {convertId && (
        <div className="modal-overlay">
          <div className="modal">
            <h2>Convert to Client</h2>
            <p className="text-muted text-sm" style={{marginBottom:16}}>This will mark the prospect as Won and create a client record.</p>
            <form onSubmit={e=>{ e.preventDefault(); convert.mutate({id:convertId,body:{...convertForm,contract_value:convertForm.contract_value||null}}) }}
              style={{display:'flex',flexDirection:'column',gap:14}}>
              <div className="form-row">
                <div className="form-group"><label>Contract Start</label><input type="date" value={convertForm.contract_start} onChange={e=>setConvertForm({...convertForm,contract_start:e.target.value})} /></div>
                <div className="form-group"><label>Contract End</label><input type="date" value={convertForm.contract_end} onChange={e=>setConvertForm({...convertForm,contract_end:e.target.value})} /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label>Contract Value (₹)</label><input type="number" min="0" value={convertForm.contract_value} onChange={e=>setConvertForm({...convertForm,contract_value:e.target.value})} /></div>
                <div className="form-group"><label>Contract Type</label>
                  <select value={convertForm.contract_type} onChange={e=>setConvertForm({...convertForm,contract_type:e.target.value})}>
                    <option>Fixed</option><option>T&M</option><option>Retainer</option>
                  </select>
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn btn-secondary" onClick={()=>setConvertId(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={convert.isPending}>{convert.isPending?'Converting…':'Convert to Client'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
