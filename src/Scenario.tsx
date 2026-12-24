import { useState } from 'react'
import { Calculator, ArrowUpRight, ShieldCheck, RefreshCw } from 'lucide-react'
import { dateText, money, pct, stock, type Report } from './ledger'
import { Field, kopecks } from './Fields'
import type { Directory } from './catalog'
import { Pair, tone, type Open } from './ui'
import { quote } from './pricing'

export function Shortcuts({ open, control, report }: { open: Open; control: () => void; report: Report }) {
  const best = report.sales
    .filter((s) => !s.reversalOf)
    .sort((a, b) => b.profit / b.revenue - a.profit / a.revenue)[0]
  return (
    <section className="action-grid shortcuts">
      <button className="panel action-tile" onClick={() => open({ kind: 'scenario' })}>
        <Calculator />
        <span>
          <b>Расчёт цены</b>
          <small>Порог окупаемости и целевая маржа</small>
        </span>
        <ArrowUpRight />
      </button>
      <button className="panel action-tile" onClick={() => open({ kind: 'sync' })}>
        <RefreshCw />
        <span>
          <b>Сверка с площадками</b>
          <small>Как изменят прибыль новые данные</small>
        </span>
        <ArrowUpRight />
      </button>
      <button className="panel action-tile" onClick={control}>
        <ShieldCheck />
        <span>
          <b>Контроль данных</b>
          <small>Баланс, защита периода и история</small>
        </span>
        <ArrowUpRight />
      </button>
      {best && (
        <button className="panel action-tile" onClick={() => open({ kind: 'sale', item: best })}>
          <ArrowUpRight />
          <span>
            <b>Лучшая сделка по марже</b>
            <small>
              {best.product} · {best.market} · {pct(best.profit, best.revenue)}
            </small>
          </span>
          <ArrowUpRight />
        </button>
      )}
    </section>
  )
}

export function Scenario({
  report,
  end,
  dir,
  preferred,
}: {
  report: Report
  end: string
  dir: Directory
  preferred?: string
}) {
  const { lots, history } = report
  const names = dir.items.filter((i) => !i.archived).map((i) => i.name)
  const [product, pick] = useState(preferred ?? lots.find((l) => l.left)?.product ?? names[0])
  if (!names.length) return <p>Добавьте товар и первую партию для расчёта цены.</p>
  const latest = history.filter((s) => s.product === product && !s.reversalOf).at(-1)
  return (
    <div className="work-form">
      <p className="muted">
        Модель следующей продажи по остаткам на {dateText(end)}. Можно менять допущения без записи в журнал.
      </p>
      <label>
        Товар
        <select value={product} onChange={(e) => pick(e.target.value)}>
          {names.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <div className="scenario-meta">
        <b>Остаток {stock(lots.filter((l) => l.product === product)).qty} шт.</b>
        <small>
          {latest
            ? 'Начальные условия по последней продаже · ' +
              latest.market +
              ' · ' +
              dateText(latest.date, 'day')
            : 'Введите условия для новой сделки.'}
        </small>
      </div>
      <Model
        key={product}
        report={report}
        product={product}
        priceHint={dir.items.find((i) => i.name === product)?.retail}
      />
    </div>
  )
}
function Model({ report, product, priceHint }: { report: Report; product: string; priceHint?: number }) {
  const ref = report.history.filter((s) => s.product === product && !s.reversalOf).at(-1)
  const [qty, setQty] = useState('1'),
    [price, setPrice] = useState(ref ? String(ref.price / 100) : priceHint ? String(priceHint / 100) : '')
  const [fee, setFee] = useState(ref ? String(Math.round((ref.fee / ref.revenue) * 10000) / 100) : '0')
  const [fixed, setFixed] = useState(ref ? String(Math.round((ref.shipping + ref.ads) / ref.qty) / 100) : '0')
  const [margin, setMargin] = useState('25')
  let result, error
  try {
    if (!/^\d{1,5}$/.test(qty)) throw new Error('Укажите целое количество.')
    result = quote(
      report.lots,
      product,
      +qty,
      kopecks(price),
      kopecks(fee),
      kopecks(fixed) * Number(qty),
      kopecks(margin),
    )
  } catch (e) {
    error = (e as Error).message
  }
  return (
    <>
      <div className="fields">
        <Field label="Количество" unit="шт." value={qty} onChange={setQty} />
        <Field label="Цена за единицу" value={price} onChange={setPrice} />
      </div>
      <div className="fields">
        <Field label="Комиссия" unit="%" value={fee} onChange={setFee} />
        <Field label="Целевая маржа" unit="%" value={margin} onChange={setMargin} />
      </div>
      <Field label="Логистика и реклама на единицу" value={fixed} onChange={setFixed} />
      {result ? (
        <div className="change-preview">
          <h3>Экономика сделки</h3>
          <Pair label="Себестоимость FIFO">{money(result.cost)}</Pair>
          {result.parts.map((r) => (
            <small key={r.id}>
              {dateText(r.date, 'day')} · {r.used} шт. × {money(r.price)}
            </small>
          ))}
          <Pair label="Комиссия">{money(result.fee)}</Pair>
          <Pair label="Прибыль">
            <b className={tone(result.profit)}>
              {money(result.profit)} · {pct(result.profit, result.revenue)}
            </b>
          </Pair>
          <Pair label="Цена без убытка за шт.">{money(result.breakEven)}</Pair>
          <div className="after-profit">
            <Pair label={'Цена для маржи ' + margin + '%'}>{money(result.threshold)}</Pair>
          </div>
          <small>
            {!result.meetsTarget
              ? 'Поднимите цену за штуку на ' +
                money(result.recommended - kopecks(price)) +
                ' для достижения цели.'
              : 'Запас до целевой цены за штуку · ' + money(kopecks(price) - result.threshold)}
          </small>
        </div>
      ) : (
        <div role="alert" className="error">
          {error}
        </div>
      )}
    </>
  )
}
