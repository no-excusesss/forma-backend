import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export interface VerifiedPayment {
  id: number | string;
  domain: string;
  reference: string;
  status: string;
  amount: number;
  currency: string;
}

@Injectable()
export class PaystackService {
  get enabled() {
    return !!process.env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_');
  }

  secret(): string {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret?.startsWith('sk_test_'))
      throw new ServiceUnavailableException(
        'Test payments are not configured. Only a Paystack test secret key is accepted.',
      );
    return secret;
  }

  private async request<T>(path: string, body?: object): Promise<T> {
    const secret = this.secret();
    try {
      const response = await fetch(`https://api.paystack.co${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: `Bearer ${secret}`,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
      const result = (await response.json()) as { status?: boolean; data?: T };
      if (!response.ok || result.status !== true || !result.data)
        throw new Error('Provider request failed');
      return result.data;
    } catch {
      // Provider error bodies can contain personal or account details. Do not expose them.
      throw new ServiceUnavailableException(
        'Paystack could not confirm the request yet. Check your order before trying again.',
      );
    }
  }

  async initialize(input: {
    email: string;
    amount: number;
    reference: string;
    orderId: string;
  }) {
    const storefront = new URL(
      process.env.CHECKOUT_FRONTEND_URL ?? 'http://localhost:3101',
    );
    if (!['http:', 'https:'].includes(storefront.protocol))
      throw new ServiceUnavailableException('Invalid checkout return URL.');
    const result = await this.request<{
      authorization_url: string;
      reference: string;
    }>('/transaction/initialize', {
      email: input.email,
      amount: String(input.amount),
      reference: input.reference,
      currency: 'NGN',
      channels: ['card'],
      callback_url: new URL('/checkout/return', storefront).href,
      metadata: { orderId: input.orderId },
    });
    const url = new URL(result.authorization_url);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'checkout.paystack.com' ||
      result.reference !== input.reference
    )
      throw new ServiceUnavailableException(
        'Paystack returned an unexpected checkout response.',
      );
    return url.href;
  }

  verify(reference: string) {
    return this.request<VerifiedPayment>(
      `/transaction/verify/${encodeURIComponent(reference)}`,
    );
  }
}
