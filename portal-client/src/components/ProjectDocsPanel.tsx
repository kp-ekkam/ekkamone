/**
 * ProjectDocsPanel — a project's documents: Proposals, SOW / Contract, and a read-only
 * Billing view (PO lines + invoices from the POs & Invoices module).
 * Used both in the standalone ProjectDocuments page and inline in the Projects modal.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { FileText, FileCheck, Receipt, Plus, Pencil, Trash2, Paperclip, ExternalLink } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import { FilesSection, filesUrl, type DocFile } from './FilesSection'
import {
  LINE_TYPE_LABEL, STATUS_META, fmtMoney, fmtDate as fmtBillingDate,
  type POLine, type Invoice as BillingInvoice,
} from '../lib/billing'

export { FilesSection }

// ── types ─────────────────────────────────────────────────────────────────────

export interface Summary {
  project: { id: number; name: string; customer_name: string; tcv: number|null; stage: string; cloud_provider: string|null }
  proposalCount: number; sowCount: number; invoiceCount: number
  invoiced: number; collected: number; outstanding: number
  committed: number; unbilled: number
}

interface Proposal { id: number; title: string; proposal_date: string|null; amount: number|null; status: string; notes: string|null; created_by_name: string|null }
interface SOW      { id: number; title: string; proposal_id: number|null; proposal_title: string|null; contract_date: string|null; contract_value: number|null; signed_date: string|null; status: string; notes: string|null }

export type DocTab = 'proposals' | 'sow' | 'billing'

// ── helpers ───────────────────────────────────────────────────────────────────

export const fmtINR  = (v: number|null) => v != null ? '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 }) : '—'
export const fmtDate = (d: string|null) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

const STATUS_COLOR: Record<string, string> = {
  draft: '#94a3b8', sent: '#2563eb', accepted: '#059669', rejected: '#dc2626',
  signed: '#059669', expired: '#f59e0b',
  partially_paid: '#d97706', paid: '#059669', overdue: '#dc2626', cancelled: '#94a3b8',
  bank_transfer: '#2563eb', cheque: '#7c3aed', upi: '#059669', cash: '#d97706',
}
function StatusPill({ status }: { status: string }) {
  const color = STATUS_COLOR[status] ?? '#94a3b8'
  return (
    <span style={{ display: 'inline-block', padding: '2px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700,
      background: color + '20', color, textTransform: 'capitalize', whiteSpace: 'nowrap' }}>
      {status.replace(/_/g, ' ')}
    </span>
  )
}

// ── inner Modal shell ─────────────────────────────────────────────────────────

function DocModal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 580 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header"><h3>{title}</h3><button className="modal-close" onClick={onClose}>×</button></div>
        {children}
      </div>
    </div>
  )
}

// ── confirm-delete hook ───────────────────────────────────────────────────────

function useConfirmDelete(onDelete: (id: number) => void) {
  const [pendingId, setPendingId] = useState<number | null>(null)
  const prompt = (id: number) => setPendingId(id)
  const dialog = pendingId != null ? (
    <div className="modal-overlay" onClick={() => setPendingId(null)}>
      <div className="modal" style={{ maxWidth: 360 }} onClick={e => e.stopPropagation()}>
        <div className="modal-body" style={{ textAlign: 'center', padding: '24px' }}>
          <p style={{ marginBottom: 18, color: '#374151' }}>Delete this record? This cannot be undone.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button className="btn btn-secondary" onClick={() => setPendingId(null)}>Cancel</button>
            <button className="btn btn-danger" onClick={() => { onDelete(pendingId!); setPendingId(null) }}>Delete</button>
          </div>
        </div>
      </div>
    </div>
  ) : null
  return { prompt, dialog }
}

// ── PROPOSALS tab ─────────────────────────────────────────────────────────────

const PROPOSAL_STATUSES = ['draft', 'sent', 'accepted', 'rejected']
const EMPTY_PROPOSAL = { title: '', proposal_date: '', amount: '', status: 'draft', notes: '' }

function ProposalsTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing]     = useState<Proposal | null>(null)
  const [form, setForm]           = useState(EMPTY_PROPOSAL)

  const { data = [], isLoading } = useQuery<Proposal[]>({
    queryKey: ['proposals', projectId],
    queryFn: () => api.get(`/documents/${projectId}/proposals`).then(r => r.data),
  })

  const save = useMutation({
    mutationFn: (f: typeof EMPTY_PROPOSAL) => {
      const payload = { ...f, amount: f.amount ? parseFloat(f.amount) : null }
      return editing ? api.put(`/documents/${projectId}/proposals/${editing.id}`, payload)
                     : api.post(`/documents/${projectId}/proposals`, payload)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['proposals', projectId] }); qc.invalidateQueries({ queryKey: ['doc-summary', projectId] }); setShowModal(false) },
  })

  const del = useMutation({
    mutationFn: (id: number) => api.delete(`/documents/${projectId}/proposals/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['proposals', projectId] }); qc.invalidateQueries({ queryKey: ['doc-summary', projectId] }) },
  })
  const { prompt: confirmDelete, dialog: deleteDialog } = useConfirmDelete(id => del.mutate(id))

  function openAdd()  { setEditing(null); setForm(EMPTY_PROPOSAL); setShowModal(true) }
  function openEdit(p: Proposal) {
    setEditing(p)
    setForm({ title: p.title, proposal_date: p.proposal_date?.slice(0,10)||'', amount: p.amount!=null?String(p.amount):'', status: p.status, notes: p.notes||'' })
    setShowModal(true)
  }

  return (
    <>
      {deleteDialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>{data.length} proposal{data.length !== 1 ? 's' : ''}</span>
        <button className="btn btn-primary btn-sm" onClick={openAdd}><Plus size={13} style={{ marginRight: 4 }} />New Proposal</button>
      </div>
      {isLoading ? <div className="empty">Loading…</div> : data.length === 0 ? (
        <div className="empty">No proposals yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Title</th><th>Date</th><th style={{ textAlign: 'right' }}>Amount</th><th>Status</th><th>Files</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map(p => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 600 }}>{p.title}</td>
                  <td>{fmtDate(p.proposal_date)}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{fmtINR(p.amount)}</td>
                  <td><StatusPill status={p.status} /></td>
                  <td><FileCount projectId={projectId} entityType="proposal" entityId={p.id} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button className="btn btn-sm btn-secondary" onClick={() => openEdit(p)}><Pencil size={12} /></button>
                      <button className="btn btn-sm btn-danger" onClick={() => confirmDelete(p.id)}><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <DocModal title={editing ? 'Edit Proposal' : 'New Proposal'} onClose={() => setShowModal(false)}>
          <form onSubmit={e => { e.preventDefault(); save.mutate(form) }}>
            <div className="modal-body">
              <div className="form-group"><label>Title *</label><input value={form.title} onChange={e => setForm({...form, title: e.target.value})} required /></div>
              <div className="form-row">
                <div className="form-group"><label>Proposal Date</label><input type="date" value={form.proposal_date} onChange={e => setForm({...form, proposal_date: e.target.value})} /></div>
                <div className="form-group"><label>Amount (₹)</label><input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></div>
              </div>
              <div className="form-group"><label>Status</label>
                <select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
                  {PROPOSAL_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="form-group"><label>Notes</label><textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} style={{ resize: 'vertical' }} /></div>
              {editing && <FilesSection projectId={projectId} entityType="proposal" entityId={editing.id} />}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </DocModal>
      )}
    </>
  )
}

// ── SOW tab ───────────────────────────────────────────────────────────────────

const SOW_STATUSES  = ['draft', 'sent', 'signed', 'expired']
const EMPTY_SOW     = { title: '', proposal_id: '', contract_date: '', contract_value: '', signed_date: '', status: 'draft', notes: '' }

function SOWTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing]     = useState<SOW | null>(null)
  const [form, setForm]           = useState(EMPTY_SOW)

  const { data = [], isLoading } = useQuery<SOW[]>({
    queryKey: ['sow', projectId],
    queryFn: () => api.get(`/documents/${projectId}/sow`).then(r => r.data),
  })
  const { data: proposals = [] } = useQuery<Proposal[]>({
    queryKey: ['proposals', projectId],
    queryFn: () => api.get(`/documents/${projectId}/proposals`).then(r => r.data),
  })

  const save = useMutation({
    mutationFn: (f: typeof EMPTY_SOW) => {
      const payload = { ...f, contract_value: f.contract_value ? parseFloat(f.contract_value) : null, proposal_id: f.proposal_id ? parseInt(f.proposal_id) : null }
      return editing ? api.put(`/documents/${projectId}/sow/${editing.id}`, payload)
                     : api.post(`/documents/${projectId}/sow`, payload)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sow', projectId] }); qc.invalidateQueries({ queryKey: ['doc-summary', projectId] }); setShowModal(false) },
  })

  const del = useMutation({
    mutationFn: (id: number) => api.delete(`/documents/${projectId}/sow/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sow', projectId] }); qc.invalidateQueries({ queryKey: ['doc-summary', projectId] }) },
  })
  const { prompt: confirmDelete, dialog: deleteDialog } = useConfirmDelete(id => del.mutate(id))

  function openAdd()  { setEditing(null); setForm(EMPTY_SOW); setShowModal(true) }
  function openEdit(s: SOW) {
    setEditing(s)
    setForm({ title: s.title, proposal_id: s.proposal_id ? String(s.proposal_id) : '', contract_date: s.contract_date?.slice(0,10)||'', contract_value: s.contract_value!=null?String(s.contract_value):'', signed_date: s.signed_date?.slice(0,10)||'', status: s.status, notes: s.notes||'' })
    setShowModal(true)
  }

  return (
    <>
      {deleteDialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>{data.length} contract{data.length !== 1 ? 's' : ''}</span>
        <button className="btn btn-primary btn-sm" onClick={openAdd}><Plus size={13} style={{ marginRight: 4 }} />New SOW</button>
      </div>
      {isLoading ? <div className="empty">Loading…</div> : data.length === 0 ? (
        <div className="empty">No contracts yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Title</th><th>Contract Date</th><th style={{ textAlign: 'right' }}>Value</th><th>Status</th><th>Files</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map(s => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 600 }}>{s.title}</td>
                  <td>{fmtDate(s.contract_date)}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{fmtINR(s.contract_value)}</td>
                  <td><StatusPill status={s.status} /></td>
                  <td><FileCount projectId={projectId} entityType="sow" entityId={s.id} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button className="btn btn-sm btn-secondary" onClick={() => openEdit(s)}><Pencil size={12} /></button>
                      <button className="btn btn-sm btn-danger" onClick={() => confirmDelete(s.id)}><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <DocModal title={editing ? 'Edit SOW / Contract' : 'New SOW / Contract'} onClose={() => setShowModal(false)}>
          <form onSubmit={e => { e.preventDefault(); save.mutate(form) }}>
            <div className="modal-body">
              <div className="form-group"><label>Title *</label><input value={form.title} onChange={e => setForm({...form, title: e.target.value})} required /></div>
              <div className="form-group"><label>Linked Proposal</label>
                <select value={form.proposal_id} onChange={e => setForm({...form, proposal_id: e.target.value})}>
                  <option value="">— None —</option>
                  {proposals.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group"><label>Contract Date</label><input type="date" value={form.contract_date} onChange={e => setForm({...form, contract_date: e.target.value})} /></div>
                <div className="form-group"><label>Value (₹)</label><input type="number" value={form.contract_value} onChange={e => setForm({...form, contract_value: e.target.value})} /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label>Signed Date</label><input type="date" value={form.signed_date} onChange={e => setForm({...form, signed_date: e.target.value})} /></div>
                <div className="form-group"><label>Status</label>
                  <select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
                    {SOW_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group"><label>Notes</label><textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} style={{ resize: 'vertical' }} /></div>
              {editing && <FilesSection projectId={projectId} entityType="sow" entityId={editing.id} />}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </DocModal>
      )}
    </>
  )
}

// ── FileCount badge ───────────────────────────────────────────────────────────

function FileCount({ projectId, entityType, entityId }: {
  projectId: string; entityType: 'proposal' | 'sow'; entityId: number
}) {
  const { data: files = [] } = useQuery<DocFile[]>({
    queryKey: ['doc-files', entityType, entityId],
    queryFn: () => api.get(filesUrl(entityType, entityId, projectId)).then(r => r.data),
    staleTime: 30000,
  })
  if (files.length === 0) return <span style={{ color: '#94a3b8', fontSize: 12 }}>—</span>
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600,
      color: '#2563eb', background: '#eff6ff', borderRadius: 10, padding: '1px 8px' }}>
      <Paperclip size={10} />{files.length}
    </span>
  )
}

// ── BILLING tab (read-only — managed in POs & Invoices) ─────────────────────

interface ProjectBilling {
  lines: POLine[]
  invoices: BillingInvoice[]
}

function BillingTab({ projectId }: { projectId: string }) {
  const { data, isLoading } = useQuery<ProjectBilling>({
    queryKey: ['billing', 'project', projectId],
    queryFn: () => api.get(`/billing/project/${projectId}`).then(r => r.data),
  })
  const money: React.CSSProperties = { textAlign: 'right', fontFamily: 'monospace', whiteSpace: 'nowrap' }

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>POs and invoices are managed in POs &amp; Invoices. Amounts here are this project's pre-tax share.</span>
        <Link to="/billing" className="btn btn-sm btn-secondary"><ExternalLink size={12} style={{ marginRight: 4 }} />Open POs &amp; Invoices</Link>
      </div>
      {isLoading ? <div className="empty">Loading…</div> : !data || data.lines.length === 0 ? (
        <div className="empty">No PO is linked to this project yet.</div>
      ) : (<>
        <div style={{ fontWeight: 700, fontSize: 12, margin: '4px 0 6px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>PO lines</div>
        <div className="table-wrap" style={{ marginBottom: 16 }}>
          <table>
            <thead><tr><th>PO</th><th>Line</th><th style={{ textAlign: 'right' }}>Committed</th><th style={{ textAlign: 'right' }}>Invoiced</th><th style={{ textAlign: 'right' }}>PO outstanding</th><th>Status</th></tr></thead>
            <tbody>
              {data.lines.map(l => (
                <tr key={l.id}>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{l.po_number}</td>
                  <td>{l.description || LINE_TYPE_LABEL[l.line_type]}<div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{LINE_TYPE_LABEL[l.line_type]}</div></td>
                  <td style={money}>{l.open_ended ? <span style={{ color: 'var(--text-muted)' }}>open-ended</span> : fmtMoney(l.committed_amount, l.currency)}</td>
                  <td style={money}>{fmtMoney(l.invoiced, l.currency)}</td>
                  <td style={{ ...money, color: l.over_billed ? '#dc2626' : (l.unbilled ?? 0) > 0 ? '#d97706' : 'var(--text-muted)' }}>
                    {l.unbilled == null ? '—' : l.over_billed ? `${fmtMoney(-l.unbilled, l.currency)} over` : fmtMoney(l.unbilled, l.currency)}
                  </td>
                  <td><span className={`badge badge-${l.po_status === 'active' ? 'success' : 'neutral'}`} style={{ textTransform: 'capitalize' }}>{l.po_status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ fontWeight: 700, fontSize: 12, margin: '4px 0 6px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Invoices</div>
        {data.invoices.length === 0 ? <div className="empty">No invoices yet.</div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Invoice</th><th>Date</th><th style={{ textAlign: 'right' }}>This project</th><th style={{ textAlign: 'right' }}>Invoice total</th><th style={{ textAlign: 'right' }}>Balance</th><th style={{ textAlign: 'right' }}>Age</th><th>Status</th></tr></thead>
              <tbody>
                {data.invoices.map(i => (
                  <tr key={i.id} style={{ opacity: i.is_cancelled ? 0.55 : 1 }}>
                    <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{i.invoice_number}</td>
                    <td style={{ fontSize: 12 }}>{fmtBillingDate(i.invoice_date)}</td>
                    <td style={money}>{fmtMoney(i.project_amount ?? 0, i.currency)}</td>
                    <td style={money}>{fmtMoney(i.total_amount, i.currency)}</td>
                    <td style={{ ...money, color: i.balance > 0 ? '#d97706' : 'var(--text-muted)' }}>{i.balance > 0 ? fmtMoney(i.balance, i.currency) : '—'}</td>
                    <td style={money}>{i.age_days != null ? `${i.age_days}d` : '—'}</td>
                    <td><span className={`badge badge-${STATUS_META[i.status].badge}`}>{STATUS_META[i.status].label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>)}
    </>
  )
}

// ── Main panel (tabs) ─────────────────────────────────────────────────────────

const TABS: { key: DocTab; label: string; icon: any; permission?: string }[] = [
  { key: 'proposals', label: 'Proposals',      icon: FileText  },
  { key: 'sow',       label: 'SOW / Contract', icon: FileCheck },
  { key: 'billing',   label: 'Billing',        icon: Receipt, permission: 'view_billing' },
]

export function ProjectDocsPanel({ projectId, defaultTab = 'proposals' }: { projectId: string; defaultTab?: DocTab }) {
  const { hasPermission } = useAuth()
  const tabs = TABS.filter(t => !t.permission || hasPermission(t.permission))
  const [tab, setTab] = useState<DocTab>(tabs.some(t => t.key === defaultTab) ? defaultTab : 'proposals')
  const canSeeBilling = hasPermission('view_billing')

  const { data: summary } = useQuery<Summary>({
    queryKey: ['doc-summary', projectId],
    queryFn: () => api.get(`/documents/${projectId}/summary`).then(r => r.data),
    enabled: !!projectId,
  })

  const count = (key: DocTab) => {
    if (key === 'proposals') return summary?.proposalCount
    if (key === 'sow')       return summary?.sowCount
    if (key === 'billing')   return summary?.invoiceCount
    return undefined
  }

  return (
    <div>
      {/* Financial summary strip */}
      {summary && (
        <div style={{ display: 'flex', gap: 20, padding: '10px 0 16px', borderBottom: '1px solid var(--border)', marginBottom: 16, flexWrap: 'wrap' }}>
          {[
            { label: 'TCV',            value: fmtINR(summary.project.tcv), color: 'var(--text)' },
            ...(canSeeBilling ? [
              { label: 'PO committed',   value: fmtINR(summary.committed),  color: 'var(--text)' },
              { label: 'Invoiced',       value: fmtINR(summary.invoiced),   color: 'var(--text)' },
              { label: 'Settled',        value: fmtINR(summary.collected),  color: '#059669'     },
              { label: 'Unpaid',         value: fmtINR(summary.outstanding), color: summary.outstanding > 0 ? '#d97706' : '#94a3b8' },
              { label: 'PO outstanding', value: fmtINR(summary.unbilled),   color: summary.unbilled > 0 ? '#2563eb' : '#94a3b8' },
            ] : []),
          ].map(({ label, value, color }) => (
            <div key={label}>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: '#94a3b8', marginBottom: 2 }}>{label}</div>
              <div style={{ fontWeight: 700, fontFamily: 'monospace', color }}>{value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Tab strip */}
      <div style={{ display: 'flex', borderBottom: '2px solid var(--border)', marginBottom: 16 }}>
        {tabs.map(t => {
          const Icon = t.icon
          const c    = count(t.key)
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              style={{
                display: 'flex', alignItems: 'center', gap: 5,
                padding: '8px 16px', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                background: 'transparent', marginBottom: -2,
                borderBottom: tab === t.key ? '2px solid var(--amber)' : '2px solid transparent',
                color: tab === t.key ? 'var(--amber)' : 'var(--text-muted)',
              }}>
              <Icon size={13} />{t.label}
              {c != null && c > 0 && (
                <span style={{ background: tab === t.key ? 'var(--amber)' : '#e2e8f0', color: tab === t.key ? '#fff' : '#64748b', borderRadius: 10, fontSize: 10, padding: '1px 5px', fontWeight: 700 }}>
                  {c}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {tab === 'proposals' && <ProposalsTab projectId={projectId} />}
      {tab === 'sow'       && <SOWTab       projectId={projectId} />}
      {tab === 'billing'   && <BillingTab   projectId={projectId} />}
    </div>
  )
}
