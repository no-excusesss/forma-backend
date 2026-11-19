import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { PaystackService } from '../src/payments/paystack.service.js';
import type { VerifiedPayment } from '../src/payments/paystack.service.js';

describe.sequential(
  'Test checkout with PostgreSQL, real login sessions, and a simulated Paystack API',
  () => {
    let app: NestExpressApplication;
    let db: PrismaService;
    let buyer: ReturnType<typeof request.agent>;
    let seller: ReturnType<typeof request.agent>;
    let other: ReturnType<typeof request.agent>;
    let sellerId: number;
    let secondSellerId: number;
    let categoryId: number;
    const users: number[] = [];
    const products: number[] = [];
    const prefix = `checkout-${randomUUID().slice(0, 8)}`;
    const origin = 'http://localhost:3101';
    const signingSecret = 'whsec_test_only_fixture';
    const results = new Map<string, VerifiedPayment>();
    const provider = {
      enabled: true,
      secret: () => 'sk_test_simulated_not_a_real_key',
      initialize: vi.fn(
        async (input: { reference: string; amount: number }) => {
          results.set(input.reference, {
            id: results.size + 1000,
            reference: input.reference,
            domain: 'test',
            status: 'success',
            amount: input.amount,
            currency: 'NGN',
          });
          return `https://checkout.paystack.com/${input.reference}`;
        },
      ),
      verify: vi.fn(async (reference: string) => {
        const result = results.get(reference);
        if (!result) throw new Error('Uncertain provider result');
        return result;
      }),
    };
    const post = (agent: ReturnType<typeof request.agent>, path: string) =>
      agent.post(path).set('Origin', origin);
    const details = {
      customerName: 'Checkout Buyer',
      phoneNumber: '+234 801 234 5678',
    };

    async function product(extra: Record<string, unknown> = {}) {
      const row = await db.product.create({
        data: {
          sellerId,
          categoryId,
          title: `${prefix} Lamp`,
          slug: `${prefix}-${randomUUID()}`,
          description: 'A temporary product for checkout integration tests.',
          price: '99.99',
          currency: 'NGN',
          status: 'ACTIVE',
          stockQuantity: 1,
          country: 'Nigeria',
          state: 'Lagos',
          city: 'Ikeja',
          ...extra,
        },
      });
      products.push(row.id);
      return row;
    }
    async function quote(productId: number, agent = buyer) {
      return (
        await post(agent, '/checkout/quote')
          .send({ items: [{ productId, quantity: 1 }] })
          .expect(200)
      ).body;
    }
    async function start(productId: number) {
      const review = await quote(productId);
      const input = {
        ...details,
        idempotencyKey: randomUUID(),
        quoteToken: review.quoteToken,
      };
      const response = await post(buyer, '/checkout').send(input).expect(201);
      return { order: response.body, input };
    }
    function webhook(reference: string) {
      const body = JSON.stringify({
        event: 'charge.success',
        data: { reference, domain: 'test' },
      });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = createHmac('sha512', signingSecret)
        .update(`${timestamp}.`)
        .update(body)
        .digest('hex');
      return request(app.getHttpServer())
        .post('/payments/paystack/webhook')
        .set('Content-Type', 'application/json')
        .set('Paystack-Signature', `t=${timestamp},v1=whk_test:${signature}`)
        .send(body);
    }

    beforeAll(async () => {
      vi.stubEnv('PAYMENT_RECONCILIATION_ENABLED', 'false');
      vi.stubEnv('ORDER_EMAIL_WORKER_ENABLED', 'false');
      vi.stubEnv('PAYSTACK_WEBHOOK_SECRET', signingSecret);
      vi.stubEnv('BETTER_AUTH_DASH_ENABLED', 'false');
      const module = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PaystackService)
        .useValue(provider)
        .compile();
      app = module.createNestApplication<NestExpressApplication>({
        bodyParser: false,
      });
      configureApp(app);
      await app.init();
      db = app.get(PrismaService);
      buyer = request.agent(app.getHttpServer());
      seller = request.agent(app.getHttpServer());
      other = request.agent(app.getHttpServer());
      for (const [index, agent] of [buyer, seller, other].entries()) {
        const response = await post(agent, '/api/auth/sign-up/email')
          .send({
            name: 'Checkout Test',
            email: `${prefix}-${index}@example.com`,
            password: `Test-${randomUUID()}`,
          })
          .expect(200);
        users.push(Number(response.body.user.id));
        await db.userProfile.create({
          data: {
            userId: Number(response.body.user.id),
            firstName: 'Checkout',
            lastName: 'Buyer',
            username: `${prefix}_${index}`.replaceAll('-', '_'),
            phoneNumber: details.phoneNumber,
            address: '12 Demo Street',
            city: 'Ikeja',
            state: 'Lagos',
            country: 'Nigeria',
          },
        });
      }
      const store = await db.sellerProfile.create({
        data: {
          userId: users[1],
          displayName: 'Payment Test Store',
          slug: prefix,
          description: 'Temporary checkout test store.',
          country: 'Nigeria',
          state: 'Lagos',
          city: 'Ikeja',
        },
      });
      sellerId = store.id;
      secondSellerId = (
        await db.sellerProfile.create({
          data: {
            userId: users[2],
            displayName: 'Second Payment Test Store',
            slug: `${prefix}-second`,
            description: 'Temporary second store.',
            country: 'Nigeria',
            state: 'Lagos',
            city: 'Ikeja',
          },
        })
      ).id;
      categoryId = (
        await db.productCategory.create({
          data: { name: prefix, slug: prefix },
        })
      ).id;
    }, 60000);

    afterAll(async () => {
      try {
        if (db && users.length) {
          const orders = await db.order.findMany({
            where: { userId: { in: users } },
            select: { id: true, payments: { select: { reference: true } } },
          });
          const ids = orders.map((order) => order.id);
          await db.paymentEvent.deleteMany({
            where: {
              reference: {
                in: orders.flatMap((order) =>
                  order.payments.map((payment) => payment.reference),
                ),
              },
            },
          });
          await db.paymentAttempt.deleteMany({
            where: { orderId: { in: ids } },
          });
          await db.orderItem.deleteMany({ where: { orderId: { in: ids } } });
          await db.sellerOrderNotification.deleteMany({
            where: { orderId: { in: ids } },
          });
          await db.order.deleteMany({
            where: { id: { in: ids }, parentOrderId: { not: null } },
          });
          await db.order.deleteMany({ where: { id: { in: ids } } });
          await db.product.deleteMany({ where: { id: { in: products } } });
          await db.user.deleteMany({ where: { id: { in: users } } });
          if (categoryId)
            await db.productCategory.delete({ where: { id: categoryId } });
        }
      } finally {
        if (app) await app.close();
        vi.unstubAllEnvs();
      }
    }, 60000);

    it('blocks payment when shipping profile details are missing, even with valid form details', async () => {
      const item = await product();
      const review = await quote(item.id, other);
      await db.userProfile.update({
        where: { userId: users[2] },
        data: { address: null, phoneNumber: null },
      });
      const before = provider.initialize.mock.calls.length;
      const blocked = await post(other, '/checkout')
        .send({
          ...details,
          idempotencyKey: randomUUID(),
          quoteToken: review.quoteToken,
        })
        .expect(400);
      expect(blocked.body.code).toBe('CHECKOUT_PROFILE_INCOMPLETE');
      expect(blocked.body.missingFields).toEqual(
        expect.arrayContaining(['address', 'phoneNumber']),
      );
      expect(provider.initialize.mock.calls.length).toBe(before);
      expect(
        (await db.product.findUniqueOrThrow({ where: { id: item.id } }))
          .reservedQuantity,
      ).toBe(0);
      await db.userProfile.update({
        where: { userId: users[2] },
        data: { address: '12 Demo Street', phoneNumber: details.phoneNumber },
      });
    });

    it('checks the saved profile again when resuming an unpaid order', async () => {
      const item = await product();
      const { order } = await start(item.id);
      await db.userProfile.update({
        where: { userId: users[0] },
        data: { address: null },
      });
      await post(buyer, '/orders/' + order.id + '/resume')
        .send({})
        .expect(400);
      await db.userProfile.update({
        where: { userId: users[0] },
        data: { address: '12 Demo Street' },
      });
      const resumed = await post(buyer, '/orders/' + order.id + '/resume')
        .send({})
        .expect(200);
      expect(resumed.body.id).toBe(order.id);
      await post(other, '/orders/' + order.id + '/resume')
        .send({})
        .expect(404);
    });

    it('charges once for mixed stores and isolates seller orders and notification contents', async () => {
      const first = await product({
        stockQuantity: 4,
        title: `${prefix} First seller lamp`,
      });
      const second = await product({
        sellerId: secondSellerId,
        price: '150.00',
        stockQuantity: 4,
        title: `${prefix} Second seller lamp`,
      });
      const before = provider.initialize.mock.calls.length;
      const review = (
        await post(buyer, '/checkout/quote')
          .send({
            items: [
              { productId: first.id, quantity: 2 },
              { productId: second.id, quantity: 1 },
            ],
          })
          .expect(200)
      ).body;
      expect(review.seller).toBeNull();
      expect(review.stores).toHaveLength(2);
      expect(review.totalMinor).toBe(34998);
      const input = {
        ...details,
        idempotencyKey: randomUUID(),
        quoteToken: review.quoteToken,
      };
      const [a, b] = await Promise.all([
        post(buyer, '/checkout').send(input).expect(201),
        post(buyer, '/checkout').send(input).expect(201),
      ]);
      expect(a.body.id).toBe(b.body.id);
      expect(provider.initialize.mock.calls.length).toBe(before + 1);
      const combined = (await buyer.get(`/orders/${a.body.id}`).expect(200))
        .body;
      expect(combined.orders).toHaveLength(2);
      expect(
        combined.orders.reduce(
          (sum: number, row: { totalMinor: number }) => sum + row.totalMinor,
          0,
        ),
      ).toBe(34998);
      expect(
        (await db.product.findUniqueOrThrow({ where: { id: first.id } }))
          .reservedQuantity,
      ).toBe(2);
      const child = combined.orders[0];
      const resumed = (
        await post(buyer, `/orders/${child.id}/resume`).send({}).expect(200)
      ).body;
      expect(resumed.id).toBe(combined.id);
      expect(resumed.totalMinor).toBe(34998);
      await post(other, `/orders/${combined.id}/resume`).send({}).expect(404);
      const correctPayment = results.get(combined.payment.reference)!;
      results.set(combined.payment.reference, {
        ...correctPayment,
        amount: combined.orders[0].totalMinor,
      });
      await post(buyer, `/payments/${combined.payment.reference}/verify`)
        .send({})
        .expect(409);
      expect(
        (await buyer.get(`/orders/${combined.id}`).expect(200)).body.status,
      ).toBe('PENDING_PAYMENT');
      results.set(combined.payment.reference, correctPayment);
      await Promise.all([
        webhook(combined.payment.reference).expect(200),
        webhook(combined.payment.reference).expect(200),
      ]);
      const paid = (
        await post(buyer, `/payments/${combined.payment.reference}/verify`)
          .send({})
          .expect(200)
      ).body;
      expect(paid.status).toBe('PAID');
      expect(
        paid.orders.every((row: { status: string }) => row.status === 'PAID'),
      ).toBe(true);
      for (const [id, stock] of [
        [first.id, 2],
        [second.id, 3],
      ]) {
        const saved = await db.product.findUniqueOrThrow({ where: { id } });
        expect(saved.stockQuantity).toBe(stock);
        expect(saved.reservedQuantity).toBe(0);
      }
      const ids = [
        combined.id,
        ...combined.orders.map((row: { id: string }) => row.id),
      ];
      const notifications = await db.sellerOrderNotification.findMany({
        where: { orderId: { in: ids } },
      });
      expect(notifications).toHaveLength(2);
      expect(notifications.some((row) => row.orderId === combined.id)).toBe(
        false,
      );
      const history = (await buyer.get('/orders?limit=100').expect(200)).body
        .items;
      expect(
        history.some((row: { id: string }) => row.id === combined.id),
      ).toBe(false);
      expect(
        history.filter((row: { id: string }) => ids.includes(row.id)),
      ).toHaveLength(2);
      for (const [agent, ownId, otherItem] of [
        [seller, sellerId, second],
        [other, secondSellerId, first],
      ] as const) {
        const rows = (await agent.get('/seller/orders?limit=100').expect(200))
          .body.items;
        const own = rows.find((row: { id: string }) => ids.includes(row.id));
        expect(own.seller.id).toBe(ownId);
        expect(own.checkoutId).toBeNull();
        expect(own.checkoutTotalMinor).toBe(own.totalMinor);
        expect(own.orders).toHaveLength(0);
        expect(
          own.items.some(
            (item: { productId: number }) => item.productId === otherItem.id,
          ),
        ).toBe(false);
        expect(
          JSON.stringify(
            notifications.find((row) => row.orderId === own.id)!.payload,
          ),
        ).not.toContain(otherItem.title);
      }
    });

    it('does not partially reserve an invalid mixed bag and releases all stores on a failed charge', async () => {
      const first = await product({ stockQuantity: 2 });
      const second = await product({
        sellerId: secondSellerId,
        stockQuantity: 2,
      });
      const review = (
        await post(buyer, '/checkout/quote')
          .send({
            items: [
              { productId: first.id, quantity: 1 },
              { productId: second.id, quantity: 1 },
            ],
          })
          .expect(200)
      ).body;
      const input = {
        ...details,
        idempotencyKey: randomUUID(),
        quoteToken: review.quoteToken,
      };
      await db.product.update({
        where: { id: second.id },
        data: { stockQuantity: 0, status: 'SOLD_OUT' },
      });
      await post(buyer, '/checkout').send(input).expect(409);
      expect(
        (await db.product.findUniqueOrThrow({ where: { id: first.id } }))
          .reservedQuantity,
      ).toBe(0);
      await db.product.update({
        where: { id: second.id },
        data: { stockQuantity: 2, status: 'ACTIVE' },
      });
      const started = (await post(buyer, '/checkout').send(input).expect(201))
        .body;
      results.set(started.payment.reference, {
        ...results.get(started.payment.reference)!,
        status: 'failed',
      });
      const cancelled = (
        await post(buyer, `/payments/${started.payment.reference}/verify`)
          .send({})
          .expect(200)
      ).body;
      expect(cancelled.status).toBe('CANCELLED');
      expect(
        cancelled.orders.every(
          (row: { status: string }) => row.status === 'CANCELLED',
        ),
      ).toBe(true);
      for (const id of [first.id, second.id])
        expect(
          (await db.product.findUniqueOrThrow({ where: { id } }))
            .reservedQuantity,
        ).toBe(0);
    });

    it('expires all store orders together and marks a late paid mixed bag for review without partial allocation', async () => {
      const first = await product({ stockQuantity: 2 });
      const second = await product({
        sellerId: secondSellerId,
        stockQuantity: 2,
      });
      const review = (
        await post(buyer, '/checkout/quote')
          .send({
            items: [
              { productId: first.id, quantity: 1 },
              { productId: second.id, quantity: 1 },
            ],
          })
          .expect(200)
      ).body;
      const started = (
        await post(buyer, '/checkout')
          .send({
            ...details,
            idempotencyKey: randomUUID(),
            quoteToken: review.quoteToken,
          })
          .expect(201)
      ).body;
      await db.order.update({
        where: { id: started.id },
        data: { expiresAt: new Date(Date.now() - 60000) },
      });
      const expired = (await buyer.get(`/orders/${started.id}`).expect(200))
        .body;
      expect(expired.status).toBe('EXPIRED');
      expect(
        expired.orders.every(
          (row: { status: string }) => row.status === 'EXPIRED',
        ),
      ).toBe(true);
      for (const id of [first.id, second.id])
        expect(
          (await db.product.findUniqueOrThrow({ where: { id } }))
            .reservedQuantity,
        ).toBe(0);
      await db.product.update({
        where: { id: second.id },
        data: { stockQuantity: 0, status: 'SOLD_OUT' },
      });
      const reviewed = (
        await post(buyer, `/payments/${started.payment.reference}/verify`)
          .send({})
          .expect(200)
      ).body;
      expect(reviewed.status).toBe('PAID_REVIEW');
      expect(
        reviewed.orders.every(
          (row: { status: string }) => row.status === 'PAID_REVIEW',
        ),
      ).toBe(true);
      expect(
        (await db.product.findUniqueOrThrow({ where: { id: first.id } }))
          .stockQuantity,
      ).toBe(2);
    });

    it('requires login, trusted origins, valid quantities, and server-owned totals', async () => {
      const item = await product();
      await request(app.getHttpServer())
        .post('/checkout/quote')
        .send({ items: [{ productId: item.id, quantity: 1 }] })
        .expect(401);
      await buyer
        .post('/checkout/quote')
        .send({ items: [{ productId: item.id, quantity: 1 }] })
        .expect(403);
      await post(buyer, '/checkout/quote')
        .send({ items: [{ productId: item.id, quantity: -1 }] })
        .expect(400);
      await post(buyer, '/checkout/quote')
        .send({ items: [{ productId: item.id, quantity: 1 }], totalMinor: 1 })
        .expect(400);
      await post(seller, '/checkout/quote')
        .send({ items: [{ productId: item.id, quantity: 1 }] })
        .expect(400);
      const review = await quote(item.id);
      expect(review.totalMinor).toBe(9999);
      await db.product.update({
        where: { id: item.id },
        data: { price: '101.00' },
      });
      await post(buyer, '/checkout')
        .send({
          ...details,
          idempotencyKey: randomUUID(),
          quoteToken: review.quoteToken,
        })
        .expect(409);
      expect(
        (await db.product.findUniqueOrThrow({ where: { id: item.id } }))
          .reservedQuantity,
      ).toBe(0);
    });

    it('creates one order and provider transaction for concurrent identical checkout requests', async () => {
      const item = await product();
      const review = await quote(item.id);
      const input = {
        ...details,
        idempotencyKey: randomUUID(),
        quoteToken: review.quoteToken,
      };
      const before = provider.initialize.mock.calls.length;
      const [a, b] = await Promise.all([
        post(buyer, '/checkout').send(input).expect(201),
        post(buyer, '/checkout').send(input).expect(201),
      ]);
      expect(a.body.id).toBe(b.body.id);
      expect(provider.initialize.mock.calls.length - before).toBe(1);
      const saved = await db.product.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(saved.reservedQuantity).toBe(1);
      expect(saved.stockQuantity).toBe(1);
      await seller
        .patch(`/products/${item.id}`)
        .set('Origin', origin)
        .send({ stockQuantity: 0, status: 'SOLD_OUT' })
        .expect(400);
      await post(other, '/checkout/quote')
        .send({ items: [{ productId: item.id, quantity: 1 }] })
        .expect(409);
      await post(buyer, '/checkout')
        .send({ ...input, customerName: 'Changed Customer' })
        .expect(409);
    });

    it('confirms callback and duplicate signed webhooks once, even when they arrive together', async () => {
      const item = await product();
      const { order } = await start(item.id);
      await Promise.all([
        post(buyer, `/payments/${order.payment.reference}/verify`)
          .send({})
          .expect(200),
        webhook(order.payment.reference).expect(200),
      ]);
      await webhook(order.payment.reference).expect(200);
      const paid = await buyer.get(`/orders/${order.id}`).expect(200);
      expect(paid.body.status).toBe('PAID');
      expect(paid.body.fulfilmentStatus).toBe('PENDING_SHIPPING');
      expect(paid.body.shippingAddress.address).toBe('12 Demo Street');
      expect(
        await db.sellerOrderNotification.count({
          where: { orderId: order.id },
        }),
      ).toBe(1);
      expect(paid.body.payment.checkoutUrl).toBeNull();
      const saved = await db.product.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(saved.stockQuantity).toBe(0);
      expect(saved.reservedQuantity).toBe(0);
      expect(saved.status).toBe('SOLD_OUT');
      await other.get(`/orders/${order.id}`).expect(404);
      await post(other, `/payments/${order.payment.reference}/verify`)
        .send({})
        .expect(404);
      const sellerOrders = await seller.get('/seller/orders').expect(200);
      expect(
        sellerOrders.body.items.some(
          (value: { id: string }) => value.id === order.id,
        ),
      ).toBe(true);
    });

    it('rejects forged notifications and mismatched verified amount, currency, environment, or reference', async () => {
      const item = await product();
      const { order } = await start(item.id);
      await request(app.getHttpServer())
        .post('/payments/paystack/webhook')
        .send({ event: 'charge.success' })
        .expect(401);
      const valid = results.get(order.payment.reference)!;
      for (const override of [
        { amount: 1 },
        { currency: 'USD' },
        { domain: 'live' },
        { reference: 'another-reference' },
      ]) {
        results.set(order.payment.reference, { ...valid, ...override });
        await post(buyer, `/payments/${order.payment.reference}/verify`)
          .send({})
          .expect(409);
      }
      expect(
        (await buyer.get(`/orders/${order.id}`).expect(200)).body.status,
      ).toBe('PENDING_PAYMENT');
      results.set(order.payment.reference, valid);
    });

    it('keeps pending payments unpaid and releases stock on a verified failed payment', async () => {
      const item = await product();
      const { order } = await start(item.id);
      const valid = results.get(order.payment.reference)!;
      results.set(order.payment.reference, { ...valid, status: 'pending' });
      expect(
        (
          await post(buyer, `/payments/${order.payment.reference}/verify`)
            .send({})
            .expect(200)
        ).body.status,
      ).toBe('PENDING_PAYMENT');
      results.set(order.payment.reference, { ...valid, status: 'failed' });
      expect(
        (
          await post(buyer, `/payments/${order.payment.reference}/verify`)
            .send({})
            .expect(200)
        ).body.status,
      ).toBe('CANCELLED');
      expect(
        (await db.product.findUniqueOrThrow({ where: { id: item.id } }))
          .reservedQuantity,
      ).toBe(0);
    });

    it('expires a reservation and records a late paid order for review when another buyer holds the stock', async () => {
      const item = await product();
      const { order } = await start(item.id);
      await db.order.update({
        where: { id: order.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect(
        (await buyer.get(`/orders/${order.id}`).expect(200)).body.status,
      ).toBe('EXPIRED');
      const otherQuote = await quote(item.id, other);
      await post(other, '/checkout')
        .send({
          ...details,
          idempotencyKey: randomUUID(),
          quoteToken: otherQuote.quoteToken,
        })
        .expect(201);
      await webhook(order.payment.reference).expect(200);
      expect(
        (await buyer.get(`/orders/${order.id}`).expect(200)).body.status,
      ).toBe('PAID_REVIEW');
      const saved = await db.product.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(saved.stockQuantity).toBe(1);
      expect(saved.reservedQuantity).toBe(1);
    });

    it('keeps a recoverable saved order after an uncertain initialization without blindly initializing again', async () => {
      const item = await product();
      provider.initialize.mockRejectedValueOnce(
        new Error('Simulated connection loss'),
      );
      const before = provider.initialize.mock.calls.length;
      const { order, input } = await start(item.id);
      expect(order.payment.status).toBe('UNKNOWN');
      expect(order.payment.checkoutUrl).toBeNull();
      const again = await post(buyer, '/checkout').send(input).expect(201);
      expect(again.body.id).toBe(order.id);
      expect(provider.initialize.mock.calls.length - before).toBe(1);
    });

    it('allocates a late successful payment after expiry if the stock is still available', async () => {
      const item = await product();
      const { order } = await start(item.id);
      await db.order.update({
        where: { id: order.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await buyer.get(`/orders/${order.id}`).expect(200);
      await webhook(order.payment.reference).expect(200);
      expect(
        (await buyer.get(`/orders/${order.id}`).expect(200)).body.status,
      ).toBe('PAID');
      const saved = await db.product.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(saved.stockQuantity).toBe(0);
      expect(saved.reservedQuantity).toBe(0);
    });
  },
);
