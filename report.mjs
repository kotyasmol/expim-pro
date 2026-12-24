import { readFileSync } from 'node:fs'
import initSqlJs from 'sql.js'
import { seed, week, all } from './src/ledger.ts'
import { financialReport, snapshot } from './src/database.ts'

const SQL = await initSqlJs()
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
const db = snapshot(SQL, read('sql/schema.sql'), seed)
const r = financialReport(SQL, db, read('sql/report.sql'), seed, week, all)
console.log('EXPIM · 1–7 декабря 2026 · ₽')
console.table(
  [r.totals, ...r.byProduct, ...r.byMarket].map((o) => ({
    Срез: o.label,
    'Шт.': o.qty,
    Выручка: o.revenue / 100,
    FIFO: o.cost / 100,
    Расходы: o.expenses / 100,
    Прибыль: o.profit / 100,
    'Маржа, %': o.margin_pct,
  })),
)
console.log('Общий склад', r.inventory.qty, 'шт. на сумму', r.inventory.value / 100, '₽')
