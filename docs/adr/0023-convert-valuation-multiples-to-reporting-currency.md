# 0023. Convert valuation multiples to the reporting currency

- Status: Accepted
- Date: 2026-12-14

## Context

thndr-mcp mirrors ThndrX so its numbers reconcile with the app (ADR 0004); the sector comparison in
`get_financials` computes valuation multiples "as ThndrX computes it", including `P/E = price / eps`,
`P/B = market cap / equity`, `P/S`, `PEG` and the `EV/…` family.

ThndrX prices every EGX share in EGP, but a company may **report its financials in another currency**. Orascom
Construction (`ORAS`), for instance, reports in USD. ThndrX divides the EGP price straight by the USD figures,
which produces a meaningless multiple: `ORAS`'s TTM-Q2-26 period-end price of 720 EGP over its USD earnings shows
a trailing P/E of about **350** — the true figure scaled up by the ~54 USD/EGP rate. Converting the price first
(720 EGP ÷ 54.14 ≈ 13.3 USD) over the same USD EPS gives its real trailing P/E of **~6.4**, which is what the
tool now reports (78th percentile of a sector whose median is ~29; live `get_financials ORAS --compare-to-sector`
on 2026-12-18). A single such company also pollutes its sector's median/min/max for every price-based metric,
because the nonsense value is a finite number that survives the "drop zero and missing" filter.

Faithfully mirroring a number we can see is wrong is itself a poor outcome for a tool meant to inform. Thndr
already publishes a `USD/EGP` rate through its `market-indicators` endpoint (EGP per 1 USD), so the information
needed to reconcile the currencies is in reach without any external data source.

## Decision

We will **value each company in the currency it reports in** before computing its price-based multiples — a
deliberate deviation from ThndrX, which does not convert.

- When a company's reporting currency (the `/financials` `currency`) differs from its trading currency (the
  marketwatch `currency`), convert its valuation price into the reporting currency using Thndr's own `USD/EGP`
  market indicator (`priceInReportingCurrency`, `domain/market-data/currency-conversion.ts`). The conversion is
  per company, so a USD reporter among EGP peers is reconciled on its own and no longer skews the sector sample.
- The rate is fetched (via `getMarketIndicators`) **only when some company in the comparison forms the EGP↔USD
  pair** (trades in EGP and reports in USD, or the reverse), so an all-EGP sector — and a company reporting in a
  currency we cannot reconcile — keeps today's behaviour and makes no extra call.
- Each company is reconciled against **its own** trading currency (the marketwatch `currency` of that quote),
  so a peer that both trades and reports in USD is left unconverted — never divided by the subject's rate.
- When the currencies are the same, or the trading or reporting currency is absent, the price is used unchanged
  (ThndrX's behaviour).
- When the currencies are known to differ but cannot be reconciled — the `USD/EGP` rate is missing, the pair is
  not EGP↔USD (e.g. `AED`), or the reporting code is one we do not model (e.g. `EUR`, or an unrecognised value) —
  the price-based multiples are **omitted** rather than reported as cross-currency nonsense. Reporting-currency
  codes are upper-cased in the translator first, so a lower-case `usd` is still recognised as USD.
- Every such conversion or omission is called out in the response `notes`, naming the company, the currencies
  and the rate, so the deviation from ThndrX is explicit and the multiple is reproducible.

This is confined to the `get_financials` sector comparison, the only place thndr-mcp *computes* multiples. The
`get_price_snapshot` P/E is Thndr's own `pe_ratio` passed through, and that path never loads a company's
reporting currency, so the mismatch is not detectable there; leaving it untouched is a known limitation.

## Consequences

- Price-based multiples (P/E, P/B, P/S, PEG, EV/EBITDA, EV/EBIT, EV/revenues, FCF yield) and the sector
  statistics derived from them become meaningful for companies that report in a currency other than they trade
  in; the headline `ORAS` P/E drops from ~350 to ~6.4 (it reports in USD; live figures above).
- thndr-mcp's multiples for such a company **no longer match ThndrX's**. This is the third documented deviation
  from ThndrX in the valuation path (after the period-end-price fallbacks), and like those it is surfaced in a
  note so a reader can tell why.
- A sector comparison that includes a cross-currency company makes one extra request (the market indicators).
  All-EGP sectors — the overwhelming majority — are unchanged and make no extra call.
- The conversion depends on Thndr's `USD/EGP` indicator being quoted as EGP per 1 USD (its documented
  convention). We request it with `include_usd_rate=true` (as ThndrX does) so the row is present; if it ever
  inverts or disappears, conversions degrade to the "omitted, with a note" path rather than producing a wrong
  number.
- The rate used is the indicator's **current** value, while the valuation price may be a period-end close. Around
  a sharp move in the rate (the March 2024 EGP devaluation, say) the converted multiple is distorted by the gap
  between the two dates; the output note states that the rate is today's so a reader can judge it.
