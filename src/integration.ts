import { fold, fromOperations, type Directory } from './catalog.ts'
import { channels, type Operation, type Sale } from './ledger.ts'
import { checkFeedRows, validate } from './journal.ts'

// Two illustrative feeds. No credentials or live marketplace calls.
export const sampleOzon = {
  market: 'Ozon' as const,
  count: 2,
  grossKop: 540000,
  rows: [
    {
      posting: 'OZ-1004',
      version: 2,
      offer: 'OZ-1',
      day: '2026-12-05',
      quantity: 2,
      price: 150000,
      commission: 39000,
      delivery: 10000,
      promotion: 15000,
    },
    {
      posting: 'OZ-1006',
      version: 1,
      offer: 'OZ-2',
      day: '2026-12-07',
      quantity: 2,
      price: 120000,
      commission: 24000,
      delivery: 12000,
      promotion: 8000,
    },
  ],
}
export const sampleWB = {
  market: 'Wildberries' as const,
  count: 2,
  grossKop: 270000,
  rows: [
    {
      line: 'WB-1005',
      rev: 1,
      sku: 'WB-1',
      date: '2026-12-06',
      qty: 1,
      unitKop: 150000,
      fees: { seller: 15000, logistics: 5000, ads: 10000 },
    },
    {
      line: 'WB-1007',
      rev: 1,
      sku: 'WB-2',
      date: '2026-12-08',
      qty: 1,
      unitKop: 120000,
      fees: { seller: 12000, logistics: 7000, ads: 4000 },
    },
  ],
}
type Feed = typeof sampleOzon | typeof sampleWB
function adapt(feed: Feed, directory: Directory): Sale[] {
  const aliases = new Map(directory.items.map((i) => [fold(feed.market === 'Ozon' ? i.ozon : i.wb), i]))
  function product(sku: string) {
    const found = typeof sku === 'string' && fold(sku) && aliases.get(fold(sku))
    if (!found)
      throw new Error(
        'Неизвестный SKU «' +
          String(sku).slice(0, 60) +
          '». В разделе «Товары» укажите его в карточке для ' +
          feed.market +
          '.',
      )
    return found.name
  }
  if (feed.market === 'Ozon')
    return feed.rows.map((r) => ({
      type: 'out',
      id: 0,
      market: 'Ozon',
      product: product(r.offer),
      qty: r.quantity,
      price: r.price,
      date: r.day,
      fee: r.commission,
      shipping: r.delivery,
      ads: r.promotion,
      source: { externalId: r.posting, revision: r.version },
    }))
  return feed.rows.map((r) => ({
    type: 'out',
    id: 0,
    market: 'Wildberries',
    product: product(r.sku),
    qty: r.qty,
    price: r.unitKop,
    date: r.date,
    fee: r.fees.seller,
    shipping: r.fees.logistics,
    ads: r.fees.ads,
    source: { externalId: r.line, revision: r.rev },
  }))
}
export function reconcile(operations: Operation[], payload: unknown, directory = fromOperations(operations)) {
  const feed = payload as Feed
  if (
    !feed ||
    !channels.includes(feed.market) ||
    !Array.isArray(feed.rows) ||
    !feed.rows.length ||
    feed.rows.length > 250
  )
    throw new Error('Ожидается отчёт Ozon или Wildberries от 1 до 250 строк.')
  if (feed.count !== feed.rows.length)
    throw new Error('Неполная выгрузка. Число строк не совпало с контрольным.')
  let rows: Sale[]
  try {
    rows = adapt(feed, directory)
    checkFeedRows(rows)
  } catch (e) {
    if (e instanceof TypeError) throw new Error('Проверьте структуру строк файла.')
    throw e
  }
  if (!Number.isSafeInteger(feed.grossKop) || rows.reduce((s, r) => s + r.qty * r.price, 0) !== feed.grossKop)
    throw new Error('Не сходится контрольная сумма выручки. Пакет не проведён.')
  const known = new Map<string, Sale>()
  for (const o of operations)
    if (o.type === 'out' && o.market === feed.market && o.source) known.set(o.source.externalId, o)
  const seen = new Set<string>()
  const changes = new Map<number, Operation>(operations.map((o) => [o.id, o]))
  let sequence = Math.max(0, ...changes.keys())
  const lines = rows.map((row) => {
    const ref = row.source!
    if (seen.has(ref.externalId)) throw new Error('Повтор номера строки внутри выгрузки.')
    seen.add(ref.externalId)
    const previous = known.get(ref.externalId)
    row.id = previous?.id ?? ++sequence
    let status = 'Новая продажа'
    if (previous) {
      if (ref.revision < previous.source!.revision) status = 'Устарела'
      else if (ref.revision === previous.source!.revision) {
        if (
          !(['product', 'date', 'price', 'qty', 'fee', 'ads', 'shipping'] as const).every(
            (k) => previous[k] === row[k],
          )
        )
          throw new Error(
            'Конфликт версии ' +
              ref.externalId +
              '. Суммы или реквизиты различаются при одинаковом номере версии.',
          )
        status = 'Без изменений'
      } else status = 'Исправление'
    }
    const applied = !previous || ref.revision > previous.source!.revision
    if (applied) changes.set(row.id, row)
    return { ref: ref.externalId, status, applied, revision: ref.revision, id: row.id }
  })
  return {
    market: feed.market,
    lines,
    operations: validate([...changes.values()]),
    changed: lines.filter((l) => l.applied).length,
  }
}
