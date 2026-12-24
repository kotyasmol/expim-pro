import type { Range, Report } from './ledger'

const dayMs = 86_400_000
function iso(ms: number) {
  return new Date(ms).toISOString().slice(0, 10)
}

// Use all receipts and FIFO charges for the shared warehouse. Revenue follows the marketplace filter.
export function timeSeries({ lots, history, sales }: Report, period: Range) {
  const start = Date.parse(period.start),
    end = Date.parse(period.end)
  const days = (end - start) / dayMs + 1
  const step = Math.ceil(days / 31)
  const buckets = Array.from({ length: Math.ceil(days / step) }, (_, i) => ({
    start: iso(start + i * step * dayMs),
    end: iso(Math.min(end, start + ((i + 1) * step - 1) * dayMs)),
    balance: 0,
    revenue: 0,
  }))
  const at = (d: string) => buckets[Math.max(0, Math.floor((Date.parse(d) - start) / dayMs / step))]
  for (const l of lots) if (!l.returnedBy) at(l.date).balance += l.qty * l.price
  for (const s of history) at(s.date).balance -= s.cost
  for (const s of sales) at(s.date).revenue += s.revenue
  for (let i = 1; i < buckets.length; i++) buckets[i].balance += buckets[i - 1].balance
  return buckets
}
