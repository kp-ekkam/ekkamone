import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import { formatINR, formatDate } from '../lib/format'

export default function Clients() {
  const { data=[], isLoading } = useQuery({
    queryKey:['clients'],
    queryFn: ()=>api.get('/clients').then(r=>r.data),
  })

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <h3>Clients</h3>
          <span className="badge badge-green">{data.length} active</span>
        </div>
        <div className="table-wrap">
          {isLoading ? <div className="empty">Loading…</div> : data.length===0 ? (
            <div className="empty"><p>No clients yet. Convert a prospect to get started.</p></div>
          ) : (
            <table>
              <thead><tr><th>Company</th><th>Contact</th><th>Contract Type</th><th style={{textAlign:'right'}}>Value</th><th>Start</th><th>End</th><th>Account Manager</th><th>Status</th></tr></thead>
              <tbody>
                {data.map((c:any)=>(
                  <tr key={c.id}>
                    <td style={{fontWeight:600}}>{c.company_name}</td>
                    <td>
                      <div>{c.contact_name}</div>
                      <div className="text-muted text-sm">{c.contact_email}</div>
                    </td>
                    <td>{c.contract_type ? <span className="badge badge-blue">{c.contract_type}</span> : '—'}</td>
                    <td style={{textAlign:'right',fontWeight:600}}>{formatINR(c.contract_value)}</td>
                    <td className="text-muted text-sm">{formatDate(c.contract_start)}</td>
                    <td className="text-muted text-sm">{formatDate(c.contract_end)}</td>
                    <td className="text-muted">{c.account_manager_name||'—'}</td>
                    <td><span className={`badge ${c.status==='active'?'badge-green':'badge-gray'}`}>{c.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
