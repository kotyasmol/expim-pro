import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import initSqlJs from 'sql.js'
import { all, week, seed } from './src/ledger.ts'
import { validate } from './src/journal.ts'
import { snapshot, financialReport } from './src/database.ts'

// Fixed dataset with exact expected outcomes, running the same WASM module as the UI.
const SQL = await initSqlJs()
const read = (name) => readFileSync(new URL('./sql/' + name + '.sql', import.meta.url), 'utf8')
const operations = validate(
  Array.from({ length: 2500 }, (_, i) => {
    const product = 'SKU ' + (i % 100)
    const id = 2 * i + 1
    return [
      { ...seed[0], product, id, qty: 2 },
      { ...seed[3], source: undefined, product, id: id + 1, market: i % 2 ? 'Ozon' : 'Wildberries' },
    ]
  }).flat(),
)
const schema = read('schema'),
  query = read('report')
const start = performance.now()
const bytes = snapshot(SQL, schema, operations)
const creation = performance.now() - start
const timings = []
for (let i = -3; i < 30; i++) {
  const before = performance.now()
  const r = financialReport(SQL, bytes, query, operations, week, i % 2 ? all : 'Ozon')
  const elapsed = performance.now() - before
  assert.equal(r.totals.profit, (i % 2 ? 2500 : 1250) * (300000 - 160000 - 55000))
  assert.equal(r.inventory.value, 0)
  if (i >= 0) timings.push(elapsed)
}
timings.sort((a, b) => a - b)
const percentile = (p) => timings[Math.ceil(p * timings.length) - 1].toFixed(1)
console.log(
  process.version +
    ' · ' +
    process.platform +
    ' ' +
    process.arch +
    ' · 5 000 операций, 100 товаров, 2 площадки',
)
console.log('Построение снимка SQLite / WASM, мс', creation.toFixed(1))
console.log(
  '30 отчётов после 3 прогревов, FIFO + SQL + контроль итогов. Медиана / p95, мс',
  percentile(0.5),
  percentile(0.95),
)
