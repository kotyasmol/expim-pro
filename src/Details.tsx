import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowLeft, X, Pencil, Trash2 } from 'lucide-react'
import {
  dateText,
  money,
  pct,
  rangeLabel,
  stock,
  sum,
  titles,
  type Operation,
  type Range,
  type Report,
  type Sold,
  type Amount,
} from './ledger'
import { Empty, Pair, Row, SymbolBox, tone, type Open, type Pane } from './ui'

type Props = { pane: Pane; open: Open; period: Range; report: Report; reset: () => void; close: () => void }
export function Drawer({
  title,
  back,
  close,
  children,
}: {
  title: string
  back?: () => void
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    ref.current!.scrollTop = 0
    ref.current!.querySelector('h2')?.focus({ preventScroll: true })
  }, [title])
  return (
    <dialog
      ref={ref}
      aria-labelledby="panel-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) close()
      }}
    >
      <div className="drawer-title">
        {back && (
          <button className="bare" onClick={back} aria-label="Назад">
            <ArrowLeft />
          </button>
        )}
        <h2 tabIndex={-1} id="panel-title">
          {title}
        </h2>
        <button className="bare" onClick={close} aria-label="Закрыть">
          <X />
        </button>
      </div>
      <div className="drawer-body">{children}</div>
    </dialog>
  )
}
function paneEditTitle(item: Operation) {
  return item.type === 'in' ? 'Изменить поступление' : 'Изменить продажу'
}
function EditActions({ item, open }: { item: Operation; open: Open }) {
  return (
    <div className="edit-actions">
      <button className="control full" onClick={() => open({ kind: 'edit', item })}>
        <Pencil />
        Изменить
      </button>
      <button className="control full danger" onClick={() => open({ kind: 'delete', item })}>
        <Trash2 />
        Удалить
      </button>
    </div>
  )
}
export function paneTitle(p: Pane) {
  switch (p.kind) {
    case 'product':
      return p.id ? 'Изменить товар' : 'Новый товар'
    case 'card':
      return 'Карточка товара'
    case 'platform':
      return p.channel ? 'Параметры площадки' : 'Новая площадка'
    case 'restock':
      return 'Приёмка товаров'
    case 'bulk':
      return 'Импорт товаров'
    case 'return':
      return 'Оформить возврат'
    case 'sync':
      return 'Сверка с площадками'
    case 'locking':
      return 'Защита периода'
    case 'history':
      return 'История изменений'
    case 'mode':
      return 'Режим работы'
    case 'scenario':
      return 'Расчёт цены'
    case 'list':
      return p.group ?? titles[p.field]
    case 'edit':
      return paneEditTitle(p.item)
    case 'delete':
      return 'Удалить операцию?'
    case 'data':
      return 'Мои данные'
    case 'clear':
      return 'Очистить журнал?'
    case 'add':
      return 'Новая операция'
    case 'sale':
      return p.item.reversalOf ? 'Возврат' : 'Продажа'
    case 'lot':
      return 'Поступление'
    case 'flow':
      return 'Распределение выручки'
    case 'stock':
      return p.product ?? 'Остатки'
    case 'help':
      return 'Как читать отчёт'
    case 'reset':
      return 'Вернуть исходные данные?'
  }
}
function Sales({ rows, field, open }: { rows: Sold[]; field: Amount; open: Open }) {
  return rows.length ? (
    <section className="breakdown">
      <h3>{rows.some((r) => r.reversalOf) ? 'Продажи и возвраты' : 'Продажи'}</h3>
      {rows.map((o) => (
        <Row
          key={o.id}
          title={(o.reversalOf ? 'Возврат · ' : '') + o.product}
          subtitle={dateText(o.date, 'day') + ' · ' + o.market + ' · ' + o.qty + ' шт.'}
          value={money(o[field])}
          accent={field === 'profit' ? tone(o[field]) : ''}
          onClick={() => open({ kind: 'sale', item: o })}
        />
      ))}
    </section>
  ) : (
    <Empty>Нет продаж за этот период</Empty>
  )
}
function Expenses({ o }: { o: Sold }) {
  return (
    <section className="breakdown">
      <h3>
        <Pair label="Расходы">{money(o.expenses)}</Pair>
      </h3>
      <Pair label="Комиссия">{money(o.fee)}</Pair>
      <Pair label="Логистика">{money(o.shipping)}</Pair>
      <Pair label="Реклама">{money(o.ads)}</Pair>
    </section>
  )
}
export function Details({ pane, open, period, report: { lots, history }, reset, close }: Props) {
  switch (pane.kind) {
    case 'sale': {
      const o = pane.item
      const returns = history.filter((s) => s.reversalOf === o.id)
      const origin = history.find((s) => s.id === o.reversalOf)
      const remaining = o.qty + returns.reduce((a, b) => a + b.qty, 0)
      return (
        <>
          <div className="identity">
            <SymbolBox name={o.product} />
            <div>
              <h3>{o.product}</h3>
              <span>
                {dateText(o.date)} · {o.market}
              </span>
            </div>
          </div>
          {o.source && (
            <small>
              {o.source.externalId} · версия площадки {o.source.revision}
            </small>
          )}
          {origin && (
            <Row
              title={'Продажа №' + origin.id}
              value={money(origin.revenue)}
              onClick={() => open({ kind: 'sale', item: origin })}
            />
          )}
          <div className="amount">
            <strong className={tone(o.profit)}>{money(o.profit)}</strong>
            <span>Прибыль</span>
            <span>Маржинальность {pct(o.profit, o.revenue)}</span>
          </div>
          <section className="breakdown">
            <h3>
              <Pair label="Выручка">{money(o.revenue)}</Pair>
            </h3>
            <span className="muted">
              {o.qty} шт. × {money(o.price)}
            </span>
          </section>
          <section className="breakdown">
            <h3>
              <Pair label={o.reversalOf ? 'Восстановлено по FIFO' : 'Себестоимость по FIFO'}>
                {money(o.cost)}
              </Pair>
            </h3>
            <div className="parts">
              {o.parts.map((p) => (
                <Pair key={p.id} label={dateText(p.date, 'day')}>
                  {p.qty} шт. × {money(p.price)}
                </Pair>
              ))}
            </div>
          </section>
          <Expenses o={o} />
          <div className="formula">
            {money(o.revenue)} {o.cost < 0 ? '+' : '−'} {money(Math.abs(o.cost))} − {money(o.expenses)} ={' '}
            {money(o.profit)}
          </div>
          {returns.map((r) => (
            <Row
              key={r.id}
              title={'Возврат №' + r.id}
              value={money(r.revenue)}
              onClick={() => open({ kind: 'sale', item: r })}
            />
          ))}
          {!o.reversalOf && remaining > 0 && (
            <button className="control full return-btn" onClick={() => open({ kind: 'return', item: o })}>
              Оформить возврат
            </button>
          )}
          {o.reversalOf ? (
            <button
              className="control full danger return-btn"
              onClick={() =>
                open({
                  kind: 'delete',
                  item: {
                    type: 'out',
                    id: o.id,
                    date: o.date,
                    price: o.price,
                    market: o.market,
                    product: o.product,
                    qty: -o.qty,
                    shipping: o.shipping,
                    ads: 0,
                    fee: 0,
                    reversalOf: o.reversalOf,
                  },
                })
              }
            >
              Удалить возврат
            </button>
          ) : (
            <EditActions item={o} open={open} />
          )}
        </>
      )
    }
    case 'lot': {
      const l = pane.item,
        used = history.filter((s) => !s.reversalOf && s.parts.some((p) => p.id === l.id))
      return (
        <>
          <div className="identity">
            <SymbolBox name={l.product} />
            <div>
              <h3>{l.product}</h3>
              <span>{dateText(l.date)}</span>
            </div>
          </div>
          <div className="amount">
            <strong>{money(l.price * l.qty)}</strong>
            <span>
              {l.qty} шт. × {money(l.price)}
            </span>
          </div>
          <section className="breakdown">
            <h3>На {dateText(period.end)}</h3>
            {l.supplier && <Pair label="Поставщик">{l.supplier}</Pair>}
            <Pair label="Осталось">{l.left} шт.</Pair>
            <Pair label="Стоимость остатка">{money(l.left * l.price)}</Pair>
          </section>
          <section className="breakdown">
            <h3>Списания из партии</h3>
            {used.length ? (
              used.map((s) => (
                <Row
                  key={s.id}
                  title={s.market}
                  subtitle={dateText(s.date)}
                  value={s.parts.find((p) => p.id === l.id)!.qty + ' шт.'}
                  onClick={() => open({ kind: 'sale', item: s })}
                />
              ))
            ) : (
              <p className="muted">Списаний пока нет</p>
            )}
          </section>
          {l.returnedBy ? (
            <Row
              title={'Партия из возврата №' + l.returnedBy}
              value={money(l.price * l.qty)}
              onClick={() => open({ kind: 'sale', item: history.find((h) => h.id === l.returnedBy)! })}
            />
          ) : (
            <EditActions item={l} open={open} />
          )}
        </>
      )
    }
    case 'list': {
      const { field, rows } = pane,
        t = sum(rows)
      return (
        <>
          <span className="muted">{rangeLabel(period)}</span>
          <div className="amount">
            <strong className={field === 'profit' ? tone(t.profit) : ''}>{money(t[field])}</strong>
            <span>{titles[field]}</span>
            {field === 'profit' && <span>Маржинальность {pct(t.profit, t.revenue)}</span>}
            {field === 'revenue' && <span>Продано {t.qty} шт.</span>}
          </div>
          {field === 'profit' && (
            <section className="breakdown">
              <h3>Расчёт прибыли</h3>
              {(['revenue', 'cost', 'expenses'] as const).map((f) => (
                <Row
                  key={f}
                  title={titles[f]}
                  value={(f === 'revenue' ? '' : '− ') + money(t[f])}
                  onClick={() => open({ kind: 'list', field: f, rows })}
                />
              ))}
            </section>
          )}
          {field === 'expenses' && (
            <section className="breakdown">
              <h3>По категориям</h3>
              {(['fee', 'ads', 'shipping'] as const).map((f) => (
                <Row
                  key={f}
                  title={titles[f]}
                  subtitle={pct(t[f], t.expenses, 1)}
                  value={money(t[f])}
                  onClick={() => open({ kind: 'list', field: f, rows })}
                />
              ))}
            </section>
          )}
          {field === 'cost' && (
            <p className="muted">
              Первыми списываются самые ранние партии. Откройте продажу, чтобы увидеть количество и закупочную
              цену по каждой партии.
            </p>
          )}
          <Sales rows={rows} open={open} field={field} />
        </>
      )
    }
    case 'stock': {
      const batches = lots.filter((l) => !pane.product || l.product === pane.product),
        inv = stock(batches)
      return (
        <>
          <span className="muted">Общий склад на {dateText(period.end)}</span>
          <div className="amount">
            <strong>{money(inv.value)}</strong>
            <span>{inv.qty} шт. в наличии</span>
          </div>
          <section className="breakdown">
            <h3>Партии по FIFO</h3>
            {batches.map((l) => (
              <Row
                key={l.id}
                title={(l.returnedBy ? 'Возврат · ' : '') + l.product + ' · ' + dateText(l.date, 'day')}
                value={money(l.left * l.price)}
                subtitle={'Осталось ' + l.left + ' из ' + l.qty + ' шт. по ' + money(l.price)}
                onClick={() => open({ kind: 'lot', item: l })}
              />
            ))}
            {!batches.length && <Empty>Поступлений ещё нет</Empty>}
          </section>
        </>
      )
    }
    case 'help':
    case 'flow':
      return (
        <div className="prose">
          {pane.kind === 'help' && (
            <>
              <a
                className="solution-link"
                href={location.protocol === 'file:' ? '../docs/solution.html' : './docs/solution.html'}
                target="_blank"
                rel="noopener noreferrer"
              >
                Архитектура, SQL и ответы ↗
              </a>
              <h3>Товары и площадки</h3>
              <p>
                В «Товарах» создайте карточку с собственным артикулом. Можно сразу указать остаток и его
                закупочную цену. Для дополнительных каналов продаж откройте «Площадки». Справочники
                переносятся вместе с операциями через копию JSON.
              </p>
              <h3>Контроль изменений</h3>
              <p>
                Откройте раздел со щитом. В сверке Ozon есть пример пересмотра комиссии задним числом. Сначала
                посмотрите влияние, затем проведите пакет. История позволяет вернуть прошлые суммы.
              </p>
              <p>
                Оформить частичный возврат можно из карточки продажи. Себестоимость восстановится по исходным
                партиям, на склад товар попадёт в день приёмки.
              </p>
              <h3>Динамика показателей</h3>
              <p>
                Сплошная линия показывает стоимость товаров на общем складе к концу дня. Пунктир показывает
                выручку выбранной площадки. Выберите точку, чтобы увидеть суммы. В периодах длиннее 31 дня
                график объединяет дни в интервалы.
              </p>
              <p>Кнопка с волнами открывает распределение выручки.</p>
            </>
          )}
          <h3>От выручки к прибыли</h3>
          <p>
            Слева на схеме показаны продажи по площадкам. Справа видно, какая часть выручки покрывает закупку
            проданных товаров и расходы на продажу. Остаток — прибыль.
          </p>
          <p>
            Переключите ₽ на %, чтобы увидеть доли от общей выручки. Нажмите на сумму или строку таблицы,
            чтобы найти продажи и проверить расчёт.
          </p>
          <h3>Маржинальность</h3>
          <p>
            Прибыль делится на выручку. Учитываются комиссии, реклама и логистика. Налоги и общехозяйственные
            расходы в примере не заданы.
          </p>
          <h3>Один склад для двух площадок</h3>
          <p>
            По FIFO первыми списываются самые ранние партии. Внутри дня поступления учитываются до продаж.
            Остатки рассчитаны на конец периода по всем площадкам.
          </p>
          <h3>Тестовые данные</h3>
          <p>
            По умолчанию операции сохраняются в этом браузере. В режиме серверной демо-базы действует
            отдельная сессия на 24 часа. Через «Мои данные» можно выгрузить журнал и восстановить его из файла
            JSON. В меню «ЕВ» можно вернуть исходный пример за 1–7 декабря 2026 года.
          </p>
        </div>
      )
    case 'reset':
      return (
        <div className="prose">
          <p>
            Текущие товары, тарифы и операции заменятся примером с двумя товарами, тремя поступлениями и тремя
            продажами из задания EXPIM. Чтобы сохранить изменения, сначала выгрузите копию в разделе «Мои
            данные».
          </p>
          <button className="primary full" onClick={reset}>
            Вернуть исходные данные
          </button>
          <button className="control full" onClick={close}>
            Отмена
          </button>
        </div>
      )
  }
}
