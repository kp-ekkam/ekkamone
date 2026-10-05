import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { formatDate } from '../lib/format'
import { Plus, UserX, UserCheck, Key, Shield, Trash2, Check, Pencil, Database, Zap } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import type { Role } from '../contexts/AuthContext'

type UserRow = { id: number; name: string; email: string; role: Role; status: string; created_at: string }
type PermRow  = { slug: string; label: string }
type RoleRow  = { name: string; description: string|null; is_builtin: boolean; permissions: string[] }

const BUILTIN_ROLES = ['admin', 'finance', 'sales', 'viewer']

const ROLES: { value: Role; label: string; desc: string }[] = [
  { value: 'admin',   label: 'Admin',   desc: 'Full access — all pages, user management' },
  { value: 'finance', label: 'Finance', desc: 'Dashboard, Revenue, Expenses, P&L, Reports' },
  { value: 'sales',   label: 'Sales',   desc: 'Dashboard, Sales Engine, Projects, Customers, Employees' },
  { value: 'viewer',  label: 'Viewer',  desc: 'Dashboard and Reports only (read-only)' },
]

function roleBadgeClass(role: string) {
  return { admin: 'badge-danger', finance: 'badge-blue', sales: 'badge-success', viewer: 'badge-neutral' }[role] ?? 'badge-neutral'
}

const emptyForm = { name: '', email: '', password: '', role: 'viewer' as Role }

// ── Roles & Permissions panel ───────────────────────────────────────────────

function RolesPanel() {
  const qc = useQueryClient()
  const [createModal, setCreateModal] = useState(false)
  const [editModal, setEditModal]     = useState<RoleRow | null>(null)
  const [newRoleForm, setNewRoleForm] = useState({ name: '', description: '' })
  const [selected, setSelected]       = useState<Set<string>>(new Set())
  const [err, setErr] = useState('')

  const { data: allPerms = [] } = useQuery<PermRow[]>({
    queryKey: ['rbac-permissions'],
    queryFn: () => api.get('/rbac/permissions').then(r => r.data),
  })
  const { data: roles = [], isLoading } = useQuery<RoleRow[]>({
    queryKey: ['rbac-roles'],
    queryFn: () => api.get('/rbac/roles').then(r => r.data),
  })

  const createRole = useMutation({
    mutationFn: (body: any) => api.post('/rbac/roles', body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rbac-roles'] }); setCreateModal(false); setNewRoleForm({ name: '', description: '' }); setSelected(new Set()); setErr('') },
    onError: (e: any) => setErr(e?.response?.data?.error || 'Error creating role'),
  })

  const setPerms = useMutation({
    mutationFn: ({ name, permissions }: { name: string; permissions: string[] }) =>
      api.put(`/rbac/roles/${name}/permissions`, { permissions }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rbac-roles'] }); setEditModal(null) },
    onError: (e: any) => setErr(e?.response?.data?.error || 'Error saving permissions'),
  })

  const deleteRole = useMutation({
    mutationFn: (name: string) => api.delete(`/rbac/roles/${name}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rbac-roles'] }),
  })

  function openEdit(role: RoleRow) {
    setSelected(new Set(role.permissions))
    setEditModal(role)
    setErr('')
  }

  function togglePerm(slug: string) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(slug)) next.delete(slug); else next.add(slug)
      return next
    })
  }

  // Group permissions by prefix for readability
  const permGroups = allPerms.reduce<Record<string, PermRow[]>>((acc, p) => {
    const group = p.slug.split(':')[0] ?? 'other'
    if (!acc[group]) acc[group] = []
    acc[group].push(p)
    return acc
  }, {})

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
        <button className="btn btn-primary" onClick={() => { setNewRoleForm({ name: '', description: '' }); setSelected(new Set()); setErr(''); setCreateModal(true) }}>
          <Plus size={14} style={{ marginRight: 4 }} />New Role
        </button>
      </div>

      {isLoading ? <div className="empty">Loading…</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {roles.map(role => (
            <div key={role.name} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '14px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Shield size={16} style={{ color: { admin:'#dc2626', finance:'#2563eb', sales:'#059669', viewer:'#94a3b8' }[role.name] ?? 'var(--amber)' }} />
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{role.name}</span>
                  {role.is_builtin && <span className="badge badge-neutral" style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.05em' }}>built-in</span>}
                  {role.description && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{role.description}</span>}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-sm btn-secondary" onClick={() => openEdit(role)}>
                    <Pencil size={12} style={{ marginRight: 4 }} />Edit Permissions
                  </button>
                  {!role.is_builtin && (
                    <button className="btn btn-sm btn-danger" onClick={() => { if (confirm(`Delete role "${role.name}"? Users will be moved to Viewer.`)) deleteRole.mutate(role.name) }}>
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
              <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {role.permissions.length === 0
                  ? <span style={{ fontSize: 12, color: '#94a3b8' }}>No permissions assigned</span>
                  : role.permissions.map(p => (
                    <span key={p} style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 4, padding: '2px 8px', fontSize: 11, fontFamily: 'monospace', color: '#374151' }}>
                      {p}
                    </span>
                  ))
                }
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Role Modal */}
      {createModal && (
        <div className="modal-overlay" onClick={() => setCreateModal(false)}>
          <div className="modal" style={{ maxWidth: 620 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>Create Custom Role</h3><button className="modal-close" onClick={() => setCreateModal(false)}>×</button></div>
            <form onSubmit={e => { e.preventDefault(); createRole.mutate({ ...newRoleForm, permissions: [...selected] }) }}>
              <div className="modal-body">
                {err && <div className="error-msg">{err}</div>}
                <div className="form-row">
                  <div className="form-group"><label>Role Name *</label><input required value={newRoleForm.name} onChange={e => setNewRoleForm({...newRoleForm, name: e.target.value})} placeholder="e.g. manager" /></div>
                  <div className="form-group"><label>Description</label><input value={newRoleForm.description} onChange={e => setNewRoleForm({...newRoleForm, description: e.target.value})} placeholder="Brief description" /></div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10, color: '#374151' }}>Permissions</div>
                <PermissionPicker allPerms={allPerms} permGroups={permGroups} selected={selected} onToggle={togglePerm} />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setCreateModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={createRole.isPending}>{createRole.isPending ? 'Creating…' : 'Create Role'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Permissions Modal */}
      {editModal && (
        <div className="modal-overlay" onClick={() => setEditModal(null)}>
          <div className="modal" style={{ maxWidth: 620 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>Permissions — {editModal.name}</h3><button className="modal-close" onClick={() => setEditModal(null)}>×</button></div>
            <div className="modal-body">
              {err && <div className="error-msg">{err}</div>}
              <PermissionPicker allPerms={allPerms} permGroups={permGroups} selected={selected} onToggle={togglePerm} />
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setEditModal(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={setPerms.isPending}
                onClick={() => setPerms.mutate({ name: editModal.name, permissions: [...selected] })}>
                {setPerms.isPending ? 'Saving…' : 'Save Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PermissionPicker({ allPerms, permGroups, selected, onToggle }: {
  allPerms: PermRow[]; permGroups: Record<string, PermRow[]>; selected: Set<string>; onToggle: (s: string) => void
}) {
  const selectAll   = () => allPerms.forEach(p => { if (!selected.has(p.slug)) onToggle(p.slug) })
  const deselectAll = () => allPerms.forEach(p => { if (selected.has(p.slug))  onToggle(p.slug) })

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button type="button" className="btn btn-sm btn-secondary" onClick={selectAll}>Select All</button>
        <button type="button" className="btn btn-sm btn-secondary" onClick={deselectAll}>Deselect All</button>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', alignSelf: 'center' }}>{selected.size} of {allPerms.length} selected</span>
      </div>
      {Object.entries(permGroups).map(([group, perms]) => (
        <div key={group} style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94a3b8', marginBottom: 6 }}>{group}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {perms.map(p => {
              const on = selected.has(p.slug)
              return (
                <button type="button" key={p.slug} onClick={() => onToggle(p.slug)}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    padding: '4px 10px', borderRadius: 6, fontSize: 12, cursor: 'pointer',
                    border: `1.5px solid ${on ? 'var(--primary)' : '#e2e8f0'}`,
                    background: on ? 'rgba(37,99,235,.08)' : '#fff',
                    color: on ? 'var(--primary)' : '#64748b', fontFamily: 'monospace',
                  }}>
                  {on && <Check size={11} />}
                  {p.slug}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Lookups panel ───────────────────────────────────────────────────────────

type LookupTable = 'revenue_types' | 'project_types' | 'deal_sources'
type LookupRow = { id: number; name: string; code?: string; label?: string }

const LOOKUP_TABS: { key: LookupTable; label: string; description: string; readOnly?: boolean }[] = [
  { key: 'revenue_types', label: 'Revenue Types', description: 'Types of revenue (e.g. Managed Services, T&M)' },
  { key: 'project_types', label: 'Project Types', description: 'Categories of project (e.g. Implementation, Support)' },
  { key: 'deal_sources',  label: 'Deal Sources',  description: 'Source of lead / opportunity (e.g. Inside Sales, Referrals)' },
]

type AllLookups = {
  revenue_types: LookupRow[]; project_types: LookupRow[]
  deal_sources: LookupRow[]
  project_stages: { code: string; label: string; sort_order: number }[]
}

function LookupsPanel() {
  const qc = useQueryClient()
  const [activeType, setActiveType] = useState<LookupTable>('revenue_types')
  const [newName, setNewName] = useState('')
  const [saving, setSaving] = useState(false)

  const { data: lookups } = useQuery<AllLookups>({
    queryKey: ['project-lookups'],
    queryFn: () => api.get('/projects/lookups').then(r => r.data),
  })

  async function addLookup() {
    if (!newName.trim()) return
    setSaving(true)
    try {
      await api.post(`/projects/lookups/${activeType}`, { name: newName.trim() })
      qc.invalidateQueries({ queryKey: ['project-lookups'] })
      setNewName('')
    } finally { setSaving(false) }
  }

  async function removeLookup(id: number) {
    if (!confirm('Remove this entry? It will be unlinked from existing records.')) return
    await api.delete(`/projects/lookups/${activeType}/${id}`)
    qc.invalidateQueries({ queryKey: ['project-lookups'] })
  }

  const list: LookupRow[] = lookups?.[activeType] ?? []
  const activeMeta = LOOKUP_TABS.find(t => t.key === activeType)!

  return (
    <div>
      {/* Tab strip */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 20 }}>
        {LOOKUP_TABS.map(t => (
          <button key={t.key} onClick={() => { setActiveType(t.key); setNewName('') }}
            className={`btn btn-sm ${activeType === t.key ? 'btn-primary' : 'btn-secondary'}`}>
            {t.label}
            <span style={{ marginLeft: 6, background: activeType === t.key ? 'rgba(255,255,255,.25)' : '#e2e8f0', borderRadius: 10, padding: '0 6px', fontSize: 11 }}>
              {lookups?.[t.key]?.length ?? 0}
            </span>
          </button>
        ))}
      </div>

      {/* Project Stages — read-only display (these drive Kanban state machine) */}
      {activeType === 'revenue_types' && lookups?.project_stages && lookups.project_stages.length > 0 && (
        <div style={{ marginBottom: 20, padding: '10px 14px', background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: '#64748b' }}>
          <span style={{ fontWeight: 600, color: '#374151', marginRight: 8 }}>Project Stages (system):</span>
          {lookups.project_stages.map(s => (
            <span key={s.code} style={{ display: 'inline-block', marginRight: 6, padding: '1px 8px', borderRadius: 4, background: '#e2e8f0', color: '#374151', fontSize: 11, fontWeight: 600 }}>
              {s.label}
            </span>
          ))}
        </div>
      )}

      <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 14 }}>{activeMeta.description}</div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, maxWidth: 480 }}>
        <input value={newName} onChange={e => setNewName(e.target.value)}
          placeholder={`Add new ${activeMeta.label.toLowerCase().replace(/s$/, '')}…`}
          style={{ flex: 1 }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLookup() } }} />
        <button className="btn btn-primary" onClick={addLookup} disabled={saving || !newName.trim()}>Add</button>
      </div>

      <div className="table-wrap" style={{ maxWidth: 480 }}>
        <table>
          <thead><tr><th>#</th><th>Name</th><th style={{ width: 80 }}>Action</th></tr></thead>
          <tbody>
            {list.map((t, i) => (
              <tr key={t.id}>
                <td style={{ color: '#94a3b8', width: 32 }}>{i + 1}</td>
                <td style={{ fontWeight: 500 }}>{t.name}</td>
                <td>
                  <button className="btn btn-sm" style={{ color: '#ef4444', background: 'transparent', border: 'none' }}
                    onClick={() => removeLookup(t.id)}>Remove</button>
                </td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={3} style={{ color: '#94a3b8', textAlign: 'center' }}>No entries yet</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Cloud Accounts (Storage) panel ──────────────────────────────────────────

type CloudAccount = {
  id: number; name: string; provider: 's3' | 'azure';
  s3_bucket: string | null; s3_region: string | null; s3_access_key_id: string | null; s3_secret_key: string | null;
  az_connection_string: string | null; az_container: string | null;
  is_active: number; created_at: string;
}

const EMPTY_ACCOUNT = { name: '', provider: 's3' as 's3' | 'azure', s3_bucket: '', s3_region: 'ap-south-1', s3_access_key_id: '', s3_secret_key: '', az_connection_string: '', az_container: '' }

function StoragePanel() {
  const qc = useQueryClient()
  const [modal, setModal] = useState<{ mode: 'new' } | { mode: 'edit'; account: CloudAccount } | null>(null)
  const [form, setForm] = useState(EMPTY_ACCOUNT)
  const [err, setErr] = useState('')

  const { data: accounts = [], isLoading } = useQuery<CloudAccount[]>({
    queryKey: ['cloud-accounts'],
    queryFn: () => api.get('/cloud-accounts').then(r => r.data),
  })

  const createAccount = useMutation({
    mutationFn: (body: typeof EMPTY_ACCOUNT) => api.post('/cloud-accounts', body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['cloud-accounts'] }); setModal(null); setErr('') },
    onError: (e: any) => setErr(e?.response?.data?.error || 'Error'),
  })

  const updateAccount = useMutation({
    mutationFn: ({ id, body }: { id: number; body: typeof EMPTY_ACCOUNT }) => api.put(`/cloud-accounts/${id}`, body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['cloud-accounts'] }); setModal(null); setErr('') },
    onError: (e: any) => setErr(e?.response?.data?.error || 'Error'),
  })

  const deleteAccount = useMutation({
    mutationFn: (id: number) => api.delete(`/cloud-accounts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cloud-accounts'] }),
  })

  const activateAccount = useMutation({
    mutationFn: (id: number) => api.post(`/cloud-accounts/${id}/activate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cloud-accounts'] }),
  })

  function openNew() {
    setForm(EMPTY_ACCOUNT)
    setErr('')
    setModal({ mode: 'new' })
  }

  function openEdit(a: CloudAccount) {
    setForm({
      name: a.name, provider: a.provider,
      s3_bucket: a.s3_bucket || '', s3_region: a.s3_region || 'ap-south-1',
      s3_access_key_id: a.s3_access_key_id || '', s3_secret_key: a.s3_secret_key || '••••••••',
      az_connection_string: a.az_connection_string || '••••••••', az_container: a.az_container || '',
    })
    setErr('')
    setModal({ mode: 'edit', account: a })
  }

  function submitForm(e: React.FormEvent) {
    e.preventDefault()
    if (modal?.mode === 'new') createAccount.mutate(form)
    else if (modal?.mode === 'edit') updateAccount.mutate({ id: modal.account.id, body: form })
  }

  function f(key: keyof typeof EMPTY_ACCOUNT, val: string) {
    setForm(prev => ({ ...prev, [key]: val }))
  }

  const isOpen = modal !== null
  const isPending = createAccount.isPending || updateAccount.isPending

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          The active account is used for all document uploads. Buckets must be pre-created in S3 or Azure.
        </span>
        <button className="btn btn-primary" onClick={openNew}>
          <Plus size={14} style={{ marginRight: 4 }} />New Cloud Account
        </button>
      </div>

      {isLoading ? <div className="empty">Loading…</div> : accounts.length === 0 ? (
        <div className="empty" style={{ padding: '40px 0', color: '#94a3b8' }}>
          No cloud accounts configured — files will be stored locally on the server.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {accounts.map(a => (
            <div key={a.id} style={{
              border: `1.5px solid ${a.is_active ? 'var(--amber)' : 'var(--border)'}`,
              borderRadius: 8, padding: '12px 16px',
              background: a.is_active ? 'rgba(245,158,11,.04)' : 'var(--bg)',
              display: 'flex', alignItems: 'center', gap: 12,
            }}>
              <Database size={16} style={{ color: a.is_active ? 'var(--amber)' : 'var(--text-muted)', flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{a.name}</span>
                  <span style={{
                    fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em',
                    padding: '2px 7px', borderRadius: 4,
                    background: a.provider === 's3' ? '#fef3c7' : '#eff6ff',
                    color: a.provider === 's3' ? '#92400e' : '#1e40af',
                  }}>
                    {a.provider === 's3' ? 'Amazon S3' : 'Azure Blob'}
                  </span>
                  {!!a.is_active && (
                    <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', padding: '2px 7px', borderRadius: 4, background: '#d1fae5', color: '#065f46' }}>
                      Active
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
                  {a.provider === 's3'
                    ? `${a.s3_bucket || '—'} · ${a.s3_region || '—'}`
                    : `Container: ${a.az_container || '—'}`}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                {!a.is_active && (
                  <button className="btn btn-sm btn-secondary" title="Set as active"
                    onClick={() => activateAccount.mutate(a.id)}>
                    <Zap size={12} style={{ marginRight: 3 }} />Activate
                  </button>
                )}
                <button className="btn btn-sm btn-secondary" onClick={() => openEdit(a)} title="Edit">
                  <Pencil size={12} />
                </button>
                <button className="btn btn-sm btn-danger"
                  onClick={() => { if (confirm(`Delete "${a.name}"?`)) deleteAccount.mutate(a.id) }}
                  title="Delete">
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* New / Edit Cloud Account Modal */}
      {isOpen && (
        <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) setModal(null) }}>
          <div className="modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{modal.mode === 'new' ? 'New Cloud Account' : `Edit — ${(modal as any).account.name}`}</h3>
              <button className="modal-close" onClick={() => setModal(null)}>×</button>
            </div>
            <form onSubmit={submitForm}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {err && <div className="error-msg">{err}</div>}

                <div className="form-group">
                  <label style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#94a3b8' }}>NAME</label>
                  <input required value={form.name} onChange={e => f('name', e.target.value)}
                    placeholder="e.g. Production AWS" autoFocus />
                </div>

                {/* Amazon S3 section */}
                <div style={{
                  border: `1.5px solid ${form.provider === 's3' ? 'var(--amber)' : 'var(--border)'}`,
                  borderRadius: 8, padding: '12px 14px',
                  background: form.provider === 's3' ? 'rgba(245,158,11,.03)' : 'transparent',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#92400e' }}>Amazon S3</span>
                    <button type="button" onClick={() => f('provider', 's3')}
                      style={{
                        padding: '3px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: 'pointer', border: 'none',
                        background: form.provider === 's3' ? 'var(--amber)' : '#e2e8f0',
                        color: form.provider === 's3' ? '#fff' : '#64748b',
                      }}>
                      {form.provider === 's3' ? '✓ Selected' : 'Use this'}
                    </button>
                  </div>
                  <div className="form-row" style={{ marginBottom: 10 }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#94a3b8' }}>REGION</label>
                      <select value={form.s3_region} onChange={e => f('s3_region', e.target.value)}>
                        <option value="">— Select region —</option>
                        <optgroup label="Asia Pacific">
                          <option value="ap-south-1">ap-south-1 — Mumbai</option>
                          <option value="ap-south-2">ap-south-2 — Hyderabad</option>
                          <option value="ap-southeast-1">ap-southeast-1 — Singapore</option>
                          <option value="ap-southeast-2">ap-southeast-2 — Sydney</option>
                          <option value="ap-northeast-1">ap-northeast-1 — Tokyo</option>
                          <option value="ap-northeast-2">ap-northeast-2 — Seoul</option>
                          <option value="ap-east-1">ap-east-1 — Hong Kong</option>
                        </optgroup>
                        <optgroup label="US">
                          <option value="us-east-1">us-east-1 — N. Virginia</option>
                          <option value="us-east-2">us-east-2 — Ohio</option>
                          <option value="us-west-1">us-west-1 — N. California</option>
                          <option value="us-west-2">us-west-2 — Oregon</option>
                        </optgroup>
                        <optgroup label="Europe">
                          <option value="eu-west-1">eu-west-1 — Ireland</option>
                          <option value="eu-west-2">eu-west-2 — London</option>
                          <option value="eu-central-1">eu-central-1 — Frankfurt</option>
                          <option value="eu-north-1">eu-north-1 — Stockholm</option>
                        </optgroup>
                        <optgroup label="Middle East &amp; Africa">
                          <option value="me-south-1">me-south-1 — Bahrain</option>
                          <option value="me-central-1">me-central-1 — UAE</option>
                          <option value="af-south-1">af-south-1 — Cape Town</option>
                        </optgroup>
                      </select>
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#94a3b8' }}>BUCKET</label>
                      <input value={form.s3_bucket} onChange={e => f('s3_bucket', e.target.value)} placeholder="my-docs-bucket" />
                    </div>
                  </div>
                  <div className="form-group" style={{ marginBottom: 10 }}>
                    <label style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#94a3b8' }}>ACCESS KEY ID</label>
                    <input value={form.s3_access_key_id} onChange={e => f('s3_access_key_id', e.target.value)} placeholder="AKIAIOSFODNN7EXAMPLE" />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#94a3b8' }}>SECRET ACCESS KEY</label>
                    <input type="password" value={form.s3_secret_key} onChange={e => f('s3_secret_key', e.target.value)} placeholder="••••••••" />
                  </div>
                </div>

                {/* Azure Blob Storage section */}
                <div style={{
                  border: `1.5px solid ${form.provider === 'azure' ? 'var(--amber)' : 'var(--border)'}`,
                  borderRadius: 8, padding: '12px 14px',
                  background: form.provider === 'azure' ? 'rgba(245,158,11,.03)' : 'transparent',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#1e40af' }}>Azure Blob Storage</span>
                    <button type="button" onClick={() => f('provider', 'azure')}
                      style={{
                        padding: '3px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: 'pointer', border: 'none',
                        background: form.provider === 'azure' ? 'var(--amber)' : '#e2e8f0',
                        color: form.provider === 'azure' ? '#fff' : '#64748b',
                      }}>
                      {form.provider === 'azure' ? '✓ Selected' : 'Use this'}
                    </button>
                  </div>
                  <div className="form-row" style={{ marginBottom: 0 }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#94a3b8' }}>CONNECTION STRING</label>
                      <input type="password" value={form.az_connection_string} onChange={e => f('az_connection_string', e.target.value)}
                        placeholder="DefaultEndpointsProtocol=https;AccountName=…" />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#94a3b8' }}>CONTAINER</label>
                      <input value={form.az_container} onChange={e => f('az_container', e.target.value)} placeholder="documents" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isPending}>
                  {isPending ? 'Saving…' : modal.mode === 'new' ? 'Create' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Main Admin page ──────────────────────────────────────────────────────────

export default function Admin() {
  const { user: me } = useAuth()
  const qc = useQueryClient()

  const [activeTab, setActiveTab] = useState<'users' | 'roles' | 'lookups' | 'storage'>('users')
  const [addModal,  setAddModal]  = useState(false)
  const [roleModal, setRoleModal] = useState<UserRow | null>(null)
  const [pwModal,   setPwModal]   = useState(false)
  const [resetUser, setResetUser] = useState<UserRow | null>(null)

  const [form, setForm]           = useState(emptyForm)
  const [selectedRole, setSelectedRole] = useState<Role>('viewer')
  const [newPw, setNewPw]         = useState('')
  const [changePwForm, setChangePwForm] = useState({ current: '', next: '' })
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const { data: users = [], isLoading } = useQuery<UserRow[]>({
    queryKey: ['users'],
    queryFn: () => api.get('/users').then(r => r.data),
  })

  // Fetch all roles (including custom) for the user create/change-role dropdowns
  const { data: allRoles = [] } = useQuery<RoleRow[]>({
    queryKey: ['rbac-roles'],
    queryFn: () => api.get('/rbac/roles').then(r => r.data),
  })

  const create = useMutation({
    mutationFn: (body: any) => api.post('/users', body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setAddModal(false); setForm(emptyForm); setErr('') },
    onError:   (e: any) => setErr(e?.response?.data?.error || 'Error creating user'),
  })

  const updateRole = useMutation({
    mutationFn: ({ id, role }: { id: number; role: Role }) => api.put(`/users/${id}`, { role }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setRoleModal(null); setMsg('Role updated. The user must sign out and sign back in for changes to take effect.') },
    onError:   (e: any) => setErr(e?.response?.data?.error || 'Error'),
  })

  const toggle = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => api.put(`/users/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  })

  const resetPw = useMutation({
    mutationFn: ({ id, pw }: { id: number; pw: string }) => api.post(`/users/${id}/reset-password`, { newPassword: pw }),
    onSuccess: () => { setResetUser(null); setNewPw(''); setMsg('Password reset successfully.') },
    onError:   (e: any) => setErr(e?.response?.data?.error || 'Error'),
  })

  const changePw = useMutation({
    mutationFn: () => api.post('/auth/change-password', { currentPassword: changePwForm.current, newPassword: changePwForm.next }),
    onSuccess: () => { setMsg('Password changed.'); setChangePwForm({ current: '', next: '' }); setPwModal(false) },
    onError:   (e: any) => setErr(e?.response?.data?.error || 'Error'),
  })

  return (
    <div>
      {msg && <div className="success-msg" style={{ marginBottom: 16 }}>{msg} <button style={{ float:'right', background:'none', border:'none', cursor:'pointer', color:'inherit' }} onClick={() => setMsg('')}>×</button></div>}

      {/* Tab strip */}
      <div style={{ display: 'flex', borderBottom: '2px solid var(--border)', marginBottom: 20 }}>
        {([['users','Users'],['roles','Roles & Permissions'],['lookups','Lookups'],['storage','Storage']] as const).map(([key, label]) => (
          <button key={key} onClick={() => setActiveTab(key as any)}
            style={{ padding: '10px 22px', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, background: 'transparent',
              borderBottom: activeTab === key ? '2px solid var(--amber)' : '2px solid transparent',
              color: activeTab === key ? 'var(--amber)' : 'var(--text-muted)', marginBottom: -2 }}>
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'roles' && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="card-header"><h3>Roles & Permissions</h3><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Manage built-in and custom roles</span></div>
          <div style={{ padding: '0 20px 20px' }}><RolesPanel /></div>
        </div>
      )}

      {activeTab === 'lookups' && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="card-header"><h3>Lookup Tables</h3><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Manage Revenue Types and Project Types</span></div>
          <div style={{ padding: '16px 20px 20px' }}><LookupsPanel /></div>
        </div>
      )}

      {activeTab === 'storage' && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Database size={16} style={{ color: 'var(--text-muted)' }} />
              <h3>Storage Settings</h3>
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Configure where uploaded documents are stored (S3 / Azure / Local)</span>
          </div>
          <div style={{ padding: '16px 20px 20px' }}><StoragePanel /></div>
        </div>
      )}

      {activeTab === 'users' && <><div className="card">
        <div className="card-header">
          <h3>Users ({users.filter(u => u.status === 'active').length} active)</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-secondary btn-sm" onClick={() => { setErr(''); setPwModal(true) }}>
              <Key size={13} /> Change My Password
            </button>
            <button className="btn btn-primary" onClick={() => { setErr(''); setAddModal(true) }}>
              <Plus size={15} /> Add User
            </button>
          </div>
        </div>
        <div className="table-wrap">
          {isLoading ? <div className="empty">Loading…</div> : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th style={{ textAlign: 'center' }}>Role</th>
                  <th style={{ textAlign: 'center' }}>Status</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id} style={{ opacity: u.status === 'active' ? 1 : 0.55 }}>
                    <td style={{ fontWeight: 600 }}>
                      {u.name}
                      {u.id === me?.id && <span className="badge badge-blue" style={{ marginLeft: 6, fontSize: 10 }}>You</span>}
                    </td>
                    <td style={{ color: '#64748b', fontSize: 13 }}>{u.email}</td>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`badge ${roleBadgeClass(u.role)}`} style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em', cursor: u.id !== me?.id ? 'pointer' : 'default' }}
                        title={u.id !== me?.id ? 'Click to change role' : ''}
                        onClick={() => { if (u.id !== me?.id) { setSelectedRole(u.role); setRoleModal(u); setErr('') } }}>
                        {u.role}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`badge ${u.status === 'active' ? 'badge-success' : 'badge-neutral'}`}>{u.status}</span>
                    </td>
                    <td style={{ fontSize: 12, color: '#94a3b8' }}>{formatDate(u.created_at)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {u.id !== me?.id && (
                          <button className="btn btn-sm btn-secondary" title="Change role"
                            onClick={() => { setSelectedRole(u.role); setRoleModal(u); setErr('') }}>
                            <Shield size={12} />
                          </button>
                        )}
                        <button className="btn btn-sm btn-secondary" title="Reset password"
                          onClick={() => { setResetUser(u); setNewPw(''); setErr('') }}>
                          <Key size={12} />
                        </button>
                        {u.id !== me?.id && (
                          <button
                            className={`btn btn-sm ${u.status === 'active' ? 'btn-danger' : 'btn-primary'}`}
                            onClick={() => toggle.mutate({ id: u.id, status: u.status === 'active' ? 'inactive' : 'active' })}
                          >
                            {u.status === 'active'
                              ? <><UserX size={12} /> Deactivate</>
                              : <><UserCheck size={12} /> Activate</>}
                          </button>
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

      {/* Add User Modal */}
      {addModal && (
        <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) { setAddModal(false); setErr('') } }}>
          <div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add User</h3>
              <button className="modal-close" onClick={() => { setAddModal(false); setErr('') }}>×</button>
            </div>
            <form onSubmit={e => { e.preventDefault(); setErr(''); create.mutate(form) }}>
              <div className="modal-body">
                {err && <div className="error-msg">{err}</div>}
                <div className="form-row">
                  <div className="form-group">
                    <label>Full Name *</label>
                    <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="John Doe" />
                  </div>
                  <div className="form-group">
                    <label>Email *</label>
                    <input type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="john@company.com" />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Password * (min 8 chars)</label>
                    <input type="password" required minLength={8} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Role *</label>
                    <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value as Role })}>
                      {allRoles.map(r => <option key={r.name} value={r.name}>{r.name}{r.description ? ` — ${r.description}` : ''}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => { setAddModal(false); setErr('') }}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create User'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Role Modal */}
      {roleModal && (
        <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) setRoleModal(null) }}>
          <div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Change Role — {roleModal.name}</h3>
              <button className="modal-close" onClick={() => setRoleModal(null)}>×</button>
            </div>
            <div className="modal-body">
              {err && <div className="error-msg">{err}</div>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {allRoles.map(r => (
                  <label key={r.name} style={{
                    display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 14px',
                    border: `2px solid ${selectedRole === r.name ? 'var(--primary)' : '#e2e8f0'}`,
                    borderRadius: 8, cursor: 'pointer',
                    background: selectedRole === r.name ? 'rgba(37,99,235,.04)' : '#fff'
                  }}>
                    <input type="radio" name="role" value={r.name} checked={selectedRole === r.name}
                      onChange={() => setSelectedRole(r.name as Role)} style={{ marginTop: 2 }} />
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                        <span className={`badge ${roleBadgeClass(r.name)}`} style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{r.name}</span>
                        {!r.is_builtin && <span className="badge badge-neutral" style={{ fontSize: 9 }}>custom</span>}
                      </div>
                      {r.description && <div style={{ fontSize: 12, color: '#64748b' }}>{r.description}</div>}
                    </div>
                  </label>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setRoleModal(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={updateRole.isPending || selectedRole === roleModal.role}
                onClick={() => { setErr(''); updateRole.mutate({ id: roleModal.id, role: selectedRole as Role }) }}>
                {updateRole.isPending ? 'Saving…' : 'Update Role'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetUser && (
        <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) setResetUser(null) }}>
          <div className="modal" style={{ maxWidth: 400 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Reset Password — {resetUser.name}</h3>
              <button className="modal-close" onClick={() => setResetUser(null)}>×</button>
            </div>
            <form onSubmit={e => { e.preventDefault(); resetPw.mutate({ id: resetUser.id, pw: newPw }) }}>
              <div className="modal-body">
                {err && <div className="error-msg">{err}</div>}
                <div className="form-group">
                  <label>New Password * (min 8 chars)</label>
                  <input type="password" required minLength={8} value={newPw} onChange={e => setNewPw(e.target.value)} autoFocus />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setResetUser(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={resetPw.isPending}>{resetPw.isPending ? 'Resetting…' : 'Reset Password'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change My Password Modal */}
      {pwModal && (
        <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) { setPwModal(false); setErr('') } }}>
          <div className="modal" style={{ maxWidth: 400 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Change My Password</h3>
              <button className="modal-close" onClick={() => { setPwModal(false); setErr('') }}>×</button>
            </div>
            <form onSubmit={e => { e.preventDefault(); setErr(''); changePw.mutate() }}>
              <div className="modal-body">
                {err && <div className="error-msg">{err}</div>}
                <div className="form-group">
                  <label>Current Password</label>
                  <input type="password" required value={changePwForm.current} onChange={e => setChangePwForm({ ...changePwForm, current: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>New Password (min 8 chars)</label>
                  <input type="password" required minLength={8} value={changePwForm.next} onChange={e => setChangePwForm({ ...changePwForm, next: e.target.value })} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => { setPwModal(false); setErr('') }}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={changePw.isPending}>{changePw.isPending ? 'Saving…' : 'Change Password'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
      </>}
    </div>
  )
}
