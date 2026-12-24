import { useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Boxes,
  ChevronRight,
  Download,
  Database,
  Tag,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { money, pct, type Amount, type Range, rangeLabel } from './ledger'
import { Empty, Switch, SymbolBox, tone, type Open } from './ui'
import { Donut } from './Charts'
import { Analytics } from './Analytics'

import { downloadFile } from './journal'
import type { FinancialReport } from './database'

type Props = { report: FinancialReport; open: Open; period: Range }
function Kpi({
  label,
  icon: Icon,
  amount,
  caption,
  onClick,
  primary = false,
}: {
  label: string
  icon: LucideIcon
  amount: number
  caption: ReactNode
  onClick: () => void
  primary?: boolean
}) {
  const formatted = money(amount)
  return (
    <button className={'panel kpi' + (primary ? ' featured' : '')} onClick={onClick}>
      <span className="kpi-label">
        <Icon />
        {label}
        <ArrowUpRight />
      </span>
      <strong className={formatted.length > 10 ? 'wide-number' : formatted.length > 7 ? 'fractional' : ''}>
        {formatted}
      </strong>
      <span className="caption">{caption}</span>
    </button>
  )
}
export function Overview(props: Props) {
  const {
    report: { totals: t, inventory, sales },
    open,
  } = props
  const inspect = (field: Amount) => open({ kind: 'list', field, rows: sales })
  return (
    <>
      <div className="kpis">
        <Kpi
          primary
          icon={Database}
          label="Прибыль"
          amount={t.profit}
          caption={
            <>
              Маржинальность <b>{pct(t.profit, t.revenue)}</b>
            </>
          }
          onClick={() => inspect('profit')}
        />
        <Kpi
          icon={Tag}
          label="Выручка"
          amount={t.revenue}
          caption={
            sales.some((s) => s.reversalOf)
              ? 'С учётом возвратов · ' + t.qty + ' шт.'
              : 'Продано ' + t.qty + ' шт.'
          }
          onClick={() => inspect('revenue')}
        />
        <Kpi
          icon={Wallet}
          label="Расходы"
          amount={t.expenses}
          caption={
            t.revenue > 0
              ? pct(t.expenses, t.revenue) + ' от выручки'
              : sales.length
                ? 'С учётом возвратов'
                : 'Нет продаж'
          }
          onClick={() => inspect('expenses')}
        />
        <Kpi
          icon={Boxes}
          label="Остатки"
          amount={inventory.value}
          caption={inventory.qty + ' шт. на складе'}
          onClick={() => open({ kind: 'stock' })}
        />
      </div>
      <div className="charts">
        <Analytics {...props} />
        <Donut {...props} />
      </div>
      <Performance {...props} />
    </>
  )
}

function Performance({ report, open, period }: Props) {
  const [byMarket, groupBy] = useState(0)
  const data = byMarket ? report.byMarket : report.byProduct
  const headings = [
    byMarket ? 'Площадка' : 'Товар',
    data.some((d) => d.rows.some((s) => s.reversalOf)) ? 'Нетто, шт.' : 'Продано',
    'Выручка',
    'Себестоимость',
    'Расходы',
    'Прибыль',
    'Маржа',
  ]
  function download() {
    const lines = [
      headings,
      ...data.map((d) => [
        '"' + d.name.replaceAll('"', '""') + '"',
        d.qty,
        ...[d.revenue, d.cost, d.expenses, d.profit].map((n) => (n / 100).toFixed(2).replace('.', ',')),
        pct(d.profit, d.revenue),
      ]),
    ]
    const filename = 'EXPIM — ' + (byMarket ? 'Площадки' : 'Товары') + ' — ' + rangeLabel(period) + '.csv'
    downloadFile(
      filename,
      new Blob(['\uFEFF' + lines.map((l) => l.join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
    )
  }
  return (
    <section className="panel performance">
      <div className="section-title">
        <h2>Эффективность</h2>
        <Switch
          labels={['По товарам', 'По площадкам']}
          index={byMarket}
          change={groupBy}
          name="Группировка"
        />
        <button
          className="export"
          title="Скачать таблицу CSV"
          aria-label="Скачать таблицу CSV"
          onClick={download}
          disabled={!data.length}
        >
          <Download />
        </button>
      </div>
      {data.length ? (
        <div className="gridtable">
          <div className="result head">
            {headings.map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
          {data.map((d) => (
            <button
              key={d.name}
              className="result"
              onClick={() => open({ kind: 'list', group: d.name, rows: d.rows, field: 'profit' })}
            >
              <span className="name">
                <SymbolBox name={d.name} />
                {d.name}
              </span>
              <span data-label={headings[1]}>{d.qty} шт.</span>
              <span data-label={headings[2]}>{money(d.revenue)}</span>
              <span data-label={headings[3]}>{money(d.cost)}</span>
              <span data-label={headings[4]}>{money(d.expenses)}</span>
              <span className={tone(d.profit)} data-label={headings[5]}>
                {money(d.profit)}
              </span>
              <span className="margin" data-label={headings[6]}>
                <b>{pct(d.profit, d.revenue)}</b>
                <i>
                  <i
                    style={{
                      width:
                        (d.revenue > 0 ? Math.min(100, Math.max(0, (d.profit / d.revenue) * 100)) : 0) + '%',
                    }}
                  />
                </i>
              </span>
              <ChevronRight className="row-end" />
            </button>
          ))}
        </div>
      ) : (
        <Empty>Нет продаж для сравнения</Empty>
      )}
    </section>
  )
}
