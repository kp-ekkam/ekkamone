import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'

// ── types ─────────────────────────────────────────────────────────────────────

interface Task {
  id: number; project_id: number; project_name: string; customer_name: string; stage: string
  title: string; description?: string
  status: 'todo' | 'in_progress' | 'review' | 'blocked' | 'done'
  priority: 'low' | 'medium' | 'high' | 'critical'
  assigned_to?: number | null; assigned_to_name?: string
  eta_date?: string; update_count: number
}

interface Project  { id: number; name: string; stage: string; customer_name: string }
interface Employee { id: number; name: string }
interface Update   { id: number; note: string; posted_by_name?: string; created_at: string }

interface ProjectGroup {
  id: number; name: string; customer_name: string; stage: string; tasks: Task[]
}

// ── constants ──────────────────────────────────────────────────────────────────

const STATUSES = [
  { key: 'todo',        label: 'To Do',       color: '#94a3b8' },
  { key: 'in_progress', label: 'In Progress', color: '#2563eb' },
  { key: 'review',      label: 'Review',      color: '#d97706' },
  { key: 'blocked',     label: 'Blocked',     color: '#dc2626' },
  { key: 'done',        label: 'Done',        color: '#16a34a' },
] as const

type StatusKey = typeof STATUSES[number]['key']

const PRI_COLORS: Record<string, string> = {
  low: '#94a3b8', medium: '#f59e0b', high: '#f97316', critical: '#dc2626',
}

// ── helpers ────────────────────────────────────────────────────────────────────

function fmt(d?: string) {
  if (!d) return ''
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}
function isOverdue(d?: string) { return !!d && new Date(d) < new Date() }
function statusColor(s: string) { return STATUSES.find(x => x.key === s)?.color ?? '#64748b' }
function statusLabel(s: string) { return STATUSES.find(x => x.key === s)?.label ?? s }

function stageBadge(stage: string) {
  if (stage === 'won')             return { bg: '#dcfce7', color: '#15803d', label: 'WON' }
  if (stage === 'strong_prospect') return { bg: '#e0e7ff', color: '#4338ca', label: 'STRONG PROSPECT' }
  return { bg: '#dbeafe', color: '#1d4ed8', label: 'PROSPECT' }
}

function cardAccentColor(tasks: Task[]) {
  if (!tasks.length) return '#94a3b8'
  const done = tasks.filter(t => t.status === 'done').length
  if (done === tasks.length) return '#16a34a'
  if (tasks.some(t => t.status === 'blocked')) return '#dc2626'
  if (tasks.some(t => t.status === 'in_progress' || t.status === 'review')) return '#2563eb'
  return '#94a3b8'
}

// ── ProgressRing ───────────────────────────────────────────────────────────────

function ProgressRing({ done, total, size = 52 }: { done: number; total: number; size?: number }) {
  const r     = (size / 2) - 5
  const circ  = 2 * Math.PI * r
  const pct   = total ? done / total : 0
  const dash  = pct * circ
  const color = pct === 1 ? '#16a34a' : pct > 0.5 ? '#2563eb' : pct > 0 ? '#f59e0b' : '#94a3b8'
  const cx = size / 2, cy = size / 2
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}
      style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--border)" strokeWidth={5} />
      {total > 0 && (
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={`${dash.toFixed(1)} ${(circ - dash).toFixed(1)}`} />
      )}
    </svg>
  )
}

// ── TaskModal ──────────────────────────────────────────────────────────────────

interface ModalProps {
  task: Task | null
  projectId: number
  projectName: string
  customerName: string
  projectLocked: boolean  // true = don't show project dropdown
  projects: Project[]
  employees: Employee[]
  canEdit: boolean
  onClose: () => void
}

function TaskModal({ task, projectId, projectName, customerName, projectLocked, projects, employees, canEdit, onClose }: ModalProps) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    project_id:  String(projectId || projects[0]?.id || ''),
    title:       task?.title       ?? '',
    description: task?.description ?? '',
    status:      (task?.status     ?? 'todo')   as StatusKey,
    priority:    (task?.priority   ?? 'medium') as Task['priority'],
    assigned_to: task?.assigned_to ? String(task.assigned_to) : '',
    eta_date:    task?.eta_date    ? task.eta_date.slice(0, 10) : '',
  })
  const [note, setNote] = useState('')
  const [err,  setErr]  = useState('')

  const displayProject  = task ? task.project_name   : projectName
  const displayCustomer = task ? task.customer_name  : customerName

  const { data: updates = [] } = useQuery<Update[]>({
    queryKey: ['delivery-updates', task?.id],
    queryFn:  () => api.get(`/delivery/tasks/${task!.id}/updates`).then(r => r.data),
    enabled:  !!task?.id,
  })

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!form.title.trim()) throw new Error('Title required')
      const pid = task ? task.project_id : Number(form.project_id)
      if (!pid) throw new Error('Project required')
      const payload = {
        title: form.title, description: form.description || null,
        status: form.status, priority: form.priority,
        assigned_to: form.assigned_to ? Number(form.assigned_to) : null,
        eta_date: form.eta_date || null,
      }
      if (task) return api.put(`/delivery/tasks/${task.id}`, payload).then(r => r.data)
      return api.post(`/delivery/${pid}/tasks`, payload).then(r => r.data)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['delivery-all-tasks'] }); onClose() },
    onError:   (e: Error) => setErr(e.message || 'Save failed'),
  })

  const deleteMut = useMutation({
    mutationFn: () => api.delete(`/delivery/tasks/${task!.id}`).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['delivery-all-tasks'] }); onClose() },
  })

  const addNoteMut = useMutation({
    mutationFn: () => api.post(`/delivery/tasks/${task!.id}/updates`, { note }).then(r => r.data),
    onSuccess:  () => { qc.invalidateQueries({ queryKey: ['delivery-updates', task!.id] }); setNote('') },
  })

  const f = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }))

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal"
        style={{ maxWidth: 680, width: '96vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{task ? 'Edit Task' : 'New Task'}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {err && <div className="error-msg">{err}</div>}

          {/* Project context — locked (pre-populated) or selectable */}
          {(projectLocked || !!task) ? (
            <div style={{ padding: '8px 12px', background: 'var(--surface-2, #f8fafc)', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Project</span>
              <div style={{ marginTop: 2, fontWeight: 600 }}>
                <span style={{ color: 'var(--text-muted)' }}>{displayCustomer} — </span>
                {displayProject}
              </div>
            </div>
          ) : (
            <div>
              <label className="form-label">Project *</label>
              <select className="form-input" value={form.project_id} onChange={e => f('project_id', e.target.value)}>
                <option value="">— Select project —</option>
                {projects.map(p => (
                  <option key={p.id} value={p.id}>{p.customer_name} — {p.name}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="form-label">Title *</label>
            <input className="form-input" value={form.title} onChange={e => f('title', e.target.value)}
              readOnly={!canEdit} placeholder="Task title" autoFocus />
          </div>
          <div>
            <label className="form-label">Description</label>
            <textarea className="form-input" value={form.description} onChange={e => f('description', e.target.value)}
              readOnly={!canEdit} rows={3} placeholder="Details, acceptance criteria, links…"
              style={{ resize: 'vertical' }} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12 }}>
            <div>
              <label className="form-label">Status</label>
              <select className="form-input" value={form.status} onChange={e => f('status', e.target.value)} disabled={!canEdit}>
                {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Priority</label>
              <select className="form-input" value={form.priority} onChange={e => f('priority', e.target.value)} disabled={!canEdit}>
                {(['low', 'medium', 'high', 'critical'] as const).map(p => (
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
              <input className="form-input" type="date" value={form.eta_date}
                onChange={e => f('eta_date', e.target.value)} readOnly={!canEdit} />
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

          {/* Activity log */}
          {task && (
            <div>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8, paddingTop: 4, borderTop: '1px solid var(--border)' }}>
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
              {updates.length === 0
                ? <div style={{ fontSize: 13, color: '#94a3b8' }}>No updates yet.</div>
                : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {updates.map(u => (
                      <div key={u.id} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '8px 12px' }}>
                        <div style={{ fontSize: 13 }}>{u.note}</div>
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

// ── ProjectCard ────────────────────────────────────────────────────────────────

function ProjectCard({ project, employees, canEdit, onEditTask, onAddTask, onViewAll }: {
  project: ProjectGroup
  employees: Employee[]
  canEdit: boolean
  onEditTask: (task: Task) => void
  onAddTask:  (project: ProjectGroup) => void
  onViewAll:  (project: ProjectGroup) => void
}) {
  const tasks        = project.tasks
  const total        = tasks.length
  const done         = tasks.filter(t => t.status === 'done').length
  const blockedTasks = tasks.filter(t => t.status === 'blocked')
  const inProgress   = tasks.filter(t => t.status === 'in_progress' || t.status === 'review')
  const accent       = cardAccentColor(tasks)
  const isComplete   = total > 0 && done === total

  const pct = total ? Math.round((done / total) * 100) : 0

  const { bg: stageBg, color: stageColor, label: stageText } = stageBadge(project.stage)

  const chipStyle = (bg: string, color: string): React.CSSProperties => ({
    display: 'inline-flex', alignItems: 'center', gap: 4,
    fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 20,
    background: bg, color,
  })

  return (
    <div style={{
      background: 'var(--card, #fff)', border: '1px solid var(--border)',
      borderRadius: 10, overflow: 'hidden', display: 'flex', flexDirection: 'column',
      boxShadow: '0 1px 3px rgba(0,0,0,.06), 0 4px 12px rgba(0,0,0,.03)',
      transition: 'box-shadow .18s, transform .18s',
    }}>
      {/* Accent strip */}
      <div style={{ height: 3, background: accent }} />

      {/* Card head */}
      <div style={{ padding: '14px 16px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'inline-block', fontSize: 10, fontWeight: 700, letterSpacing: '0.07em',
                         borderRadius: 4, padding: '2px 7px', marginBottom: 6,
                         background: stageBg, color: stageColor }}>
            {stageText}
          </span>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500,
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {project.customer_name}
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3, marginTop: 2 }}>
            {project.name}
          </div>
        </div>
        <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <ProgressRing done={done} total={total} size={52} />
          <div style={{ fontFamily: 'monospace', fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textAlign: 'center' }}>
            {done}/{total}<br />done
          </div>
        </div>
      </div>

      {/* Status chips */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '0 16px 10px' }}>
        {done > 0        && <span style={chipStyle('#f0fdf4', '#15803d')}><span style={{ width: 6, height: 6, borderRadius: '50%', background: '#16a34a', flexShrink: 0 }} />{done} Done</span>}
        {inProgress.length > 0 && <span style={chipStyle('#eff6ff', '#1d4ed8')}><span style={{ width: 6, height: 6, borderRadius: '50%', background: '#2563eb', flexShrink: 0 }} />{inProgress.length} Active</span>}
        {blockedTasks.length > 0 && <span style={chipStyle('#fef2f2', '#b91c1c')}><span style={{ width: 6, height: 6, borderRadius: '50%', background: '#dc2626', flexShrink: 0 }} />{blockedTasks.length} Blocked</span>}
        {tasks.filter(t => t.status === 'todo').length > 0 && (
          <span style={chipStyle('var(--surface-2, #f8fafc)', 'var(--text-muted)')}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#94a3b8', flexShrink: 0 }} />
            {tasks.filter(t => t.status === 'todo').length} To Do
          </span>
        )}
      </div>

      {/* Blocked alert */}
      {blockedTasks.length > 0 && (
        <div style={{ margin: '0 16px 8px', padding: '5px 10px', background: '#fef2f2',
                      border: '1px solid #fecaca', borderRadius: 5,
                      fontSize: 11, fontWeight: 600, color: '#b91c1c' }}>
          ⚠ {blockedTasks.length} task{blockedTasks.length > 1 ? 's' : ''} blocked
          {blockedTasks[0]?.title && ` — ${blockedTasks[0].title}`}
        </div>
      )}

      {/* In-progress task list */}
      <div style={{ borderTop: '1px solid var(--border)', padding: '10px 16px 0', flex: 1 }}>
        {inProgress.length === 0 ? (
          <div style={{ fontSize: 12, color: isComplete ? '#16a34a' : 'var(--text-muted)', padding: '6px 0 8px' }}>
            {isComplete ? '✓ All tasks complete' : total === 0 ? 'No tasks yet' : 'No active tasks'}
          </div>
        ) : (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em',
                          color: 'var(--text-muted)', marginBottom: 6 }}>
              In Progress
            </div>
            {inProgress.slice(0, 3).map(task => {
              const overdue = isOverdue(task.eta_date)
              return (
                <div key={task.id}
                  onClick={() => onEditTask(task)}
                  style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 0',
                           borderBottom: '1px solid var(--border)', cursor: 'pointer',
                           fontSize: 12.5 }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%',
                                 background: task.status === 'review' ? '#d97706' : '#2563eb',
                                 flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden',
                                 textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        title={task.description}>
                    {task.title}
                  </span>
                  {task.assigned_to_name && (
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0, fontWeight: 500 }}>
                      {task.assigned_to_name.split(' ')[0]}
                    </span>
                  )}
                  {task.eta_date && (
                    <span style={{ fontSize: 11, fontFamily: 'monospace', flexShrink: 0,
                                   color: overdue ? '#dc2626' : 'var(--text-muted)',
                                   fontWeight: overdue ? 700 : 400 }}>
                      {fmt(task.eta_date)}{overdue ? ' !' : ''}
                    </span>
                  )}
                </div>
              )
            })}
            {inProgress.length > 3 && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '6px 0 2px', fontStyle: 'italic' }}>
                +{inProgress.length - 3} more…
              </div>
            )}
          </>
        )}
      </div>

      {/* Card footer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 16px 14px', gap: 8, marginTop: 'auto' }}>
        <button className="btn btn-ghost btn-sm"
          style={{ fontSize: 12 }}
          onClick={() => onViewAll(project)}>
          View All →
        </button>
        {canEdit && (
          <button className="btn btn-primary btn-sm"
            style={{ fontSize: 12 }}
            onClick={() => onAddTask(project)}>
            + Add Task
          </button>
        )}
      </div>
    </div>
  )
}

// ── ProjectDetailTable ─────────────────────────────────────────────────────────

function ProjectDetailTable({ project, employees, canEdit, onEditTask, onUpdate }: {
  project: ProjectGroup
  employees: Employee[]
  canEdit: boolean
  onEditTask: (task: Task) => void
  onUpdate: (task: Task) => void
}) {
  const [search,       setSearch]       = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  const visible = useMemo(() => {
    const q = search.toLowerCase()
    return project.tasks.filter(t => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (q && !t.title.toLowerCase().includes(q)) return false
      return true
    })
  }, [project.tasks, search, statusFilter])

  const TH: React.CSSProperties = {
    textAlign: 'left', padding: '8px 12px',
    fontWeight: 600, fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap',
  }

  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="form-input" style={{ maxWidth: 220, fontSize: 13 }}
          placeholder="Search tasks…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="form-input" style={{ maxWidth: 150, fontSize: 13 }}
          value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        {(search || statusFilter !== 'all') && (
          <button className="btn btn-ghost btn-sm"
            onClick={() => { setSearch(''); setStatusFilter('all') }}>Clear</button>
        )}
        <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 4 }}>
          {visible.length} of {project.tasks.length} tasks
        </span>
      </div>

      <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#f1f5f9', borderBottom: '2px solid var(--border)' }}>
              <th style={{ ...TH, minWidth: 220 }}>Task</th>
              <th style={{ ...TH, width: 130 }}>Status</th>
              <th style={{ ...TH, width: 100 }}>Priority</th>
              <th style={{ ...TH, width: 160 }}>Assigned To</th>
              <th style={{ ...TH, width: 90 }}>ETA</th>
              <th style={{ ...TH, width: 60, textAlign: 'center' }}>Notes</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr><td colSpan={6} style={{ padding: '20px', textAlign: 'center', color: '#94a3b8' }}>No tasks match filters.</td></tr>
            )}
            {visible.map(task => {
              const overdue = isOverdue(task.eta_date)
              const done    = task.status === 'done'
              return (
                <tr key={task.id} style={{ borderBottom: '1px solid var(--border)', background: done ? '#fafafa' : undefined }}>
                  <td style={{ padding: '8px 12px' }}>
                    <span style={{ cursor: 'pointer', fontWeight: 500,
                                   color: done ? 'var(--text-muted)' : 'var(--text)',
                                   textDecoration: done ? 'line-through' : 'none' }}
                      onClick={() => onEditTask(task)} title={task.description}>
                      {task.title}
                    </span>
                    {task.description && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2,
                                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 300 }}>
                        {task.description}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '8px 8px' }}>
                    {canEdit
                      ? <select value={task.status}
                          onChange={e => onUpdate({ ...task, status: e.target.value as Task['status'] })}
                          style={{ fontSize: 11, fontWeight: 700, border: 'none', background: 'transparent',
                                   color: statusColor(task.status), cursor: 'pointer', padding: 0 }}>
                          {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                      : <span style={{ fontSize: 11, fontWeight: 700, color: statusColor(task.status) }}>{statusLabel(task.status)}</span>
                    }
                  </td>
                  <td style={{ padding: '8px 8px' }}>
                    {canEdit
                      ? <select value={task.priority}
                          onChange={e => onUpdate({ ...task, priority: e.target.value as Task['priority'] })}
                          style={{ fontSize: 11, fontWeight: 700, border: 'none', background: 'transparent',
                                   color: PRI_COLORS[task.priority], cursor: 'pointer', padding: 0 }}>
                          {(['low', 'medium', 'high', 'critical'] as const).map(p => (
                            <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>
                          ))}
                        </select>
                      : <span style={{ fontSize: 11, fontWeight: 700, color: PRI_COLORS[task.priority] }}>
                          {task.priority.charAt(0).toUpperCase() + task.priority.slice(1)}
                        </span>
                    }
                  </td>
                  <td style={{ padding: '8px 8px' }}>
                    {canEdit
                      ? <select value={task.assigned_to ? String(task.assigned_to) : ''}
                          onChange={e => onUpdate({ ...task, assigned_to: e.target.value ? Number(e.target.value) : null })}
                          style={{ fontSize: 12, border: 'none', background: 'transparent', color: 'var(--text)',
                                   cursor: 'pointer', padding: 0, maxWidth: 150 }}>
                          <option value="">—</option>
                          {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                        </select>
                      : <span style={{ fontSize: 12 }}>{task.assigned_to_name ?? '—'}</span>
                    }
                  </td>
                  <td style={{ padding: '8px 8px', fontSize: 12, whiteSpace: 'nowrap',
                               color: overdue ? '#dc2626' : 'var(--text-muted)', fontWeight: overdue ? 700 : 400 }}>
                    {fmt(task.eta_date)}{overdue ? ' !' : ''}
                  </td>
                  <td style={{ padding: '8px 8px', textAlign: 'center' }}>
                    <button className="btn btn-ghost btn-sm"
                      style={{ padding: '2px 6px', fontSize: 11, color: task.update_count ? '#2563eb' : '#94a3b8' }}
                      onClick={() => onEditTask(task)}>
                      💬{task.update_count > 0 ? ` ${task.update_count}` : ''}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

interface ModalState {
  task: Task | null
  projectId: number
  projectName: string
  customerName: string
  projectLocked: boolean
}

export default function Delivery() {
  const { hasPermission } = useAuth()
  const canEdit = hasPermission('edit_delivery')
  const qc      = useQueryClient()

  // view state
  const [detailProject, setDetailProject] = useState<ProjectGroup | null>(null)
  const [modal,  setModal]  = useState<ModalState | null>(null)

  const { data: allTasks = [], isLoading } = useQuery<Task[]>({
    queryKey: ['delivery-all-tasks'],
    queryFn:  () => api.get('/delivery/all-tasks').then(r => r.data),
  })

  const { data: projects = [] } = useQuery<Project[]>({
    queryKey: ['delivery-projects'],
    queryFn:  () => api.get('/delivery/projects').then(r => r.data),
  })

  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: ['delivery-employees'],
    queryFn:  () => api.get('/delivery/employees').then(r => r.data),
  })

  const updateMut = useMutation({
    mutationFn: (t: Task) => api.put(`/delivery/tasks/${t.id}`, {
      title: t.title, description: t.description ?? null,
      status: t.status, priority: t.priority,
      assigned_to: t.assigned_to ?? null, eta_date: t.eta_date ?? null,
    }).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['delivery-all-tasks'] }),
  })

  // Group tasks by project
  const projectGroups = useMemo<ProjectGroup[]>(() => {
    const map = new Map<number, ProjectGroup>()
    for (const t of allTasks) {
      if (!map.has(t.project_id))
        map.set(t.project_id, { id: t.project_id, name: t.project_name, customer_name: t.customer_name, stage: t.stage, tasks: [] })
      map.get(t.project_id)!.tasks.push(t)
    }
    return Array.from(map.values())
  }, [allTasks])

  // KPI totals
  const totalTasks   = allTasks.length
  const doneTasks    = allTasks.filter(t => t.status === 'done').length
  const blockedTasks = allTasks.filter(t => t.status === 'blocked').length
  const inProgTasks  = allTasks.filter(t => t.status === 'in_progress').length

  if (isLoading) return <div className="empty">Loading…</div>
  if (!allTasks.length && !projects.length) return (
    <div className="empty"><p>No active delivery tasks found.</p></div>
  )

  function openEditTask(task: Task) {
    setModal({ task, projectId: task.project_id, projectName: task.project_name, customerName: task.customer_name, projectLocked: true })
  }

  function openAddFromCard(project: ProjectGroup) {
    setModal({ task: null, projectId: project.id, projectName: project.name, customerName: project.customer_name, projectLocked: true })
  }

  function openAddGlobal() {
    setModal({ task: null, projectId: 0, projectName: '', customerName: '', projectLocked: false })
  }

  // Keep detail project in sync when tasks update
  const liveDetailProject = detailProject
    ? { ...detailProject, tasks: allTasks.filter(t => t.project_id === detailProject.id) }
    : null

  // ── Detail view ──────────────────────────────────────────────────────────────
  if (liveDetailProject) {
    const accent  = cardAccentColor(liveDetailProject.tasks)
    const { bg: stageBg, color: stageColor, label: stageText } = stageBadge(liveDetailProject.stage)
    return (
      <div>
        {/* Detail header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
          <button className="btn btn-ghost btn-sm"
            style={{ fontSize: 13 }}
            onClick={() => setDetailProject(null)}>
            ← Back
          </button>
          <div style={{ width: 3, height: 28, background: accent, borderRadius: 2, flexShrink: 0 }} />
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.07em',
                         borderRadius: 4, padding: '2px 7px', background: stageBg, color: stageColor }}>
            {stageText}
          </span>
          <div>
            <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>{liveDetailProject.customer_name} — </span>
            <Link to={`/projects/${liveDetailProject.id}`} className="entity-link" title="Open project"
              style={{ fontSize: 15, fontWeight: 700 }}>{liveDetailProject.name}</Link>
          </div>
          {canEdit && (
            <button className="btn btn-primary btn-sm"
              style={{ marginLeft: 'auto', fontSize: 13 }}
              onClick={() => openAddFromCard(liveDetailProject)}>
              + Add Task
            </button>
          )}
        </div>

        <ProjectDetailTable
          project={liveDetailProject}
          employees={employees}
          canEdit={canEdit}
          onEditTask={openEditTask}
          onUpdate={t => updateMut.mutate(t)}
        />

        {modal && (
          <TaskModal {...modal} projects={projects} employees={employees}
            canEdit={canEdit} onClose={() => setModal(null)} />
        )}
      </div>
    )
  }

  // ── Grid view ────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* KPI strip */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
        {[
          { label: 'Total Tasks',  value: totalTasks,   color: undefined },
          { label: 'In Progress',  value: inProgTasks,  color: '#2563eb' },
          { label: 'Done',         value: doneTasks,    color: '#16a34a' },
          { label: 'Blocked',      value: blockedTasks, color: blockedTasks > 0 ? '#dc2626' : undefined },
        ].map(k => (
          <div key={k.label} className="kpi-tile" style={{ flex: '0 1 auto', minWidth: 110 }}>
            <div className="kpi-value" style={k.color ? { color: k.color } : undefined}>{k.value}</div>
            <div className="kpi-label">{k.label}</div>
          </div>
        ))}
        {canEdit && (
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center' }}>
            <button className="btn btn-primary" onClick={openAddGlobal}>+ Add Task</button>
          </div>
        )}
      </div>

      {/* Card grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
        {projectGroups.map(project => (
          <ProjectCard
            key={project.id}
            project={project}
            employees={employees}
            canEdit={canEdit}
            onEditTask={openEditTask}
            onAddTask={openAddFromCard}
            onViewAll={p => setDetailProject(p)}
          />
        ))}
      </div>

      {projectGroups.length === 0 && (
        <div className="empty"><p>No active projects found.</p></div>
      )}

      {modal && (
        <TaskModal {...modal} projects={projects} employees={employees}
          canEdit={canEdit} onClose={() => setModal(null)} />
      )}
    </div>
  )
}
