import test from 'node:test'
import assert from 'node:assert/strict'
import { seed, week, report, fifo, all } from '../src/ledger.ts'
test('Прибыль, остатки и списание из двух партий', () => {
  const { sales, totals, inventory } = report(seed, week, all)
  assert.deepEqual(
    sales[0].parts.map((p) => [p.qty, p.price]),
    [
      [1, 80000],
      [1, 100000],
    ],
  )
  assert.deepEqual(
    [totals.revenue, totals.cost, totals.expenses, totals.profit],
    [690000, 400000, 129000, 161000],
  )
  assert.deepEqual(inventory, { qty: 4, value: 280000 })
})
test('Продажи до начала периода и на другой площадке влияют на FIFO', () => {
  const r = report(seed, { start: '2026-12-06', end: '2026-12-06' }, 'Wildberries')
  assert.deepEqual([r.totals.cost, r.totals.profit, r.inventory.value], [100000, 20000, 400000])
})
test('Операция задним числом пересчитывает историю или выявляет нехватку', () => {
  const extra = { ...seed[0], id: 7, date: '2026-12-02', price: 60000 }
  assert.equal(fifo([...seed, extra]).sales[0].cost, 140000)
  assert.throws(() => fifo([...seed, { ...seed[3], id: 7, date: '2026-12-04' }]), /не хватает/)
  assert.equal(fifo(seed).sales[0].cost, 180000)
})
