import { describe, expect, it } from 'vitest';
import { conversionOutcome, needsUsdEgpRate, priceInReportingCurrency } from '../currency-conversion';

describe('priceInReportingCurrency', () => {
  const RATE = 58; // EGP per 1 USD (Thndr's USD/EGP indicator)

  it('leaves the price unchanged when the currencies are the same', () => {
    expect(priceInReportingCurrency(710, 'EGP', 'EGP', RATE)).toBe(710);
    expect(priceInReportingCurrency(10, 'USD', 'USD', null)).toBe(10);
  });

  it('leaves the price unchanged when either currency is unknown/absent (cannot judge a mismatch)', () => {
    expect(priceInReportingCurrency(710, null, 'USD', RATE)).toBe(710);
    expect(priceInReportingCurrency(710, 'EGP', null, RATE)).toBe(710);
    expect(priceInReportingCurrency(710, 'EGP', '', RATE)).toBe(710);
    expect(priceInReportingCurrency(710, null, null, RATE)).toBe(710);
  });

  it('converts an EGP price into USD by dividing by the rate', () => {
    // 580 EGP ÷ 58 = 10 USD
    expect(priceInReportingCurrency(580, 'EGP', 'USD', RATE)).toBe(10);
  });

  it('converts a USD price into EGP by multiplying by the rate', () => {
    expect(priceInReportingCurrency(10, 'USD', 'EGP', RATE)).toBe(580);
  });

  it('omits the price (null) on a known mismatch when the rate is missing or not positive', () => {
    expect(priceInReportingCurrency(580, 'EGP', 'USD', null)).toBeNull();
    expect(priceInReportingCurrency(580, 'EGP', 'USD', 0)).toBeNull();
    expect(priceInReportingCurrency(580, 'EGP', 'USD', -1)).toBeNull();
  });

  it('omits the price (null) for a pair other than EGP↔USD', () => {
    expect(priceInReportingCurrency(580, 'EGP', 'AED', RATE)).toBeNull();
    expect(priceInReportingCurrency(580, 'AED', 'USD', RATE)).toBeNull();
  });

  it('omits the price (null) for a reporting currency it does not recognise, never used as-is', () => {
    expect(priceInReportingCurrency(580, 'EGP', 'EUR', RATE)).toBeNull();
    expect(priceInReportingCurrency(580, 'EGP', 'usd', RATE)).toBeNull(); // unnormalised code is not trusted
  });

  it('returns null when there is no price', () => {
    expect(priceInReportingCurrency(null, 'EGP', 'USD', RATE)).toBeNull();
    expect(priceInReportingCurrency(null, 'EGP', 'EGP', RATE)).toBeNull();
  });
});

describe('conversionOutcome', () => {
  const RATE = 58;

  it('is "unchanged" for the same currency or an unknown/absent one', () => {
    expect(conversionOutcome('EGP', 'EGP', RATE)).toBe('unchanged');
    expect(conversionOutcome(null, 'USD', RATE)).toBe('unchanged');
    expect(conversionOutcome('EGP', null, RATE)).toBe('unchanged');
  });

  it('is "converted" for EGP↔USD with a positive rate', () => {
    expect(conversionOutcome('EGP', 'USD', RATE)).toBe('converted');
    expect(conversionOutcome('USD', 'EGP', RATE)).toBe('converted');
  });

  it('is "omitted" for EGP↔USD when the rate is unavailable', () => {
    expect(conversionOutcome('EGP', 'USD', null)).toBe('omitted');
    expect(conversionOutcome('EGP', 'USD', 0)).toBe('omitted');
  });

  it('is "omitted" for a pair or currency it cannot reconcile, regardless of the rate', () => {
    expect(conversionOutcome('EGP', 'AED', RATE)).toBe('omitted');
    expect(conversionOutcome('EGP', 'EUR', RATE)).toBe('omitted');
  });
});

describe('needsUsdEgpRate', () => {
  it('is true only for the EGP↔USD pair', () => {
    expect(needsUsdEgpRate('EGP', 'USD')).toBe(true);
    expect(needsUsdEgpRate('USD', 'EGP')).toBe(true);
  });

  it('is false for the same currency, an unknown one, or an unsupported pair', () => {
    expect(needsUsdEgpRate('EGP', 'EGP')).toBe(false);
    expect(needsUsdEgpRate(null, 'USD')).toBe(false);
    expect(needsUsdEgpRate('EGP', null)).toBe(false);
    expect(needsUsdEgpRate('EGP', 'AED')).toBe(false);
    expect(needsUsdEgpRate('EGP', 'EUR')).toBe(false);
  });
});
