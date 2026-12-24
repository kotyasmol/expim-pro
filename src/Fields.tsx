import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
export function Field({
  label,
  value,
  onChange,
  unit = '₽',
  optional = false,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  unit?: string
  optional?: boolean
}) {
  return (
    <label>
      {label}
      <span className="input">
        <input
          required={!optional}
          inputMode={unit === 'шт.' ? 'numeric' : 'decimal'}
          autoComplete="off"
          placeholder="0"
          maxLength={10}
          value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(e.target.value)}
        />
        <span>{unit}</span>
      </span>
    </label>
  )
}
export function Choice({
  label,
  children,
  value,
  onChange,
}: {
  label: string
  children: ReactNode
  value: string
  onChange: (v: string) => void
}) {
  return (
    <label>
      {label}
      <span className="input">
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {children}
        </select>
        <ChevronDown />
      </span>
    </label>
  )
}
export const kopecks = (value: string) =>
  /^\d{1,7}([.,]\d{1,2})?$/.test(value) ? Math.round(Number(value.replace(',', '.')) * 100) : NaN
