/**
 * Project detail — one place to view and edit a project, reached by clicking a project
 * name anywhere (Revenue, Projects, POs & Invoices, Delivery).
 */
import { useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Pencil } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import { ProjectDocsPanel } from '../components/ProjectDocsPanel'
import { FY_MONTHS, isMonthPast } from '../components/MonthGrid'
import ProjectEditModal, {
  CLOUD_ICON, STAGE_BADGE, firstIncentive, useProjectLookups, type ProjectRecord,
} from '../components/ProjectEditModal'

const FY = 2026

interface RevenueRow {
  id: number
  months: Record<number, { actual: number | null; projected: number | null }>
  computed: Record<number, boolean>
}

const fmtINR = (v: number | null | undefined) =>
  v == null ? '—' : '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })
const fmtNum = (v: number) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })
const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d.slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

/** Inclusive calendar months, same rule as the server's TCV spreading. */
function contractMonths(start: string | null, end: string | null) {
  if (!start || !end) return null
  const [y1, m1] = start.slice(0, 10).split('-').map(Number)
  const [y2, m2] = end.slice(0, 10).split('-').map(Number)
  const m = (y2 - y1) * 12 + (m2 - m1) + 1
  return m > 0 ? m : null
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', marginBottom: 3 }}>{label}</div>
      <div style={{ fontSize: 14 }}>{children ?? '—'}</div>
    </div>
  )
}

export default function ProjectDetail() {
  const { projectId } = useParams<{ projectId: string }>()
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const [editing, setEditing] = useState(false)

  const canEdit       = hasPermission('edit_projects') || hasPermission('edit_revenue')
  const canSeeRevenue = hasPermission('view_revenue')
  const canSeeDocs    = hasPermission('view_documents') || hasPermission('view_billing')

  const { data: project, isLoading, isError } = useQuery<ProjectRecord>({
    queryKey: ['project', projectId],
    queryFn: () => api.get(`/projects/${projectId}`).then(r => r.data),
    enabled: !!projectId,
  })
  const { data: lookups } = useProjectLookups()
  const { data: grid = [] } = useQuery<RevenueRow[]>({
    queryKey: ['revenue-grid', FY],
    queryFn: () => api.get(`/revenue/grid?fy_year=${FY}`).then(r => r.data),
    enabled: canSeeRevenue,
  })
  const rev = grid.find(r => r.id === Number(projectId))

  const back = (
    <div style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
      <button type="button" onClick={() => navigate(-1)} className="btn btn-sm btn-ghost"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-muted)' }}>
        <ArrowLeft size={14} /> Back
      </button>
      <span style={{ color: '#cbd5e1' }}>|</span>
      <Link to="/projects" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>Projects</Link>
      <span style={{ color: '#cbd5e1' }}>/</span>
      <span style={{ fontWeight: 600 }}>{project?.name ?? '…'}</span>
    </div>
  )

  if (isLoading) return <div>{back}<div className="empty">Loading…</div></div>
  if (isError || !project) return <div>{back}<div className="empty"><p>Project not found.</p></div></div>

  const stageLabel = lookups?.project_stages.find(s => s.code === project.stage)?.label ?? project.stage
  const incentive = firstIncentive(project.funding_tags)
  const months = contractMonths(project.start_date, project.end_date)
  const tcv = project.tcv != null ? Number(project.tcv) : null

  // FY revenue for this project
  let fyActual = 0, fyProjected = 0
  if (rev) for (const { month } of FY_MONTHS) {
    const c = rev.months[month]
    if (c?.actual != null) fyActual += Number(c.actual)
    else if (c?.projected != null) fyProjected += Number(c.projected)
  }

  return (
    <div>
      {back}

      {/* Header */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ padding: '18px 22px', display: 'flex', alignItems: 'flex-start', gap: 16 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{project.name}</h2>
              <span className={`badge badge-${STAGE_BADGE[project.stage] ?? 'neutral'}`}>{stageLabel}</span>
              {incentive && <span className="badge badge-blue">{incentive}</span>}
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 6 }}>
              #{project.id} · {project.customer_name}
              {project.cloud_provider && <> · {CLOUD_ICON[project.cloud_provider] ?? '☁️'} {project.cloud_provider}</>}
            </div>
          </div>
          {canEdit && (
            <button className="btn btn-primary" onClick={() => setEditing(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Pencil size={14} /> Edit details
            </button>
          )}
        </div>
      </div>

      {/* Details */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header"><h3>Details</h3></div>
        <div style={{ padding: '16px 22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '18px 24px' }}>
          <Field label="Customer">{project.customer_name}</Field>
          <Field label="TCV">{fmtINR(tcv)}</Field>
          <Field label="Start date">{fmtDate(project.start_date)}</Field>
          <Field label="End date">{fmtDate(project.end_date)}</Field>
          <Field label="Duration">{months ? `${months} month${months !== 1 ? 's' : ''}` : '—'}</Field>
          <Field label="Monthly run-rate">{tcv && months ? fmtINR(tcv / months) : '—'}</Field>
          <Field label="Revenue type">{project.revenue_type || '—'}</Field>
          <Field label="Project type">{project.project_type || '—'}</Field>
          <Field label="Cloud OEM">{project.cloud_provider || '—'}</Field>
          <Field label="Incentive">{incentive || '—'}</Field>
          <Field label="Distributor">{project.customer_distributor || '—'}</Field>
          <Field label="Lead source">{project.customer_deal_source || '—'}</Field>
          <Field label="Lead gen date">{fmtDate(project.lead_gen_date)}</Field>
          {project.account_owner && <Field label="Account owner">{project.account_owner}</Field>}
          {project.sourced_by && <Field label="Sourced by">{project.sourced_by}</Field>}
        </div>
        {project.notes && (
          <div style={{ padding: '0 22px 16px' }}>
            <Field label="Notes"><div style={{ whiteSpace: 'pre-wrap' }}>{project.notes}</div></Field>
          </div>
        )}
      </div>

      {/* Revenue this FY */}
      {canSeeRevenue && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-header">
            <h3>Revenue — FY {FY}–{String(FY + 1).slice(2)}</h3>
            <span className="sub">
              Actual {fmtINR(fyActual)} · Projected {fmtINR(fyProjected)} · <strong>Total {fmtINR(fyActual + fyProjected)}</strong>
              {' · '}<Link to="/revenue">Edit in Revenue</Link>
            </span>
          </div>
          {!rev ? (
            <div className="empty"><p>No revenue rows for this project this year{project.stage === 'lost' ? ' (lost projects are excluded)' : ''}.</p></div>
          ) : (
            <div className="table-wrap" style={{ overflowX: 'auto' }}>
              <table className="month-grid">
                <thead>
                  <tr>
                    {FY_MONTHS.map(({ month, label }) => <th key={month} style={{ textAlign: 'right', minWidth: 70 }}>{label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {FY_MONTHS.map(({ month }) => {
                      const c = rev.months[month]
                      const v = c?.actual ?? c?.projected ?? null
                      const isActual = c?.actual != null || isMonthPast(month, FY)
                      const color = v == null ? '#cbd5e1' : isActual ? '#1e293b' : rev.computed?.[month] ? '#b45309' : '#2563eb'
                      return (
                        <td key={month} style={{ textAlign: 'right', padding: '8px', fontVariantNumeric: 'tabular-nums', color,
                          fontStyle: !isActual && v != null ? 'italic' : undefined }}>
                          {v != null && Number(v) ? fmtNum(Number(v)) : '—'}
                        </td>
                      )
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Documents, POs & invoices */}
      {canSeeDocs && (
        <div className="card">
          <div className="card-header"><h3>Documents, POs & invoices</h3></div>
          <div style={{ padding: '8px 22px 18px' }}>
            <ProjectDocsPanel projectId={String(project.id)} />
          </div>
        </div>
      )}

      {editing && <ProjectEditModal project={project} onClose={() => setEditing(false)} />}
    </div>
  )
}
