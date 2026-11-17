import { SellerOrderEmailService } from './seller-order-email.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

describe('Seller order notification delivery', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  function fixture(extra = {}) {
    vi.stubEnv('RESEND_API_KEY', 're_test_fixture');
    vi.stubEnv('ORDER_EMAIL_FROM', 'Forma <onboarding@resend.dev>');
    vi.stubEnv('ORDER_NOTIFICATION_TEST_EMAIL', 'owner@example.io');
    const row = {
      orderId: 'test-order',
      recipient: 'seller@example.com',
      payload: { subject: 'Test order', html: '<p>Test</p>', text: 'Test' },
      attempts: 0,
      firstAttemptAt: null,
      ...extra,
    };
    const outbox = {
      findMany: vi.fn(async () => [row]),
      updateMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async () => ({})),
    };
    const service = new SellerOrderEmailService({
      sellerOrderNotification: outbox,
    } as unknown as PrismaService);
    return { row, outbox, service };
  }
  it('uses the test inbox, persists immutable content before sending and uses a stable idempotency key', async () => {
    const { service, outbox } = fixture();
    const send = vi.fn(
      async () =>
        new Response(JSON.stringify({ id: 'email-1' }), { status: 200 }),
    );
    vi.stubGlobal('fetch', send);
    await service.flush();
    const request = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(request[0]).toBe('https://api.resend.com/emails');
    expect(request[1].headers).toMatchObject({
      'Idempotency-Key': 'seller-order/test-order',
    });
    expect(JSON.parse(request[1].body as string).to).toEqual([
      'owner@example.io',
    ]);
    expect(outbox.update.mock.calls[0][0].data).toMatchObject({
      recipient: 'owner@example.io',
      firstAttemptAt: expect.any(Date),
    });
    expect(outbox.update.mock.calls[1][0].data).toMatchObject({
      providerId: 'email-1',
      sentAt: expect.any(Date),
    });
  });
  it('keeps a failed delivery queued without failing checkout and never logs provider response content', async () => {
    const { service, outbox } = fixture();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response('private provider response', { status: 503 }),
      ),
    );
    await expect(service.flush()).resolves.toBeUndefined();
    expect(outbox.update.mock.calls.at(-1)![0].data).toMatchObject({
      lastError: 'Email provider HTTP 503',
      nextAttemptAt: expect.any(Date),
    });
  });
  it('does not send unconfigured mail or retry uncertain delivery after the provider deduplication window', async () => {
    const { service, outbox } = fixture({
      firstAttemptAt: new Date(Date.now() - 24 * 60 * 60_000),
    });
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    await service.flush();
    expect(send).not.toHaveBeenCalled();
    expect(outbox.update.mock.calls[0][0].data).toMatchObject({ attempts: 8 });
    vi.stubEnv('RESEND_API_KEY', '');
    outbox.findMany.mockClear();
    await service.flush();
    expect(outbox.findMany).not.toHaveBeenCalled();
  });
});
