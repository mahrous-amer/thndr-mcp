import { type Currency, isCurrency } from '../shared-kernel/money';

/** How a company's valuation price is treated when its trading and reporting currencies are compared. */
export type ConversionOutcome = 'unchanged' | 'converted' | 'omitted';

type FxKind =
  | { kind: 'unchanged' }
  | { kind: 'convert'; direction: 'EGP->USD' | 'USD->EGP' }
  | { kind: 'unsupported' };

/**
 * Classify the trading→reporting currency relationship for one company.
 *
 * - `unchanged`: nothing to reconcile — the trading currency is unknown, the reporting currency is absent, or
 *   the two are the same (ThndrX's behaviour: use the price as-is).
 * - `convert`: the EGP↔USD pair, the only one Thndr's `USD/EGP` indicator lets us reconcile.
 * - `unsupported`: the currencies differ but cannot be reconciled — a reporting currency we don't model (e.g.
 *   `EUR`, or an unrecognised code) or a pair other than EGP↔USD (e.g. `AED`). The price-based multiples are
 *   omitted rather than dividing money of one currency by money of another.
 *
 * `reportingCurrency` is the raw `/financials` code (a string, normalised upstream), so a value we don't
 * recognise is treated as `unsupported` — never silently used as-is.
 */
function classify(tradingCurrency: Currency | null, reportingCurrency: string | null): FxKind {
  const reporting = reportingCurrency === null || reportingCurrency === '' ? null : reportingCurrency;
  if (tradingCurrency === null || reporting === null || reporting === tradingCurrency)
    return { kind: 'unchanged' };
  if (!isCurrency(reporting)) return { kind: 'unsupported' };
  if (tradingCurrency === 'EGP' && reporting === 'USD') return { kind: 'convert', direction: 'EGP->USD' };
  if (tradingCurrency === 'USD' && reporting === 'EGP') return { kind: 'convert', direction: 'USD->EGP' };
  return { kind: 'unsupported' };
}

/**
 * The price to value a company at, expressed in the currency it *reports* its financials in, so that
 * price-based valuation multiples (P/E, P/B, P/S, EV/…) divide money by money of the same currency.
 *
 * Thndr prices EGX shares in EGP but some issuers report their financials in USD (e.g. Orascom Construction),
 * and ThndrX computes `price / eps` without reconciling the two — producing a nonsense multiple (an EGP price
 * over a USD EPS). We deviate from ThndrX here (ADR 0023) and convert the price first, using Thndr's own
 * `USD/EGP` market indicator (`usdEgpRate` = EGP per 1 USD). A mismatch we cannot reconcile returns `null`, so
 * the caller omits the price-based multiples rather than report cross-currency nonsense.
 */
export function priceInReportingCurrency(
  price: number | null,
  tradingCurrency: Currency | null,
  reportingCurrency: string | null,
  usdEgpRate: number | null,
): number | null {
  if (price === null) return null;
  const fx = classify(tradingCurrency, reportingCurrency);
  if (fx.kind === 'unchanged') return price;
  if (fx.kind === 'unsupported') return null;
  if (usdEgpRate === null || !(usdEgpRate > 0)) return null;
  return fx.direction === 'EGP->USD' ? price / usdEgpRate : price * usdEgpRate;
}

/**
 * How the price-based multiples of a company are treated, given the rate actually on hand — so the caller's
 * notes and counts report what really happened (converted vs omitted), not merely whether a rate was fetched.
 */
export function conversionOutcome(
  tradingCurrency: Currency | null,
  reportingCurrency: string | null,
  usdEgpRate: number | null,
): ConversionOutcome {
  const fx = classify(tradingCurrency, reportingCurrency);
  if (fx.kind === 'unchanged') return 'unchanged';
  if (fx.kind === 'unsupported') return 'omitted';
  return usdEgpRate !== null && usdEgpRate > 0 ? 'converted' : 'omitted';
}

/**
 * Whether valuing this company needs the `USD/EGP` rate — true only for the EGP↔USD pair. A same-currency,
 * unknown, or unsupported-pair company does not, so an all-EGP sector fetches no rate.
 */
export function needsUsdEgpRate(tradingCurrency: Currency | null, reportingCurrency: string | null): boolean {
  return classify(tradingCurrency, reportingCurrency).kind === 'convert';
}
