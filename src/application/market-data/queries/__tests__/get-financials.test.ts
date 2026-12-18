import { describe, expect, it } from 'vitest';
import {
  aCandle,
  anInstrument,
  aQuote,
  FakeMarketDataRepository,
  setupMarketData,
  withInstruments,
} from '../../../../__tests__/support/fake-market-data';
import { FakeResearchRepository, someFinancials } from '../../../../__tests__/support/fake-research';
import { FeatureDisabledError, NotAuthenticatedError, UpstreamError } from '../../../errors';
import { type FinancialsView, GetFinancials } from '../get-financials';

const comi = () =>
  someFinancials({
    revenues: [
      ['TTM Q3 25', 90],
      ['TTM Q4 25', 100],
      ['TTM Q1 26', 110],
      ['TTM Q2 26', 120],
    ],
    net_income: [['TTM Q2 26', 60]],
    'roe_%': [['TTM Q2 26', 30]],
    eps: [['TTM Q2 26', 2]],
    nos: [['TTM Q2 26', 100]],
    gross_profit: [],
  });

function setup(research = new FakeResearchRepository()) {
  research.financials.COMI = comi();
  return setupMarketData(withInstruments('COMI'), undefined, research);
}

describe('GetFinancials', () => {
  it('declares its contract', async () => {
    const uc = new GetFinancials(setup());
    expect(uc).toMatchObject({ name: 'get_financials', kind: 'query', context: 'market-data' });
    for (const input of [
      {},
      { symbol: 'COMI', mode: 'weekly' },
      { symbol: 'COMI', periods: 0 },
      { symbol: 'COMI', periods: 41 },
      { symbol: 'COMI', metrics: [''] },
      { symbol: 'COMI', compareToSector: 'yes' },
    ]) {
      await expect(uc.run(input), JSON.stringify(input)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    }
  });

  it('defaults to TTM, the core metrics and 8 periods', async () => {
    const deps = setup();
    const out = await new GetFinancials(deps).run({ symbol: 'comi' });
    expect(deps.research.calls.getFinancials).toEqual([{ ticker: 'COMI', mode: 'ttm', dataPointCount: 8 }]);
    expect(out).toEqual({
      ticker: 'COMI',
      name: 'COMI Corp',
      currency: 'EGP',
      mode: 'ttm',
      basis: expect.stringContaining('Trailing twelve months'),
      latestPeriod: 'TTM Q2 26',
      units: expect.stringContaining('percent'),
      metrics: {
        revenues: {
          latest: { period: 'TTM Q2 26', value: 120 },
          series: [
            { period: 'TTM Q3 25', value: 90 },
            { period: 'TTM Q4 25', value: 100 },
            { period: 'TTM Q1 26', value: 110 },
            { period: 'TTM Q2 26', value: 120 },
          ],
        },
        net_income: {
          latest: { period: 'TTM Q2 26', value: 60 },
          series: [{ period: 'TTM Q2 26', value: 60 }],
        },
        gross_profit: { latest: null, series: [] },
        eps: { latest: { period: 'TTM Q2 26', value: 2 }, series: [{ period: 'TTM Q2 26', value: 2 }] },
        'roe_%': { latest: { period: 'TTM Q2 26', value: 30 }, series: [{ period: 'TTM Q2 26', value: 30 }] },
      },
      availableMetrics: ['revenues', 'net_income', 'roe_%', 'eps', 'nos', 'gross_profit'],
    });
    expect(out).not.toHaveProperty('sectorComparison');
  });

  it('applies the same defaults when executed directly', async () => {
    const deps = setup();
    const out = await new GetFinancials(deps).execute({ symbol: 'COMI' });
    expect(deps.research.calls.getFinancials).toEqual([{ ticker: 'COMI', mode: 'ttm', dataPointCount: 8 }]);
    expect(out.mode).toBe('ttm');
  });

  it('returns the requested metrics for the last N periods and lists those Thndr lacks', async () => {
    const deps = setup();
    const out = await new GetFinancials(deps).run({
      symbol: 'COMI',
      mode: 'qoq',
      periods: 2,
      metrics: ['revenues', 'total_debt'],
    });
    expect(deps.research.calls.getFinancials[0]).toEqual({ ticker: 'COMI', mode: 'qoq', dataPointCount: 2 });
    expect(out.basis).toContain('Single quarters');
    expect(out.metrics).toEqual({
      revenues: {
        latest: { period: 'TTM Q2 26', value: 120 },
        series: [
          { period: 'TTM Q1 26', value: 110 },
          { period: 'TTM Q2 26', value: 120 },
        ],
      },
    });
    expect(out.unavailable).toEqual(['total_debt']);
  });

  it('returns every metric for "all"', async () => {
    const out = await new GetFinancials(setup()).run({ symbol: 'COMI', metrics: ['ALL'], mode: 'yoy' });
    expect(Object.keys(out.metrics)).toEqual(out.availableMetrics);
    expect(out.unavailable).toBeUndefined();
  });

  it('propagates NOT_FOUND when Thndr has no financials', async () => {
    const deps = setupMarketData(withInstruments('ETF1'));
    await expect(new GetFinancials(deps).run({ symbol: 'ETF1' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  describe('compareToSector', () => {
    const NOW = new Date('2026-10-06T10:00:00Z');
    const bar = (time: string, close: number) =>
      aCandle({ time: new Date(time), close, high: close, low: close });

    function sector() {
      const research = new FakeResearchRepository();
      research.financials = {
        COMI: comi(),
        ADIB: someFinancials({ 'roe_%': [['TTM Q2 26', 20]], eps: [['TTM Q2 26', 1]] }),
        HDBK: someFinancials({ 'roe_%': [['TTM Q2 26', 10]], eps: [['TTM Q2 26', 0.5]] }),
      };
      const repository = new FakeMarketDataRepository({
        instruments: [anInstrument({ ticker: 'COMI' })],
        quotes: {
          egypt: [
            aQuote({ ticker: 'COMI', last: 10, listedShares: 100 }),
            aQuote({ ticker: 'ADIB', last: 10, listedShares: 100 }),
            aQuote({ ticker: 'HDBK', last: 10, listedShares: 100 }),
            aQuote({ ticker: 'NOFN', last: 10, listedShares: 100 }),
            aQuote({ ticker: 'DEAD', listedShares: 0 }),
            aQuote({ ticker: 'NOSH', listedShares: null }),
            aQuote({ ticker: 'HRHO', sector: 'Financial Services' }),
          ],
        },
      });
      // TTM Q2 26 ends 2026-06-30 23:59:59.999 UTC: the 30 June bar is the last one on or before it.
      repository.candles = [
        bar('2026-07-01T00:00:00Z', 40),
        bar('2026-06-29T00:00:00Z', 12),
        bar('2026-06-30T00:00:00Z', 15),
        bar('2025-12-31T00:00:00Z', 9),
      ];
      return setupMarketData(repository, NOW, research);
    }

    it('ranks the company among sector companies with listed shares, as ThndrX does', async () => {
      const deps = sector();
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(deps.research.calls.getFinancialsBatch).toEqual([
        { tickers: ['COMI', 'ADIB', 'HDBK', 'NOFN'], mode: 'ttm' },
      ]);
      const comparison = out.sectorComparison!;
      expect(comparison).toMatchObject({ sector: 'Banks', companies: 4, companiesWithData: 3 });
      expect(comparison.method).toContain('ThndrX');
      expect(comparison.metrics.find((m) => m.key === 'roe')).toEqual({
        key: 'roe',
        category: 'profitability',
        unit: '%',
        lowerIsBetter: false,
        source: 'roe_%',
        value: 30,
        sectorCount: 3,
        median: 20,
        min: 10,
        max: 30,
        percentile: 100,
      });
      expect(out.notes).toEqual([expect.stringContaining('does not show this comparison for banks')]);
    });

    it('prices the company’s own multiples at the close on or before the end of its latest period, peers at today’s price', async () => {
      const deps = sector();
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      const call = deps.repository.calls.getCandles[0]!;
      expect(call).toMatchObject({
        resolution: '1d',
        to: NOW,
        from: new Date(NOW.getTime() - 3 * 365 * 86_400_000),
      });
      const comparison = out.sectorComparison!;
      expect(comparison.valuationPrice).toEqual({
        period: 'TTM Q2 26',
        periodEnd: '2026-06-30',
        basis: 'periodEndClose',
        price: 15,
        priceDate: '2026-06-30',
      });
      // Company P/E = 15 / 2 = 7.5; the sector sample holds every company at today's price 10: COMI 5, ADIB 10, HDBK 20.
      expect(comparison.metrics.find((m) => m.key === 'pe')).toMatchObject({
        source: 'price / eps (left out when negative)',
        value: 7.5,
        sectorCount: 3,
        median: 10,
        min: 5,
        max: 20,
        percentile: 75,
        companyPrice: 'periodEndClose',
      });
      expect(comparison.metrics.find((m) => m.key === 'roe')).not.toHaveProperty('companyPrice');
      expect(comparison.ratings).toEqual([{ category: 'valuation', percentile: 75, band: 'lightGreen' }]);
    });

    it('loads 8 years of candles for fiscal years and prices at 31 December', async () => {
      const deps = sector();
      deps.research.financials.COMI = someFinancials({ eps: [['2025', 2]] }, 'yoy');
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', mode: 'yoy', compareToSector: true });
      expect(deps.repository.calls.getCandles[0]?.from).toEqual(
        new Date(NOW.getTime() - 8 * 365 * 86_400_000),
      );
      expect(out.sectorComparison?.valuationPrice).toMatchObject({
        period: '2025',
        periodEnd: '2025-12-31',
        price: 9,
        priceDate: '2025-12-31',
      });
    });

    it('uses today’s price and says so when the candles do not reach back to the period end', async () => {
      const deps = sector();
      deps.repository.candles = [bar('2026-07-01T00:00:00Z', 40)];
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(out.sectorComparison?.valuationPrice).toMatchObject({
        basis: 'currentPrice',
        price: 10,
        priceDate: null,
        reason: 'beforeHistory',
      });
      expect(out.sectorComparison?.metrics.find((m) => m.key === 'pe')).toMatchObject({
        value: 5,
        companyPrice: 'currentPrice',
      });
      expect(out.notes).toEqual([
        expect.stringContaining('banks'),
        expect.stringContaining('ThndrX leaves them empty'),
      ]);
    });

    it('uses today’s price, as ThndrX does, when Thndr returns no candles', async () => {
      const deps = sector();
      deps.repository.candles = [];
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(out.sectorComparison?.valuationPrice).toMatchObject({
        basis: 'currentPrice',
        reason: 'noCandles',
      });
      expect(out.notes?.[1]).toContain('no daily candles');
    });

    it('compares within the instrument’s own market, e.g. Egypt for a simulator user', async () => {
      const deps = sector();
      const out = await new GetFinancials(deps).run({
        symbol: deps.repository.instruments[0]?.id.value,
        market: 'simulator',
        compareToSector: true,
      });
      expect(out.sectorComparison?.sector).toBe('Banks');
      expect(deps.repository.calls.getMarketQuotes).toEqual(['egypt']);
    });

    it('uses today’s price when the candle request fails, and propagates other errors', async () => {
      const deps = sector();
      deps.repository.failures.getCandles = new UpstreamError('Thndr API error 500', 500);
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(out.sectorComparison?.valuationPrice).toMatchObject({ basis: 'currentPrice', price: 10 });
      expect(out.notes?.[1]).toContain('could not be loaded');

      deps.repository.failures.getCandles = new FeatureDisabledError('Feature disabled for user');
      const disabled = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(disabled.sectorComparison?.valuationPrice).toMatchObject({ basis: 'currentPrice' });

      deps.repository.failures.getCandles = new NotAuthenticatedError();
      await expect(
        new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true }),
      ).rejects.toMatchObject({ code: 'NOT_AUTHENTICATED' });
    });

    it('returns no comparison, with a note, when the sector batch fails upstream', async () => {
      const deps = sector();
      deps.research.failures.getFinancialsBatch = new UpstreamError(
        'Thndr API error 429 on GET /financials',
        429,
      );
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(out.sectorComparison).toBeNull();
      expect(out.notes).toEqual([expect.stringContaining('429')]);
      expect(out.metrics.revenues?.latest).toEqual({ period: 'TTM Q2 26', value: 120 });

      deps.research.failures.getFinancialsBatch = new FeatureDisabledError('Feature disabled for user');
      expect(
        (await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true })).sectorComparison,
      ).toBeNull();

      deps.research.failures.getFinancialsBatch = new NotAuthenticatedError();
      await expect(
        new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true }),
      ).rejects.toMatchObject({ code: 'NOT_AUTHENTICATED' });
    });

    it('falls back to the single-company statements when the batch lacks the company', async () => {
      const deps = sector();
      const original = deps.research.getFinancialsBatch.bind(deps.research);
      deps.research.getFinancialsBatch = async (tickers, mode) => {
        const batch = await original(tickers, mode);
        batch.delete('COMI');
        return batch;
      };
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(out.sectorComparison?.metrics.find((m) => m.key === 'roe')).toMatchObject({
        value: 30,
        sectorCount: 2,
      });
    });

    it('adds no bank note for other sectors', async () => {
      const research = new FakeResearchRepository();
      research.financials.HRHO = someFinancials({ 'roe_%': [['TTM Q2 26', 12]] });
      const repository = new FakeMarketDataRepository({
        instruments: [anInstrument({ ticker: 'HRHO', sector: 'Financial Services' })],
        quotes: { egypt: [aQuote({ ticker: 'HRHO', sector: 'Financial Services' })] },
      });
      repository.candles = [aCandle({ time: new Date('2026-01-01T00:00:00Z') })];
      const out = await new GetFinancials(setupMarketData(repository, NOW, research)).run({
        symbol: 'HRHO',
        compareToSector: true,
      });
      expect(out.sectorComparison).toMatchObject({ sector: 'Financial Services', companies: 1, ratings: [] });
      expect(out.sectorComparison?.metrics.find((m) => m.key === 'roe')).toMatchObject({ percentile: null });
      expect(out.notes).toBeUndefined();
    });

    it('says so when the instrument has no sector in the market snapshot', async () => {
      const deps = setup();
      deps.repository.quotes = { egypt: [aQuote({ ticker: 'COMI', sector: null })] };
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(out.sectorComparison).toBeNull();
      expect(out.notes).toEqual([expect.stringContaining('no sector')]);
      expect(deps.research.calls.getFinancialsBatch).toHaveLength(0);
    });

    it('says so when the instrument is missing from the market snapshot', async () => {
      const out = await new GetFinancials(setup()).run({ symbol: 'COMI', compareToSector: true });
      expect(out.sectorComparison).toBeNull();
    });
  });

  describe('currency conversion (deviation from ThndrX)', () => {
    const NOW = new Date('2026-10-06T10:00:00Z');
    // TTM Q2 26 ends 2026-06-30: a close on that day prices the company at its period end.
    const periodEndBar = (close: number) =>
      aCandle({ time: new Date('2026-06-30T00:00:00Z'), close, high: close, low: close });
    const pe = (out: FinancialsView) => out.sectorComparison?.metrics.find((m) => m.key === 'pe');
    const fcfy = (out: FinancialsView) =>
      out.sectorComparison?.metrics.find((m) => m.key === 'freeCashFlowYield');

    // ORAS reports in USD but trades in EGP; SWDY (a sector peer) reports in EGP. Both trade at EGP prices.
    function fxSector(rate: number | null = 58) {
      const research = new FakeResearchRepository();
      research.financials = {
        ORAS: someFinancials(
          {
            eps: [['TTM Q2 26', 2]],
            'roe_%': [['TTM Q2 26', 22]],
            fcff: [['TTM Q2 26', 100]],
            total_debt: [['TTM Q2 26', 500]],
            total_cash_and_cash_equivalents: [['TTM Q2 26', 100]],
          },
          'ttm',
          'USD',
        ),
        SWDY: someFinancials({ eps: [['TTM Q2 26', 5]], 'roe_%': [['TTM Q2 26', 15]] }, 'ttm', 'EGP'),
      };
      const repository = new FakeMarketDataRepository({
        instruments: [
          anInstrument({ ticker: 'ORAS', sector: 'Construction' }),
          anInstrument({ ticker: 'SWDY', sector: 'Construction' }),
        ],
        quotes: {
          egypt: [
            aQuote({ ticker: 'ORAS', last: 580, listedShares: 100, sector: 'Construction', currency: 'EGP' }),
            aQuote({ ticker: 'SWDY', last: 50, listedShares: 100, sector: 'Construction', currency: 'EGP' }),
          ],
        },
      });
      repository.candles = [periodEndBar(580)];
      if (rate !== null)
        repository.indicators = {
          egypt: [
            aQuote({ ticker: 'USD-EGP', last: rate, sector: null, listedShares: null, currency: null }),
          ],
        };
      return setupMarketData(repository, NOW, research);
    }

    it('converts a USD reporter’s valuation price to USD, so P/E is meaningful (580 EGP ÷ 58 ÷ 2 = 5, not 290)', async () => {
      const deps = fxSector(58);
      const out = await new GetFinancials(deps).run({ symbol: 'ORAS', compareToSector: true });
      expect(pe(out)).toMatchObject({ value: 5 });
      // FCF yield is also price-based: EV = marketCap (100 × 10 USD) + debt 500 − cash 100 = 1400; 100/1400 × 100.
      expect(fcfy(out)?.value).toBeCloseTo(7.1429, 3);
      expect(deps.repository.calls.getMarketIndicators).toEqual(['egypt']);
      expect(out.notes).toEqual(expect.arrayContaining([expect.stringContaining('ORAS')]));
      expect(out.notes?.join(' ')).toContain('USD/EGP');
      expect(out.notes?.join(' ')).toContain('58');
    });

    it('omits the USD reporter’s price-based multiples when the USD/EGP rate is unavailable', async () => {
      const deps = fxSector(null); // no USD/EGP indicator
      const out = await new GetFinancials(deps).run({ symbol: 'ORAS', compareToSector: true });
      expect(pe(out)?.value).toBeNull();
      // Every price-based multiple is omitted, FCF yield included (not computed on net-debt-only EV).
      expect(fcfy(out)?.value).toBeNull();
      expect(deps.repository.calls.getMarketIndicators).toEqual(['egypt']);
      expect(out.notes?.join(' ')).toContain('ORAS');
      expect(out.notes?.join(' ')).toContain('omitted');
      // Non-price metrics are unaffected by the currency mismatch.
      expect(out.sectorComparison?.metrics.find((m) => m.key === 'roe')).toMatchObject({ value: 22 });
    });

    it('does not fetch the USD/EGP rate for an all-EGP sector (no behaviour change)', async () => {
      const research = new FakeResearchRepository();
      research.financials = {
        COMI: someFinancials({ eps: [['TTM Q2 26', 2]] }, 'ttm', 'EGP'),
        ADIB: someFinancials({ eps: [['TTM Q2 26', 1]] }, 'ttm', 'EGP'),
      };
      const repository = new FakeMarketDataRepository({
        instruments: [anInstrument({ ticker: 'COMI' })],
        quotes: {
          egypt: [
            aQuote({ ticker: 'COMI', last: 10, listedShares: 100 }),
            aQuote({ ticker: 'ADIB', last: 10, listedShares: 100 }),
          ],
        },
      });
      repository.candles = [periodEndBar(15)];
      const deps = setupMarketData(repository, NOW, research);
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(deps.repository.calls.getMarketIndicators).toHaveLength(0);
      expect(pe(out)).toMatchObject({ value: 7.5 }); // 15 / 2, no conversion
    });

    it('notes sector peers reporting in another currency, leaving an EGP subject unchanged', async () => {
      const deps = fxSector(58);
      // SWDY reports in EGP, so the subject is not converted; ORAS (a peer) is.
      const out = await new GetFinancials(deps).run({ symbol: 'SWDY', compareToSector: true });
      expect(out.notes?.join(' ')).toContain('1 sector peer');
      expect(out.notes?.join(' ')).toContain('converted at USD/EGP 58');
      expect(out.notes?.join(' ')).not.toContain('SWDY reports in');
    });

    it('omits the multiples when the USD/EGP rate request fails upstream', async () => {
      const deps = fxSector(58);
      deps.repository.failures.getMarketIndicators = new UpstreamError('Thndr API error 500', 500);
      const out = await new GetFinancials(deps).run({ symbol: 'ORAS', compareToSector: true });
      expect(pe(out)?.value).toBeNull();
      expect(out.notes?.join(' ')).toContain('omitted');
    });

    it('propagates a non-upstream error from the rate request', async () => {
      const deps = fxSector(58);
      deps.repository.failures.getMarketIndicators = new NotAuthenticatedError();
      await expect(
        new GetFinancials(deps).run({ symbol: 'ORAS', compareToSector: true }),
      ).rejects.toMatchObject({ code: 'NOT_AUTHENTICATED' });
    });

    it('does not convert (or fetch a rate for) a company whose reporting currency is unknown', async () => {
      const research = new FakeResearchRepository();
      research.financials = {
        COMI: someFinancials({ eps: [['TTM Q2 26', 2]] }, 'ttm', null), // currency unknown
        ADIB: someFinancials({ eps: [['TTM Q2 26', 1]] }, 'ttm', 'EGP'),
      };
      const repository = new FakeMarketDataRepository({
        instruments: [anInstrument({ ticker: 'COMI' })],
        quotes: {
          egypt: [
            aQuote({ ticker: 'COMI', last: 10, listedShares: 100 }),
            aQuote({ ticker: 'ADIB', last: 10, listedShares: 100 }),
          ],
        },
      });
      repository.candles = [periodEndBar(15)];
      const deps = setupMarketData(repository, NOW, research);
      const out = await new GetFinancials(deps).run({ symbol: 'COMI', compareToSector: true });
      expect(deps.repository.calls.getMarketIndicators).toHaveLength(0);
      expect(pe(out)).toMatchObject({ value: 7.5 }); // 15 / 2, no conversion
      expect(out.notes?.join(' ') ?? '').not.toContain('USD/EGP');
    });

    // An EGP subject (SWDY) with two USD-reporting peers, to exercise the plural peer note both ways.
    function usdPeerSector(rate: number | null) {
      const research = new FakeResearchRepository();
      research.financials = {
        SWDY: someFinancials({ eps: [['TTM Q2 26', 5]] }, 'ttm', 'EGP'),
        ORAS: someFinancials({ eps: [['TTM Q2 26', 2]] }, 'ttm', 'USD'),
        OCDI: someFinancials({ eps: [['TTM Q2 26', 3]] }, 'ttm', 'USD'),
      };
      const repository = new FakeMarketDataRepository({
        instruments: [anInstrument({ ticker: 'SWDY', sector: 'Construction' })],
        quotes: {
          egypt: [
            aQuote({ ticker: 'SWDY', last: 50, listedShares: 100, sector: 'Construction' }),
            aQuote({ ticker: 'ORAS', last: 580, listedShares: 100, sector: 'Construction' }),
            aQuote({ ticker: 'OCDI', last: 90, listedShares: 100, sector: 'Construction' }),
          ],
        },
      });
      repository.candles = [periodEndBar(50)];
      if (rate !== null)
        repository.indicators = {
          egypt: [
            aQuote({ ticker: 'USD-EGP', last: rate, sector: null, listedShares: null, currency: null }),
          ],
        };
      return setupMarketData(repository, NOW, research);
    }

    it('notes multiple peers omitted when they report in another currency and the rate is unavailable', async () => {
      const out = await new GetFinancials(usdPeerSector(null)).run({ symbol: 'SWDY', compareToSector: true });
      expect(out.notes?.join(' ')).toContain('2 sector peers');
      expect(out.notes?.join(' ')).toContain('were omitted');
    });

    it('notes multiple peers converted when they report in another currency and a rate is available', async () => {
      const out = await new GetFinancials(usdPeerSector(58)).run({ symbol: 'SWDY', compareToSector: true });
      expect(out.notes?.join(' ')).toContain('2 sector peers');
      expect(out.notes?.join(' ')).toContain('were converted at USD/EGP 58');
    });

    it('notes a single peer omitted (singular) when the rate is unavailable', async () => {
      // fxSector(null): EGP subject SWDY with one USD peer (ORAS) and no USD/EGP indicator.
      const out = await new GetFinancials(fxSector(null)).run({ symbol: 'SWDY', compareToSector: true });
      expect(out.notes?.join(' ')).toContain('1 sector peer ');
      expect(out.notes?.join(' ')).toContain('was omitted');
    });

    it('values each peer in its OWN trading currency, not the subject’s', async () => {
      // OCDI both trades and reports in USD, so it needs no conversion: P/E = 30 / 2 = 15. The old code converted
      // every peer with the subject's (EGP) currency, dividing OCDI's USD price by the rate (P/E ≈ 0.26).
      const research = new FakeResearchRepository();
      research.financials = {
        SWDY: someFinancials({ eps: [['TTM Q2 26', 5]] }, 'ttm', 'EGP'),
        OCDI: someFinancials({ eps: [['TTM Q2 26', 2]] }, 'ttm', 'USD'),
      };
      const repository = new FakeMarketDataRepository({
        instruments: [anInstrument({ ticker: 'SWDY', sector: 'Construction' })],
        quotes: {
          egypt: [
            aQuote({ ticker: 'SWDY', last: 50, listedShares: 100, sector: 'Construction', currency: 'EGP' }),
            aQuote({ ticker: 'OCDI', last: 30, listedShares: 100, sector: 'Construction', currency: 'USD' }),
          ],
        },
      });
      repository.candles = [periodEndBar(50)];
      repository.indicators = {
        egypt: [aQuote({ ticker: 'USD-EGP', last: 58, sector: null, listedShares: null, currency: null })],
      };
      const deps = setupMarketData(repository, NOW, research);
      const out = await new GetFinancials(deps).run({ symbol: 'SWDY', compareToSector: true });
      // Sector P/E over {SWDY 10, OCDI 15}: max is OCDI's correct 15, not 10 (which it would be if OCDI collapsed).
      expect(pe(out)?.max).toBe(15);
      // No company forms the EGP↔USD pair, so the rate is never fetched — even though an indicator is present.
      expect(deps.repository.calls.getMarketIndicators).toHaveLength(0);
      expect(out.notes?.join(' ') ?? '').not.toContain('converted');
    });

    it('omits an AED reporter and says the pair cannot be reconciled (not “converted”)', async () => {
      // EFIH reports in AED but trades in EGP — a pair the USD/EGP indicator cannot reconcile.
      const research = new FakeResearchRepository();
      research.financials = {
        EFIH: someFinancials({ eps: [['TTM Q2 26', 2]], 'roe_%': [['TTM Q2 26', 20]] }, 'ttm', 'AED'),
        SWDY: someFinancials({ eps: [['TTM Q2 26', 5]] }, 'ttm', 'EGP'),
      };
      const repository = new FakeMarketDataRepository({
        instruments: [
          anInstrument({ ticker: 'EFIH', sector: 'Construction' }),
          anInstrument({ ticker: 'SWDY', sector: 'Construction' }),
        ],
        quotes: {
          egypt: [
            aQuote({ ticker: 'EFIH', last: 580, listedShares: 100, sector: 'Construction', currency: 'EGP' }),
            aQuote({ ticker: 'SWDY', last: 50, listedShares: 100, sector: 'Construction', currency: 'EGP' }),
          ],
        },
      });
      repository.candles = [periodEndBar(580)];
      repository.indicators = {
        egypt: [aQuote({ ticker: 'USD-EGP', last: 58, sector: null, listedShares: null, currency: null })],
      };
      const deps = setupMarketData(repository, NOW, research);
      const out = await new GetFinancials(deps).run({ symbol: 'EFIH', compareToSector: true });
      expect(pe(out)?.value).toBeNull();
      expect(out.notes?.join(' ')).toContain('EFIH');
      expect(out.notes?.join(' ')).toContain('cannot be reconciled');
      expect(out.notes?.join(' ') ?? '').not.toContain('converted to AED');
      // AED is not the EGP↔USD pair, so no rate is fetched even though an indicator exists.
      expect(deps.repository.calls.getMarketIndicators).toHaveLength(0);
      // Non-price metrics are unaffected.
      expect(out.sectorComparison?.metrics.find((m) => m.key === 'roe')).toMatchObject({ value: 20 });
    });

    it('omits (never silently uses) a reporting currency it does not model, e.g. EUR', async () => {
      const research = new FakeResearchRepository();
      research.financials = {
        EFIH: someFinancials({ eps: [['TTM Q2 26', 2]] }, 'ttm', 'EUR'),
        SWDY: someFinancials({ eps: [['TTM Q2 26', 5]] }, 'ttm', 'EGP'),
      };
      const repository = new FakeMarketDataRepository({
        instruments: [anInstrument({ ticker: 'EFIH', sector: 'Construction' })],
        quotes: {
          egypt: [
            aQuote({ ticker: 'EFIH', last: 580, listedShares: 100, sector: 'Construction', currency: 'EGP' }),
            aQuote({ ticker: 'SWDY', last: 50, listedShares: 100, sector: 'Construction', currency: 'EGP' }),
          ],
        },
      });
      repository.candles = [periodEndBar(580)];
      const deps = setupMarketData(repository, NOW, research);
      const out = await new GetFinancials(deps).run({ symbol: 'EFIH', compareToSector: true });
      expect(pe(out)?.value).toBeNull();
      expect(out.notes?.join(' ')).toContain('cannot be reconciled');
      expect(deps.repository.calls.getMarketIndicators).toHaveLength(0);
    });
  });
});
