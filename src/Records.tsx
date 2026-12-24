import { useState } from 'react'
import { ChevronRight, Plus, Search } from 'lucide-react'
import { matchItem, type Directory } from './catalog'
import { all, dateText, money, stock, type Report, type Filter, type Range } from './ledger'
import { Empty, Switch, SymbolBox, tone, type Open } from './ui'

type Props = { dir: Directory; report: Report; market: Filter; period: Range; open: Open }
export function Operations({ report: { lots, sales }, period, market, open, dir }: Props) {
  const [filter, set] = useState(0)
  const [query, search] = useState('')
  const visible = new Set(dir.items.filter((i) => !query || matchItem(i, query)).map((i) => i.name))
  const entries = [
    ...(market === all ? lots.filter((l) => !l.returnedBy && l.date >= period.start) : []),
    ...sales,
  ]
    .filter(
      (o) =>
        visible.has(o.product) ||
        (o.type === 'in' && o.supplier?.toLowerCase().includes(query.toLowerCase())),
    )
    .filter((o) => filter === 0 || filter === (o.type === 'in' ? 2 : o.reversalOf ? 3 : 1))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
  return (
    <section className="panel records">
      <div className="section-title">
        <Switch
          name="Тип операции"
          labels={['Все', 'Продажи', 'Поступления', 'Возвраты']}
          index={filter}
          change={set}
        />
      </div>
      <label className="ops-search">
        <Search />
        <input
          type="search"
          aria-label="Поиск по операциям"
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder="Найти по товару, артикулу или поставщику"
        />
      </label>
      <div className="gridtable">
        <div className="record head">
          {['Дата', 'Товар', 'Операция', 'Площадка', 'Кол-во', 'Сумма', 'Прибыль'].map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
        {entries.map((o) => (
          <button
            key={o.id}
            className="record"
            onClick={() => open(o.type === 'in' ? { kind: 'lot', item: o } : { kind: 'sale', item: o })}
          >
            <span>{dateText(o.date, 'short')}</span>
            <span className="name">
              <SymbolBox name={o.product} />
              {o.product}
            </span>
            <span>{o.type === 'in' ? 'Поступление' : o.reversalOf ? 'Возврат' : 'Продажа'}</span>
            <span>{o.type === 'in' ? '—' : o.market}</span>
            <span data-label="Количество">{o.qty} шт.</span>
            <b data-label="Сумма">{money(o.qty * o.price)}</b>
            <span data-label="Прибыль" className={o.type === 'out' ? tone(o.profit) : ''}>
              {o.type === 'out' ? money(o.profit) : '—'}
            </span>
            <ChevronRight className="row-end" />
          </button>
        ))}
      </div>
      {!entries.length && (
        <Empty>
          {market !== all && filter === 2
            ? 'Выберите «Все площадки», чтобы увидеть поступления на общий склад.'
            : 'В этот период операций нет'}
        </Empty>
      )}
    </section>
  )
}

export function Stock({ report: { lots, inventory }, period, open, dir }: Props) {
  return (
    <section className="panel records">
      <div className="section-title stock-head">
        <h2>Остатки на {dateText(period.end)}</h2>
        <button className="control" onClick={() => open({ kind: 'product' })}>
          <Plus />
          Добавить товар
        </button>
      </div>
      <div className="gridtable">
        <div className="stock-row head">
          {[
            'Товар',
            'Поступило',
            lots.some((l) => l.returnedBy) ? 'Нетто' : 'Продано',
            'В наличии',
            'Стоимость',
          ].map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
        {dir.items
          .filter((i) => !i.archived || lots.some((l) => l.product === i.name && l.left))
          .map(({ name: product }) => {
            const batches = lots.filter((l) => l.product === product)
            const { qty, value } = stock(batches)
            const received = batches.reduce((n, b) => n + (b.returnedBy ? 0 : b.qty), 0)
            return (
              <button className="stock-row" key={product} onClick={() => open({ kind: 'stock', product })}>
                <span className="name">
                  <SymbolBox name={product} />
                  {product}
                </span>
                <span data-label="Поступило">{received} шт.</span>
                <span data-label={lots.some((l) => l.returnedBy) ? 'Продажи нетто' : 'Продано'}>
                  {received - qty} шт.
                </span>
                <b data-label="В наличии">{qty} шт.</b>
                <b data-label="Стоимость">{money(value)}</b>
                <ChevronRight className="row-end" />
              </button>
            )
          })}
      </div>
      <div className="total-stock">
        <span>Всего на складе</span>
        <strong>{inventory.qty} шт.</strong>
        <strong>{money(inventory.value)}</strong>
      </div>
      <p className="muted">
        Склад общий для всех площадок. Количество и стоимость рассчитаны с первого поступления по конец
        выбранного дня.
      </p>
    </section>
  )
}
