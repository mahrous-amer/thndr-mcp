import { describe, expect, it } from 'vitest';
import { priceInReportingCurrency } from '../currency-conversion';

describe('priceInReportingCurrency', () => {
  const RATE = 58; // EGP per 1 USD (Thndr's USD/EGP indicator)

  it('leaves the price unchanged when the currencies are the same', () => {
    expect(priceInReportingCurrency(710, 'EGP', 'EGP', RATE)).toBe(710);
    expect(priceInReportingCurrency(10, 'USD', 'USD', null)).toBe(10);
  });

  it('leaves the price unchanged when either currency is unknown (cannot judge a mismatch)', () => {
    expect(priceInReportingCurrency(710, null, 'USD', RATE)).toBe(710);
    expect(priceInReportingCurrency(710, 'EGP', null, RATE)).toBe(710);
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

  it('omits the price (null) for an unsupported currency pair', () => {
    expect(priceInReportingCurrency(580, 'EGP', 'AED', RATE)).toBeNull();
    expect(priceInReportingCurrency(580, 'AED', 'USD', RATE)).toBeNull();
  });

  it('returns null when there is no price', () => {
    expect(priceInReportingCurrency(null, 'EGP', 'USD', RATE)).toBeNull();
    expect(priceInReportingCurrency(null, 'EGP', 'EGP', RATE)).toBeNull();
  });
});
