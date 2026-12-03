/**
 * Edit one project — shared by the Projects list and the Project detail page.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

export interface ProjectRecord {
  id: number; customer_id: number; customer_name: string
  name: string; revenue_type: string | null; project_type: string | null
  revenue_type_id: number | null; project_type_id: number | null
  cloud_provider: string | null
  funding_tags: string | null   // MySQL SET; UI treats the first value as the Incentive
  customer_deal_source: string | null
  customer_distributor: string | null
  stage: string; tcv: number | null; start_date: string | null; end_date: string | null
  notes: string | null; lead_gen_date: string | null
  account_owner?: string | null; sourced_by?: string | null
}
interface Lookup { id: number; name: string }
export interface Stage { code: string; label: string; sort_order: number }
export interface ProjectLookups { revenue_types: Lookup[]; project_types: Lookup[]; customers: Lookup[]; project_stages: Stage[] }

export const CLOUD_PROVIDERS = ['AWS', 'Azure', 'GCP', 'Multi-Cloud', 'Other']
export const CLOUD_ICON: Record<string, string> = {
  AWS: '🟠', Azure: '🔵', GCP: '🟢', 'Multi-Cloud': '🌐', Other: '☁️',
}
export const INCENTIVE_OPTIONS = ['ECIF', 'Pre-Assessment', 'Post-Assessment', 'POC'] as const
export const STAGE_BADGE: Record<string, string> = { prospect: 'warning', strong_prospect: 'blue', won: 'success', lost: 'danger' }
export const firstIncentive = (tags: string | null) => tags ? tags.split(',')[0].trim() : ''

export function useProjectLookups() {
  return useQuery<ProjectLookups>({
    queryKey: ['project-lookups'],
    queryFn: () => api.get('/projects/lookups').then(r => r.data),
  })
}

/** Refresh everything that shows project fields after an edit. */
export function invalidateProjectViews(qc: ReturnType<typeof useQueryClient>, id?: number) {
  qc.invalidateQueries({ queryKey: ['projects'] })
  qc.invalidateQueries({ queryKey: ['revenue-grid'] })
  qc.invalidateQueries({ queryKey: ['billing'] })
  if (id != null) {
    qc.invalidateQueries({ queryKey: ['project', String(id)] })
    qc.invalidateQueries({ queryKey: ['doc-summary', String(id)] })
  }
}

const formFrom = (p: ProjectRecord) => ({
  customer_id: String(p.customer_id), name: p.name,
  revenue_type_id: p.revenue_type_id ? String(p.revenue_type_id) : '',
  project_type_id: p.project_type_id ? String(p.project_type_id) : '',
  cloud_provider: p.cloud_provider || '',
  incentive: firstIncentive(p.funding_tags),
  stage: p.stage,
  tcv: p.tcv ? String(p.tcv) : '',
  start_date: p.start_date?.slice(0, 10) || '',
  end_date: p.end_date?.slice(0, 10) || '',
  notes: p.notes || '',
  lead_gen_date: p.lead_gen_date?.slice(0, 10) || '',
})

export default function ProjectEditModal({ project, onClose, onSaved }: {
  project: ProjectRecord; onClose: () => void; onSaved?: () => void
}) {
  const qc = useQueryClient()
  const { data: lookups } = useProjectLookups()
  const [form, setForm] = useState(() => formFrom(project))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const stages = lookups?.project_stages ?? []
  // Active customers, plus the current one in case it has since been made inactive
  const customerList = lookups?.customers ?? []
  const customers = customerList.some(c => c.id === project.customer_id)
    ? customerList
    : [{ id: project.customer_id, name: project.customer_name }, ...customerList]

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!form.customer_id || !form.name.trim()) { setError('Customer and project name are required'); return }
    setSaving(true); setError('')
    try {
      const { incentive, ...rest } = form
      await api.put(`/projects/${project.id}`, {
        ...rest,
        customer_id: parseInt(form.customer_id),
        revenue_type_id: form.revenue_type_id ? parseInt(form.revenue_type_id) : null,
        project_type_id: form.project_type_id ? parseInt(form.project_type_id) : null,
        tcv: form.tcv ? parseFloat(form.tcv) : null,
        lead_gen_date: form.lead_gen_date || null,
        funding_tags: incentive || null,
      })
      invalidateProjectViews(qc, project.id)
      onSaved?.()
      onClose()
    } catch (err: any) { setError(err.response?.data?.error || 'Save failed') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Edit Project #{project.id}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={save}>
          <div className="modal-body">
            {error && <div className="error-msg">{error}</div>}
            <div className="form-row">
              <div className="form-group">
                <label>Customer *</label>
                <select value={form.customer_id} onChange={e => setForm({ ...form, customer_id: e.target.value })} required>
                  <option value="">Select customer…</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Project Name *</label>
                <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Revenue Type</label>
                <select value={form.revenue_type_id} onChange={e => setForm({ ...form, revenue_type_id: e.target.value })}>
                  <option value="">Select…</option>
                  {lookups?.revenue_types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Project Type</label>
                <select value={form.project_type_id} onChange={e => setForm({ ...form, project_type_id: e.target.value })}>
                  <option value="">Select…</option>
                  {lookups?.project_types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Cloud OEM</label>
                <select value={form.cloud_provider} onChange={e => setForm({ ...form, cloud_provider: e.target.value })}>
                  <option value="">— Not specified —</option>
                  {CLOUD_PROVIDERS.map(cp => <option key={cp} value={cp}>{CLOUD_ICON[cp]} {cp}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Incentive</label>
                <select value={form.incentive} onChange={e => setForm({ ...form, incentive: e.target.value })}>
                  <option value="">— None —</option>
                  {INCENTIVE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>TCV (₹)</label>
                <input type="number" value={form.tcv} onChange={e => setForm({ ...form, tcv: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Stage</label>
                <select value={form.stage} onChange={e => setForm({ ...form, stage: e.target.value })}>
                  {stages.map(s => <option key={s.code} value={s.code}>{s.label}</option>)}
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Start Date</label>
                <input type="date" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} />
              </div>
              <div className="form-group">
                <label>End Date</label>
                <input type="date" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Lead Gen Date</label>
                <input type="date" value={form.lead_gen_date} onChange={e => setForm({ ...form, lead_gen_date: e.target.value })} />
              </div>
              <div className="form-group" />
            </div>
            <div className="form-group">
              <label>Notes</label>
              <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2} />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
