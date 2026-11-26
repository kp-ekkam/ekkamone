import { useState, useRef } from 'react'
import * as XLSX from 'xlsx'
import api from '../lib/api'
import { Upload, Download, CheckCircle, AlertCircle, X } from 'lucide-react'

// ── Template definitions ──────────────────────────────────────────────────────

const TEMPLATES = {
  customers: {
    label: 'Customers',
    endpoint: '/import/customers',
    columns: ['name', 'industry', 'contact_name', 'contact_email', 'contact_phone', 'notes'],
    sample: [['Acme Corp', 'Technology', 'John Smith', 'john@acme.com', '+91 98765 43210', 'Key account']],
    notes: [
      '• name is required; all other columns optional',
      '• Existing customers (matched by name) will be updated, not duplicated',
    ],
  },
  employees: {
    label: 'Employees',
    endpoint: '/import/employees',
    columns: ['name', 'designation', 'role_type', 'annual_ctc', 'join_date', 'exit_date'],
    sample: [['Rahul Sharma', 'Cloud Architect', 'regular', 1200000, '2024-04-01', '']],
    notes: [
      '• name is required',
      '• role_type: regular | consultant | part-time',
      '• annual_ctc in INR (numeric, no commas)',
      '• Dates: YYYY-MM-DD or DD/MM/YYYY',
    ],
  },
  projects: {
    label: 'Projects',
    endpoint: '/import/projects',
    columns: ['customer_name', 'project_name', 'revenue_type', 'project_type', 'pipeline_stage', 'tcv', 'probability', 'deal_source', 'close_date', 'account_owner', 'sourced_by', 'notes'],
    sample: [['TCS Digital', 'Cloud Migration Phase 2', 'Services', 'Cloud Migration', 'proposal', 5000000, 50, 'inbound', '2025-12-31', 'Rahul Sharma', 'Karthik', '']],
    notes: [
      '• customer_name and project_name are required',
      '• customer_name must match an existing customer exactly',
      '• revenue_type: Services | Billing | Incentive | OEM | License',
      '• pipeline_stage: prospect | qualified | proposal | negotiation | won | lost',
      '• tcv in INR (numeric); probability 0–100',
      '• account_owner / sourced_by must match existing employee names',
    ],
  },
  revenue: {
    label: 'Revenue Entries',
    endpoint: '/import/revenue',
    columns: ['customer_name', 'project_name', 'month', 'fy_year', 'actual_amount', 'projected_amount', 'notes'],
    sample: [
      ['TCS Digital', 'Cloud Migration Phase 1', 4, 2025, 450000, '', ''],
      ['TCS Digital', 'Cloud Migration Phase 1', 5, 2025, 520000, '', ''],
      ['Wipro Cloud',  'Managed Services',        4, 2025, '',     380000, 'Projected'],
    ],
    notes: [
      '• customer_name + project_name must match existing records exactly',
      '• month: 1–12 (1=Jan, 4=Apr … 12=Dec)',
      '• fy_year: the April year of the financial year (e.g. 2025 = FY 2025–26)',
      '• Existing entries for same project+month+fy will be overwritten',
      '• Leave actual_amount blank for projected-only rows (and vice versa)',
    ],
  },
  salaries: {
    label: 'Salary Entries',
    endpoint: '/import/salaries',
    columns: ['employee_name', 'month', 'fy_year', 'amount'],
    sample: [
      ['Rahul Sharma', 4, 2025, 100000],
      ['Rahul Sharma', 5, 2025, 100000],
    ],
    notes: [
      '• employee_name must match an existing employee exactly',
      '• month: 1–12; fy_year: the April year (e.g. 2025 = FY 2025–26)',
      '• amount in INR (numeric, monthly figure)',
      '• Existing entries will be overwritten',
    ],
  },
  expenses: {
    label: 'Expense Entries',
    endpoint: '/import/expenses',
    columns: ['line_item', 'month', 'fy_year', 'actual_amount', 'budgeted_amount'],
    sample: [
      ['Office Rent', 4, 2025, 34000, 34000],
      ['Travel & Entertainment', 5, 2025, 12000, 10000],
    ],
    notes: [
      '• line_item must match an existing Expense Master item exactly',
      '• month: 1–12; fy_year: the April year',
      '• Existing entries will be overwritten',
    ],
  },
  delivery: {
    label: 'Delivery Tasks',
    endpoint: '/import/delivery-tasks',
    columns: ['project_name', 'customer_name', 'title', 'description', 'status', 'priority', 'assigned_to', 'eta_date', 'initial_note'],
    sample: [
      ['Cloud Migration Phase 1', 'TCS Digital', 'Setup VPC & networking', 'Create VPC, subnets, security groups in AWS', 'in_progress', 'high', 'Rahul Sharma', '2026-11-15', 'Initial env created'],
      ['Cloud Migration Phase 1', 'TCS Digital', 'Migrate DB to RDS', 'Migrate MySQL to RDS with minimal downtime', 'todo', 'critical', 'Priya Nair', '2026-11-30', ''],
      ['Managed Services', 'Wipro Cloud', 'Monthly patching', 'Apply OS patches across fleet', 'todo', 'medium', '', '', ''],
    ],
    notes: [
      '• project_name is required — must match an existing project exactly',
      '• customer_name is optional but helps if multiple projects share the same name',
      '• title is required (duplicate title+project combinations are skipped)',
      '• status: todo | in_progress | review | blocked | done  (default: todo)',
      '• priority: low | medium | high | critical  (default: medium)',
      '• assigned_to: must match an existing employee name exactly (leave blank if unassigned)',
      '• eta_date: YYYY-MM-DD or DD/MM/YYYY',
      '• initial_note: optional first activity log entry for the task',
    ],
  },
} as const

type EntityKey = keyof typeof TEMPLATES

interface ImportResult { inserted: number; skipped: number; errors: string[] }

// ── Template download ─────────────────────────────────────────────────────────

function downloadTemplate(key: EntityKey) {
  const t = TEMPLATES[key]
  const ws = XLSX.utils.aoa_to_sheet([[...t.columns], ...t.sample.map(r => [...r])])

  // Style header row (column widths)
  ws['!cols'] = t.columns.map(() => ({ wch: 22 }))

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Data')

  // Add notes sheet
  const notesWs = XLSX.utils.aoa_to_sheet([
    ['Instructions'],
    ...t.notes.map(n => [n]),
    [''],
    ['Column Reference'],
    ...t.columns.map((c, i) => [c, t.sample[0]?.[i] ?? '']),
  ])
  notesWs['!cols'] = [{ wch: 50 }, { wch: 30 }]
  XLSX.utils.book_append_sheet(wb, notesWs, 'Instructions')

  XLSX.writeFile(wb, `ekkamone_${key}_template.xlsx`)
}

// ── File parser ───────────────────────────────────────────────────────────────

function parseFile(file: File): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = e => {
      try {
        const wb = XLSX.read(e.target!.result, { type: 'binary', cellDates: false })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' })
        resolve(rows)
      } catch (err) { reject(err) }
    }
    reader.onerror = reject
    reader.readAsBinaryString(file)
  })
}

// ── Upload zone component ─────────────────────────────────────────────────────

function UploadZone({ onFile, file }: { onFile: (f: File) => void; file: File | null }) {
  const ref = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)

  function handle(f: File | undefined) {
    if (!f) return
    if (!f.name.match(/\.(xlsx|xls|csv)$/i)) { alert('Please upload an .xlsx, .xls, or .csv file'); return }
    onFile(f)
  }

  return (
    <div
      style={{
        border: `2px dashed ${drag ? 'var(--primary)' : '#cbd5e1'}`,
        borderRadius: 10, padding: '28px 20px', textAlign: 'center', cursor: 'pointer',
        background: drag ? 'rgba(37,99,235,.04)' : '#f8fafc', transition: 'all .15s',
      }}
      onClick={() => ref.current?.click()}
      onDragOver={e => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files[0]) }}
    >
      <input ref={ref} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }}
        onChange={e => handle(e.target.files?.[0])} />
      <Upload size={28} style={{ color: 'var(--primary)', margin: '0 auto 10px' }} />
      {file
        ? <div style={{ fontWeight: 600, color: '#111827' }}>{file.name}<br /><span style={{ fontSize: 12, color: '#64748b', fontWeight: 400 }}>Click to change file</span></div>
        : <div style={{ color: '#64748b' }}>Drop your Excel file here or <span style={{ color: 'var(--primary)', fontWeight: 600 }}>click to browse</span><br /><span style={{ fontSize: 12 }}>.xlsx / .xls / .csv</span></div>
      }
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function DataImport() {
  const [activeTab, setActiveTab] = useState<EntityKey>('customers')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<Record<string, unknown>[]>([])
  const [status, setStatus] = useState<'idle' | 'parsed' | 'importing' | 'done'>('idle')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [parseError, setParseError] = useState('')

  const t = TEMPLATES[activeTab]

  function switchTab(key: EntityKey) {
    setActiveTab(key); setFile(null); setPreview([]); setStatus('idle'); setResult(null); setParseError('')
  }

  async function handleFile(f: File) {
    setFile(f); setParseError(''); setResult(null)
    try {
      const rows = await parseFile(f)
      if (rows.length === 0) { setParseError('File has no data rows.'); setStatus('idle'); return }
      setPreview(rows.slice(0, 5))
      setStatus('parsed')
    } catch { setParseError('Could not parse file. Make sure it is a valid .xlsx or .csv.'); setStatus('idle') }
  }

  async function handleImport() {
    if (!file) return
    setStatus('importing')
    try {
      const rows = await parseFile(file)
      const { data } = await api.post<ImportResult>(t.endpoint, { rows })
      setResult(data)
      setStatus('done')
    } catch (e: any) {
      setResult({ inserted: 0, skipped: 0, errors: [e?.response?.data?.error || 'Import failed'] })
      setStatus('done')
    }
  }

  function reset() {
    setFile(null); setPreview([]); setStatus('idle'); setResult(null); setParseError('')
  }

  return (
    <div>
      {/* Tabs */}
      <div className="tab-bar" style={{ marginBottom: 20, flexWrap: 'wrap' }}>
        {(Object.keys(TEMPLATES) as EntityKey[]).map(k => (
          <button key={k} className={`tab-btn${activeTab === k ? ' active' : ''}`} onClick={() => switchTab(k)}>
            {TEMPLATES[k].label}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20, alignItems: 'start' }}>

        {/* Left — main import card */}
        <div className="card">
          <div className="card-header">
            <h3>Import {t.label}</h3>
            <button className="btn btn-secondary btn-sm" onClick={() => downloadTemplate(activeTab)}>
              <Download size={14} /> Download Template
            </button>
          </div>

          <div style={{ padding: '0 20px 20px' }}>
            <UploadZone onFile={handleFile} file={file} />

            {parseError && (
              <div className="error-msg" style={{ marginTop: 12 }}>{parseError}</div>
            )}

            {/* Preview table */}
            {status !== 'idle' && preview.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 8 }}>
                  Preview (first {preview.length} rows)
                </div>
                <div className="table-wrap" style={{ maxHeight: 220, overflow: 'auto' }}>
                  <table>
                    <thead>
                      <tr>{Object.keys(preview[0]).map(k => <th key={k}>{k}</th>)}</tr>
                    </thead>
                    <tbody>
                      {preview.map((row, i) => (
                        <tr key={i}>
                          {Object.values(row).map((v, j) => (
                            <td key={j} style={{ fontSize: 12, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {String(v)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Import button */}
            {status === 'parsed' && (
              <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                <button className="btn btn-primary" onClick={handleImport}>
                  <Upload size={15} /> Import {t.label}
                </button>
                <button className="btn btn-secondary" onClick={reset}>Cancel</button>
              </div>
            )}

            {status === 'importing' && (
              <div className="empty" style={{ padding: '16px 0' }}>Importing…</div>
            )}

            {/* Result */}
            {status === 'done' && result && (
              <div style={{ marginTop: 16 }}>
                <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
                  <div className="stat-card" style={{ flex: 1, padding: '12px 16px' }}>
                    <div className="label">Imported</div>
                    <div className="value" style={{ fontSize: 28, color: 'var(--success)' }}>{result.inserted}</div>
                  </div>
                  <div className="stat-card" style={{ flex: 1, padding: '12px 16px' }}>
                    <div className="label">Skipped</div>
                    <div className="value" style={{ fontSize: 28, color: '#f59e0b' }}>{result.skipped}</div>
                  </div>
                  <div className="stat-card" style={{ flex: 1, padding: '12px 16px' }}>
                    <div className="label">Errors</div>
                    <div className="value" style={{ fontSize: 28, color: result.errors.length ? 'var(--danger)' : '#94a3b8' }}>{result.errors.length}</div>
                  </div>
                </div>

                {result.errors.length > 0 && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '12px 14px', maxHeight: 200, overflow: 'auto' }}>
                    <div style={{ fontWeight: 600, color: '#991b1b', marginBottom: 6, fontSize: 13 }}>
                      <AlertCircle size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />Row errors:
                    </div>
                    {result.errors.map((e, i) => (
                      <div key={i} style={{ fontSize: 12, color: '#7f1d1d', marginBottom: 3 }}>{e}</div>
                    ))}
                  </div>
                )}

                {result.errors.length === 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)', fontWeight: 600, fontSize: 14 }}>
                    <CheckCircle size={18} /> All rows imported successfully!
                  </div>
                )}

                <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} onClick={reset}>
                  Import Another File
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right — instructions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <div className="card-header"><h3>Instructions</h3></div>
            <div style={{ padding: '0 16px 16px' }}>
              <ol style={{ paddingLeft: 18, margin: 0, fontSize: 13, color: '#374151', lineHeight: 1.8 }}>
                <li>Download the template for <strong>{t.label}</strong></li>
                <li>Fill in your data starting from row 2</li>
                <li>Save as <code>.xlsx</code> or <code>.csv</code></li>
                <li>Upload the file above</li>
                <li>Preview and click <strong>Import</strong></li>
              </ol>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h3>Column Notes</h3></div>
            <div style={{ padding: '0 16px 16px' }}>
              {t.notes.map((n, i) => (
                <div key={i} style={{ fontSize: 12, color: '#64748b', marginBottom: 6, lineHeight: 1.6 }}>{n}</div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h3>Required Columns</h3></div>
            <div style={{ padding: '0 16px 16px', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {t.columns.map(c => (
                <span key={c} className="badge badge-neutral" style={{ fontFamily: 'monospace', fontSize: 11 }}>{c}</span>
              ))}
            </div>
          </div>

          <div style={{ background: '#fefce8', border: '1px solid #fde68a', borderRadius: 8, padding: '10px 14px', fontSize: 12, color: '#92400e' }}>
            <strong>⚠ Upsert behaviour:</strong> existing records matched by name/key will be <em>updated</em>, not duplicated. New records will be inserted.
          </div>
        </div>
      </div>
    </div>
  )
}
