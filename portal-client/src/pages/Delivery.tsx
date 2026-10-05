import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'

// ── types ────────────────────────────────────────────────────────────────────

interface Project { id: number; name: string; stage: string; customer_name: string; start_date?: string; end_date?: string }
interface Task {
  id: number; project_id: number; title: string; description?: string
  status: 'todo' | 'in_progress' | 'review' | 'blocked' | 'done'
  priority: 'low' | 'medium' | 'high' | 'critical'
  assigned_to?: number; assigned_to_name?: string
  eta_date?: string; update_count: number
}
interface Update { id: number; note: string; posted_by_name?: string; created_at: string }
interface Employee { id: number; name: string; designation?: string }

// ── helpers ──────────────────────────────────────────────────────────────────

const STATUS_COLS = [
  { key: 'todo',        label: 'To Do',       color: '#64748b' },
  { key: 'in_progress', label: 'In Progress', color: '#2563eb' },
  { key: 'review',      label: 'Review',      color: '#d97706' },
  { key: 'blocked',     label: 'Blocked',     color: '#dc2626' },
  { key: 'done',        label: 'Done',        color: '#16a34a' },
] as const

const PRIORITY_BADGE: Record<string, string> = {
  low:      '#94a3b8', medium: '#f59e0b',
  high:     '#f97316', critical: '#dc2626',
}

function fmt(d?: string) {
  if (!d) return ''
  const dt = new Date(d)
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

function isOverdue(etaDate?: string) {
  if (!etaDate) return false
  return new Date(etaDate) < new Date()
}

// ── TaskTile ─────────────────────────────────────────────────────────────────

function initials(name?: string) {
  if (!name) return '?'
  return name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()
}

function TaskTile({ task, onEdit, onStatusChange, canEdit }: {
  task: Task; canEdit: boolean
  onEdit: (t: Task) => void
  onStatusChange: (id: number, status: Task['status']) => void
}) {
  const overdue = isOverdue(task.eta_date)
  const priColor = PRIORITY_BADGE[task.priority]
  return (
    <div className="delivery-tile" style={{ borderLeft: `3px solid ${priColor}` }}
      onClick={() => onEdit(task)}>
      {/* Description body */}
      <div className="delivery-tile-desc">
        {task.description || task.title}
      </div>

      {/* Footer meta row */}
      <div className="delivery-tile-meta">
        {task.assigned_to_name && (
          <span className="delivery-avatar" title={task.assigned_to_name}>
            {initials(task.assigned_to_name)}
          </span>
        )}
        {task.eta_date && (
          <span style={{ fontSize: 10, color: overdue ? '#dc2626' : '#64748b', fontWeight: overdue ? 700 : 400 }}>
            {fmt(task.eta_date)}{overdue ? '!' : ''}
          </span>
        )}
        {task.update_count > 0 && (
          <span style={{ fontSize: 10, color: '#94a3b8', marginLeft: 'auto' }}>💬{task.update_count}</span>
        )}
        {canEdit && (
          <select
            value={task.status}
            onClick={e => e.stopPropagation()}
            onChange={e => onStatusChange(task.id, e.target.value as Task['status'])}
            className="delivery-tile-select"
          >
            {STATUS_COLS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        )}
      </div>
    </div>
  )
}

// ── TaskModal (Create / Edit + Updates) ──────────────────────────────────────

function TaskModal({ task, projectId, employees, onClose, canEdit }: {
  task: Task | null; projectId: number; employees: Employee[]
  onClose: () => void; canEdit: boolean
}) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    title:       task?.title        ?? '',
    description: task?.description  ?? '',
    status:      task?.status       ?? 'todo' as Task['status'],
    priority:    task?.priority     ?? 'medium' as Task['priority'],
    assigned_to: task?.assigned_to  ? String(task.assigned_to) : '',
    eta_date:    task?.eta_date     ? task.eta_date.slice(0, 10) : '',
  })
  const [note, setNote] = useState('')
  const [err, setErr]   = useState('')

  const { data: updates = [] } = useQuery<Update[]>({
    queryKey: ['delivery-updates', task?.id],
    queryFn:  () => api.get(`/delivery/tasks/${task!.id}/updates`).then(r => r.data),
    enabled:  !!task?.id,
  })

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        assigned_to: form.assigned_to ? Number(form.assigned_to) : null,
        eta_date:    form.eta_date || null,
      }
      if (task) return api.put(`/delivery/tasks/${task.id}`, payload).then(r => r.data)
      return api.post(`/delivery/${projectId}/tasks`, payload).then(r => r.data)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['delivery-tasks', projectId] })
      onClose()
    },
    onError: () => setErr('Save failed — please try again'),
  })

  const deleteMut = useMutation({
    mutationFn: () => api.delete(`/delivery/tasks/${task!.id}`).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['delivery-tasks', projectId] }); onClose() },
  })

  const addNoteMut = useMutation({
    mutationFn: () => api.post(`/delivery/tasks/${task!.id}/updates`, { note }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['delivery-updates', task!.id] }); setNote('') },
  })

  const f = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }))

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 680, width: '96vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{task ? 'Task Details' : 'New Task'}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {err && <div className="error-msg">{err}</div>}

          {/* Form fields */}
          <div>
            <label className="form-label">Title *</label>
            <input className="form-input" value={form.title} onChange={e => f('title', e.target.value)}
              readOnly={!canEdit} placeholder="Task title" />
          </div>
          <div>
            <label className="form-label">Description</label>
            <textarea className="form-input" value={form.description} onChange={e => f('description', e.target.value)}
              readOnly={!canEdit} rows={3} placeholder="Details, acceptance criteria, links…" style={{ resize: 'vertical' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12 }}>
            <div>
              <label className="form-label">Status</label>
              <select className="form-input" value={form.status} onChange={e => f('status', e.target.value)} disabled={!canEdit}>
                {STATUS_COLS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Priority</label>
              <select className="form-input" value={form.priority} onChange={e => f('priority', e.target.value)} disabled={!canEdit}>
                {['low', 'medium', 'high', 'critical'].map(p => (
                  <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label">Assigned To</label>
              <select className="form-input" value={form.assigned_to} onChange={e => f('assigned_to', e.target.value)} disabled={!canEdit}>
                <option value="">— Unassigned —</option>
                {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">ETA Date</label>
              <input className="form-input" type="date" value={form.eta_date} onChange={e => f('eta_date', e.target.value)}
                readOnly={!canEdit} />
            </div>
          </div>

          {canEdit && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" onClick={() => saveMut.mutate()}
                disabled={!form.title.trim() || saveMut.isPending}>
                {saveMut.isPending ? 'Saving…' : task ? 'Save Changes' : 'Create Task'}
              </button>
              {task && (
                <button className="btn btn-ghost" style={{ color: '#dc2626' }}
                  onClick={() => { if (window.confirm('Delete this task?')) deleteMut.mutate() }}>
                  Delete
                </button>
              )}
            </div>
          )}

          {/* Activity log — only for existing tasks */}
          {task && (
            <div>
              <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)', marginBottom: 8, paddingTop: 4, borderTop: '1px solid var(--border)' }}>
                Activity Log
              </div>
              {canEdit && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                  <input className="form-input" value={note} onChange={e => setNote(e.target.value)}
                    placeholder="Add an update note…" style={{ flex: 1 }}
                    onKeyDown={e => { if (e.key === 'Enter' && note.trim()) addNoteMut.mutate() }} />
                  <button className="btn btn-primary btn-sm" onClick={() => addNoteMut.mutate()}
                    disabled={!note.trim() || addNoteMut.isPending}>Post</button>
                </div>
              )}
              {updates.length === 0 ? (
                <div style={{ fontSize: 13, color: '#94a3b8' }}>No updates yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {updates.map(u => (
                    <div key={u.id} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '8px 12px' }}>
                      <div style={{ fontSize: 13, color: 'var(--text)' }}>{u.note}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                        {u.posted_by_name ?? 'Unknown'} · {new Date(u.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function Delivery() {
  const { hasPermission } = useAuth()
  const canEdit = hasPermission('edit_delivery')
  const qc = useQueryClient()

  const [projectId, setProjectId] = useState<number | null>(null)
  const [editTask,  setEditTask]  = useState<Task | null>(null)
  const [showModal, setShowModal] = useState(false)

  const { data: projects = [], isLoading: loadingProjects } = useQuery<Project[]>({
    queryKey: ['delivery-projects'],
    queryFn:  () => api.get('/delivery/projects').then(r => r.data),
  })

  useEffect(() => {
    if (!projectId && projects.length) setProjectId(projects[0].id)
  }, [projects, projectId])

  const { data: tasks = [], isLoading: loadingTasks } = useQuery<Task[]>({
    queryKey: ['delivery-tasks', projectId],
    queryFn:  () => api.get(`/delivery/${projectId}/tasks`).then(r => r.data),
    enabled:  !!projectId,
  })

  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: ['delivery-employees', projectId],
    queryFn:  () => api.get(`/delivery/${projectId}/employees`).then(r => r.data),
    enabled:  !!projectId,
  })

  const statusChangeMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: Task['status'] }) =>
      api.put(`/delivery/tasks/${id}`, { status }).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['delivery-tasks', projectId] }),
  })

  if (loadingProjects) return <div className="empty">Loading…</div>
  if (!projects.length) return (
    <div className="empty">
      <p>No active projects found. <a href="/projects">Add projects</a> and mark them as Won or Prospect to track delivery.</p>
    </div>
  )

  // Ensure projectId is initialised
  const activeProjectId = projectId ?? projects[0].id

  function openNew()           { setEditTask(null); setShowModal(true) }
  function openEdit(t: Task)   { setEditTask(t);    setShowModal(true) }
  function closeModal()        { setShowModal(false); setEditTask(null) }

  const activeProject = projects.find(p => p.id === activeProjectId)

  return (
    <div>
      {/* Project selector + toolbar */}
      <div className="flex items-center justify-between mb-4" style={{ gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Project</label>
          <select
            className="form-input"
            style={{ maxWidth: 380, fontWeight: 600 }}
            value={activeProjectId}
            onChange={e => setProjectId(Number(e.target.value))}
          >
            {projects.map(p => (
              <option key={p.id} value={p.id}>
                [{p.stage === 'won' ? 'Won' : 'Prospect'}] {p.customer_name} — {p.name}
              </option>
            ))}
          </select>
          {activeProject && (
            <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
              {tasks.length} task{tasks.length !== 1 ? 's' : ''}
              {tasks.filter(t => t.status === 'done').length > 0 &&
                ` · ${tasks.filter(t => t.status === 'done').length} done`}
            </span>
          )}
        </div>
        {canEdit && (
          <button className="btn btn-primary" style={{ flexShrink: 0 }} onClick={openNew}>+ Add Task</button>
        )}
      </div>

      {/* Kanban board */}
      {loadingTasks ? (
        <div className="empty">Loading tasks…</div>
      ) : (
        <div className="delivery-board">
          {STATUS_COLS.map(col => {
            const colTasks = tasks.filter(t => t.status === col.key)
            return (
              <div key={col.key} className="delivery-column">
                <div className="delivery-column-header" style={{ borderTop: `3px solid ${col.color}` }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: col.color }}>{col.label}</span>
                  <span style={{ marginLeft: 6, background: col.color + '22', color: col.color, fontSize: 11, fontWeight: 700, borderRadius: 10, padding: '2px 7px' }}>
                    {colTasks.length}
                  </span>
                </div>
                <div className="delivery-column-body">
                  {colTasks.length === 0 ? (
                    <div style={{ fontSize: 12, color: '#cbd5e1', textAlign: 'center', padding: '20px 0' }}>No tasks</div>
                  ) : (
                    colTasks.map(t => (
                      <TaskTile key={t.id} task={t} canEdit={canEdit}
                        onEdit={openEdit}
                        onStatusChange={(id, status) => statusChangeMut.mutate({ id, status })} />
                    ))
                  )}
                  {canEdit && col.key === 'todo' && (
                    <button className="btn btn-ghost btn-sm" style={{ width: '100%', marginTop: 4, color: '#94a3b8' }}
                      onClick={openNew}>+ Add task</button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Task modal */}
      {showModal && (
        <TaskModal
          task={editTask}
          projectId={activeProjectId}
          employees={employees}
          canEdit={canEdit}
          onClose={closeModal}
        />
      )}
    </div>
  )
}
