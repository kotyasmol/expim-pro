import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import initSqlJs from 'sql.js'
import { seed, week, all } from '../src/ledger.ts'
import { snapshot, financialReport } from '../src/database.ts'

const SQL = await initSqlJs()
const schema = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8')
const query = readFileSync(new URL('../sql/report.sql', import.meta.url), 'utf8')
const run = (ops = seed, range = week, market = all) =>
  financialReport(SQL, snapshot(SQL, schema, ops), query, ops, range, market)

test('SQLite не дублирует расходы и себестоимость при списании из двух партий', () => {
  const r = run()
  assert.equal(r.totals.margin_pct, 23.33)
  assert.deepEqual(
    r.byProduct.map((p) => [p.name, p.cost, p.expenses, p.profit]),
    [
      ['Товар А', 280000, 85000, 85000],
      ['Товар Б', 120000, 44000, 76000],
    ],
  )
  assert.deepEqual(
    r.byMarket.map((p) => [p.name, p.profit, p.margin_pct]),
    [
      ['Ozon', 141000, 26.11],
      ['Wildberries', 20000, 13.33],
    ],
  )
})
test('SQL учитывает границы, площадку и пустой период', () => {
  const r = run(seed, { start: '2026-12-06', end: '2026-12-06' }, 'Wildberries')
  assert.equal(r.totals.profit, 20000)
  assert.equal(r.inventory.value, 400000)
  const empty = run(seed, { ...week, end: '2026-12-04' })
  assert.equal(empty.totals.profit, 0)
  assert.deepEqual(empty.byProduct, [])
})
test('Поступление задним числом обновляет и SQL-отчёт, и расшифровку', () => {
  const r = run([...seed, { ...seed[0], id: 7, date: '2026-12-02', price: 60000 }])
  assert.equal(r.totals.profit, 201000)
  assert.equal(r.byProduct[0].rows[0].cost, 140000)
  assert.equal(r.inventory.value, 380000)
})

test('Проект расширения связывает возврат с реальной партией и отклоняет повтор источника', () => {
  const db = new SQL.Database(snapshot(SQL, schema, seed))
  try {
    db.run(readFileSync(new URL('../sql/extensions.sql', import.meta.url), 'utf8'))
    const insert =
      "INSERT INTO source_events(market,seller_id,kind,external_id,line_id) VALUES('Ozon','demo','return','R1','1')"
    db.run(insert)
    assert.throws(() => db.run(insert), /UNIQUE/)
    db.run("INSERT INTO sale_returns VALUES(1,4,'2026-12-10',150000,1)")
    db.run("INSERT INTO returned_units VALUES(1,4,1,1,'restock')")
    assert.throws(() => db.run("INSERT INTO returned_units VALUES(1,4,3,1,'restock')"), /FOREIGN KEY/)
    assert.deepEqual(db.exec('PRAGMA foreign_key_check'), [])
  } finally {
    db.close()
  }
})
