import { useMemo, useState } from 'react'
import {
  Boxes,
  Box,
  Store,
  ArrowDownToLine,
  ArrowUpRight,
  Download,
  ChevronRight,
  Search,
  Archive,
  RefreshCw,
  Pencil,
  FileUp,
  Calculator,
  Trash2,
} from 'lucide-react'
import { matchItem, type Item } from './catalog'
import { template, readCSV, catalogCSV, reorderCSV } from './catalogCsv'
import { transition, type Book } from './book'
import { money, dateText, pct, stock, sum, fifo, type Lot, type Report } from './ledger'
import { downloadFile } from './journal'
import { Empty, Row, Pair, Switch, tone, type Open } from './ui'
import type { SaveCatalog } from './Editors'
const download = (file: string, text: string) =>
  downloadFile(file + '.csv', new Blob([text], { type: 'text/csv;charset=utf-8' }))
function quantities(lots: Lot[]) {
  const byName = new Map<string, number>()
  for (const lot of lots) byName.set(lot.product, (byName.get(lot.product) ?? 0) + lot.left)
  return byName
}
const tabs = ['Активные', 'К закупке', 'Нет в наличии', 'Архив']
type View = { book: Book; report: Report; open: Open; end: string }
export function Products({
  book,
  report,
  open,
  end,
  marketView,
  toggle,
}: { marketView: boolean; toggle: (v: boolean) => void } & View) {
  const [q, query] = useState(''),
    [mode, filter] = useState(0),
    [category, choose] = useState(''),
    [page, move] = useState(0)
  const directory = book.directory
  const rows = useMemo(() => {
    const qty = quantities(report.lots)
    return directory.items
      .map((item) => ({ item, qty: qty.get(item.name) ?? 0 }))
      .sort((a, b) => b.item.id - a.item.id)
  }, [directory, report.lots])
  const active = rows.filter((r) => !r.item.archived)
  const need = active.filter((r) => r.qty < r.item.minimum)
  const categories = [...new Set(directory.items.map((i) => i.category).filter(Boolean))]
  const counts = [
    active.length,
    need.length,
    active.filter((r) => !r.qty).length,
    rows.length - active.length,
  ]
  const chosen = categories.includes(category) ? category : ''
  const result = rows.filter(
    ({ item, qty }) =>
      (mode === 3 ? item.archived : !item.archived) &&
      (mode !== 1 || qty < item.minimum) &&
      (mode !== 2 || !qty) &&
      (!chosen || item.category === chosen) &&
      (!q || matchItem(item, q)),
  )
  const offset = Math.min(page, Math.max(0, Math.ceil(result.length / 40) - 1))
  const clear = () => {
    move(0)
    query('')
    choose('')
    filter(0)
  }
  return (
    <section className="panel product-table">
      <div className="catalog-head">
        <Switch
          name="Справочники"
          labels={['Каталог', 'Площадки']}
          index={+marketView}
          change={(i) => toggle(!!i)}
        />
        {!marketView && (
          <div className="mini-actions">
            <button title="Импорт CSV" className="control" onClick={() => open({ kind: 'bulk' })}>
              <FileUp />
              Импорт
            </button>
            <button
              aria-label="Скачать товары CSV"
              title="Скачать отфильтрованный каталог"
              className="control"
              disabled={!result.length}
              onClick={() => download('Каталог EXPIM', catalogCSV(result.map((r) => r.item)))}
            >
              <Download />
            </button>
          </div>
        )}
      </div>
      {marketView ? (
        <>
          <p className="muted">
            Укажите тариф площадки один раз. При вводе новой продажи затраты рассчитаются автоматически.
          </p>
          {directory.markets.map((m) => {
            const t = sum(report.sales.filter((o) => o.market === m.name))
            return (
              <button
                key={m.name}
                className="product-row market-row"
                onClick={() => open({ kind: 'platform', channel: m })}
              >
                <span className="product-title">
                  <Store />
                  <span>
                    <b>{m.name}</b>
                    <small>Комиссия {String(m.rate / 100).replace('.', ',')}%</small>
                  </span>
                </span>
                <span>
                  <small>Логистика</small>
                  {money(m.delivery)}
                </span>
                <span>
                  <small>Реклама</small>
                  {money(m.ads)}
                </span>
                <span>
                  <small>Выручка за период</small>
                  {money(t.revenue)}
                </span>
                <span>
                  <small>Прибыль</small>
                  <b className={tone(t.profit)}>{money(t.profit)}</b>
                </span>
                <ChevronRight />
              </button>
            )
          })}
        </>
      ) : (
        <>
          <div className="catalog-search">
            <label>
              <Search />
              <input
                type="search"
                aria-label="Поиск товаров"
                placeholder="Название, артикул, SKU или поставщик"
                value={q}
                onChange={(e) => {
                  query(e.target.value)
                  move(0)
                }}
              />
            </label>
            <select
              aria-label="Категория"
              value={chosen}
              onChange={(e) => {
                choose(e.target.value)
                move(0)
              }}
            >
              <option value="">Все категории</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="catalog-filters">
            {tabs.map((t, i) => (
              <button
                key={t}
                aria-pressed={i === mode}
                onClick={() => {
                  filter(i)
                  move(0)
                }}
              >
                {t} <b>{counts[i]}</b>
              </button>
            ))}
          </div>
          {mode === 1 && result.length > 0 && (
            <div className="reorder-line">
              <span>
                До минимума не хватает <b>{result.reduce((a, r) => a + r.item.minimum - r.qty, 0)} шт.</b> ·{' '}
                {money(result.reduce((a, r) => a + r.item.purchase * (r.item.minimum - r.qty), 0))}
                {result.some((r) => !r.item.purchase) && ' без позиций с неизвестной ценой'}
              </span>
              <button className="control" onClick={() => download('Закупка EXPIM', reorderCSV(result))}>
                <Download />
                Список закупок
              </button>
              <button
                className="primary"
                onClick={() =>
                  open({
                    kind: 'restock',
                    items: result.map((r) => ({ id: r.item.id, qty: r.item.minimum - r.qty })),
                  })
                }
              >
                <ArrowDownToLine />
                Принять товары
              </button>
            </div>
          )}
          {result.length > 0 ? (
            <>
              <div className="product-row table-label">
                {['Товар и артикул', 'Категория', 'Закупка', 'Продажа', 'Остаток'].map((s) => (
                  <span key={s}>{s}</span>
                ))}
              </div>
              {result.slice(offset * 40, offset * 40 + 40).map(({ item, qty }) => (
                <button
                  key={item.id}
                  className="product-row item-row"
                  onClick={() => open({ kind: 'card', id: item.id })}
                >
                  <span className="product-title">
                    <Box />
                    <span>
                      <b>{item.name}</b>
                      <small>{item.article}</small>
                    </span>
                  </span>
                  <span className={'category' + (item.category || item.supplier ? '' : ' no-info')}>
                    {item.category || '—'}
                    {item.supplier && <small>{item.supplier}</small>}
                  </span>
                  <span data-label="Закупка">{item.purchase ? money(item.purchase) : '—'}</span>
                  <span data-label="Продажа">{item.retail ? money(item.retail) : '—'}</span>
                  <span data-label="Остаток">
                    <b className={qty < item.minimum ? 'negative' : qty ? 'positive' : ''}>{qty} шт.</b>
                    {qty < item.minimum && <small>Заказать {item.minimum - qty} шт.</small>}
                  </span>
                  <ChevronRight />
                </button>
              ))}
              <div className="catalog-foot">
                <span>
                  Товаров {result.length} · остатки на {dateText(end, 'short')}
                </span>
                {result.length > 40 && (
                  <span>
                    <button className="control" disabled={!offset} onClick={() => move(offset - 1)}>
                      Назад
                    </button>
                    {offset + 1} / {Math.ceil(result.length / 40)}
                    <button
                      className="control"
                      disabled={(offset + 1) * 40 >= result.length}
                      onClick={() => move(offset + 1)}
                    >
                      Дальше
                    </button>
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="no-stock">
              <Boxes />
              <h3>
                {q || chosen
                  ? 'Ничего не найдено'
                  : mode === 3
                    ? 'Архив пуст'
                    : mode === 2
                      ? 'Все активные товары в наличии'
                      : mode === 1
                        ? 'Пополнять запасы пока не нужно'
                        : 'Добавьте первый товар'}
              </h3>
              {mode === 0 && !q && !chosen && (
                <p>Можно создать карточку без остатка или сразу оприходовать первую партию.</p>
              )}
              <button
                className="control"
                onClick={() => (mode || q || chosen ? clear() : open({ kind: 'product' }))}
              >
                {mode || q || chosen ? 'Показать активные товары' : 'Создать товар'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export function ProductCard({
  item,
  book,
  report,
  end,
  open,
  save,
}: View & { item: Item; save: SaveCatalog }) {
  const [confirm, ask] = useState(false)
  const lots = report.lots.filter((l) => l.product === item.name)
  const balance = stock(lots)
  const net = sum(report.sales.filter((s) => s.product === item.name))
  const ops = book.operations.filter((o) => o.productId === item.id)
  const last = stock(fifo(ops).lots)
  const activity = [
    ...lots.filter((l) => !l.returnedBy),
    ...report.history.filter((s) => s.product === item.name),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
  const [count, more] = useState(8)
  return (
    <div className="work-form product-card">
      <div className="editor-header">
        <div>
          <h3>{item.name}</h3>
          <small>
            {item.article}
            {item.category ? ' · ' + item.category : ''}
          </small>
        </div>
        <button className="control" onClick={() => open({ kind: 'product', id: item.id })}>
          <Pencil />
          Изменить
        </button>
      </div>
      <div className="change-preview">
        <small>Остаток на {dateText(end)}</small>
        <div className="card-value">
          {balance.qty} шт. <span>{money(balance.value)}</span>
        </div>
        {item.minimum > balance.qty && (
          <small className="negative">
            До минимального остатка не хватает {item.minimum - balance.qty} шт.
          </small>
        )}
        <Pair label="Выручка за период">{money(net.revenue)}</Pair>
        <Pair label="Прибыль за период">
          <b className={tone(net.profit)}>
            {money(net.profit)} · {pct(net.profit, net.revenue)}
          </b>
        </Pair>
      </div>
      {!item.archived && (
        <>
          <div className="fields">
            <button
              className="primary"
              onClick={() => open({ kind: 'add', product: item.name, receipt: true })}
            >
              <ArrowDownToLine />
              Поступление
            </button>
            <button
              className="control"
              disabled={!balance.qty}
              onClick={() => open({ kind: 'add', product: item.name, receipt: false })}
            >
              <ArrowUpRight />
              Продажа
            </button>
          </div>
          {!balance.qty && <small>Для продажи нужно поступление на выбранную дату.</small>}
          <button className="control full" onClick={() => open({ kind: 'scenario', product: item.name })}>
            <Calculator />
            Рассчитать цену
          </button>
        </>
      )}
      <section>
        <h3>Карточка товара</h3>
        <Pair label="Поставщик">{item.supplier || '—'}</Pair>
        <Pair label="Закупка">{item.purchase ? money(item.purchase) : '—'}</Pair>
        <Pair label="Продажа">{item.retail ? money(item.retail) : '—'}</Pair>
        <Pair label="Минимум">{item.minimum} шт.</Pair>
        <Pair label="SKU Ozon">{item.ozon || '—'}</Pair>
        <Pair label="SKU Wildberries">{item.wb || '—'}</Pair>
      </section>
      <section>
        <h3>Движение до {dateText(end, 'short')}</h3>
        {!activity.length && <Empty>Операций пока нет</Empty>}
        {activity.slice(0, count).map((o) => (
          <Row
            key={o.id}
            title={o.type === 'in' ? 'Поступление' : (o.reversalOf ? 'Возврат · ' : 'Продажа · ') + o.market}
            subtitle={dateText(o.date, 'day') + ' · ' + o.qty + ' шт.'}
            value={money(o.qty * o.price)}
            onClick={() => open(o.type === 'in' ? { kind: 'lot', item: o } : { kind: 'sale', item: o })}
          />
        ))}
        {activity.length > count && (
          <button className="control full" onClick={() => more(count + 10)}>
            Ещё операции
          </button>
        )}
      </section>
      {last.qty ? (
        <small>
          Пока на складе есть товар, архивация недоступна. Остаток за всю историю — {last.qty} шт.
        </small>
      ) : (
        <button
          className="control full"
          onClick={() =>
            save(
              { type: 'products', items: [{ ...item, archived: !item.archived }] },
              item.archived ? 'Товар активен' : 'Товар в архиве',
            )
          }
        >
          {item.archived ? <RefreshCw /> : <Archive />}
          {item.archived ? 'Вернуть из архива' : 'В архив'}
        </button>
      )}
      {!ops.length && (
        <button
          className="control full danger"
          onClick={() => (confirm ? save({ type: 'drop', id: item.id }, 'Товар удалён') : ask(true))}
        >
          <Trash2 />
          {confirm ? 'Подтвердить удаление' : 'Удалить товар'}
        </button>
      )}
    </div>
  )
}

export function CatalogImport({ book, save }: { book: Book; save: SaveCatalog }) {
  const [data, set] = useState<ReturnType<typeof readCSV>>(),
    [error, warn] = useState('')
  return (
    <div className="work-form">
      <p className="muted">
        Загрузите карточки из CSV в UTF-8. Артикул определяет товар. Для существующих артикулов будут заменены
        поля карточки, включая пустые значения. Остатки и суммы продаж сохранятся.
      </p>
      <button className="control full" onClick={() => download('Шаблон товаров', template)}>
        <Download />
        Скачать шаблон
      </button>
      <label className="upload">
        <FileUp />
        Выбрать CSV
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            e.target.value = ''
            set(undefined)
            warn('')
            try {
              if (file.size > 3000000) throw Error('Максимальный размер файла 3 МБ.')
              const result = readCSV(await file.text(), book.directory)
              const next = transition(book, { type: 'products', items: result.items })
              if (next === book) throw Error('Все карточки уже актуальны.')
              set(result)
            } catch (e) {
              warn((e as Error).message)
            }
          }}
        />
      </label>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      {data && (
        <>
          <section className="change-preview">
            <h3>Перед загрузкой</h3>
            <Pair label="Новые товары">{data.added}</Pair>
            <Pair label="Найдены по артикулу">{data.updated}</Pair>
            {data.items.slice(0, 10).map((i) => (
              <small key={i.id}>
                {i.article} · {i.name}
              </small>
            ))}
            {data.items.length > 10 && <small>Ещё {data.items.length - 10} строк</small>}
          </section>
          <button
            className="primary full"
            onClick={() => save({ type: 'products', items: data.items }, 'Каталог обновлён')}
          >
            Применить изменения · {data.items.length}
          </button>
        </>
      )}
    </div>
  )
}
