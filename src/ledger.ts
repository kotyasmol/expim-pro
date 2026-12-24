// Amounts are integer kopecks. A product has one stock pool across both channels.
export const products = ['Товар А', 'Товар Б'] as const
export const channels = ['Ozon', 'Wildberries'] as const
export type Product = string
export type Market = string
export type Range = { start: string; end: string }
export const week = { start: '2026-12-01', end: '2026-12-07' }
export const all = 'Все площадки'
export type Filter = Market | typeof all
type Entry = { productId?: number; id: number; date: string; product: Product; qty: number; price: number }
export type Receipt = Entry & { type: 'in'; supplier?: string; returnedBy?: number; originalLot?: number }
export type Source = { externalId: string; revision: number }
export type Sale = Entry & {
  type: 'out'
  market: Market
  fee: number
  shipping: number
  ads: number
  reversalOf?: number
  source?: Source
}
export type Operation = Receipt | Sale
export type Lot = Receipt & { left: number }
export type Sold = Sale & {
  parts: Receipt[]
  cost: number
  revenue: number
  expenses: number
  profit: number
}
export const seed: Operation[] = [
  { id: 1, date: '2026-12-01', product: products[0], type: 'in', qty: 1, price: 80000 },
  { id: 2, date: '2026-12-03', product: products[0], type: 'in', qty: 3, price: 100000 },
  { id: 3, date: '2026-12-04', product: products[1], type: 'in', qty: 5, price: 60000 },
  {
    id: 4,
    date: '2026-12-05',
    product: products[0],
    type: 'out',
    market: 'Ozon',
    qty: 2,
    price: 150000,
    fee: 30000,
    shipping: 10000,
    ads: 15000,
    source: { externalId: 'OZ-1004', revision: 1 },
  },
  {
    id: 5,
    date: '2026-12-06',
    product: products[0],
    type: 'out',
    market: 'Wildberries',
    qty: 1,
    price: 150000,
    fee: 15000,
    shipping: 5000,
    ads: 10000,
    source: { externalId: 'WB-1005', revision: 1 },
  },
  {
    id: 6,
    date: '2026-12-07',
    product: products[1],
    type: 'out',
    market: 'Ozon',
    qty: 2,
    price: 120000,
    fee: 24000,
    shipping: 12000,
    ads: 8000,
    source: { externalId: 'OZ-1006', revision: 1 },
  },
]

export function fifo(operations: Operation[], until = '9999-12-31') {
  const lots: Lot[] = [],
    sales: Sold[] = []
  const queues = new Map<string, { lots: Lot[]; first: number }>()
  // Keep the unreturned portion of each historical allocation. Partial returns
  // consume the sale's original parts in order, never today's average value.
  const soldById = new Map<number, { sale: Sale; remaining: Receipt[]; cursor: number }>()
  // No times in the input. Process receipts first, then sales in insertion order.
  const sorted = operations
    .filter((o) => o.date <= until)
    .sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type) || a.id - b.id)
  for (const entry of sorted) {
    let queue = queues.get(entry.product)
    if (!queue) {
      queue = { lots: [], first: 0 }
      queues.set(entry.product, queue)
    }
    if (entry.type === 'in') {
      const lot = { ...entry, left: entry.qty }
      lots.push(lot)
      queue.lots.push(lot)
      continue
    }
    if (entry.reversalOf !== undefined) {
      const original = soldById.get(entry.reversalOf)
      if (
        !original ||
        original.sale.product !== entry.product ||
        original.sale.market !== entry.market ||
        original.sale.price !== entry.price
      )
        throw new Error(
          'Для возврата нужна исходная продажа на ту же дату или раньше с тем же товаром, ценой и площадкой.',
        )
      let remaining = entry.qty,
        restored = 0
      const parts: Receipt[] = []
      while (remaining > 0) {
        const part = original.remaining[original.cursor]
        if (!part)
          throw new Error('Возврат превышает количество проданных единиц за вычетом прошлых возвратов.')
        const qty = Math.min(part.qty, remaining)
        parts.push({ ...part, qty })
        part.qty -= qty
        if (!part.qty) original.cursor++
        restored += part.price * qty
        remaining -= qty
        const batch: Lot = {
          id: -(entry.id * 10000 + parts.length),
          type: 'in',
          product: entry.product,
          date: entry.date,
          qty,
          left: qty,
          price: part.price,
          productId: entry.productId,
          returnedBy: entry.id,
          originalLot: part.id,
        }
        queue.lots.push(batch)
        lots.push(batch)
      }
      const revenue = -entry.price * entry.qty
      sales.push({
        ...entry,
        qty: -entry.qty,
        parts,
        revenue,
        cost: -restored,
        expenses: entry.shipping,
        profit: revenue + restored - entry.shipping,
      })
      continue
    }
    let need = entry.qty,
      cost = 0
    const parts: Receipt[] = []
    while (need && queue.first < queue.lots.length) {
      const lot = queue.lots[queue.first]
      const qty = Math.min(lot.left, need)
      need -= qty
      lot.left -= qty
      if (!lot.left) queue.first++
      cost += lot.price * qty
      parts.push({ ...lot, qty })
    }
    if (need > 0)
      throw new Error(
        'Для продажи «' +
          entry.product +
          '» ' +
          dateText(entry.date) +
          ' не хватает ' +
          need +
          ' шт. Проверьте дату и количество или добавьте поступление.',
      )
    const revenue = entry.qty * entry.price,
      expenses = entry.fee + entry.shipping + entry.ads
    soldById.set(entry.id, { sale: entry, remaining: parts.map((p) => ({ ...p })), cursor: 0 })
    sales.push({ ...entry, parts, cost, revenue, expenses, profit: revenue - cost - expenses })
  }
  return { lots, sales }
}
export function sum(rows: Sold[]) {
  const result = { revenue: 0, cost: 0, profit: 0, expenses: 0, qty: 0, fee: 0, shipping: 0, ads: 0 }
  for (const row of rows) {
    for (const key of Object.keys(result) as (keyof typeof result)[]) result[key] += row[key]
  }
  return result
}
export function stock(lots: Lot[]) {
  return lots.reduce((s, l) => ({ qty: s.qty + l.left, value: s.value + l.left * l.price }), {
    qty: 0,
    value: 0,
  })
}
export function report(ops: Operation[], period: Range, market: Filter) {
  // Always calculate FIFO before applying the reporting window or marketplace filter.
  const { lots, sales: history } = fifo(ops, period.end)
  const sales = history.filter((s) => s.date >= period.start && (market === all || market === s.market))
  return { sales, history, lots, totals: sum(sales), inventory: stock(lots) }
}
export type Report = ReturnType<typeof report>
export type Amount = 'profit' | 'expenses' | 'revenue' | 'cost' | 'fee' | 'shipping' | 'ads'
export const titles = {
  profit: 'Прибыль',
  expenses: 'Расходы',
  revenue: 'Выручка',
  cost: 'Себестоимость',
  fee: 'Комиссии',
  shipping: 'Логистика',
  ads: 'Реклама',
}
const number = new Intl.NumberFormat('ru-RU', { useGrouping: 'always', maximumFractionDigits: 2 })
const fractional = new Intl.NumberFormat('ru-RU', {
  useGrouping: 'always',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
export const money = (n: number) => (n % 100 ? fractional : number).format(n === 0 ? 0 : n / 100) + ' ₽'
export const pct = (n: number, base: number, digits = 2) =>
  base > 0 ? ((n / base) * 100).toFixed(digits).replace('.', ',') + '%' : '—'
export const day = (date: string) => new Date(date + 'T12:00:00')
export function dateText(date: string, format: 'full' | 'short' | 'day' = 'full') {
  const d = day(date),
    opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: format === 'full' ? 'long' : 'short' }
  return d.toLocaleDateString('ru-RU', opts) + (format === 'day' ? '' : ' ' + d.getFullYear())
}
export function rangeLabel({ start, end }: Range) {
  if (start === end) return dateText(start, 'short')
  if (start.slice(0, 7) === end.slice(0, 7)) return Number(start.slice(-2)) + '–' + dateText(end, 'short')
  if (start.slice(0, 4) === end.slice(0, 4)) return dateText(start, 'day') + ' – ' + dateText(end, 'short')
  return day(start).toLocaleDateString('ru-RU') + ' – ' + day(end).toLocaleDateString('ru-RU')
}
