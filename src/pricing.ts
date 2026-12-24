import { type Lot } from './ledger.ts'

// All rates in basis points. Commission rounds to the nearest kopeck on the order.
// Compare exact profit with the target AFTER commission rounding.
export function quote(
  lots: Lot[],
  product: string,
  qty: number,
  price: number,
  feeBps: number,
  fixed: number,
  targetBps: number,
) {
  if (
    ![qty, price, feeBps, fixed, targetBps].every(Number.isSafeInteger) ||
    qty <= 0 ||
    qty > 99999 ||
    price < 1 ||
    fixed < 0 ||
    targetBps < 0 ||
    feeBps < 0 ||
    feeBps + targetBps >= 10000
  )
    throw new Error('Проверьте поля. Сумма комиссии и целевой маржи должна быть меньше 100%.')
  let left = qty,
    cost = 0
  const parts = []
  for (const lot of lots) {
    if (!left) break
    if (lot.product !== product || !lot.left) continue
    const used = Math.min(lot.left, left)
    parts.push({ id: lot.id, date: lot.date, used, price: lot.price })
    left -= used
    cost += lot.price * used
  }
  if (left) throw new Error('На выбранную дату не хватает ' + left + ' шт.')
  const revenue = price * qty
  if (!Number.isSafeInteger(revenue) || !Number.isSafeInteger(cost + fixed))
    throw new Error('Превышен лимит суммы.')
  const commission = (gross: bigint) => (gross * BigInt(feeBps) + 5000n) / 10000n
  const fee = Number(commission(BigInt(revenue)))
  const profit = revenue - cost - fee - fixed
  const base = BigInt(cost + fixed)
  function minPrice(target: number, floor = 1) {
    // At most half a kopeck is lost or gained on the whole order. Start at
    // the theoretical lower bound, then check every possible rounding step.
    const divisor = BigInt(10000 - feeBps - target) * BigInt(qty)
    let candidate = (base * 10000n - 5000n + divisor - 1n) / divisor
    if (candidate < BigInt(floor)) candidate = BigInt(floor)
    for (; ; candidate++) {
      const gross = candidate * BigInt(qty)
      if ((gross - base - commission(gross)) * 10000n >= gross * BigInt(target)) {
        if (candidate > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Превышен лимит суммы.')
        return Number(candidate)
      }
    }
  }
  const threshold = minPrice(targetBps)
  const meetsTarget = BigInt(profit) * 10000n >= BigInt(revenue) * BigInt(targetBps)
  const recommended = meetsTarget ? threshold : minPrice(targetBps, price)
  return { parts, cost, revenue, fee, profit, breakEven: minPrice(0), threshold, recommended, meetsTarget }
}
