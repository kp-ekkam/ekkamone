/**
 * SearchSelect — a dropdown you can type into to filter the options.
 * Keyboard: ↑/↓ to move, Enter to pick, Esc to close.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'

export interface SearchOption { value: string; label: string; hint?: string }

export default function SearchSelect({ value, options, onChange, placeholder = 'Select…', disabled, title, emptyText = 'No matches', autoFocus }: {
  value: string; options: SearchOption[]; onChange: (v: string) => void
  placeholder?: string; disabled?: boolean; title?: string; emptyText?: string; autoFocus?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const selected = options.find(o => o.value === value)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    // Prefix matches first, then anywhere in the label
    const starts = options.filter(o => o.label.toLowerCase().startsWith(q))
    const contains = options.filter(o => !o.label.toLowerCase().startsWith(q) && `${o.label} ${o.hint ?? ''}`.toLowerCase().includes(q))
    return [...starts, ...contains]
  }, [options, query])

  // Close when clicking outside
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) close() }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Keep the highlighted option in view
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  function openList() {
    if (disabled) return
    setOpen(true); setQuery('')
    setActive(Math.max(0, options.findIndex(o => o.value === value)))
  }
  function close() { setOpen(false); setQuery('') }
  function pick(o: SearchOption) { onChange(o.value); close(); inputRef.current?.blur() }

  function onKey(e: React.KeyboardEvent) {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) { e.preventDefault(); openList(); return }
    if (!open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(filtered.length - 1, a + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (filtered[active]) pick(filtered[active]) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
    else if (e.key === 'Tab') close()
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative' }} title={title}>
      <input
        ref={inputRef}
        value={open ? query : (selected?.label ?? '')}
        placeholder={open ? (selected?.label || 'Type to search…') : placeholder}
        onChange={e => { setQuery(e.target.value); setActive(0); if (!open) setOpen(true) }}
        onFocus={openList}
        onClick={() => { if (!open) openList() }}
        onKeyDown={onKey}
        disabled={disabled}
        autoFocus={autoFocus}
        autoComplete="off"
        style={{ width: '100%', paddingRight: 52, cursor: disabled ? 'not-allowed' : 'text' }}
      />
      <div style={{ position: 'absolute', right: 8, top: 0, bottom: 0, display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-muted)', pointerEvents: 'none' }}>
        {value && !disabled && (
          <button type="button" tabIndex={-1} title="Clear" onMouseDown={e => { e.preventDefault(); onChange(''); close() }}
            style={{ pointerEvents: 'auto', background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'inherit', display: 'flex' }}>
            <X size={13} />
          </button>
        )}
        <ChevronDown size={14} />
      </div>
      {open && (
        <div ref={listRef} role="listbox"
          style={{ position: 'absolute', zIndex: 50, top: 'calc(100% + 2px)', left: 0, right: 0, maxHeight: 260, overflowY: 'auto',
            background: 'var(--surface, #fff)', border: '1px solid var(--border)', borderRadius: 6, boxShadow: '0 8px 24px rgba(15,23,42,.12)' }}>
          {filtered.length === 0 ? (
            <div style={{ padding: '8px 12px', fontSize: 13, color: 'var(--text-muted)' }}>{emptyText}</div>
          ) : filtered.map((o, i) => (
            <div key={o.value} data-idx={i} role="option" aria-selected={o.value === value}
              onMouseDown={e => { e.preventDefault(); pick(o) }}
              onMouseEnter={() => setActive(i)}
              style={{ padding: '7px 12px', fontSize: 13, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: 10,
                background: i === active ? 'var(--bg, #f1f5f9)' : undefined, fontWeight: o.value === value ? 600 : undefined }}>
              <span>{o.label}</span>
              {o.hint && <span style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{o.hint}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
