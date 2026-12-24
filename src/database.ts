import { fromOperations } from './catalog.ts'
import type { SqlJsStatic, SqlValue } from 'sql.js'
import { all, fifo, report, sum, type Operation, type Range, type Filter, type Sold } from './ledger.ts'

// One relational projection for both sql.js and the native server-side SQLite driver.
export function populate(
  operations: Operation[],
  batch: (table: string, rows: SqlValue[][]) => void,
  directory = fromOperations(operations),
) {
  const { lots, sales } = fifo(operations)
  const cards = new Map(directory.items.map((i) => [i.name, i]))
  const productId = (name: string) => cards.get(name)!.id
  // Only actual aliases participate in imports. Manual sales get a reserved local listing.
  const sku = (market: string, name: string) => {
    const card = cards.get(name)!
    return (market === 'Ozon' ? card.ozon : market === 'Wildberries' ? card.wb : '') || '@local-' + card.id
  }
  batch(
    'products',
    directory.items.map((i) => [
      i.id,
      i.name,
      i.article,
      i.category,
      i.supplier,
      i.purchase,
      i.retail,
      i.minimum,
      +i.archived,
    ]),
  )
  batch(
    'sales_channels',
    directory.markets.map((m) => [m.name, m.rate, m.delivery, m.ads]),
  )
  const pairs = new Map<string, Set<string>>()
  for (const item of directory.items)
    pairs.set(item.name, new Set([...(item.ozon ? ['Ozon'] : []), ...(item.wb ? ['Wildberries'] : [])]))
  for (const sale of sales) pairs.get(sale.product)!.add(sale.market)
  batch(
    'listings',
    [...pairs].flatMap(([name, places]) => [...places].map((m) => [m, sku(m, name), productId(name)])),
  )
  batch(
    'receipts',
    lots.map((l) => [
      l.id,
      l.date,
      productId(l.product),
      l.qty,
      l.price,
      l.returnedBy ?? null,
      l.originalLot ?? null,
      l.supplier ?? null,
    ]),
  )
  batch(
    'sales',
    sales.map((s) => [
      s.id,
      s.date,
      s.market,
      sku(s.market, s.product),
      Math.abs(s.qty),
      s.price,
      s.reversalOf ?? null,
      s.source?.externalId ?? null,
      s.source?.revision ?? null,
    ]),
  )
  batch(
    'allocations',
    sales.flatMap((s) => s.parts.map((p) => [s.id, p.id, p.qty])),
  )
  batch(
    'expenses',
    sales.flatMap((s) => (['fee', 'shipping', 'ads'] as const).map((k) => [null, s.id, k, s[k]])),
  )
}
// Immutable SQLite snapshot. Rebuild only when the journal changes, never on hover or filter changes.
export function snapshot(
  SQL: SqlJsStatic,
  schema: string,
  operations: Operation[],
  directory = fromOperations(operations),
) {
  const db = new SQL.Database()
  try {
    db.run(schema)
    db.run('BEGIN; PRAGMA defer_foreign_keys=ON;')
    function batch(table: string, rows: SqlValue[][]) {
      if (!rows.length) return
      const stmt = db.prepare('INSERT INTO ' + table + ' VALUES (' + rows[0].map(() => '?').join(',') + ')')
      try {
        for (const row of rows) stmt.run(row)
      } finally {
        stmt.free()
      }
    }
    populate(operations, batch, directory)
    db.run('COMMIT')
    return db.export()
  } finally {
    db.close()
  }
}
type Row = ReturnType<typeof sum> & {
  kind: 'total' | 'product' | 'market'
  label: string
  margin_pct: number | null
}

export function financialReport(
  SQL: SqlJsStatic,
  bytes: Uint8Array,
  query: string,
  ops: Operation[],
  period: Range,
  market: Filter,
) {
  const detail = report(ops, period, market)
  const db = new SQL.Database(bytes)
  const result: Row[] = []
  try {
    const stmt = db.prepare(query, {
      ':start': period.start,
      ':end': period.end,
      ':market': market === all ? null : market,
    })
    try {
      while (stmt.step()) result.push(stmt.getAsObject() as Row)
    } finally {
      stmt.free()
    }
  } finally {
    db.close()
  }
  return { ...detail, ...checkedGroups(result, detail.sales) }
}

// Check each dimension, including missing and duplicate keys. Two opposite
// errors in different products would be invisible in the company total.
export function checkedGroups(result: Row[], sales: Sold[]) {
  const fail = () => {
    throw new Error('Итоги отчёта расходятся с журналом операций.')
  }
  const check = (actual: Row, expected: ReturnType<typeof sum>) => {
    for (const key of Object.keys(expected) as (keyof typeof expected)[])
      if (actual[key] !== expected[key]) fail()
  }
  const totalRows = result.filter((r) => r.kind === 'total')
  if (totalRows.length !== (sales.length ? 1 : 0)) fail()
  const totals = totalRows[0] ?? sum([])
  if (totalRows.length) check(totalRows[0], sum(sales))
  function groups(kind: 'product' | 'market') {
    const pending = new Map<string, Sold[]>()
    for (const sale of sales) {
      const name = sale[kind]
      if (!pending.has(name)) pending.set(name, [])
      pending.get(name)!.push(sale)
    }
    const items = result
      .filter((row) => row.kind === kind)
      .map((row) => {
        const rows = pending.get(row.label) ?? fail()
        check(row, sum(rows))
        pending.delete(row.label)
        return { ...row, name: row.label, rows }
      })
    if (pending.size) fail()
    return items
  }
  return { totals, byProduct: groups('product'), byMarket: groups('market') }
}
export type FinancialReport = ReturnType<typeof financialReport>
