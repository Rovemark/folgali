'use client'

// The round buttons of the toolbar: a switch (title, topics, +18, preview), a button (mention) and the picker of a file (picture,
// video). All are 44 px to touch, say what they do by their name (the icon is decoration) and show the name as a tooltip on hover.
import type { ChangeEventHandler, ReactNode } from 'react'

export function ToolButton({ label, pressed, onClick, disabled, controls, text, children }: {
  label: string
  pressed?: boolean
  onClick: () => void
  disabled?: boolean
  controls?: string
  /** the tool is a word (the +18 mark), not an icon */
  text?: boolean
  children: ReactNode
}) {
  return (
    <button type="button" className={`cp-tool${text ? ' cp-tool-text' : ''}`} aria-label={label} title={label} aria-pressed={pressed} aria-controls={controls} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}

export function ToolFile({ label, accept, multiple, onChange, disabled, describedBy, children }: {
  label: string
  accept: string
  multiple?: boolean
  onChange: ChangeEventHandler<HTMLInputElement>
  disabled?: boolean
  describedBy?: string
  children: ReactNode
}) {
  return (
    <label className="cp-tool" title={label} data-desligado={disabled || undefined}>
      <input type="file" accept={accept} multiple={multiple} onChange={onChange} className="reader-only" disabled={disabled} aria-describedby={describedBy} />
      {children}
      <span className="reader-only">{label}</span>
    </label>
  )
}
