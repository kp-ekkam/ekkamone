/**
 * ProjectDocsPanel — reusable document management panel (Proposals / SOW / Invoices / Payments).
 * Used both in the standalone ProjectDocuments page and inline in the Projects modal.
 */
import { useState, useRef } from 'react'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import {
  FileText, FileCheck, Receipt, CreditCard,
  Plus, Pencil, Trash2, Upload, Paperclip, Download, X,
} from 'lucide-react'
import api from '../lib/api'

// ── types ─────────────────────────────────────────────────────────────────────

export interface Summary {
  project: { id: number; name: string; customer_name: string; tcv: number|null; stage: string; cloud_provider: string|null }
  proposalCount: number; sowCount: number; invoiceCount: number
  invoiced: number; collected: number; outstanding: number
}

interface Proposal { id: number; title: string; proposal_date: string|null; amount: number|null; status: string; notes: string|null; created_by_name: string|null }
interface SOW      { id: number; title: string; proposal_id: number|null; proposal_title: string|null; contract_date: string|null; contract_value: number|null; signed_date: string|null; status: string; notes: string|null }
interface Invoice  { id: number; sow_id: number|null; sow_title: string|null; invoice_number: string|null; invoice_date: string|null; due_date: string|null; amount: number; paid_amount: number; outstanding: number; status: string; notes: string|null }
interface Payment  { id: number; invoice_id: number; invoice_number: string|null; payment_date: string; amount: number; mode: string; reference: string|null; notes: string|null }
interface DocFile  { id: number; original_name: string; size: number; mime_type: string|null; storage_provider: string; created_at: string; uploaded_by_name: string|null }

export type DocTab = 'proposals' | 'sow' | 'invoices' | 'payments'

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

function fmtSize(b: number) {
  if (b < 1024) return b + ' B'
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB'
  return (b / (1024 * 1024)).toFixed(1) + ' MB'
}

// ── FilesSection ──────────────────────────────────────────────────────────────

export function FilesSection({ projectId, entityType, entityId }: {
  projectId: string | number; entityType: 'proposal' | 'sow' | 'invoice'; entityId: number
}) {
  const qc      = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadErr, setUploadErr] = useState('')
  const queryKey = ['doc-files', entityType, entityId]

  const { data: files = [] } = useQuery<DocFile[]>({
    queryKey,
    queryFn: () => api.get(`/uploads/${projectId}/${entityType}/${entityId}`).then(r => r.data),
    enabled: entityId > 0,
  })

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true); setUploadErr('')
    try {
      const fd = new FormData()
      fd.append('file', file)
      await api.post(`/uploads/${projectId}/${entityType}/${entityId}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      qc.invalidateQueries({ queryKey })
    } catch (err: any) {
      setUploadErr(err.response?.data?.error || 'Upload failed')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function handleDownload(f: DocFile) {
    if (f.storage_provider === 'local') {
      const resp = await api.get(`/uploads/download/${f.id}`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(new Blob([resp.data]))
      const a = document.createElement('a'); a.href = url; a.download = f.original_name; a.click()
      window.URL.revokeObjectURL(url)
    } else {
      const { data } = await api.get(`/uploads/download/${f.id}`)
      if (data.url) window.open(data.url, '_blank')
    }
  }

  async function handleDelete(id: number) {
    if (!confirm('Remove this attachment?')) return
    await api.delete(`/uploads/${id}`)
    qc.invalidateQueries({ queryKey })
  }

  if (entityId <= 0) return null

  return (
    <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
          <Paperclip size={13} /> Attachments ({files.length})
        </span>
        <div>
          <input ref={fileRef} type="file" style={{ display: 'none' }} onChange={handleUpload} />
          <button className="btn btn-sm btn-secondary" onClick={() => fileRef.current?.click()} disabled={uploading}>
            <Upload size={12} />{uploading ? ' Uploading…' : ' Attach File'}
          </button>
        </div>
      </div>
      {uploadErr && <div style={{ color: '#dc2626', fontSize: 12, marginBottom: 6 }}>{uploadErr}</div>}
      {files.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {files.map(f => (
            <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px',
              background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12 }}>
              <FileText size={13} style={{ color: '#64748b', flexShrink: 0 }} />
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#374151' }}>{f.original_name}</span>
              <span style={{ color: '#94a3b8', flexShrink: 0 }}>{fmtSize(f.size)}</span>
              <button className="btn btn-sm" style={{ height: 24, padding: '0 6px', background: 'transparent', border: 'none', color: '#2563eb' }}
                title="Download" onClick={() => handleDownload(f)}>
                <Download size={12} />
              </button>
              <button className="btn btn-sm" style={{ height: 24, padding: '0 6px', background: 'transparent', border: 'none', color: '#dc2626' }}
                title="Remove" onClick={() => handleDelete(f.id)}>
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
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

// ── INVOICES tab ──────────────────────────────────────────────────────────────

const INV_STATUSES = ['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'cancelled']
const EMPTY_INV    = { sow_id: '', invoice_number: '', invoice_date: '', due_date: '', amount: '', status: 'draft', notes: '' }

function InvoicesTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing]     = useState<Invoice | null>(null)
  const [form, setForm]           = useState(EMPTY_INV)

  const { data = [], isLoading } = useQuery<Invoice[]>({
    queryKey: ['invoices', projectId],
    queryFn: () => api.get(`/documents/${projectId}/invoices`).then(r => r.data),
  })
  const { data: sowList = [] } = useQuery<SOW[]>({
    queryKey: ['sow', projectId],
    queryFn: () => api.get(`/documents/${projectId}/sow`).then(r => r.data),
  })

  const save = useMutation({
    mutationFn: (f: typeof EMPTY_INV) => {
      const payload = { ...f, amount: f.amount ? parseFloat(f.amount) : null, sow_id: f.sow_id ? parseInt(f.sow_id) : null }
      return editing ? api.put(`/documents/${projectId}/invoices/${editing.id}`, payload)
                     : api.post(`/documents/${projectId}/invoices`, payload)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['invoices', projectId] }); qc.invalidateQueries({ queryKey: ['doc-summary', projectId] }); setShowModal(false) },
  })

  const del = useMutation({
    mutationFn: (id: number) => api.delete(`/documents/${projectId}/invoices/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['invoices', projectId] }); qc.invalidateQueries({ queryKey: ['doc-summary', projectId] }) },
  })
  const { prompt: confirmDelete, dialog: deleteDialog } = useConfirmDelete(id => del.mutate(id))

  const totalInvoiced    = data.reduce((s, i) => s + (i.amount || 0), 0)
  const totalOutstanding = data.reduce((s, i) => s + (i.outstanding || 0), 0)

  function openAdd() { setEditing(null); setForm(EMPTY_INV); setShowModal(true) }
  function openEdit(inv: Invoice) {
    setEditing(inv)
    setForm({ sow_id: inv.sow_id ? String(inv.sow_id) : '', invoice_number: inv.invoice_number||'', invoice_date: inv.invoice_date?.slice(0,10)||'', due_date: inv.due_date?.slice(0,10)||'', amount: String(inv.amount), status: inv.status, notes: inv.notes||'' })
    setShowModal(true)
  }

  return (
    <>
      {deleteDialog}
      {data.length > 0 && (
        <div style={{ display: 'flex', gap: 16, marginBottom: 12 }}>
          <div className="stat-card" style={{ padding: '8px 16px', margin: 0 }}><div className="label">Invoiced</div><div className="value" style={{ fontSize: 18 }}>{fmtINR(totalInvoiced)}</div></div>
          <div className="stat-card warning" style={{ padding: '8px 16px', margin: 0 }}><div className="label">Outstanding</div><div className="value" style={{ fontSize: 18 }}>{fmtINR(totalOutstanding)}</div></div>
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>{data.length} invoice{data.length !== 1 ? 's' : ''}</span>
        <button className="btn btn-primary btn-sm" onClick={openAdd}><Plus size={13} style={{ marginRight: 4 }} />New Invoice</button>
      </div>
      {isLoading ? <div className="empty">Loading…</div> : data.length === 0 ? (
        <div className="empty">No invoices yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Invoice #</th><th>Date</th><th style={{ textAlign: 'right' }}>Amount</th><th style={{ textAlign: 'right' }}>Outstanding</th><th>Status</th><th>Files</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map(inv => (
                <tr key={inv.id}>
                  <td style={{ fontWeight: 600, fontFamily: 'monospace', fontSize: 12 }}>{inv.invoice_number || `INV-${String(inv.id).padStart(4,'0')}`}</td>
                  <td>{fmtDate(inv.invoice_date)}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{fmtINR(inv.amount)}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', color: inv.outstanding > 0 ? '#d97706' : '#94a3b8' }}>{fmtINR(inv.outstanding)}</td>
                  <td><StatusPill status={inv.status} /></td>
                  <td><FileCount projectId={projectId} entityType="invoice" entityId={inv.id} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button className="btn btn-sm btn-secondary" onClick={() => openEdit(inv)}><Pencil size={12} /></button>
                      <button className="btn btn-sm btn-danger" onClick={() => confirmDelete(inv.id)}><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <DocModal title={editing ? 'Edit Invoice' : 'New Invoice'} onClose={() => setShowModal(false)}>
          <form onSubmit={e => { e.preventDefault(); save.mutate(form) }}>
            <div className="modal-body">
              <div className="form-row">
                <div className="form-group"><label>Invoice Number</label><input value={form.invoice_number} onChange={e => setForm({...form, invoice_number: e.target.value})} placeholder="INV-2026-001" /></div>
                <div className="form-group"><label>Amount (₹) *</label><input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} required /></div>
              </div>
              <div className="form-group"><label>Linked SOW</label>
                <select value={form.sow_id} onChange={e => setForm({...form, sow_id: e.target.value})}>
                  <option value="">— None —</option>
                  {sowList.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group"><label>Invoice Date</label><input type="date" value={form.invoice_date} onChange={e => setForm({...form, invoice_date: e.target.value})} /></div>
                <div className="form-group"><label>Due Date</label><input type="date" value={form.due_date} onChange={e => setForm({...form, due_date: e.target.value})} /></div>
              </div>
              <div className="form-group"><label>Status</label>
                <select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
                  {INV_STATUSES.map(s => <option key={s} value={s}>{s.replace(/_/g,' ')}</option>)}
                </select>
              </div>
              <div className="form-group"><label>Notes</label><textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} style={{ resize: 'vertical' }} /></div>
              {editing && <FilesSection projectId={projectId} entityType="invoice" entityId={editing.id} />}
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

// ── PAYMENTS tab ──────────────────────────────────────────────────────────────

const PAY_MODES  = ['bank_transfer', 'cheque', 'upi', 'cash', 'other']
const EMPTY_PAY  = { invoice_id: '', payment_date: '', amount: '', mode: 'bank_transfer', reference: '', notes: '' }

function PaymentsTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing]     = useState<Payment | null>(null)
  const [form, setForm]           = useState(EMPTY_PAY)

  const { data = [], isLoading } = useQuery<Payment[]>({
    queryKey: ['payments', projectId],
    queryFn: () => api.get(`/documents/${projectId}/payments`).then(r => r.data),
  })
  const { data: invoices = [] } = useQuery<Invoice[]>({
    queryKey: ['invoices', projectId],
    queryFn: () => api.get(`/documents/${projectId}/invoices`).then(r => r.data),
  })

  const save = useMutation({
    mutationFn: (f: typeof EMPTY_PAY) => {
      const payload = { ...f, amount: f.amount ? parseFloat(f.amount) : null, invoice_id: f.invoice_id ? parseInt(f.invoice_id) : null }
      return editing ? api.put(`/documents/${projectId}/payments/${editing.id}`, payload)
                     : api.post(`/documents/${projectId}/payments`, payload)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments', projectId] })
      qc.invalidateQueries({ queryKey: ['invoices', projectId] })
      qc.invalidateQueries({ queryKey: ['doc-summary', projectId] })
      setShowModal(false)
    },
  })

  const del = useMutation({
    mutationFn: (id: number) => api.delete(`/documents/${projectId}/payments/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments', projectId] })
      qc.invalidateQueries({ queryKey: ['invoices', projectId] })
      qc.invalidateQueries({ queryKey: ['doc-summary', projectId] })
    },
  })
  const { prompt: confirmDelete, dialog: deleteDialog } = useConfirmDelete(id => del.mutate(id))
  const totalCollected = data.reduce((s, p) => s + (p.amount || 0), 0)

  function openAdd() { setEditing(null); setForm(EMPTY_PAY); setShowModal(true) }
  function openEdit(p: Payment) {
    setEditing(p)
    setForm({ invoice_id: String(p.invoice_id), payment_date: p.payment_date?.slice(0,10)||'', amount: String(p.amount), mode: p.mode, reference: p.reference||'', notes: p.notes||'' })
    setShowModal(true)
  }

  return (
    <>
      {deleteDialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        {data.length > 0 && (
          <div className="stat-card success" style={{ padding: '8px 16px', margin: 0 }}>
            <div className="label">Total Collected</div>
            <div className="value" style={{ fontSize: 18 }}>{fmtINR(totalCollected)}</div>
          </div>
        )}
        <button className="btn btn-primary btn-sm" onClick={openAdd} style={{ marginLeft: 'auto' }}><Plus size={13} style={{ marginRight: 4 }} />Record Payment</button>
      </div>
      {isLoading ? <div className="empty">Loading…</div> : data.length === 0 ? (
        <div className="empty">No payments recorded yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Invoice #</th><th style={{ textAlign: 'right' }}>Amount</th><th>Mode</th><th>Reference</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map(p => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 600 }}>{fmtDate(p.payment_date)}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{p.invoice_number || `INV-${String(p.invoice_id).padStart(4,'0')}`}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#059669' }}>{fmtINR(p.amount)}</td>
                  <td style={{ fontSize: 12, textTransform: 'capitalize' }}>{p.mode.replace(/_/g,' ')}</td>
                  <td style={{ fontSize: 12, color: '#64748b' }}>{p.reference || '—'}</td>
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
        <DocModal title={editing ? 'Edit Payment' : 'Record Payment'} onClose={() => setShowModal(false)}>
          <form onSubmit={e => { e.preventDefault(); save.mutate(form) }}>
            <div className="modal-body">
              <div className="form-group"><label>Invoice *</label>
                <select value={form.invoice_id} onChange={e => setForm({...form, invoice_id: e.target.value})} required>
                  <option value="">— Select Invoice —</option>
                  {invoices.filter(i => i.status !== 'paid' && i.status !== 'cancelled').map(i => (
                    <option key={i.id} value={i.id}>
                      {i.invoice_number || `INV-${String(i.id).padStart(4,'0')}`} · {fmtINR(i.outstanding)} outstanding
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group"><label>Payment Date *</label><input type="date" value={form.payment_date} onChange={e => setForm({...form, payment_date: e.target.value})} required /></div>
                <div className="form-group"><label>Amount (₹) *</label><input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} required /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label>Mode</label>
                  <select value={form.mode} onChange={e => setForm({...form, mode: e.target.value})}>
                    {PAY_MODES.map(m => <option key={m} value={m}>{m.replace(/_/g,' ')}</option>)}
                  </select>
                </div>
                <div className="form-group"><label>Reference / UTR</label><input value={form.reference} onChange={e => setForm({...form, reference: e.target.value})} placeholder="UTR1234567890" /></div>
              </div>
              <div className="form-group"><label>Notes</label><textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} style={{ resize: 'vertical' }} /></div>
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
  projectId: string; entityType: 'proposal' | 'sow' | 'invoice'; entityId: number
}) {
  const { data: files = [] } = useQuery<DocFile[]>({
    queryKey: ['doc-files', entityType, entityId],
    queryFn: () => api.get(`/uploads/${projectId}/${entityType}/${entityId}`).then(r => r.data),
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

// ── Main panel (tabs) ─────────────────────────────────────────────────────────

const TABS: { key: DocTab; label: string; icon: any }[] = [
  { key: 'proposals', label: 'Proposals',      icon: FileText  },
  { key: 'sow',       label: 'SOW / Contract', icon: FileCheck },
  { key: 'invoices',  label: 'Invoices',       icon: Receipt   },
  { key: 'payments',  label: 'Payments',       icon: CreditCard},
]

export function ProjectDocsPanel({ projectId, defaultTab = 'proposals' }: { projectId: string; defaultTab?: DocTab }) {
  const [tab, setTab] = useState<DocTab>(defaultTab)

  const { data: summary } = useQuery<Summary>({
    queryKey: ['doc-summary', projectId],
    queryFn: () => api.get(`/documents/${projectId}/summary`).then(r => r.data),
    enabled: !!projectId,
  })

  const count = (key: DocTab) => {
    if (key === 'proposals') return summary?.proposalCount
    if (key === 'sow')       return summary?.sowCount
    if (key === 'invoices')  return summary?.invoiceCount
    return undefined
  }

  return (
    <div>
      {/* Financial summary strip */}
      {summary && (
        <div style={{ display: 'flex', gap: 20, padding: '10px 0 16px', borderBottom: '1px solid var(--border)', marginBottom: 16, flexWrap: 'wrap' }}>
          {[
            { label: 'TCV',         value: fmtINR(summary.project.tcv),    color: 'var(--text)' },
            { label: 'Invoiced',    value: fmtINR(summary.invoiced),        color: 'var(--text)' },
            { label: 'Collected',   value: fmtINR(summary.collected),       color: '#059669'     },
            { label: 'Outstanding', value: fmtINR(summary.outstanding),     color: summary.outstanding > 0 ? '#d97706' : '#94a3b8' },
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
        {TABS.map(t => {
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
      {tab === 'invoices'  && <InvoicesTab  projectId={projectId} />}
      {tab === 'payments'  && <PaymentsTab  projectId={projectId} />}
    </div>
  )
}
