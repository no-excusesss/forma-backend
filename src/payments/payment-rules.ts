import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_TOTAL_MINOR = 2_000_000_000;
export type ItemInput = { productId: number; quantity: number };
export type QuotedItem = ItemInput & {
  sellerId?: number;
  title: string;
  slug: string;
  unitPriceMinor: number;
  imageUrl?: string | null;
};
export type QuotePayload = {
  userId: number;
  sellerId: number | null;
  currency: 'NGN';
  items: QuotedItem[];
  totalMinor: number;
  expiresAt: number;
};

export function toMinor(value: { toString(): string } | string): number {
  const text = value.toString();
  if (!/^\d+(\.\d{1,2})?$/.test(text))
    throw new BadRequestException('Invalid product price.');
  const [whole, fraction = ''] = text.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_TOTAL_MINOR)
    throw new BadRequestException(
      'The product price is outside the supported test checkout range.',
    );
  return amount;
}

export function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function quoteFingerprint(quote: QuotePayload): string {
  return digest({
    userId: quote.userId,
    sellerId: quote.sellerId,
    currency: quote.currency,
    items: quote.items,
    totalMinor: quote.totalMinor,
  });
}

export function signQuote(quote: QuotePayload, secret: string): string {
  const payload = Buffer.from(JSON.stringify(quote)).toString('base64url');
  return `${payload}.${createHmac('sha256', secret).update(payload).digest('hex')}`;
}

export function readQuote(
  token: string,
  secret: string,
  userId: number,
  allowExpired = false,
): QuotePayload {
  const parts = token.split('.');
  const signature = createHmac('sha256', secret)
    .update(parts[0] ?? '')
    .digest('hex');
  if (
    parts.length !== 2 ||
    !/^[a-f0-9]{64}$/.test(parts[1]) ||
    !timingSafeEqual(
      Buffer.from(signature, 'hex'),
      Buffer.from(parts[1], 'hex'),
    )
  )
    throw new BadRequestException(
      'Invalid checkout quote. Refresh your order review.',
    );
  let quote: QuotePayload;
  try {
    quote = JSON.parse(
      Buffer.from(parts[0], 'base64url').toString('utf8'),
    ) as QuotePayload;
  } catch {
    throw new BadRequestException('Invalid checkout quote.');
  }
  if (quote.userId !== userId)
    throw new BadRequestException(
      'This checkout quote belongs to another customer.',
    );
  if (
    !Number.isFinite(quote.expiresAt) ||
    (!allowExpired && quote.expiresAt <= Date.now())
  )
    throw new ConflictException(
      'Your quote expired. Refresh your order review before paying.',
    );
  return quote;
}

// Current signatures use the independent signing secret and include a timestamp.
// Legacy integrations can still send x-paystack-signature, signed with the API key.
export function validWebhook(
  body: Buffer,
  header: string | undefined,
  legacyHeader: string | undefined,
  signingSecret: string | undefined,
  apiSecret: string,
  now = Date.now(),
): boolean {
  if (signingSecret) {
    if (!header) return false; // Do not downgrade to legacy after configuring a signing secret.
    const fields = header.split(',').map((part) => part.trim());
    const timestamps = fields.filter((part) => part.startsWith('t='));
    if (timestamps.length !== 1 || !/^t=\d+$/.test(timestamps[0])) return false;
    const time = timestamps[0].slice(2);
    if (Math.abs(now / 1000 - Number(time)) > 300) return false;
    const expected = createHmac('sha512', signingSecret)
      .update(`${time}.`)
      .update(body)
      .digest();
    return fields
      .filter((part) => part.startsWith('v1='))
      .some((part) => {
        const match = /^v1=whk_[^:]+:([a-f0-9]{128})$/.exec(part);
        return (
          !!match && timingSafeEqual(expected, Buffer.from(match[1], 'hex'))
        );
      });
  }
  if (header || !legacyHeader || !/^[a-f0-9]{128}$/.test(legacyHeader))
    return false;
  const expected = createHmac('sha512', apiSecret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(legacyHeader, 'hex'));
}
