import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import initSqlJs from 'sql.js'
import { initialBook, overview, transition, impact, afterRevision } from '../src/book.ts'
import { seed, week, report, all, fifo } from '../src/ledger.ts'
import { validate } from '../src/journal.ts'
import { reconcile, sampleOzon, sampleWB } from '../src/integration.ts'
import { checkedGroups, financialReport, snapshot } from '../src/database.ts'
import { timeSeries } from '../src/series.ts'
import { quote } from '../src/pricing.ts'
import { verifyReport } from '../server/storage.mjs'

const SQL = await initSqlJs()
const read = (name) => readFileSync(new URL('../sql/' + name + '.sql', import.meta.url), 'utf8')
function both(ops, period = week) {
  const result = financialReport(SQL, snapshot(SQL, read('schema'), ops), read('report'), ops, period, all)
  const t = overview(ops).t
  const native = verifyReport(ops).find((row) => row.kind === 'total')
  for (const [key, value] of Object.entries(t)) assert.equal(value, native[key])
  return result
}
function ret(id = 7, qty = 1, date = week.end) {
  return { ...seed[3], source: undefined, id, qty, date, reversalOf: 4, fee: 0, shipping: 5000, ads: 0 }
}
test('Частичный возврат даёт новую партию по исходной цене и списывает обратную логистику', () => {
  const ops = validate([...seed, ret()])
  const r = both(ops)
  assert.equal(r.totals.revenue, 540000)
  assert.equal(r.totals.cost, 320000)
  assert.equal(r.totals.profit, 86000)
  assert.equal(r.inventory.value, 360000)
  assert.equal(r.lots.at(-1).originalLot, 1)
  assert.equal(timeSeries(r, week).at(-1).balance, 360000)
  assert.equal(r.byMarket.find((m) => m.label === 'Ozon').profit, 66000)
})
test('Повторный возврат берёт вторую партию и не разрешает вернуть третью единицу', () => {
  const ops = validate([...seed, ret(), ret(8)])
  assert.equal(both(ops).lots.at(-1).price, 100000)
  assert.throws(() => validate([...ops, ret(9)]), /превышает/)
  assert.throws(() => validate([...seed, ret(7, 1, '2026-12-04')]), /исходная продажа/)
  assert.throws(() => validate([...ops.filter((o) => o.id !== 4)]), /исходная продажа/)
})
test('Возврат относится к дате приёмки. Новая продажа повторно списывает возвращённый товар', () => {
  const d = '2026-12-08'
  const ops = validate([...seed, ret(7, 2, d)])
  const r = both(ops, { start: d, end: d })
  assert.deepEqual([r.totals.revenue, r.totals.cost, r.totals.profit], [-300000, -180000, -125000])
  assert.equal(report(ops, week, all).inventory.value, 280000)
  const sale = { ...seed[3], source: undefined, id: 8, date: d, qty: 3 }
  const after = both(validate([...ops, sale]), { ...week, end: d })
  assert.equal(after.history.at(-1).cost, 280000)
  assert.equal(after.inventory.value, 180000)
})
test('Ozon исправляет комиссию один раз, повторы и устаревшие редакции не проводят суммы повторно', () => {
  const cmd = { type: 'import', feed: sampleOzon }
  const updated = transition(initialBook(), cmd)
  assert.equal(both(updated.operations).totals.profit, 152000)
  assert.equal(updated.history[0].profitDelta, -9000)
  assert.equal(transition(updated, cmd), updated)
  const old = structuredClone(sampleOzon)
  old.rows[0].version = 1
  assert.equal(transition(updated, { type: 'import', feed: old }), updated)
  const replay = transition(updated, { type: 'restore', revision: 1 })
  assert.equal(replay.revision, 2)
  assert.equal(overview(replay.operations).t.profit, 161000)
})
test('WB сопоставляет SKU, выявляет повтор и добавляет только отсутствующую продажу', () => {
  const x = reconcile(seed, sampleWB)
  assert.equal(x.changed, 1)
  assert.equal(x.operations.at(-1).product, 'Товар Б')
  assert.equal(both(x.operations, { ...week, end: '2026-12-08' }).totals.profit, 198000)
  assert.equal(reconcile(x.operations, sampleWB).changed, 0)
})
test('Пакет отклоняется целиком при недостающей строке, сумме, чужом SKU или конфликте версии', () => {
  for (const patch of [
    (f) => f.count++,
    (f) => f.grossKop++,
    (f) => (f.rows[1].offer = 'unknown'),
    (f) => f.rows[1].commission++,
    (f) => (f.rows[1].posting = f.rows[0].posting),
  ]) {
    const f = structuredClone(sampleOzon)
    patch(f)
    assert.throws(() => reconcile(seed, f))
    assert.equal(overview(seed).t.profit, 161000)
  }
})
test('Закрытие блокирует исправления, импорт и откат, но допускает операции будущих дат', () => {
  const v1 = transition(initialBook(), { type: 'import', feed: sampleOzon })
  const closed = transition(v1, { type: 'close', day: week.end })
  assert.throws(() => transition(closed, { type: 'restore', revision: 1 }), /закрыт/)
  assert.throws(() => transition(closed, { type: 'save', operations: [] }), /закрыт/)
  assert.throws(
    () =>
      transition(closed, {
        type: 'save',
        operations: [{ ...seed[0], date: '2026-12-02' }, ...seed.slice(1)],
      }),
    /закрыт/,
  )
  assert.throws(
    () =>
      transition(transition(initialBook(), { type: 'close', day: week.end }), {
        type: 'import',
        feed: sampleOzon,
      }),
    /закрыт/,
  )
  assert.equal(transition(closed, { type: 'import', feed: sampleWB }).revision, 3)
  assert.throws(() => transition(closed, { type: 'reopen', reason: '' }))
  assert.equal(transition(closed, { type: 'reopen', reason: 'Сверка с отчётом' }).closed, '')
})
test('Цена для целевой маржи учитывает несколько партий, комиссию и округление до копеек', () => {
  const { lots } = fifo(seed, '2026-12-04')
  const r = quote(lots, 'Товар А', 2, 150000, 1000, 25000, 2500)
  assert.deepEqual(
    [r.cost, r.fee, r.profit, r.breakEven, r.threshold],
    [180000, 30000, 65000, 113889, 157692],
  )
  assert.throws(() => quote(lots, 'Товар А', 5, 1, 1, 0, 0))
  assert.throws(() => quote(lots, 'Товар А', 1, 1, 5000, 0, 5000))
})
test('Сверка 100 детерминированных журналов со случайными ценами и количеством по независимой поштучной модели', () => {
  let x = 1351
  const next = () => (x = (x * 16807) % 2147483647)
  for (let j = 0; j < 100; j++) {
    const ref = [],
      ops = []
    let expected = 0
    for (let id = 1; id <= 60; id++) {
      const qty = (next() % 7) + 1,
        price = (next() % 100000) + 1
      if (ref.length < qty || next() % 2 === 0) {
        ops.push({
          ...seed[0],
          id,
          qty,
          price,
          date: new Date(Date.UTC(2026, 1, id)).toISOString().slice(0, 10),
        })
        ref.push(...Array(qty).fill(price))
      } else {
        ops.push({
          ...seed[3],
          source: undefined,
          id,
          qty,
          price,
          date: new Date(Date.UTC(2026, 1, id)).toISOString().slice(0, 10),
        })
        expected += ref.splice(0, qty).reduce((a, b) => a + b, 0)
      }
    }
    const v = overview(ops.reverse())
    assert.equal(v.t.cost, expected)
    assert.equal(
      v.inventory.value,
      ref.reduce((a, b) => a + b, 0),
    )
  }
})

test('Проверка всех полей даже при повторной загрузке устаревшей строки', () => {
  const updated = reconcile(seed, sampleOzon).operations
  for (const value of [undefined, null, 0, '1', 1.5, -1]) {
    const feed = structuredClone(sampleOzon)
    feed.rows[0].version = value
    assert.throws(() => reconcile(updated, feed), /версия/)
  }
  const old = structuredClone(sampleOzon)
  old.rows[0].version = 1
  old.rows[0].delivery = -100
  assert.throws(() => reconcile(updated, old))
})
test('Граница целевой цены после округления комиссии совпадает с перебором каждой копейки', () => {
  for (const qty of [1, 2, 7])
    for (const fee of [0, 1000, 3333, 5000, 7100])
      for (const target of [0, 100, 2000, 2500]) {
        const result = quote([{ left: qty, product: 'А', price: 73 }], 'А', qty, 50, fee, 33, target)
        let p = 1
        const reaches = (p) =>
          (p * qty - 73 * qty - 33 - Math.floor((p * qty * fee + 5000) / 10000)) * 10000 >= p * qty * target
        while (!reaches(p)) p++
        assert.equal(result.threshold, p)
        assert.ok(reaches(result.recommended))
      }
})

test('История показывает факторы именно выбранной версии, даже после закрытия, открытия и новых продаж', () => {
  const first = transition(initialBook(), { type: 'import', feed: sampleOzon })
  const second = transition(first, { type: 'close', day: week.end })
  const third = transition(second, { type: 'reopen', reason: 'Корректировка' })
  const latest = transition(third, { type: 'import', feed: sampleWB })
  const one = impact(first.history[0].before, afterRevision(latest, 1))
  assert.deepEqual(one.factors, [{ key: 'fee', from: 69000, to: 78000, contribution: -9000 }])
  const four = impact(latest.history[0].before, afterRevision(latest, 4))
  assert.equal(four.profitDelta, 37000)
  assert.equal(
    four.factors.reduce((s, f) => s + f.contribution, 0),
    37000,
  )
  assert.equal(impact(latest.operations, first.history[0].before).profitDelta, -28000)
})

test('SQL-контроль находит ошибку распределения между товарами при верной общей прибыли', () => {
  const rows = verifyReport(seed)
  const sales = fifo(seed).sales
  const [a, b] = rows.filter((r) => r.kind === 'product')
  a.profit += 100
  b.profit -= 100
  assert.throws(() => checkedGroups(rows, sales), /расходятся/)
  assert.throws(
    () =>
      checkedGroups(
        verifyReport(seed).filter((r) => r.label !== 'Ozon'),
        sales,
      ),
    /расходятся/,
  )
})
