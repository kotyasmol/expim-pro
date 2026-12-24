import { Calendar, Box, ChevronRight, Store } from 'lucide-react'
import type { ReactNode } from 'react'
import { channels, products, type Operation, type Amount, type Sold, type Lot, type Product } from './ledger'

import type { Channel } from './catalog'
export type Pane =
  | { kind: 'product'; id?: number }
  | { kind: 'card'; id: number }
  | { kind: 'platform'; channel?: Channel }
  | { kind: 'bulk' }
  | { kind: 'restock'; items: { id: number; qty: number }[] }
  | { kind: 'add'; product?: string; receipt?: boolean }
  | { kind: 'scenario'; product?: string }
  | { kind: 'list'; field: Amount; rows: Sold[]; group?: string }
  | { kind: 'sale'; item: Sold }
  | { kind: 'lot'; item: Lot }
  | { kind: 'stock'; product?: Product }
  | { kind: 'edit' | 'delete'; item: Operation }
  | { kind: 'return'; item: Sold }
  | { kind: 'sync' | 'locking' | 'mode' | 'history' }
  | { kind: 'help' | 'flow' | 'reset' | 'data' | 'clear' }
export type Open = (pane: Pane) => void

export function Switch({
  labels,
  index,
  change,
  name,
  variant = '',
}: {
  labels: string[]
  index: number
  change: (value: number) => void
  name: string
  variant?: string
}) {
  return (
    <div role="group" aria-label={name} className={'switch ' + variant}>
      {labels.map((s, i) => (
        <button type="button" aria-pressed={i === index} key={s} onClick={() => change(i)}>
          {s}
        </button>
      ))}
    </div>
  )
}
export function SymbolBox({ name }: { name: string }) {
  const Icon = channels.some((c) => c === name) ? Store : Box
  return (
    <span aria-hidden className={'symbol ' + (name === products[1] || name === channels[1] ? 'violet' : '')}>
      <Icon />
    </span>
  )
}
export function Row({
  title,
  subtitle,
  value,
  onClick,
  accent = '',
}: {
  title: ReactNode
  subtitle?: ReactNode
  value: ReactNode
  onClick: () => void
  accent?: string
}) {
  return (
    <button className="line-item" onClick={onClick}>
      <span>
        {title}
        {subtitle && <small>{subtitle}</small>}
      </span>
      <b className={accent}>{value}</b>
      <ChevronRight size={18} />
    </button>
  )
}
export const tone = (n: number) => (n < 0 ? 'negative' : n > 0 ? 'positive' : '')
export function Pair({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="pair">
      <span>{label}</span>
      <span>{children}</span>
    </div>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

// Keep the report's day-month-year order even if the native date picker uses another locale.
export function DateField({
  label,
  value,
  update,
}: {
  label: string
  value: string
  update: (value: string) => void
}) {
  return (
    <label>
      {label}
      <span className="calendar-field">
        <input
          type="date"
          min="2000-01-01"
          max="2099-12-31"
          required
          value={value}
          onChange={(event) => update(event.target.value)}
          onClick={(event) => {
            if (event.currentTarget.showPicker) {
              try {
                event.currentTarget.showPicker()
              } catch {
                /* Use native input in restricted contexts. */
              }
            }
          }}
        />
        <span aria-hidden>
          {value ? value.split('-').reverse().join('.') : 'дд.мм.гггг'}
          <Calendar size={20} />
        </span>
      </span>
    </label>
  )
}
