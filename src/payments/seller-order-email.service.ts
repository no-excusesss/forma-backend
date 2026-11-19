import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );

@Injectable()
export class SellerOrderEmailService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private readonly logger = new Logger(SellerOrderEmailService.name);
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  onModuleInit() {
    if (process.env.ORDER_EMAIL_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(() => {
      void this.flush().catch(() =>
        this.logger.warn('Order notification worker will retry.'),
      );
    }, 30_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async queue(tx: Prisma.TransactionClient, orderId: string) {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        items: true,
        seller: { include: { user: { select: { email: true } } } },
      },
    });
    if (!order.seller) return; // A combined checkout notifies its seller orders instead.
    const review = order.status === 'PAID_REVIEW';
    const total = new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: order.currency,
    }).format(order.totalMinor / 100);
    const lines = order.items.map(
      (item) =>
        `${item.quantity} × ${item.title} — ${new Intl.NumberFormat('en-NG', { style: 'currency', currency: order.currency }).format((item.unitPriceMinor * item.quantity) / 100)}`,
    );
    const address = order.shippingAddress as {
      address: string;
      city: string;
      state: string;
      country: string;
    } | null;
    const delivery = address
      ? [address.address, address.city, address.state, address.country].join(
          ', ',
        )
      : 'Not recorded for this earlier collection order.';
    const message = review
      ? 'Payment received — review required before fulfilment.'
      : 'Payment confirmed. Your demo order is pending shipping.';
    const text = [
      `Hello ${order.seller.displayName},`,
      '',
      message,
      `Order: ${order.id}`,
      '',
      ...lines,
      '',
      `Total: ${total}`,
      `Customer: ${order.customerName}`,
      `Phone: ${order.phoneNumber}`,
      `Shipping address: ${delivery}`,
      '',
      'This is a Forma test order. No real money was collected and no physical delivery is required.',
      'Sign in to your Forma seller dashboard to review the order.',
    ].join('\n');
    const html = `<div style="background:#f6f5ef;padding:32px;font-family:Arial,sans-serif;color:#24332d"><div style="max-width:600px;margin:auto;background:white;border:1px solid #dedfd5;border-radius:16px;padding:32px"><p style="font-size:24px;font-weight:bold">forma.</p><p style="font-size:12px;letter-spacing:2px">NEW TEST ORDER</p><h1 style="font-size:26px">${escape(message)}</h1><p>Hello ${escape(order.seller.displayName)},</p><p style="overflow-wrap:anywhere">Order ${escape(order.id)}</p><ul>${lines.map((line) => `<li style="padding:10px 0">${escape(line)}</li>`).join('')}</ul><h2 style="font-size:20px">Total: ${escape(total)}</h2><p><strong>Customer</strong><br>${escape(order.customerName)}<br>${escape(order.phoneNumber)}</p><p><strong>Shipping address</strong><br>${escape(delivery)}</p><p style="padding:16px;background:#e9eee4;border-radius:8px">This is a Forma test order. No real money was collected and no physical delivery is required.</p><p>Sign in to your Forma seller dashboard to review the order.</p></div></div>`;
    await tx.sellerOrderNotification.upsert({
      where: { orderId },
      create: {
        orderId,
        recipient: order.seller.businessEmail || order.seller.user.email,
        payload: {
          subject: `${review ? 'Review needed' : 'New paid test order'} · Forma #${order.id.slice(0, 8)}`,
          text,
          html,
        },
      },
      update: {},
    });
  }

  async flush() {
    if (
      this.running ||
      !process.env.RESEND_API_KEY?.trim() ||
      !process.env.ORDER_EMAIL_FROM?.trim()
    )
      return;
    this.running = true;
    try {
      const now = new Date();
      const rows = await this.db.sellerOrderNotification.findMany({
        where: {
          sentAt: null,
          attempts: { lt: 8 },
          nextAttemptAt: { lte: now },
        },
        orderBy: { createdAt: 'asc' },
        take: 5,
      });
      for (const row of rows) {
        // Resend deduplicates for 24h. Never blindly resend an uncertain request after that window.
        if (
          row.firstAttemptAt &&
          now.getTime() - row.firstAttemptAt.getTime() >= 23 * 60 * 60_000
        ) {
          await this.db.sellerOrderNotification.update({
            where: { orderId: row.orderId },
            data: {
              attempts: 8,
              lastError:
                'Delivery requires manual review: safe retry window elapsed.',
            },
          });
          continue;
        }
        const claimed = await this.db.sellerOrderNotification.updateMany({
          where: {
            orderId: row.orderId,
            sentAt: null,
            attempts: row.attempts,
            nextAttemptAt: { lte: now },
          },
          data: {
            attempts: { increment: 1 },
            nextAttemptAt: new Date(now.getTime() + 120_000),
          },
        });
        if (!claimed.count) continue;
        try {
          let payload = row.payload as Prisma.JsonObject;
          if (!row.firstAttemptAt) {
            const recipient =
              process.env.ORDER_NOTIFICATION_TEST_EMAIL?.trim() ||
              row.recipient;
            if (
              /@(?:[^@]+\.)?(?:example\.(?:com|org|net)|example|test|invalid)$/i.test(
                recipient,
              )
            )
              throw new Error(
                'Demo recipient needs ORDER_NOTIFICATION_TEST_EMAIL.',
              );
            payload = {
              ...payload,
              from: process.env.ORDER_EMAIL_FROM!.trim(),
              to: [recipient],
            };
            await this.db.sellerOrderNotification.update({
              where: { orderId: row.orderId },
              data: { firstAttemptAt: now, recipient, payload },
            });
          }
          const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
              'Content-Type': 'application/json',
              'Idempotency-Key': `seller-order/${row.orderId}`,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(10_000),
          });
          if (!response.ok)
            throw new Error(`Email provider HTTP ${response.status}`);
          const result = (await response.json()) as { id?: string };
          if (!result.id)
            throw new Error('Email provider returned no message ID.');
          await this.db.sellerOrderNotification.update({
            where: { orderId: row.orderId },
            data: {
              sentAt: new Date(),
              providerId: result.id,
              lastError: null,
            },
          });
        } catch (error) {
          const reason =
            error instanceof Error &&
            /^(Email provider|Demo recipient)/.test(error.message)
              ? error.message
              : 'Email delivery uncertain; safe retry scheduled.';
          await this.db.sellerOrderNotification.update({
            where: { orderId: row.orderId },
            data: {
              lastError: reason,
              nextAttemptAt: new Date(
                Date.now() + Math.min(3600_000, 60_000 * 2 ** row.attempts),
              ),
            },
          });
          this.logger.warn(`Order ${row.orderId}: ${reason}`);
        }
      }
    } finally {
      this.running = false;
    }
  }
}
