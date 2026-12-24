import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  Database,
  Download,
  FileUp,
  History,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Undo2,
} from 'lucide-react'
import { afterRevision, impact, overview, transition, type Book, type Command } from './book'
import { reconcile, sampleOzon, sampleWB } from './integration'
import { downloadFile, fullPeriod, updateOperation } from './journal'
import { titles, dateText, money, rangeLabel, type Operation, type Sold } from './ledger'
import { DateField, Pair, Switch, tone, type Open } from './ui'
import { hosted } from './workspace'
import { Field, kopecks } from './Fields'

export type Task = (cmd: Command, message: string, showAll?: boolean) => void
type Props = { book: Book; open: Open; remote: boolean }
const signed = (n: number) => (n > 0 ? '+' : '') + money(n)
function Delta({ label, value }: { label: string; value: number }) {
  return (
    <Pair label={label}>
      <b className={tone(value)}>{signed(value)}</b>
    </Pair>
  )
}
export function Audit({ book, open, remote }: Props) {
  const { operations, history, closed } = book
  const { t, inventory, purchased, units, sales } = useMemo(() => overview(operations), [operations])
  const actions = [
    {
      title: 'Сверка с площадками',
      subtitle: 'Импорт Ozon и WB, повторы и исправления',
      icon: RefreshCw,
      kind: 'sync',
    },
    {
      title: 'История изменений',
      subtitle: history.length ? 'Последняя версия №' + book.revision : 'Сравнение версий и восстановление',
      icon: History,
      kind: 'history',
    },
    {
      title: 'Защита периода',
      subtitle: closed ? 'Закрыто по ' + dateText(closed) : 'Зафиксировать проверенные суммы',
      icon: LockKeyhole,
      kind: 'locking',
    },
    {
      title: remote ? 'Серверная демо-база' : 'Локальный журнал',
      subtitle: remote
        ? 'SQLite · перейти в локальный режим'
        : hosted
          ? 'Открыть отдельную демо-базу на сервере'
          : 'Копия JSON и выгрузка SQLite',
      icon: Database,
      kind: hosted ? 'mode' : 'data',
    },
  ] as const
  const returns = sales.filter((s) => s.reversalOf)
  return (
    <div className="audit">
      <section className="panel audit-hero">
        <h2>
          <ShieldCheck /> Баланс сходится
        </h2>
        <p>
          Весь журнал · {operations.length ? rangeLabel(fullPeriod(operations)) : 'нет операций'} · Версия{' '}
          {book.revision}
        </p>
        <div className="equation">
          {(
            [
              ['Закуплено', purchased, units],
              ['Списано по FIFO', t.cost, t.qty],
              ['На складе', inventory.value, inventory.qty],
            ] as const
          ).map(([label, amount, qty], i) => (
            <div key={label}>
              {i > 0 && <em>{i === 1 ? '−' : '='}</em>}
              <small>{label}</small>
              <strong>{money(amount)}</strong>
              <small>{qty} шт.</small>
            </div>
          ))}
        </div>
      </section>
      <div className="action-grid">
        {actions.map(({ title, subtitle, icon: Icon, kind }) => (
          <button key={title} className="panel action-tile" onClick={() => open({ kind })}>
            <Icon />
            <span>
              <b>{title}</b>
              <small>{subtitle}</small>
            </span>
            <ArrowUpRight />
          </button>
        ))}
      </div>
      <div className="checks panel">
        <h2>Проверки журнала</h2>
        <Pair label="Выручка − FIFO − расходы">
          <CheckCircle2 />
          {money(t.profit)} прибыли
        </Pair>
        <Pair label="Комиссии + логистика + реклама">
          <CheckCircle2 />
          {money(t.expenses)} расходов
        </Pair>
        <Pair label="Внешние номера продаж">
          <CheckCircle2 />
          {sales.filter((s) => s.source).length} уникальных
        </Pair>
        <Pair label="Возвраты с привязкой к продаже">
          <CheckCircle2 />
          {returns.length} на {money(-returns.reduce((a, r) => a + r.revenue, 0))}
        </Pair>
        <small>
          Проверки охватывают загруженные записи. Для проверки полноты выгрузки используйте сверку с
          площадками.
        </small>
      </div>
    </div>
  )
}

export function Changes({
  before,
  after,
  heading = 'Влияние на весь журнал',
}: {
  before: Operation[]
  after: Operation[]
  heading?: string
}) {
  const delta = useMemo(() => impact(before, after), [before, after])
  return (
    <section className="change-preview">
      <h3>{heading}</h3>
      <Pair label="Прибыль до">{money(delta.before.t.profit)}</Pair>
      {delta.factors.length > 0 && (
        <div className="factors">
          <small>Вклад в изменение прибыли</small>
          {delta.factors.map(({ key, from, to, contribution }) => (
            <div key={key}>
              <Delta label={titles[key]} value={contribution} />
              <div className="factor-track">
                <i
                  style={{
                    width: Math.abs(contribution / delta.factors[0].contribution) * 100 + '%',
                    background: contribution < 0 ? 'var(--rose)' : 'var(--accent)',
                  }}
                />
              </div>
              <small>
                {money(from)} → {money(to)}
              </small>
            </div>
          ))}
        </div>
      )}
      <Delta label="Изменение прибыли" value={delta.profitDelta} />
      <Pair label="Стоимость склада">{signed(delta.stockDelta)}</Pair>
      <div className="after-profit">
        <Pair label="Прибыль после">{money(delta.after.t.profit)}</Pair>
      </div>
      {delta.changedSales.slice(0, 5).map(({ prior, next }) => {
        const row = (next ?? prior)!
        return (
          <small key={row.id}>
            №{row.id} · {row.product} · {row.market}
            <br />
            FIFO {money(prior?.cost ?? 0)} → {money(next?.cost ?? 0)} · Прибыль{' '}
            {signed((next?.profit ?? 0) - (prior?.profit ?? 0))}
          </small>
        )
      })}
      {delta.changedSales.length > 5 && (
        <small>Ещё операций с изменениями {delta.changedSales.length - 5}</small>
      )}
    </section>
  )
}

export function Sync({ book, execute }: { book: Book; execute: Task }) {
  const [mode, choose] = useState(0)
  const [file, setFile] = useState<unknown>()
  const [error, warn] = useState('')
  const feed = mode === 0 ? sampleOzon : mode === 1 ? sampleWB : file
  const preview = useMemo(() => {
    if (!feed) return {}
    try {
      const result = reconcile(book.operations, feed, book.directory)
      transitionCheck(book, result.operations)
      return { result }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [book, feed])
  const result = preview.result
  return (
    <div className="work-form">
      <Switch
        name="Источник"
        variant="types"
        labels={['Ozon', 'Wildberries', 'Файл']}
        index={mode}
        change={(i) => {
          choose(i)
          warn('')
        }}
      />
      {mode < 2 ? (
        <>
          <p className="muted">
            {mode === 0
              ? 'Пример отчёта Ozon. Комиссия от 5 декабря исправлена с 300 до 390 ₽. Вторая строка уже есть в журнале.'
              : 'Пример отчёта Wildberries. Одна продажа уже учтена, вторая добавляет 1 шт. товара Б за 8 декабря.'}
          </p>
          <button
            className="control full"
            onClick={() =>
              downloadFile(
                mode ? 'wb.json' : 'ozon.json',
                new Blob([JSON.stringify(feed, null, 2)], { type: 'application/json' }),
              )
            }
          >
            <Download />
            Скачать пример JSON
          </button>
        </>
      ) : (
        <>
          <p className="muted">
            Выберите файл в формате примера с вкладки площадки. Все суммы в копейках. Весь пакет проверяется
            до записи.
          </p>
          <label className="upload">
            <FileUp />
            Загрузить JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                const input = e.target.files?.[0]
                if (!input) return
                e.target.value = ''
                setFile(undefined)
                warn('')
                try {
                  if (input.size > 125000) throw Error()
                  const loaded = JSON.parse(await input.text())
                  if (!loaded) throw Error()
                  setFile(loaded)
                } catch {
                  warn('Проверьте JSON. Максимальный размер 125 КБ.')
                }
              }}
            />
          </label>
        </>
      )}
      {(error || preview.error) && (
        <div className="error" role="alert">
          {error || preview.error}
        </div>
      )}
      {result && (
        <>
          <div className="batch">
            <h3>
              {result.market} · {result.lines.length} из {result.lines.length} строк
            </h3>
            <small>Количество и сумма совпали с контрольными значениями файла.</small>
            {result.lines.map((l) => (
              <Pair key={l.ref} label={l.ref + ' · v' + l.revision}>
                <b className={l.applied ? 'positive' : ''}>{l.status}</b>
              </Pair>
            ))}
          </div>
          {result.changed > 0 ? (
            <>
              <Changes before={book.operations} after={result.operations} />
              <button
                className="primary full"
                onClick={() => execute({ type: 'import', feed }, 'Выгрузка проведена', true)}
              >
                Применить изменения · {result.changed}
              </button>
            </>
          ) : (
            <p className="synced">
              <CheckCircle2 />
              Новых изменений нет. Повторы не записаны.
            </p>
          )}
        </>
      )}
    </div>
  )
}

function transitionCheck(book: Book, operations: Operation[]) {
  if (book.closed) transition(book, { type: 'save', operations })
}

function DirectoryChanges({ book, revision }: { book: Book; revision: number }) {
  const entry = book.history.find((e) => e.revision === revision)
  if (!entry?.previous) return null
  const before = entry.previous
  const next = book.history.filter((e) => e.changed && e.revision > revision).at(-1)
  const after = next?.previous ?? book.directory
  const cards = new Map(before.items.map((i) => [i.id, i]))
  const messages: string[] = []
  const keys = {
    name: 'Название',
    article: 'Артикул',
    category: 'Категория',
    supplier: 'Поставщик',
    purchase: 'Закупка',
    retail: 'Продажа',
    minimum: 'Минимум',
    wb: 'SKU WB',
    ozon: 'SKU Ozon',
    archived: 'Архив',
  }
  for (const row of after.items) {
    const old = cards.get(row.id)
    cards.delete(row.id)
    if (!old) {
      messages.push('Создан товар · ' + row.name + ' · ' + row.article)
      continue
    }
    for (const key of Object.keys(keys) as (keyof typeof keys)[]) {
      const format = (value: string | number | boolean) =>
        typeof value === 'boolean'
          ? value
            ? 'да'
            : 'нет'
          : typeof value === 'number' && key !== 'minimum'
            ? money(value)
            : value === ''
              ? '—'
              : String(value)
      if (row[key] !== old[key])
        messages.push(row.name + ' · ' + keys[key] + ' · ' + format(old[key]) + ' → ' + format(row[key]))
    }
  }
  for (const i of cards.values()) messages.push('Удалён товар · ' + i.name)
  const markets = new Map(before.markets.map((m) => [m.name, m]))
  for (const row of after.markets) {
    const old = markets.get(row.name)
    markets.delete(row.name)
    if (!old) messages.push('Добавлена площадка · ' + row.name)
    else if (JSON.stringify(row) !== JSON.stringify(old))
      messages.push(
        row.name +
          ' · тариф ' +
          old.rate / 100 +
          '% → ' +
          row.rate / 100 +
          '% · логистика ' +
          money(old.delivery) +
          ' → ' +
          money(row.delivery) +
          ' · реклама ' +
          money(old.ads) +
          ' → ' +
          money(row.ads),
      )
  }
  for (const name of markets.keys()) messages.push('Удалена площадка · ' + name)
  return messages.length ? (
    <div className="change-preview">
      <h3>Изменения справочников</h3>
      {messages.slice(0, 12).map((text, i) => (
        <small key={i}>{text}</small>
      ))}
      {messages.length > 12 && <small>Ещё изменений · {messages.length - 12}</small>}
    </div>
  ) : null
}

export function Timeline({ book, execute }: { book: Book; execute: Task }) {
  const [selected, select] = useState<number>()
  const item = book.history.find((e) => e.revision === selected)
  return (
    <div className="work-form">
      <p className="muted">
        В истории хранится до 15 последних изменений. Восстановление создаёт новую версию. Вместе с операциями
        восстановятся товары и тарифы. Защита периода сохраняется.
      </p>
      {!book.history.length && <p>Пока нет изменений. Добавьте операцию или примените отчёт площадки.</p>}
      {item ? (
        <>
          <button className="control full" onClick={() => select(undefined)}>
            К списку изменений
          </button>
          <h3>{item.label}</h3>
          <DirectoryChanges book={book} revision={item.revision} />
          <Changes
            before={item.before}
            after={afterRevision(book, item.revision)}
            heading={'Что изменилось в версии №' + item.revision}
          />
          <Changes before={book.operations} after={item.before} heading="Если восстановить сейчас" />
          <button
            className="primary full"
            onClick={() =>
              execute({ type: 'restore', revision: item.revision }, 'Версия восстановлена', true)
            }
          >
            Вернуть состояние до №{item.revision}
          </button>
        </>
      ) : (
        book.history.map((h) => (
          <div className="version" key={h.revision}>
            <small>
              №{h.revision} · {new Date(h.time).toLocaleString('ru-RU')}
            </small>
            <h3>{h.label}</h3>
            {h.changed > 0 && (
              <>
                <Delta label="Прибыль" value={h.profitDelta} />
                <Pair label="Склад">{signed(h.stockDelta)}</Pair>
                <button className="control full" onClick={() => select(h.revision)}>
                  <Undo2 />
                  Сравнить и восстановить
                </button>
              </>
            )}
          </div>
        ))
      )}
    </div>
  )
}

export function Locking({ book, execute, end }: { book: Book; execute: Task; end: string }) {
  const [day, change] = useState(end)
  const [reason, setReason] = useState('')
  return (
    <div className="work-form">
      <p className="muted">
        Закрытие защищает все операции до указанной даты включительно. Изменения задним числом, импорт и
        восстановление проходят ту же проверку.
      </p>
      {book.closed ? (
        <>
          <h3>Закрыто по {dateText(book.closed)}</h3>
          <label>
            Причина открытия
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={120}
              placeholder="Например, исправление комиссии"
            />
          </label>
          <button
            className="primary full"
            disabled={reason.trim().length < 5}
            onClick={() => execute({ type: 'reopen', reason }, 'Период открыт')}
          >
            Открыть период
          </button>
        </>
      ) : (
        <>
          <DateField label="Закрыть по" value={day} update={change} />
          <button
            className="primary full"
            disabled={!day}
            onClick={() => execute({ type: 'close', day }, 'Период закрыт')}
          >
            Закрыть период
          </button>
        </>
      )}
    </div>
  )
}
export function ReturnForm({
  book,
  sale,
  end,
  execute,
}: {
  book: Book
  sale: Sold
  end: string
  execute: Task
}) {
  const [date, setDate] = useState(end < sale.date ? sale.date : end)
  const [qty, setQty] = useState('1'),
    [fee, setFee] = useState('0')
  const available =
    sale.qty -
    book.operations.reduce((s, o) => s + (o.type === 'out' && o.reversalOf === sale.id ? o.qty : 0), 0)
  const preview = useMemo(() => {
    try {
      if (!/^\d{1,5}$/.test(qty) || +qty < 1 || +qty > available)
        throw new Error('Проверьте количество. Доступно ' + available + ' шт.')
      const shipping = kopecks(fee || '0')
      if (isNaN(shipping)) throw new Error('Проверьте стоимость доставки.')
      const operations = updateOperation(book.operations, {
        id: Math.max(...book.operations.map((o) => o.id)) + 1,
        type: 'out',
        market: sale.market,
        product: sale.product,
        date,
        price: sale.price,
        qty: +qty,
        fee: 0,
        shipping,
        ads: 0,
        reversalOf: sale.id,
      })
      transitionCheck(book, operations)
      return { operations }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [book, sale, qty, fee, date, available])
  return (
    <div className="work-form">
      <div>
        <h3>
          {sale.product} · {sale.market}
        </h3>
        <small>
          Продажа №{sale.id} от {dateText(sale.date)} · Доступно {available} шт.
        </small>
      </div>
      <DateField label="Дата приёмки" value={date} update={setDate} />
      <div className="fields">
        <Field label="Вернуть" unit="шт." value={qty} onChange={setQty} />
        <Field label="Обратная доставка" value={fee} onChange={setFee} optional />
      </div>
      <small>
        Годные единицы вернутся на склад по исходным ценам в порядке списания. Комиссия и реклама сохранятся
        до корректировки площадки.
      </small>
      {preview.error ? (
        <div className="error" role="alert">
          {preview.error}
        </div>
      ) : (
        preview.operations && (
          <>
            <Changes before={book.operations} after={preview.operations} />
            <button
              className="primary full"
              onClick={() =>
                execute({ type: 'save', operations: preview.operations }, 'Возврат проведён', true)
              }
            >
              Провести возврат
            </button>
          </>
        )
      )}
    </div>
  )
}
