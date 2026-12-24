-- Параметры :start, :end включительно. :market = NULL для всех площадок.
-- Без параметров отчёт охватывает всю базу. Суммы в копейках, маржа в процентах.
-- Сначала сворачиваем обе связи 1:N до одной строки на продажу.
-- Иначе две партии и три расхода одной продажи дадут шесть строк.
WITH costs AS (
    SELECT a.sale_id, SUM(a.qty * r.unit_cost) AS cost
    FROM allocations a JOIN receipts r ON r.id = a.receipt_id
    GROUP BY a.sale_id
), charges AS (
    SELECT sale_id,
           SUM(CASE WHEN category = 'fee'      THEN amount ELSE 0 END) AS fee,
           SUM(CASE WHEN category = 'shipping' THEN amount ELSE 0 END) AS shipping,
           SUM(CASE WHEN category = 'ads'      THEN amount ELSE 0 END) AS ads
    FROM expenses GROUP BY sale_id
), lines AS (
    SELECT s.id, s.market, p.name AS product,
           CASE WHEN s.reversal_of IS NULL THEN s.qty ELSE -s.qty END AS qty,
           (CASE WHEN s.reversal_of IS NULL THEN 1 ELSE -1 END) * s.qty * s.unit_price AS revenue,
           CASE WHEN s.reversal_of IS NULL THEN c.cost ELSE -c.cost END AS cost, COALESCE(e.fee,0) AS fee, COALESCE(e.shipping,0) AS shipping,
           COALESCE(e.ads,0) AS ads
    FROM sales s
    JOIN listings l ON (l.market, l.external_sku) = (s.market, s.external_sku)
    JOIN products p ON p.id = l.product_id
    JOIN costs c ON c.sale_id = s.id
    LEFT JOIN charges e ON e.sale_id = s.id
    WHERE s.sold_on BETWEEN COALESCE(:start,'0001-01-01') AND COALESCE(:end,'9999-12-31')
      AND (:market IS NULL OR s.market = :market)
), dimensions(kind) AS (VALUES ('total'),('product'),('market')),
summary AS (
    SELECT kind, CASE kind WHEN 'product' THEN product WHEN 'market' THEN market ELSE 'Все' END AS label,
           SUM(qty) AS qty, SUM(revenue) AS revenue, SUM(cost) AS cost,
           SUM(fee) AS fee, SUM(shipping) AS shipping, SUM(ads) AS ads,
           SUM(fee + shipping + ads) AS expenses,
           SUM(revenue - cost - fee - shipping - ads) AS profit
    FROM lines CROSS JOIN dimensions
    GROUP BY kind, label
)
SELECT *, CASE WHEN revenue > 0 THEN ROUND(100.0 * profit / revenue, 2) END AS margin_pct
FROM summary ORDER BY kind, label;
