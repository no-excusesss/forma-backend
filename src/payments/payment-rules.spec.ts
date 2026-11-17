import { createHmac } from 'node:crypto';
import {
  readQuote,
  signQuote,
  toMinor,
  validWebhook,
} from './payment-rules.js';
import type { QuotePayload } from './payment-rules.js';

const secret = 'a-test-auth-secret-with-more-than-32-characters';
const quote: QuotePayload = {
  userId: 1,
  sellerId: 2,
  currency: 'NGN',
  items: [],
  totalMinor: 10000,
  expiresAt: Date.now() + 60000,
};

describe('Payment security rules', () => {
  it('converts decimal prices into exact kobo without floating point rounding', () => {
    expect(toMinor('99.99')).toBe(9999);
    expect(toMinor('0.29')).toBe(29);
    expect(toMinor('15000')).toBe(1500000);
    for (const value of ['-1', 'NaN', '1.005', '0', '20000001'])
      expect(() => toMinor(value)).toThrow();
  });
  it('binds a signed quote to its customer and rejects altered totals', () => {
    const token = signQuote(quote, secret);
    expect(readQuote(token, secret, 1)).toEqual(quote);
    expect(() => readQuote(token, secret, 2)).toThrow();
    const altered = Buffer.from(
      JSON.stringify({ ...quote, totalMinor: 1 }),
    ).toString('base64url');
    expect(() =>
      readQuote(`${altered}.${token.split('.')[1]}`, secret, 1),
    ).toThrow();
    expect(() =>
      readQuote(
        signQuote({ ...quote, expiresAt: Date.now() - 1 }, secret),
        secret,
        1,
      ),
    ).toThrow();
  });
  it('verifies current signatures on original bytes and enforces timestamp tolerance', () => {
    const raw = Buffer.from('{"event":"charge.success","amount":1.50}');
    const now = 1800000000000;
    const timestamp = String(now / 1000);
    const signingSecret = 'whsec_test_signature';
    const signature = createHmac('sha512', signingSecret)
      .update(`${timestamp}.`)
      .update(raw)
      .digest('hex');
    const header = `t=${timestamp},v1=whk_test:${signature}`;
    expect(
      validWebhook(raw, header, undefined, signingSecret, secret, now),
    ).toBe(true);
    expect(
      validWebhook(
        Buffer.from('{"event":"charge.success","amount":1.5}'),
        header,
        undefined,
        signingSecret,
        secret,
        now,
      ),
    ).toBe(false);
    expect(
      validWebhook(raw, header, undefined, signingSecret, secret, now + 301000),
    ).toBe(false);
    expect(
      validWebhook(
        raw,
        `t=${timestamp},t=${timestamp},v1=whk_test:${signature}`,
        undefined,
        signingSecret,
        secret,
        now,
      ),
    ).toBe(false);
  });
  it('supports authenticated legacy notifications without allowing a signing-secret downgrade', () => {
    const body = Buffer.from('{"event":"charge.success"}');
    const header = createHmac('sha512', secret).update(body).digest('hex');
    expect(validWebhook(body, undefined, header, undefined, secret)).toBe(true);
    expect(
      validWebhook(body, undefined, header, 'whsec_configured', secret),
    ).toBe(false);
    expect(validWebhook(body, undefined, 'a', undefined, secret)).toBe(false);
    expect(
      validWebhook(body, undefined, header, undefined, 'another-key'),
    ).toBe(false);
  });
});
