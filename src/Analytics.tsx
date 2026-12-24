import { useState, type CSSProperties } from 'react'
import { TrendingUp, Waves } from 'lucide-react'
import { Flow } from './Charts'
import { dateText, money, rangeLabel, type Range, type Report } from './ledger'
import { timeSeries } from './series'
import type { Open } from './ui'

type Props = { report: Report; period: Range; open: Open }
const views = ['Динамика показателей', 'Распределение выручки']

export function Analytics(props: Props) {
  const [mode, change] = useState(0)
  const buttons = (
    <div className="views" role="group" aria-label="Вид графика">
      {[TrendingUp, Waves].map((Icon, i) => (
        <button
          key={i}
          aria-label={views[i]}
          title={views[i]}
          onClick={() => change(i)}
          aria-pressed={i === mode}
        >
          <Icon />
        </button>
      ))}
    </div>
  )
  return mode === 1 ? (
    <Flow {...props} views={buttons} />
  ) : (
    <section className="panel timeline">
      <div className="section-title">
        <h2>{views[0]}</h2>
        {buttons}
      </div>
      <Trend key={props.period.start + props.period.end} {...props} />
    </section>
  )
}

const width = 800,
  height = 240
const xPoint = (i: number, count: number) => (count > 1 ? 24 + ((width - 48) * i) / (count - 1) : width / 2)
// A monotone cubic curve passes through every observed value and never overshoots a peak.
function line(values: number[]) {
  if (values.length === 1) return 'M400 ' + values[0]
  const step = (width - 48) / (values.length - 1)
  const slopes = values.slice(1).map((v, i) => v - values[i])
  const slopesAtNodes = values.map((_, i) => {
    if (i === 0) return slopes[0]
    if (i === values.length - 1) return slopes[i - 1]
    const a = slopes[i - 1],
      b = slopes[i]
    return a * b > 0 ? (2 * a * b) / (a + b) : 0
  })
  return values
    .map((y, i) => {
      const x = xPoint(i, values.length)
      if (!i) return 'M' + x + ' ' + y
      const p1 = [x - (2 * step) / 3, values[i - 1] + slopesAtNodes[i - 1] / 3]
      const p2 = [x - step / 3, y - slopesAtNodes[i] / 3]
      return 'C' + p1.join(' ') + ' ' + p2.join(' ') + ' ' + x + ' ' + y
    })
    .join(' ')
}
// Give each point its own hit area bounded by the plot, including very short periods.
function hitArea(i: number, count: number) {
  const x = xPoint(i, count)
  const start = i ? (x + xPoint(i - 1, count)) / 2 : 0
  const end = i === count - 1 ? width : (x + xPoint(i + 1, count)) / 2
  return {
    left: (start / width) * 100 + '%',
    width: ((end - start) / width) * 100 + '%',
    '--point': ((x - start) / (end - start)) * 100 + '%',
  } as CSSProperties
}
function scale(peak: number) {
  const step = Math.max(1, peak / 8)
  const unit = 10 ** Math.floor(Math.log10(step))
  return 8 * unit * ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((f) => unit * f >= step) ?? 10)
}
const shortMoney = (v: number) =>
  v >= 1e8
    ? (v / 1e8).toLocaleString('ru-RU') + ' млн ₽'
    : v >= 1e7
      ? (v / 1e5).toLocaleString('ru-RU') + ' тыс. ₽'
      : money(v)
function Trend({ report, period }: Props) {
  const data = timeSeries(report, period)
  const count = data.length,
    grouped = data[0].start !== data[0].end
  const [at, select] = useState<number | null>(null)
  const [visible, toggle] = useState<'balance' | 'revenue' | 'both'>('both')
  const balance = visible !== 'revenue',
    revenue = visible !== 'balance'
  const peak = Math.max(100, ...data.flatMap((d) => [balance ? d.balance : 0, revenue ? d.revenue : 0]))
  const min = revenue ? Math.min(0, ...data.map((d) => d.revenue)) : 0
  const max = scale(peak - min)
  const bottom = Math.floor(min / (max / 8)) * (max / 8)
  const span = peak > bottom + max ? max * 2 : max
  const ypos = (n: number) => height - (height * (n - bottom)) / span
  const curve = line(data.map((d) => ypos(d.balance)))
  const area = curve + 'L' + xPoint(count - 1, count) + ' ' + ypos(0) + 'L24 ' + ypos(0) + 'Z'
  const interval = grouped ? 'Выручка за интервал' : 'Выручка за день'
  const ticks = Array.from({ length: Math.min(count, 7) }, (_, i) =>
    Math.round((i * (count - 1)) / Math.max(1, Math.min(count, 7) - 1)),
  )
  const active = at === null ? undefined : data[at]
  const selected = at === null ? 0 : (xPoint(at, count) / width) * 100
  return (
    <>
      <div className="trend-key">
        <button aria-pressed={balance} onClick={() => toggle(visible === 'both' ? 'revenue' : 'both')}>
          <i />
          Остатки на складе
        </button>
        <button aria-pressed={revenue} onClick={() => toggle(visible === 'both' ? 'balance' : 'both')}>
          <i />
          {interval}
        </button>
      </div>
      <div className="chart-area">
        <div className="y-scale">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i}>{shortMoney(bottom + (span * (8 - i)) / 8)}</span>
          ))}
        </div>
        <div
          className="plot"
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') select(null)
          }}
        >
          <svg viewBox="0 0 800 240" preserveAspectRatio="none" aria-hidden>
            <defs>
              <clipPath id="balance-clip">
                <path d={area} />
              </clipPath>
              <radialGradient id="glimmer">
                <stop stopColor="#ebbeff" stopOpacity=".25" />
                <stop offset=".48" stopColor="#bf8cf9" stopOpacity=".16" />
                <stop offset="1" stopColor="#e9a1d6" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#c593ff" stopOpacity=".23" />
                <stop offset=".6" stopColor="#af87ef" stopOpacity=".075" />
                <stop offset="1" stopColor="#c79bff" stopOpacity=".16" />
              </linearGradient>
              <linearGradient id="pin" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
                <stop stopColor="#dfc5ff" stopOpacity=".52" />
                <stop offset="1" stopColor="#cab2fa" stopOpacity=".065" />
              </linearGradient>
              <pattern id="stripes" patternUnits="userSpaceOnUse" width="8" height="240">
                <rect width="1" height="240" fill="url(#pin)" />
              </pattern>
            </defs>
            {balance && count > 1 && (
              <>
                <path d={area} fill="url(#wash)" />
                <g clipPath="url(#balance-clip)">
                  <ellipse className="plot-glow" cx="300" cy="210" rx="310" ry="186" fill="url(#glimmer)" />
                </g>
                <path d={area} fill="url(#stripes)" />
                <path d={curve} className="solid-line" fill="none" vectorEffect="non-scaling-stroke" />
              </>
            )}
            {revenue && count > 1 && (
              <path
                d={line(data.map((d) => ypos(d.revenue)))}
                className="dashed-line"
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {ticks.map((i, k) => (
            <span
              key={i}
              className={'tick ' + (k % 2 && k !== ticks.length - 1 && ticks.length > 4 ? 'optional' : '')}
              style={{ left: (xPoint(i, count) / width) * 100 + '%' }}
            >
              {dateText(data[i].end, 'day').replace(/\.$/, '')}
            </span>
          ))}
          {data.map((d, i) => (
            <button
              key={d.end}
              className={'day' + (at === i ? ' active' : '')}
              style={hitArea(i, count)}
              aria-label={rangeLabel(d) + ', остатки ' + money(d.balance) + ', выручка ' + money(d.revenue)}
              onPointerEnter={() => select(i)}
              onClick={() => select(i)}
              onFocus={() => select(i)}
              onBlur={() => select(null)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') select(null)
              }}
            >
              {balance && <i style={{ bottom: (100 * (d.balance - bottom)) / span + '%' }} />}
              {revenue && (
                <i className="pink" style={{ bottom: (100 * (d.revenue - bottom)) / span + '%' }} />
              )}
            </button>
          ))}
          {active && (
            <div
              className="readout"
              style={{
                top: Math.max(active.revenue, active.balance) > bottom + span * 0.65 ? '40%' : '-.35rem',
                left: selected + '%',
                transform: 'translateX(-' + selected + '%)',
              }}
            >
              <strong>{rangeLabel(active)}</strong>
              <div>
                Остатки <b>{money(active.balance)}</b>
              </div>
              <div>
                Выручка <b>{money(active.revenue)}</b>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
