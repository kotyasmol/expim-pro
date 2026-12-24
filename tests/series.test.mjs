import { test } from 'node:test'
import assert from 'node:assert/strict'
import { report, seed, week, all } from '../src/ledger.ts'
import { timeSeries } from '../src/series.ts'
test('График показывает стоимость общего склада и выручку за день', () => {
  const points = timeSeries(report(seed, week, all), week)
  assert.deepEqual(
    points.map((p) => p.balance),
    [80000, 80000, 380000, 680000, 500000, 400000, 280000],
  )
  assert.deepEqual(
    points.map((p) => p.revenue),
    [0, 0, 0, 0, 300000, 150000, 240000],
  )
})
test('Остатки включают предыдущие дни и вторую площадку, выручка ограничена фильтром', () => {
  const period = { ...week, start: '2026-12-05' }
  const points = timeSeries(report(seed, period, 'Wildberries'), period)
  assert.deepEqual(
    points.map((p) => [p.balance, p.revenue]),
    [
      [500000, 0],
      [400000, 150000],
      [280000, 0],
    ],
  )
})
test('Длинный период сохраняет итоговую выручку и остаток', () => {
  const period = { ...week, end: '2027-12-07' }
  const points = timeSeries(report(seed, period, all), period)
  assert.ok(points.length <= 31)
  assert.equal(points.at(-1).balance, 280000)
  assert.equal(
    points.reduce((sum, p) => sum + p.revenue, 0),
    690000,
  )
})
