/**
 * FilesSection — list / attach / download / remove files for one record.
 *
 * Project documents (proposal, sow) are stored under their project:  /uploads/:projectId/:type/:id
 * Billing documents (po, invoice) aren't tied to one project and are PDF-only:  /uploads/entity/:type/:id
 */
import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, Upload, Paperclip, Download, X } from 'lucide-react'
import api from '../lib/api'

export type FileEntityType = 'proposal' | 'sow' | 'invoice' | 'po'

export interface DocFile {
  id: number; original_name: string; size: number; mime_type: string | null
  storage_provider: string; created_at: string; uploaded_by_name: string | null
}

const BILLING_TYPES: FileEntityType[] = ['po', 'invoice']

export function filesUrl(entityType: FileEntityType, entityId: number, projectId?: string | number) {
  return BILLING_TYPES.includes(entityType)
    ? `/uploads/entity/${entityType}/${entityId}`
    : `/uploads/${projectId}/${entityType}/${entityId}`
}

export function fmtSize(b: number) {
  if (b < 1024) return b + ' B'
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB'
  return (b / (1024 * 1024)).toFixed(1) + ' MB'
}

export async function downloadDocFile(f: Pick<DocFile, 'id' | 'original_name' | 'storage_provider'>) {
  if (f.storage_provider === 'local') {
    const resp = await api.get(`/uploads/download/${f.id}`, { responseType: 'blob' })
    const url = window.URL.createObjectURL(new Blob([resp.data], { type: String(resp.headers['content-type'] ?? '') || undefined }))
    const a = document.createElement('a'); a.href = url; a.download = f.original_name; a.click()
    window.URL.revokeObjectURL(url)
  } else {
    const { data } = await api.get(`/uploads/download/${f.id}`)
    if (data.url) window.open(data.url, '_blank')
  }
}

export function FilesSection({ entityType, entityId, projectId, readOnly = false, label = 'Attachments' }: {
  entityType: FileEntityType; entityId: number; projectId?: string | number; readOnly?: boolean; label?: string
}) {
  const qc      = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadErr, setUploadErr] = useState('')
  const queryKey = ['doc-files', entityType, entityId]
  const pdfOnly  = BILLING_TYPES.includes(entityType)
  const url      = filesUrl(entityType, entityId, projectId)

  const { data: files = [] } = useQuery<DocFile[]>({
    queryKey,
    queryFn: () => api.get(url).then(r => r.data),
    enabled: entityId > 0,
  })

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadErr('')
    if (pdfOnly && !file.name.toLowerCase().endsWith('.pdf')) {
      setUploadErr('Please choose a PDF file')
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      await api.post(url, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      qc.invalidateQueries({ queryKey })
      qc.invalidateQueries({ queryKey: ['billing'] })
    } catch (err: any) {
      setUploadErr(err.response?.data?.error || 'Upload failed')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function handleDelete(id: number) {
    if (!confirm('Remove this attachment?')) return
    try {
      await api.delete(`/uploads/${id}`)
      qc.invalidateQueries({ queryKey })
      qc.invalidateQueries({ queryKey: ['billing'] })
    } catch (err: any) {
      setUploadErr(err.response?.data?.error || 'Could not remove the file')
    }
  }

  if (entityId <= 0) return null

  return (
    <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
          <Paperclip size={13} /> {label} ({files.length})
        </span>
        {!readOnly && (
          <div>
            <input ref={fileRef} type="file" accept={pdfOnly ? 'application/pdf,.pdf' : undefined}
              style={{ display: 'none' }} onChange={handleUpload} />
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => fileRef.current?.click()} disabled={uploading}>
              <Upload size={12} />{uploading ? ' Uploading…' : pdfOnly ? ' Attach PDF' : ' Attach File'}
            </button>
          </div>
        )}
      </div>
      {uploadErr && <div style={{ color: '#dc2626', fontSize: 12, marginBottom: 6 }}>{uploadErr}</div>}
      {files.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {files.map(f => (
            <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px',
              background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12 }}>
              <FileText size={13} style={{ color: '#64748b', flexShrink: 0 }} />
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.original_name}</span>
              <span style={{ color: '#94a3b8', flexShrink: 0 }}>{fmtSize(f.size)}</span>
              <button type="button" className="btn btn-sm" style={{ height: 24, padding: '0 6px', background: 'transparent', border: 'none', color: '#2563eb' }}
                title="Download" onClick={() => downloadDocFile(f)}>
                <Download size={12} />
              </button>
              {!readOnly && (
                <button type="button" className="btn btn-sm" style={{ height: 24, padding: '0 6px', background: 'transparent', border: 'none', color: '#dc2626' }}
                  title="Remove" onClick={() => handleDelete(f.id)}>
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
