import type { Currency } from '../shared-kernel/money';

/**
 * The price to value a company at, expressed in the currency it *reports* its financials in, so that
 * price-based valuation multiples (P/E, P/B, P/S, EV/…) divide money by money of the same currency.
 *
 * Thndr prices EGX shares in EGP but some issuers report their financials in USD (e.g. Orascom Construction),
 * and ThndrX computes `price / eps` without reconciling the two — producing a nonsense multiple (an EGP price
 * over a USD EPS). We deviate from ThndrX here (ADR 0023) and convert the price first, using Thndr's own
 * `USD/EGP` market indicator (`usdEgpRate` = EGP per 1 USD).
 *
 * - same currency, or either unknown → the price unchanged (we only act on a mismatch we can see);
 * - a known mismatch we can convert (EGP↔USD with a positive rate) → the converted price;
 * - a known mismatch we cannot convert (missing/non-positive rate, or a pair other than EGP↔USD) → `null`,
 *   so the caller omits the price-based multiples rather than report a cross-currency nonsense.
 */
export function priceInReportingCurrency(
  price: number | null,
  tradingCurrency: Currency | null,
  reportingCurrency: Currency | null,
  usdEgpRate: number | null,
): number | null {
  if (price === null) return null;
  if (tradingCurrency === null || reportingCurrency === null || tradingCurrency === reportingCurrency)
    return price;
  if (usdEgpRate === null || !(usdEgpRate > 0)) return null;
  if (tradingCurrency === 'EGP' && reportingCurrency === 'USD') return price / usdEgpRate;
  if (tradingCurrency === 'USD' && reportingCurrency === 'EGP') return price * usdEgpRate;
  return null;
}
