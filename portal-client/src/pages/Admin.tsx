import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { formatDate } from '../lib/format'
import { Plus, UserX, UserCheck, Key, Shield } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import type { Role } from '../contexts/AuthContext'

type UserRow = { id: number; name: string; email: string; role: Role; status: string; created_at: string }

const ROLES: { value: Role; label: string; desc: string }[] = [
  { value: 'admin',   label: 'Admin',   desc: 'Full access — all pages, user management' },
  { value: 'finance', label: 'Finance', desc: 'Dashboard, Revenue, Expenses, P&L, Reports' },
  { value: 'sales',   label: 'Sales',   desc: 'Dashboard, Sales Engine, Projects, Customers, Employees' },
  { value: 'viewer',  label: 'Viewer',  desc: 'Dashboard and Reports only (read-only)' },
]

function roleBadgeClass(role: Role) {
  return { admin: 'badge-danger', finance: 'badge-blue', sales: 'badge-success', viewer: 'badge-neutral' }[role] ?? 'badge-neutral'
}

const emptyForm = { name: '', email: '', password: '', role: 'viewer' as Role }

export default function Admin() {
  const { user: me } = useAuth()
  const qc = useQueryClient()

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

      {/* Role access matrix */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header"><h3>Role Permissions</h3></div>
        <div style={{ padding: '0 20px 16px', display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12 }}>
          {ROLES.map(r => (
            <div key={r.value} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '12px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Shield size={14} style={{ color: { admin:'#dc2626', finance:'#2563eb', sales:'#059669', viewer:'#94a3b8' }[r.value] }} />
                <span className={`badge ${roleBadgeClass(r.value)}`} style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{r.label}</span>
              </div>
              <p style={{ fontSize: 12, color: '#64748b', margin: 0, lineHeight: 1.5 }}>{r.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Users table */}
      <div className="card">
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
                      {ROLES.map(r => <option key={r.value} value={r.value}>{r.label} — {r.desc}</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '10px 12px', fontSize: 12, color: '#64748b', marginTop: 4 }}>
                  <strong style={{ color: '#374151' }}>{ROLES.find(r => r.value === form.role)?.label}:</strong> {ROLES.find(r => r.value === form.role)?.desc}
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
                {ROLES.map(r => (
                  <label key={r.value} style={{
                    display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 14px',
                    border: `2px solid ${selectedRole === r.value ? 'var(--primary)' : '#e2e8f0'}`,
                    borderRadius: 8, cursor: 'pointer',
                    background: selectedRole === r.value ? 'rgba(37,99,235,.04)' : '#fff'
                  }}>
                    <input type="radio" name="role" value={r.value} checked={selectedRole === r.value}
                      onChange={() => setSelectedRole(r.value)} style={{ marginTop: 2 }} />
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                        <span className={`badge ${roleBadgeClass(r.value)}`} style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{r.label}</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{r.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setRoleModal(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={updateRole.isPending || selectedRole === roleModal.role}
                onClick={() => { setErr(''); updateRole.mutate({ id: roleModal.id, role: selectedRole }) }}>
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
    </div>
  )
}
