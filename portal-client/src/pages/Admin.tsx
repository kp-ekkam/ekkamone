import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { formatDate } from '../lib/format'
import { Plus, UserX, UserCheck, Key, Shield, Trash2, Check, Pencil } from 'lucide-react'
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

export default function Admin() {
  const { user: me } = useAuth()
  const qc = useQueryClient()

  const [activeTab, setActiveTab] = useState<'users' | 'roles'>('users')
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
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setRoleModal(null); setMsg('Role updated.') },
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
        {([['users','Users'],['roles','Roles & Permissions']] as const).map(([key, label]) => (
          <button key={key} onClick={() => setActiveTab(key)}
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
