import { PaystackService } from './paystack.service.js';

describe('Paystack test-only client', () => {
  const provider = new PaystackService();
  const reference = 'forma-test';
  beforeEach(() => {
    vi.stubEnv('PAYSTACK_SECRET_KEY', 'sk_test_fake');
    vi.stubEnv('CHECKOUT_FRONTEND_URL', 'http://localhost:3101');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it('rejects missing and live keys before any provider request', () => {
    vi.stubEnv('PAYSTACK_SECRET_KEY', 'sk_live_do_not_use');
    expect(provider.enabled).toBe(false);
    expect(() => provider.secret()).toThrow(/Only a Paystack test/);
    vi.stubEnv('PAYSTACK_SECRET_KEY', '');
    expect(() => provider.secret()).toThrow();
  });
  it('requests test card checkout in NGN with a fixed application return URL', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: true,
          data: {
            authorization_url: 'https://checkout.paystack.com/test-code',
            reference,
          },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    expect(
      await provider.initialize({
        email: 'buyer@example.com',
        amount: 9999,
        reference,
        orderId: 'order-1',
      }),
    ).toBe('https://checkout.paystack.com/test-code');
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe('https://api.paystack.co/transaction/initialize');
    expect(JSON.parse(options.body)).toMatchObject({
      amount: '9999',
      currency: 'NGN',
      channels: ['card'],
      callback_url: 'http://localhost:3101/checkout/return',
    });
  });
  it('rejects unexpected checkout hosts and does not leak provider error bodies', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: true,
            data: {
              authorization_url: 'https://attacker.example/pay',
              reference,
            },
          }),
        ),
      ),
    );
    await expect(
      provider.initialize({
        email: 'buyer@example.com',
        amount: 100,
        reference,
        orderId: '1',
      }),
    ).rejects.toThrow(/unexpected checkout/);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'PRIVATE_ACCOUNT_DETAILS' }), {
          status: 400,
        }),
      ),
    );
    await expect(provider.verify(reference)).rejects.toThrow(
      /could not confirm/,
    );
  });
});
