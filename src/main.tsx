import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRightLeft,
  Box,
  Database,
  Waves,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  LayoutGrid,
  Tags,
  Plus,
  RotateCcw,
  Store,
  ShieldCheck,
  X,
} from 'lucide-react'
import { all, rangeLabel, seed, week, type Filter, type Range, type Operation } from './ledger'
import { DateField, type Pane } from './ui'
import { Overview } from './Overview'
import { Details, Drawer, paneTitle } from './Details'
import { NewOperation } from './NewOperation'
import { Operations, Stock } from './Records'
import initSqlJs, { type SqlJsStatic } from 'sql.js'
import wasm from 'sql.js/dist/sql-wasm.wasm?url'
import schema from '../sql/schema.sql?raw'
import query from '../sql/report.sql?raw'
import { financialReport, snapshot } from './database'
import { fullPeriod } from './journal'
import { loadWorkspace, persistCommand, switchMode, type Workspace } from './workspace'
import { Audit, Sync, Timeline, Locking, ReturnForm, type Task } from './Control'
import { Scenario, Shortcuts } from './Scenario'
import type { Command } from './book'
import { DataTools, RemoveOperation } from './DataTools'
import './styles.css'
import './motion.css'
import './pro.css'
import './catalog.css'
import { Restock } from './Restock'
import { Products, ProductCard, CatalogImport } from './Products'
import { ItemEditor, MarketEditor, type SaveCatalog } from './Editors'
import { fromOperations } from './catalog'

const motionKey = 'expim:motion'
const tabs = ['Обзор', 'Операции', 'Склад', 'Контроль', 'Товары']
const icons = [LayoutGrid, ArrowRightLeft, Box, ShieldCheck, Tags]
function Popup({
  trigger,
  name,
  children,
  variant = '',
}: {
  trigger: ReactNode
  name: string
  children: (close: () => void) => ReactNode
  variant?: string
}) {
  const [shown, show] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!shown) return
    function outside(e: Event) {
      if (!ref.current?.contains(e.target as Node)) show(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        show(false)
        ref.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [shown])
  return (
    <div ref={ref} className={'popup ' + variant}>
      <button
        className={variant === 'profile' ? 'profile-btn' : 'control'}
        aria-label={name}
        aria-expanded={shown}
        onClick={() => show(!shown)}
      >
        {trigger}
        {variant !== 'profile' && <ChevronDown className="down" />}
      </button>
      {shown && <div className="pop-body">{children(() => show(false))}</div>}
    </div>
  )
}
function DatePicker({
  period,
  allDates,
  apply,
  close,
}: {
  period: Range
  allDates: Range
  apply: (r: Range) => void
  close: () => void
}) {
  const [start, from] = useState(period.start),
    [end, to] = useState(period.end)
  return (
    <form
      className="range"
      onSubmit={(e) => {
        e.preventDefault()
        apply({ start, end })
        close()
      }}
    >
      <h3>Период отчёта</h3>
      <div className="presets">
        {[
          ['Весь период', allDates],
          ['1–7 дек.', week],
          ['Декабрь', { ...week, end: '2026-12-31' }],
        ].map(([label, v]) => (
          <button
            type="button"
            key={String(label)}
            onClick={() => {
              from((v as Range).start)
              to((v as Range).end)
            }}
          >
            {String(label)}
          </button>
        ))}
      </div>
      <div className="fields">
        <DateField label="С" value={start} update={from} />
        <DateField label="По" value={end} update={to} />
      </div>
      {start > end && (
        <div role="alert" className="error">
          Начало периода должно быть не позднее конца.
        </div>
      )}
      <button className="primary full" disabled={!start || !end || start > end}>
        Применить
      </button>
    </form>
  )
}

function App({ SQL, initial }: { SQL: SqlJsStatic; initial: Workspace }) {
  const [page, navigate] = useState(0)
  const [marketView, setMarketView] = useState(false)
  const [catalogToken, refreshCatalog] = useState(0)
  const [journal, setJournal] = useState(initial)
  const { book, remote, warning } = journal
  const { operations, directory } = book
  const [busy, wait] = useState(false)
  const [problem, warn] = useState('')
  const [still, setStill] = useState(() => {
    try {
      return localStorage.getItem(motionKey) === 'off'
    } catch {
      return false
    }
  })
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    function update() {
      setReduced(mq.matches)
    }
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('still', still || reduced)
  }, [still, reduced])
  const bytes = useMemo(() => snapshot(SQL, schema, operations, directory), [SQL, operations, directory])
  const [period, choosePeriod] = useState(() => fullPeriod(operations))
  const [market, choose] = useState<Filter>(all)
  const [stack, setStack] = useState<Pane[]>([])
  const [notice, notify] = useState('')
  const pane = stack.at(-1)
  const data = useMemo(
    () => financialReport(SQL, bytes, query, operations, period, market),
    [SQL, bytes, operations, period, market],
  )
  const heading = page === 0 ? 'Финансовый обзор' : tabs[page]
  const open = (p: Pane) => {
    warn('')
    setStack((prev) => [...prev, p])
  }
  const close = () => {
    if (!busy) {
      warn('')
      setStack([])
    }
  }
  useEffect(() => {
    document.title = 'EXPIM Pro — ' + heading
  }, [heading])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(''), 4800)
    return () => clearTimeout(id)
  }, [notice])
  async function commit(
    command: Command | null,
    message: string,
    showAll = false,
    done?: () => void,
    keepOpen = false,
  ) {
    if (busy) return
    wait(true)
    warn('')
    try {
      const updated = command ? await persistCommand(journal, command) : await switchMode(!remote)
      setJournal(updated)
      if (!updated.book.directory.markets.some((m) => m.name === market)) choose(all)
      if (showAll) {
        choosePeriod(fullPeriod(updated.book.operations))
        choose(all)
      }
      done?.()
      notify(message)
      if (!keepOpen) setStack([])
    } catch (e) {
      warn((e as Error).message)
      requestAnimationFrame(() =>
        document.querySelector('.commit-error')?.scrollIntoView({ block: 'nearest' }),
      )
    } finally {
      wait(false)
    }
  }
  const saveCatalog: SaveCatalog = (cmd, message, done) => {
    void commit(
      cmd,
      message,
      false,
      () => {
        if (cmd.type === 'products') {
          const opening = cmd.opening?.[0]
          if (opening && (opening.date < period.start || opening.date > period.end))
            choosePeriod({
              start: opening.date < period.start ? opening.date : period.start,
              end: opening.date > period.end ? opening.date : period.end,
            })
          if (cmd.items.some((i) => i.id >= directory.nextId)) refreshCatalog((x) => x + 1)
        }
        done?.()
      },
      !!done,
    )
  }
  const execute: Task = (cmd, message, show) => {
    void commit(cmd, message, show)
  }
  const persist = (entries: Operation[], message: string) =>
    execute({ type: 'save', operations: entries }, message)
  function save(op: Operation, next: Operation[]) {
    void commit(
      { type: 'save', operations: next },
      pane?.kind === 'edit'
        ? 'Изменения сохранены'
        : op.type === 'in'
          ? 'Поступление добавлено'
          : 'Продажа добавлена',
      false,
      () => {
        if (op.date < period.start || op.date > period.end) {
          choosePeriod({
            start: op.date < period.start ? op.date : period.start,
            end: op.date > period.end ? op.date : period.end,
          })
        }
        if (op.type === 'in' && page === 1) choose(all)
        if (op.type === 'out' && market !== all) choose(op.market)
      },
    )
  }
  function replace(entries: Operation[], message: string, dir = fromOperations(entries)) {
    void commit({ type: 'replace', operations: entries, directory: dir }, message, true, () => {
      setMarketView(false)
      navigate(entries.length ? 0 : 4)
    })
  }
  const reset = () => replace(seed, 'Исходные данные восстановлены')
  const back = () => {
    if (!busy) {
      warn('')
      setStack((s) => s.slice(0, -1))
    }
  }
  const props = { period, market, report: data, open, dir: directory }
  const createLabel = page === 4 ? (marketView ? 'Добавить площадку' : 'Добавить товар') : 'Добавить операцию'
  const cardProps = { book, report: data, open, end: period.end }
  return (
    <>
      <div className="ambient" aria-hidden="true">
        <i />
        <i />
      </div>
      <header>
        <div className="bar">
          <button className="brand" aria-label="EXPIM, обзор" onClick={() => navigate(0)}>
            <span aria-hidden="true" className="mark" />
          </button>
          <nav aria-label="Разделы">
            {[0, 1, 4, 2, 3].map((i) => {
              const tab = tabs[i]
              const Icon = icons[i]
              return (
                <button
                  key={tab}
                  aria-label={tab}
                  onClick={() => {
                    navigate(i)
                    window.scrollTo(0, 0)
                  }}
                  aria-current={page === i ? 'page' : undefined}
                >
                  <Icon />
                  <span className="hint" aria-hidden>
                    {tab}
                  </span>
                </button>
              )
            })}
          </nav>
          <div className="tools">
            <button className="bare" aria-label="Справка" onClick={() => open({ kind: 'help' })}>
              <CircleHelp />
              <span className="hint" aria-hidden>
                Справка
              </span>
            </button>
            <Popup variant="profile" name="Меню профиля" trigger={<span className="avatar">ЕВ</span>}>
              {(hide) => (
                <>
                  <div className="account">
                    <b>EXPIM</b>
                    <small>{remote ? 'Серверная демо-база' : 'Данные в этом браузере'}</small>
                  </div>
                  <button
                    onClick={() => {
                      hide()
                      open({ kind: 'data' })
                    }}
                  >
                    <Database />
                    Мои данные
                  </button>
                  <button
                    disabled={reduced}
                    onClick={() => {
                      setStill(!still)
                      try {
                        localStorage.setItem(motionKey, still ? 'on' : 'off')
                      } catch {
                        /* session only */
                      }
                    }}
                  >
                    <Waves />
                    {reduced
                      ? 'Движение отключено системой'
                      : still
                        ? 'Включить анимацию'
                        : 'Отключить анимацию'}
                  </button>
                  <button
                    onClick={() => {
                      hide()
                      open({ kind: 'reset' })
                    }}
                  >
                    <RotateCcw />
                    Вернуть исходные данные
                  </button>
                </>
              )}
            </Popup>
          </div>
        </div>
      </header>
      <main className="shell">
        <div className={'toolbar' + (page === 4 ? ' catalog-toolbar' : '')}>
          <h1>
            {page === 0 ? (
              <>
                Финансовый <span>обзор</span>
              </>
            ) : (
              heading
            )}
          </h1>
          {page !== 3 ? (
            <Popup
              variant="dates"
              name={'Период, ' + rangeLabel(period)}
              trigger={
                <>
                  <Calendar />
                  <span>{rangeLabel(period)}</span>
                </>
              }
            >
              {(hide) => (
                <DatePicker
                  period={period}
                  allDates={fullPeriod(operations)}
                  apply={choosePeriod}
                  close={hide}
                />
              )}
            </Popup>
          ) : (
            <button className="control audit-sync" onClick={() => open({ kind: 'sync' })}>
              Сверить отчёт
            </button>
          )}
          {page < 2 && (
            <Popup
              variant="markets"
              name={'Площадка, ' + market}
              trigger={
                <>
                  <Store />
                  <span>{market}</span>
                </>
              }
            >
              {(hide) => (
                <>
                  {([all, ...directory.markets.map((m) => m.name)] as const).map((m) => (
                    <button
                      key={m}
                      className={m === market ? 'selected' : ''}
                      onClick={() => {
                        choose(m)
                        hide()
                      }}
                    >
                      {m}
                      {m === market && <Check />}
                    </button>
                  ))}
                </>
              )}
            </Popup>
          )}
          <button
            className="primary add"
            aria-label={createLabel}
            onClick={() =>
              open(page === 4 ? (marketView ? { kind: 'platform' } : { kind: 'product' }) : { kind: 'add' })
            }
          >
            <Plus />
            <span>{createLabel}</span>
          </button>
        </div>
        {(remote || book.closed) && (
          <div className="mode-line">
            {remote && (
              <button onClick={() => open({ kind: 'mode' })}>
                <Database />
                Демо-база · 24 ч
              </button>
            )}
            {book.closed && (
              <button onClick={() => open({ kind: 'locking' })}>
                <ShieldCheck />
                Закрыто по {book.closed}
              </button>
            )}
          </div>
        )}
        {warning && (
          <p className="storage-warning error" role="alert">
            {warning}
          </p>
        )}
        {page === 4 ? (
          <Products key={catalogToken} {...cardProps} marketView={marketView} toggle={setMarketView} />
        ) : page === 0 ? (
          <>
            {!directory.items.length && (
              <button className="control full empty-cta" onClick={() => open({ kind: 'product' })}>
                <Plus />
                Добавить первый товар
              </button>
            )}
            <Overview {...props} />
            <Shortcuts
              report={data}
              open={open}
              control={() => {
                navigate(3)
                window.scrollTo(0, 0)
              }}
            />
          </>
        ) : page === 1 ? (
          <Operations key={market + operations.length} {...props} />
        ) : page === 3 ? (
          <Audit book={book} open={open} remote={remote} />
        ) : (
          <Stock {...props} />
        )}
      </main>
      {pane && (
        <Drawer title={paneTitle(pane)} close={close} back={stack.length > 1 ? back : undefined}>
          <div className="drawer-content" inert={busy}>
            {pane.kind === 'product' ? (
              <ItemEditor
                dir={directory}
                end={period.end}
                save={saveCatalog}
                edit={directory.items.find((i) => i.id === pane.id)}
              />
            ) : pane.kind === 'card' ? (
              <ProductCard
                {...cardProps}
                save={saveCatalog}
                item={directory.items.find((i) => i.id === pane.id)!}
              />
            ) : pane.kind === 'restock' ? (
              <Restock book={book} rows={pane.items} date={period.end} execute={execute} />
            ) : pane.kind === 'bulk' ? (
              <CatalogImport book={book} save={saveCatalog} />
            ) : pane.kind === 'platform' ? (
              <MarketEditor edit={pane.channel} save={saveCatalog} operations={operations} />
            ) : pane.kind === 'sync' ? (
              <Sync book={book} execute={execute} />
            ) : pane.kind === 'scenario' ? (
              <Scenario dir={directory} preferred={pane.product} report={data} end={period.end} />
            ) : pane.kind === 'history' ? (
              <Timeline book={book} execute={execute} />
            ) : pane.kind === 'return' ? (
              <ReturnForm book={book} sale={pane.item} end={period.end} execute={execute} />
            ) : pane.kind === 'locking' ? (
              <Locking book={book} execute={execute} end={period.end} />
            ) : pane.kind === 'mode' ? (
              <div className="work-form">
                <h3>{remote ? 'Серверная демо-база' : 'Отдельная сессия на 24 часа'}</h3>
                <p className="muted">
                  Сервер хранит до 250 товаров, 250 тестовых операций и 15 изменений в отдельном журнале на 24
                  часа. Сессия привязана к этому браузеру. Используйте только тестовые данные.
                </p>
                <p className="muted">
                  Локальный журнал остаётся на устройстве. При переключении данные не копируются. Существующая
                  демо-сессия откроется повторно.
                </p>
                <button
                  className="primary full"
                  onClick={() => commit(null, remote ? 'Локальный журнал' : 'Серверная демо-база', true)}
                >
                  {remote ? 'Открыть локальный журнал' : 'Открыть демо-базу'}
                </button>
              </div>
            ) : pane.kind === 'data' ? (
              <DataTools
                directory={directory}
                operations={operations}
                bytes={bytes}
                open={open}
                replace={(entries, dir) => replace(entries, 'Журнал восстановлен', dir)}
              />
            ) : pane.kind === 'clear' ? (
              <div className="prose">
                <p>
                  Все товары, настройки площадок и операции текущего журнала будут удалены. Для восстановления
                  понадобится копия JSON.
                </p>
                <button className="primary full" onClick={() => replace([], 'Журнал очищен')}>
                  Очистить журнал
                </button>
                <button className="control full" onClick={back}>
                  Отмена
                </button>
              </div>
            ) : pane.kind === 'delete' ? (
              <RemoveOperation
                operations={operations}
                item={pane.item}
                back={back}
                remove={(entries) => persist(entries, 'Операция удалена')}
              />
            ) : pane.kind === 'add' || pane.kind === 'edit' ? (
              <NewOperation
                edit={pane.kind === 'edit' ? pane.item : undefined}
                operations={operations}
                market={market}
                end={period.end}
                save={save}
                dir={directory}
                saveCatalog={saveCatalog}
                preferred={pane.kind === 'add' ? pane.product : undefined}
                startIn={pane.kind === 'add' ? (pane.receipt ?? page === 2) : false}
              />
            ) : (
              <Details {...props} pane={pane} close={close} reset={reset} />
            )}
          </div>
          {problem && (
            <div className="error commit-error" role="alert">
              {problem}
            </div>
          )}
          {busy && (
            <div role="status" className="pending">
              Проверяем журнал…
            </div>
          )}
        </Drawer>
      )}
      {notice && (
        <div className="toast" role="status">
          <CheckCircle2 />
          {notice}
          <button className="bare" aria-label="Скрыть уведомление" onClick={() => notify('')}>
            <X />
          </button>
        </div>
      )}
    </>
  )
}
async function start() {
  const wasmBinary = wasm.startsWith('data:')
    ? Uint8Array.from(atob(wasm.slice(wasm.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer
    : await (await fetch(wasm)).arrayBuffer()
  const [SQL, initial] = await Promise.all([initSqlJs({ wasmBinary }), loadWorkspace()])
  createRoot(document.getElementById('root')!).render(<App SQL={SQL} initial={initial} />)
}
start().catch(() => {
  document.getElementById('root')!.textContent =
    'Не удалось запустить SQLite. Откройте страницу в браузере с поддержкой WebAssembly.'
})
