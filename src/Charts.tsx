import { useState } from 'react'
import { ArrowUpRight, Info } from 'lucide-react'
import { money, pct, sum, titles, type Report } from './ledger'
import { Switch, Empty, Pair, type Open } from './ui'

type ChartProps = { report: Report; open: Open }
const outputs = ['cost', 'expenses', 'profit'] as const
const expenses = ['fee', 'ads', 'shipping'] as const
const paint = ['#cba5fb', '#f39db9', '#9856cd']
const center = 169
const totalHeight = 138

function ribbon(x1: number, y1: number, x2: number, y2: number, h: number) {
  const mx = (x1 + x2) / 2
  return (
    'M' +
    x1 +
    ' ' +
    y1 +
    ' C' +
    mx +
    ' ' +
    y1 +
    ' ' +
    mx +
    ' ' +
    y2 +
    ' ' +
    x2 +
    ' ' +
    y2 +
    ' v' +
    h +
    ' C' +
    mx +
    ' ' +
    (y2 + h) +
    ' ' +
    mx +
    ' ' +
    (y1 + h) +
    ' ' +
    x1 +
    ' ' +
    (y1 + h) +
    'Z'
  )
}
function segments(values: number[], midpoints: number[], total: number) {
  let start = center - totalHeight / 2
  return values.map((value, i) => {
    const height = (totalHeight * value) / total
    const mid = Math.max(height / 2 + 3, Math.min(midpoints[i], 297 - height / 2)),
      top = mid - height / 2
    const part = { height, top, mid, start }
    start += height
    return part
  })
}
export function Flow({ report: { sales, totals: t }, open, views }: ChartProps & { views: React.ReactNode }) {
  const [percent, setPercent] = useState(0)
  const [hover, setHover] = useState('')
  const value = (n: number) => (percent && t.revenue > 0 ? pct(n, t.revenue, 1) : money(n))
  const sources = [...new Set(sales.map((s) => s.market))]
    .map((market) => {
      const rows = sales.filter((s) => s.market === market)
      return { market, rows, total: sum(rows).revenue }
    })
    .filter((s) => s.rows.length)
  const positive = t.revenue > 0 && t.profit >= 0 && t.cost >= 0 && sources.every((s) => s.total >= 0)
  const left = segments(
    sources.map((s) => s.total),
    sources.length === 1
      ? [center]
      : sources.length === 2
        ? [102, 234]
        : sources.map((_, i) => (300 * (i + 0.5)) / sources.length),
    t.revenue || 1,
  )
  const right = segments(
    outputs.map((f) => t[f]),
    [63, 164, 255],
    t.revenue || 1,
  )
  const details = (field: 'revenue' | (typeof outputs)[number]) => open({ kind: 'list', rows: sales, field })
  function highlight(id: string) {
    return {
      onMouseEnter: () => setHover(id),
      onMouseLeave: () => setHover(''),
      onFocus: () => setHover(id),
      onBlur: () => setHover(''),
    }
  }
  return (
    <section className="panel flow">
      <div className="section-title">
        <h2>Распределение выручки</h2>
        <button className="bare info" aria-label="Как читать схему" onClick={() => open({ kind: 'flow' })}>
          <Info />
        </button>
        <Switch
          variant="unit"
          name="Единицы измерения"
          labels={['₽', '%']}
          index={percent}
          change={setPercent}
        />
        {views}
      </div>
      {!sales.length ? (
        <Empty>За выбранный период продаж нет</Empty>
      ) : !positive || sources.length > 3 || sources.some((s) => s.market.length > 15) ? (
        <div className="loss">
          {sources.map((s) => (
            <button
              key={s.market}
              className="source-row"
              onClick={() => open({ kind: 'list', field: 'revenue', rows: s.rows, group: s.market })}
            >
              {s.market}
              <b>{value(s.total)}</b>
            </button>
          ))}
          <Pair label="Выручка">{value(t.revenue)}</Pair>
          {outputs.map((key) => (
            <Pair key={key} label={key === 'profit' && t.profit < 0 ? 'Убыток' : titles[key]}>
              <b className={key === 'profit' && t.profit < 0 ? 'negative' : ''}>{value(t[key])}</b>
            </Pair>
          ))}
        </div>
      ) : (
        <div
          className={
            'sankey ' +
            (!percent &&
            [t.revenue, t.expenses, t.profit, t.cost, ...sources.map((s) => s.total)].some(
              (n) => money(n).length > 7,
            )
              ? 'big'
              : '')
          }
        >
          <svg className="streams" viewBox="0 0 660 300" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              {[
                ['Ozon', '#8762b4', '#c6a9ec'],
                ['Wildberries', '#e897b6', '#a66da2'],
                ['customMarket', '#9675d0', '#a4a4fd'],
                ['cost', '#bfa3ec', '#7f60ad'],
                ['expenses', '#ad728e', '#f3a5bf'],
                ['profit', '#9661bf', '#cd91fa'],
              ].map(([key, a, b]) => (
                <linearGradient key={key} id={key} x1="0" x2="1" y1="0" y2="0.5">
                  <stop stopColor={a} />
                  <stop offset="1" stopColor={b} />
                </linearGradient>
              ))}
            </defs>
            {left.map(({ height, top, start }, i) => {
              const s = sources[i]
              return (
                <g
                  key={s.market}
                  {...highlight(s.market)}
                  onClick={() => open({ kind: 'list', field: 'revenue', rows: s.rows, group: s.market })}
                  opacity={hover && hover !== s.market && sources.some((r) => r.market === hover) ? 0.45 : 1}
                >
                  <path
                    d={ribbon(8, top, 330, start, height)}
                    fill={
                      'url(#' +
                      (s.market === 'Ozon' || s.market === 'Wildberries' ? s.market : 'customMarket') +
                      ')'
                    }
                  />
                  <rect
                    x={0}
                    y={top}
                    width={15}
                    height={height}
                    rx={4}
                    fill={s.market === 'Ozon' ? '#dfc4ff' : '#ffb3cb'}
                  />
                </g>
              )
            })}
            {right.map(({ height, top, start }, i) => {
              const f = outputs[i]
              return (
                <g
                  key={f}
                  {...highlight(f)}
                  onClick={() => details(f)}
                  opacity={hover && hover !== f && outputs.some((v) => v === hover) ? 0.45 : 1}
                >
                  <path d={ribbon(330, start, 652, top, height)} fill={'url(#' + f + ')'} />
                  <rect
                    x={645}
                    y={top}
                    width={15}
                    height={height}
                    rx={4}
                    fill={['#caa8f9', '#f7b0be', '#ca83ff'][i]}
                  />
                </g>
              )
            })}
            <rect
              x="315"
              y={center - totalHeight / 2 - 12}
              width="30"
              height={totalHeight + 24}
              rx="8"
              fill="#e5cffc"
              onClick={() => details('revenue')}
            />
          </svg>
          <button className="node middle" onClick={() => details('revenue')}>
            Выручка<strong>{value(t.revenue)}</strong>
          </button>
          {sources.map((s, i) => (
            <button
              className="node left"
              key={s.market}
              style={{ top: left[i].mid / 3 + '%' }}
              {...highlight(s.market)}
              onClick={() => open({ kind: 'list', field: 'revenue', rows: s.rows, group: s.market })}
            >
              {s.market}
              <strong>{value(s.total)}</strong>
            </button>
          ))}
          {outputs.map((f, i) => (
            <button
              key={f}
              className={'node right ' + f}
              style={{ top: right[i].mid / 3 + '%' }}
              {...highlight(f)}
              onClick={() => details(f)}
            >
              {titles[f]}
              <strong>{value(t[f])}</strong>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

export function Donut({ report: { sales, totals: t }, open }: ChartProps) {
  const [hover, setHover] = useState<number | null>(null)
  const select = (field: 'expenses' | (typeof expenses)[number]) => open({ kind: 'list', field, rows: sales })
  let start = 0
  const slices = expenses.map((key, i) => {
    const weight = t.expenses ? t[key] / t.expenses : 0
    const offset = start
    start += weight
    return { key, weight, offset, color: paint[i] }
  })
  const focus = hover === null ? 'expenses' : expenses[hover]
  return (
    <section className="panel donut">
      <div className="section-title">
        <h2>Структура расходов</h2>
        <button aria-label="Детализация расходов" className="bare more" onClick={() => select('expenses')}>
          <ArrowUpRight />
        </button>
      </div>
      <div className="pie">
        <svg viewBox="0 0 224 224" aria-hidden="true">
          <defs>
            <linearGradient id="reflection" x1="0" x2="1" y1="0" y2=".6">
              <stop stopColor="white" stopOpacity="0" />
              <stop className="pie-stop" offset=".44" stopColor="#fff5ff" stopOpacity=".19" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          {!t.expenses && <circle cx="112" cy="112" r="97" strokeWidth="27" stroke="#322b40" fill="none" />}
          {slices.map(({ key, weight, offset, color }, i) => {
            const gap = weight === 1 ? 0 : Math.min(0.007, weight / 3)
            return (
              weight > 0 && (
                <g
                  key={key}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => select(key)}
                  opacity={hover !== null && hover !== i ? 0.62 : 1}
                >
                  <circle
                    cx="112"
                    cy="112"
                    r="97"
                    pathLength="1"
                    stroke={color}
                    fill="none"
                    strokeWidth="27"
                    strokeDasharray={String(weight - gap) + ' ' + String(1 - weight + gap)}
                    strokeDashoffset={-offset - gap / 2}
                    transform="rotate(-90 112 112)"
                  />
                  <circle
                    cx="112"
                    cy="112"
                    r="97"
                    pathLength="1"
                    stroke="url(#reflection)"
                    fill="none"
                    strokeWidth="27"
                    strokeDasharray={String(weight - gap) + ' ' + String(1 - weight + gap)}
                    strokeDashoffset={-offset - gap / 2}
                    transform="rotate(-90 112 112)"
                    pointerEvents="none"
                  />
                </g>
              )
            )
          })}
        </svg>
        <button
          className={'pie-center ' + (money(t[focus]).length > 7 ? 'small-label' : '')}
          onClick={() => select(focus)}
        >
          <strong>{money(t[focus])}</strong>
          <span>{hover === null ? 'Всего' : titles[focus]}</span>
        </button>
      </div>
      <div className="legend">
        {slices.map(({ key, color }, i) => (
          <button
            className="legend-row"
            key={key}
            onClick={() => select(key)}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <i style={{ background: color }} />
            {titles[key]}
            <b>{money(t[key])}</b>
            <span>{pct(t[key], t.expenses, 1)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
