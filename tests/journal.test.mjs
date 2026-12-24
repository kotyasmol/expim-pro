import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seed, report, week, all } from '../src/ledger.ts'
import { encode, decode, updateOperation, validate } from '../src/journal.ts'

test('Копия JSON и исправление цены с копейками не меняют исходный журнал', () => {
  const next = updateOperation(seed, { ...seed[3], price: 150001, fee: 30001 })
  assert.equal(next.length, seed.length)
  assert.deepEqual(decode(encode(next)), next)
  assert.equal(report(next, week, all).totals.profit, 161001)
  assert.equal(report(seed, week, all).totals.profit, 161000)
})
test('Повтор ID, несуществующая дата, отрицательные расходы и некорректное списание отклоняются', () => {
  assert.throws(() => validate([...seed, seed[0]]))
  assert.throws(() => updateOperation(seed, { ...seed[0], date: '2026-02-29' }))
  assert.throws(() => updateOperation(seed, { ...seed[4], fee: -5 }))
  assert.throws(() => validate(seed.filter((o) => o.id !== 2)), /не хватает/)
  assert.throws(() => decode('{}'))
})
test('Порядок списаний внутри дня стабилен, новая номенклатура имеет свою очередь', () => {
  const receipt = { ...seed[0], date: week.end, id: 9, product: 'Кофе' }
  const sale = { ...seed[3], source: undefined, date: week.end, id: 7, product: 'Кофе', qty: 1 }
  const ops = validate([...seed, sale, receipt])
  const r = report(ops, week, all)
  assert.equal(r.sales.at(-1).parts[0].id, 9)
  assert.equal(r.inventory.value, 280000)
})
