import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import initSqlJs from 'sql.js'
import { emptyItem, fromOperations, newChannel } from '../src/catalog.ts'
import { backupJSON, readBackup, encode } from '../src/journal.ts'
import { readCSV, catalogCSV, template, reorderCSV } from '../src/catalogCsv.ts'
import { week, seed, all } from '../src/ledger.ts'
import { transition, initialBook, overview } from '../src/book.ts'
import { sampleOzon, sampleWB } from '../src/integration.ts'
import { snapshot, financialReport } from '../src/database.ts'
import { createStore } from '../server/storage.mjs'
const SQL = await initSqlJs()
const read = (s) => readFileSync(new URL('../sql/' + s + '.sql', import.meta.url), 'utf8')
const mug = {
  ...emptyItem(3),
  name: 'Термокружка',
  supplier: 'Урал',
  category: 'Посуда',
  article: 'CUP',
  ozon: 'OZ-CUP',
  wb: 'WB-CUP',
  purchase: 60000,
  retail: 120000,
  minimum: 4,
}
const create = { type: 'products', items: [mug], opening: [{ id: 3, date: week.end, qty: 3 }] }
const add = () => transition(initialBook(), create)
const skuSale = {
  ...sampleOzon,
  count: 1,
  grossKop: 120000,
  rows: [
    {
      ...sampleOzon.rows[1],
      posting: 'NEW-1',
      quantity: 1,
      offer: 'OZ-CUP',
      commission: 10000,
      delivery: 0,
      promotion: 0,
    },
  ],
}
test('Товар без операций не исчезает из SQLite и копии. Артикулы и SKU уникальны с учётом регистра', () => {
  const b = transition(initialBook(), { type: 'products', items: [mug] })
  assert.equal(b.operations.length, 6)
  const bytes = snapshot(SQL, read('schema'), b.operations, b.directory)
  const db = new SQL.Database(bytes)
  assert.deepEqual(db.exec('select article,minimum from products where id=3')[0].values, [['CUP', 4]])
  assert.equal(db.exec('select count(*) from listings where product_id=3')[0].values[0][0], 2)
  db.close()
  assert.deepEqual(readBackup(backupJSON(b.operations, b.directory)), {
    operations: b.operations,
    directory: b.directory,
  })
  for (const patch of [{ name: 'термокружка' }, { article: 'cup' }, { ozon: 'oz-cup' }, { wb: 'wb-cup' }]) {
    assert.throws(
      () =>
        transition(b, {
          type: 'products',
          items: [{ ...emptyItem(4), name: 'Б', article: 'Other', ...patch }],
        }),
      /уже используется/,
    )
  }
})
test('Начальный остаток и карточка записываются вместе. Нельзя создать его в закрытом периоде или без цены', () => {
  const b = add()
  assert.equal(overview(b.operations).inventory.value, 460000)
  assert.equal(b.operations.at(-1).supplier, 'Урал')
  assert.throws(() => transition(initialBook(), { ...create, items: [{ ...mug, purchase: 0 }] }))
  assert.throws(
    () => transition(transition(initialBook(), { type: 'close', day: week.end }), create),
    /закрыт/,
  )
  assert.throws(() => transition(b, { type: 'products', items: [{ ...mug, archived: true }] }), /остаток/)
  assert.throws(() => transition(b, { type: 'drop', id: 3 }), /операции/)
})
test('Оба адаптера принимают SKU нового товара. Переименование сохраняет соответствие и не удваивает продажи', () => {
  const a = transition(add(), { type: 'import', feed: skuSale })
  const wb = {
    ...sampleWB,
    count: 1,
    grossKop: 120000,
    rows: [{ ...sampleWB.rows[1], sku: 'WB-CUP', line: 'MUG-1' }],
  }
  const b = transition(a, { type: 'import', feed: wb })
  const c = transition(b, { type: 'products', items: [{ ...mug, name: 'Кружка 450', purchase: 100 }] })
  assert.equal(c.operations.filter((o) => o.product === 'Кружка 450').length, 3)
  assert.equal(overview(c.operations).inventory.value, 340000)
  assert.equal(transition(c, { type: 'import', feed: wb }), c)
  assert.equal(transition(c, { type: 'import', feed: skuSale }), c)
  assert.deepEqual(transition(c, { type: 'restore', revision: c.revision }).directory, b.directory)
})
test('Архив и удаление пустой карточки восстанавливаются из истории', () => {
  const b = transition(initialBook(), { type: 'products', items: [mug] })
  const a = transition(b, { type: 'products', items: [{ ...mug, archived: true }] })
  const d = transition(a, { type: 'drop', id: 3 })
  assert.equal(d.directory.items.length, 2)
  assert.equal(transition(d, { type: 'restore', revision: d.revision }).directory.items[2].archived, true)
  assert.equal(transition(a, { type: 'restore', revision: a.revision }).directory.items[2].archived, false)
})
test('Новая площадка включена в SQL и фильтры, продажу нельзя потерять при удалении площадки', () => {
  const market = 'Моя розница'
  const b = transition(add(), { type: 'channel', channel: { ...newChannel(market), rate: 750 } })
  const sale = {
    ...seed[5],
    id: 8,
    qty: 1,
    market,
    product: mug.name,
    source: undefined,
    fee: 9000,
    ads: 1000,
    shipping: 5000,
  }
  const c = transition(b, { type: 'save', operations: [...b.operations, sale] })
  const bytes = snapshot(SQL, read('schema'), c.operations, c.directory)
  const run = (m) => financialReport(SQL, bytes, read('report'), c.operations, week, m)
  assert.equal(run(market).totals.profit, 45000)
  assert.equal(run(all).totals.profit, 206000)
  assert.throws(
    () => transition(c, { type: 'channel', prior: market, channel: newChannel(market), remove: true }),
    /удалить/,
  )
  assert.throws(() =>
    transition(c, {
      type: 'save',
      operations: [...b.operations, { ...sale, market: 'Незнакомая площадка' }],
    }),
  )
})
test('Чистый журнал не содержит примеров. Старые JSON и CSV поддерживаются. Повторный импорт не меняет версию', () => {
  const blank = transition(initialBook(), { type: 'replace', directory: fromOperations([]), operations: [] })
  assert.equal(blank.directory.items.length, 0)
  const csv = readCSV(template, blank.directory)
  const b = transition(blank, { type: 'products', items: csv.items })
  const p = { ...b.directory.items[0], name: 'Кружка; "лес"', supplier: 'Фабрика, ООО' }
  const t = readCSV(catalogCSV([p]), b.directory)
  assert.deepEqual(t.items, [p])
  assert.equal(t.updated, 1)
  const c = transition(b, { type: 'products', items: t.items })
  assert.equal(transition(c, { type: 'products', items: t.items }), c)
  assert.match(reorderCSV([{ item: p, qty: 2 }]), /1301,00/)
  assert.equal(readBackup(encode(seed)).directory.items.length, 2)
  assert.throws(() => readCSV(template + template.split('\n')[1], blank.directory), /повторяется/)
})
test('Приёмка нескольких товаров транзакционна. Повтор товара и неверная цена отклоняют весь документ', () => {
  const b = add()
  const rows = [
    { id: 1, qty: 1, price: 20000, supplier: 'Мастерская' },
    { id: 3, qty: 2, price: 60000, supplier: 'Урал' },
  ]
  const cmd = { type: 'receive', rows, date: week.end }
  assert.equal(overview(transition(b, cmd).operations).inventory.value, 600000)
  assert.throws(() => transition(b, { ...cmd, rows: [...rows, rows[0]] }))
  assert.throws(() => transition(b, { ...cmd, rows: [rows[0], { ...rows[1], price: 0 }] }))
  assert.equal(overview(b.operations).inventory.value, 460000)
})
test('Миграция старой серверной базы сохраняет продажи, новую карточку и версии после перезапуска', () => {
  const dir = mkdtempSync(join(tmpdir(), 'expim-upgrade-')),
    path = join(dir, 'test.sqlite')
  let store
  try {
    const db = new DatabaseSync(path)
    db.exec(
      'CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,closed TEXT NOT NULL, operations TEXT NOT NULL,expires_at INTEGER NOT NULL) STRICT',
    )
    db.prepare('INSERT INTO workspaces VALUES(?,?,?,?,?)').run(
      'demo',
      0,
      '',
      JSON.stringify(seed),
      Date.now() + 60000,
    )
    db.close()
    store = createStore(path)
    assert.equal(overview(store.read('demo').operations).t.profit, 161000)
    store.commit('demo', 0, create)
    store.close()
    store = createStore(path)
    assert.equal(store.read('demo').directory.items[2].article, 'CUP')
    const restored = store.commit('demo', 1, { type: 'restore', revision: 1 })
    assert.equal(restored.directory.items.length, 2)
  } finally {
    store?.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
