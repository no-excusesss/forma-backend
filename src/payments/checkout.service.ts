import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { snapshot, transaction } from '../common/database.js';
import { pageResult } from '../common/validation.js';
import { OrderQueryDto } from './checkout.dto.js';
import type { CheckoutDto } from './checkout.dto.js';
import { SellerOrderEmailService } from './seller-order-email.service.js';
import { PaystackService } from './paystack.service.js';
import type { VerifiedPayment } from './paystack.service.js';
import {
  digest,
  MAX_TOTAL_MINOR,
  quoteFingerprint,
  readQuote,
  signQuote,
  toMinor,
  validWebhook,
} from './payment-rules.js';
import type { ItemInput, QuotePayload } from './payment-rules.js';

const baseOrderInclude = {
  items: {
    orderBy: { productId: 'asc' as const },
    include: {
      product: {
        select: {
          images: {
            orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }],
            take: 1,
            select: { url: true },
          },
        },
      },
    },
  },
  seller: {
    select: {
      id: true,
      displayName: true,
      slug: true,
      city: true,
      state: true,
    },
  },
  payments: { orderBy: { createdAt: 'desc' as const } },
  parentOrder: {
    select: {
      id: true,
      idempotencyKey: true,
      totalMinor: true,
      payments: { orderBy: { createdAt: 'desc' as const } },
    },
  },
} satisfies Prisma.OrderInclude;
const orderInclude = {
  ...baseOrderInclude,
  orders: { orderBy: { sellerId: 'asc' as const }, include: baseOrderInclude },
} satisfies Prisma.OrderInclude;
type OrderPart = Prisma.OrderGetPayload<{ include: typeof baseOrderInclude }>;
type SavedOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

@Injectable()
export class CheckoutService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PaystackService) private readonly paystack: PaystackService,
    @Inject(SellerOrderEmailService)
    private readonly sellerEmail: SellerOrderEmailService,
  ) {}

  onModuleInit() {
    if (process.env.PAYMENT_RECONCILIATION_ENABLED === 'false') return;
    this.timer = setInterval(() => {
      void this.reconcile();
    }, 60_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  config() {
    return {
      enabled: this.paystack.enabled,
      sellerEmailsEnabled: Boolean(
        process.env.RESEND_API_KEY?.trim() &&
        process.env.ORDER_EMAIL_FROM?.trim(),
      ),
      emailTestInboxConfigured: Boolean(
        process.env.ORDER_NOTIFICATION_TEST_EMAIL?.trim(),
      ),
      mode: 'test',
      multiStoreCheckout: true,
      currency: 'NGN',
      fulfilment: 'DELIVERY',
      shippingMinor: 0,
    };
  }

  private quoteSecret() {
    const secret = process.env.BETTER_AUTH_SECRET;
    if (!secret)
      throw new ServiceUnavailableException('Checkout is not configured.');
    return secret;
  }

  private async buildQuote(
    tx: Prisma.TransactionClient,
    userId: number,
    inputs: ItemInput[],
  ): Promise<QuotePayload> {
    const sorted = [...inputs].sort((a, b) => a.productId - b.productId);
    if (new Set(sorted.map((item) => item.productId)).size !== sorted.length)
      throw new BadRequestException('Each product must appear only once.');
    const products = await tx.product.findMany({
      where: { id: { in: sorted.map((item) => item.productId) } },
      include: {
        seller: { select: { userId: true } },
        images: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], take: 1 },
      },
    });
    const sellerIds = [...new Set(products.map((product) => product.sellerId))];
    const sellerId = sellerIds.length === 1 ? sellerIds[0] : null;
    const items = sorted.map((item) => {
      const product = products.find((value) => value.id === item.productId);
      if (
        !product ||
        product.status !== 'ACTIVE' ||
        !product.available ||
        product.stockQuantity - product.reservedQuantity < item.quantity
      )
        throw new ConflictException(
          'An item is unavailable or already held by another checkout. Refresh your bag.',
        );
      if (product.currency !== 'NGN')
        throw new BadRequestException(
          'Test checkout currently supports NGN products only.',
        );
      if (product.seller.userId === userId)
        throw new BadRequestException(
          'Use a separate buyer account to purchase from your store.',
        );
      return {
        ...item,
        sellerId: product.sellerId,
        title: product.title,
        slug: product.slug,
        unitPriceMinor: toMinor(product.discountPrice ?? product.price),
        imageUrl: product.images[0]?.url ?? null,
      };
    });
    const totalMinor = items.reduce(
      (total, item) => total + item.unitPriceMinor * item.quantity,
      0,
    );
    if (
      !sellerIds.length ||
      !Number.isSafeInteger(totalMinor) ||
      totalMinor <= 0 ||
      totalMinor > MAX_TOTAL_MINOR
    )
      throw new BadRequestException(
        'The order total is outside the supported test checkout range.',
      );
    return {
      userId,
      sellerId,
      currency: 'NGN',
      items,
      totalMinor,
      expiresAt: Date.now() + 10 * 60_000,
    };
  }

  async quote(userId: number, items: ItemInput[]) {
    await this.expireReservations();
    const result = await transaction(this.db, (tx) =>
      this.buildQuote(tx, userId, items),
    );
    const sellers = await this.db.sellerProfile.findMany({
      where: {
        id: { in: [...new Set(result.items.map((item) => item.sellerId!))] },
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        displayName: true,
        slug: true,
        city: true,
        state: true,
      },
    });
    const stores = sellers.map((seller) => {
      const items = result.items.filter((item) => item.sellerId === seller.id);
      return {
        seller,
        items,
        totalMinor: items.reduce(
          (total, item) => total + item.quantity * item.unitPriceMinor,
          0,
        ),
      };
    });
    const seller = result.sellerId ? sellers[0] : null;
    return {
      ...result,
      seller,
      stores,
      quoteToken: signQuote(result, this.quoteSecret()),
      mode: 'test',
      fulfilment: 'DELIVERY',
      shippingMinor: 0,
    };
  }

  async checkout(userId: number, dto: CheckoutDto) {
    await this.checkoutProfile(this.db, userId);
    this.paystack.secret(); // Fail before creating an order if the key is absent or live.
    const expected = readQuote(
      dto.quoteToken,
      this.quoteSecret(),
      userId,
      true,
    );
    const requestHash = digest({
      quote: quoteFingerprint(expected),
      customerName: dto.customerName,
      phoneNumber: dto.phoneNumber,
    });
    const where = {
      userId_idempotencyKey: { userId, idempotencyKey: dto.idempotencyKey },
    };
    const existing = await this.db.order.findUnique({
      where,
      include: orderInclude,
    });
    if (existing) return this.existingCheckout(existing, requestHash);
    if (expected.expiresAt <= Date.now())
      throw new ConflictException(
        'Your quote expired. Refresh your order review.',
      );
    await this.expireReservations();
    let created: { order: SavedOrder; isNew: boolean };
    try {
      created = await transaction(this.db, async (tx) => {
        const duplicate = await tx.order.findUnique({
          where,
          include: orderInclude,
        });
        if (duplicate) return { order: duplicate, isNew: false };
        const current = await this.buildQuote(tx, userId, expected.items);
        const profile = await this.checkoutProfile(tx, userId);
        if (quoteFingerprint(current) !== quoteFingerprint(expected))
          throw new ConflictException(
            'Prices or product details changed. Refresh your order review before paying.',
          );
        for (const item of current.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { reservedQuantity: { increment: item.quantity } },
          });
        }
        const order = await tx.order.create({
          data: {
            userId,
            sellerId: current.sellerId,
            idempotencyKey: dto.idempotencyKey,
            requestHash,
            customerName: dto.customerName,
            phoneNumber: dto.phoneNumber,
            shippingAddress: {
              address: profile.address!,
              city: profile.city!,
              state: profile.state!,
              country: profile.country!,
            },
            currency: 'NGN',
            totalMinor: current.totalMinor,
            expiresAt: new Date(Date.now() + 30 * 60_000),
            items: {
              create: current.items.map(
                ({ sellerId: _sellerId, ...item }) => item,
              ),
            },
            payments: { create: { reference: `forma-${randomUUID()}` } },
          },
          include: orderInclude,
        });
        if (current.sellerId === null) {
          for (const sellerId of [
            ...new Set(current.items.map((item) => item.sellerId!)),
          ].sort((a, b) => a - b)) {
            const items = current.items.filter(
              (item) => item.sellerId === sellerId,
            );
            await tx.order.create({
              data: {
                userId,
                sellerId,
                parentOrderId: order.id,
                idempotencyKey: `${dto.idempotencyKey}:${sellerId}`,
                requestHash,
                customerName: dto.customerName,
                phoneNumber: dto.phoneNumber,
                shippingAddress: order.shippingAddress as Prisma.InputJsonValue,
                currency: 'NGN',
                totalMinor: items.reduce(
                  (total, item) => total + item.quantity * item.unitPriceMinor,
                  0,
                ),
                expiresAt: order.expiresAt,
                reservationHeld: false,
                items: {
                  create: items.map(({ sellerId: _sellerId, ...item }) => item),
                },
              },
            });
          }
          const combined = await tx.order.findUniqueOrThrow({
            where: { id: order.id },
            include: orderInclude,
          });
          return { order: combined, isNew: true };
        }
        return { order, isNew: true };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const winner = await this.db.order.findUnique({
          where,
          include: orderInclude,
        });
        if (winner) return this.existingCheckout(winner, requestHash);
      }
      throw error;
    }
    const order = created.order;
    if (!created.isNew) return this.existingCheckout(order, requestHash);
    const payment = order.payments[0];
    const buyer = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    try {
      const url = await this.paystack.initialize({
        email: buyer.email,
        amount: order.totalMinor,
        reference: payment.reference,
        orderId: order.id,
      });
      await this.db.paymentAttempt.update({
        where: { id: payment.id },
        data: { authorizationUrl: url },
      });
      // A webhook might have confirmed payment while initialize was in flight.
      await this.db.paymentAttempt.updateMany({
        where: { id: payment.id, status: 'INITIALIZING' },
        data: { status: 'PENDING' },
      });
    } catch {
      // The provider may have received the request even if the response was lost.
      // Never create another provider transaction automatically after a timeout.
      await this.db.paymentAttempt.updateMany({
        where: { id: payment.id, status: 'INITIALIZING' },
        data: { status: 'UNKNOWN' },
      });
    }
    return this.get(userId, order.id);
  }

  private existingCheckout(order: SavedOrder, requestHash: string) {
    if (order.requestHash !== requestHash)
      throw new ConflictException(
        'This checkout request was already used for different details. Review your existing order or start a new checkout.',
      );
    return this.present(order);
  }

  private presentPart(order: OrderPart) {
    const payment = order.parentOrder?.payments[0] ?? order.payments[0];

    return {
      id: order.id,
      checkoutKey: order.parentOrder?.idempotencyKey ?? order.idempotencyKey,
      checkoutId: order.parentOrderId,
      checkoutTotalMinor: order.parentOrder?.totalMinor ?? order.totalMinor,
      status: order.status,
      currency: order.currency,
      totalMinor: order.totalMinor,
      customerName: order.customerName,
      phoneNumber: order.phoneNumber,
      shippingAddress: order.shippingAddress,
      fulfilmentStatus:
        order.fulfilmentStatus ??
        (order.status === 'PAID' ? 'PENDING_SHIPPING' : null),
      seller: order.seller,
      items: order.items.map(
        ({
          productId,
          title,
          slug,
          quantity,
          unitPriceMinor,
          imageUrl,
          product,
        }) => ({
          productId,
          title,
          slug,
          quantity,
          unitPriceMinor,
          imageUrl: imageUrl ?? product.images[0]?.url ?? null,
          fallbackImageUrl: product.images[0]?.url ?? null,
        }),
      ),
      createdAt: order.createdAt.toISOString(),
      expiresAt: order.expiresAt.toISOString(),
      paidAt: order.paidAt?.toISOString() ?? null,
      mode: 'test',
      fulfilment: order.shippingAddress ? 'DELIVERY' : 'PICKUP',
      shippingMinor: 0,
      payment: payment
        ? {
            reference: payment.reference,
            status: payment.status,
            checkoutUrl:
              order.status === 'PENDING_PAYMENT'
                ? payment.authorizationUrl
                : null,
          }
        : null,
    };
  }

  private present(order: SavedOrder, asSeller = false) {
    return {
      ...this.presentPart(order),
      ...(asSeller
        ? {
            checkoutId: null,
            checkoutTotalMinor: order.totalMinor,
            checkoutKey: undefined,
          }
        : {}),
      orders: order.orders.map((child) => this.presentPart(child)),
    };
  }

  async resume(userId: number, id: string) {
    await this.checkoutProfile(this.db, userId);
    const selected = await this.get(userId, id);
    const order = selected.checkoutId
      ? await this.get(userId, selected.checkoutId)
      : selected;
    if (order.status !== 'PENDING_PAYMENT' || !order.payment?.checkoutUrl)
      throw new ConflictException(
        'This order cannot resume payment. Check its current status.',
      );
    return order;
  }

  async get(userId: number, id: string) {
    await this.expireReservations();
    const order = await this.db.order.findFirst({
      where: { id, userId },
      include: orderInclude,
    });
    if (!order) throw new NotFoundException('Order not found.');
    return this.present(order);
  }

  async list(userId: number, asSeller = false, query = new OrderQueryDto()) {
    await this.expireReservations();
    let sellerId: number | undefined;
    if (asSeller) {
      const seller = await this.db.sellerProfile.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (!seller) throw new NotFoundException('Store not found.');
      sellerId = seller.id;
    }
    const base: Prisma.OrderWhereInput = asSeller
      ? { sellerId, status: { in: ['PAID', 'PAID_REVIEW'] } }
      : { userId, sellerId: { not: null } };
    const status: Prisma.OrderWhereInput =
      query.status === 'ACTION_REQUIRED'
        ? { status: { in: ['EXPIRED', 'CANCELLED', 'PAID_REVIEW'] } }
        : query.status === 'PENDING_PAYMENT'
          ? { status: 'PENDING_PAYMENT' }
          : query.status === 'PENDING_SHIPPING'
            ? {
                status: 'PAID',
                OR: [
                  {
                    fulfilmentStatus: {
                      in: ['ORDER_RECEIVED', 'PENDING_SHIPPING'],
                    },
                  },
                  { fulfilmentStatus: null },
                ],
              }
            : query.status === 'SHIPPED' || query.status === 'DELIVERED'
              ? { status: 'PAID', fulfilmentStatus: query.status }
              : {};
    return snapshot(this.db, async (tx) => {
      const where: Prisma.OrderWhereInput = { AND: [base, status] };
      const [orders, total] = await Promise.all([
        tx.order.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: orderInclude,
        }),
        tx.order.count({ where }),
      ]);
      return pageResult(
        orders.map((order) => this.present(order, asSeller)),
        total,
        query,
      );
    });
  }

  private async checkoutProfile(tx: Prisma.TransactionClient, userId: number) {
    const profile = await tx.userProfile.findUnique({ where: { userId } });
    const required = [
      'firstName',
      'lastName',
      'phoneNumber',
      'address',
      'country',
      'state',
      'city',
    ] as const;
    const missingFields = required.filter((field) => !profile?.[field]?.trim());
    if (
      profile?.phoneNumber &&
      !/^\+?[\d ()-]{7,30}$/.test(profile.phoneNumber)
    )
      missingFields.push('phoneNumber');
    if (missingFields.length || !profile)
      throw new BadRequestException({
        code: 'CHECKOUT_PROFILE_INCOMPLETE',
        message:
          'Add your shipping address and phone number to your profile before paying.',
        missingFields: [...new Set(missingFields)],
      });
    return profile;
  }

  async verifyForUser(userId: number, reference: string) {
    const payment = await this.db.paymentAttempt.findFirst({
      where: { reference, order: { userId } },
    });
    if (!payment) throw new NotFoundException('Payment not found.');
    if (payment.status !== 'SUCCESS') await this.confirm(reference);
    return this.get(userId, payment.orderId);
  }

  async webhook(raw: Buffer, signature?: string, legacySignature?: string) {
    const secret = this.paystack.secret();
    if (
      !validWebhook(
        raw,
        signature,
        legacySignature,
        process.env.PAYSTACK_WEBHOOK_SECRET,
        secret,
      )
    )
      throw new UnauthorizedException(
        'Invalid payment notification signature.',
      );
    let event: {
      event?: string;
      data?: { reference?: unknown; domain?: string };
    };
    try {
      event = JSON.parse(raw.toString('utf8')) as typeof event;
    } catch {
      throw new BadRequestException('Invalid JSON.');
    }
    if (event.event !== 'charge.success') return { received: true };
    if (event.data?.domain !== 'test')
      throw new BadRequestException(
        'Only test payment notifications are accepted.',
      );
    const reference = event.data.reference;
    if (
      typeof reference !== 'string' ||
      !/^forma-[a-f0-9-]{36}$/.test(reference)
    )
      return { received: true };
    const eventId = createHash('sha256').update(raw).digest('hex');
    if (await this.db.paymentEvent.findUnique({ where: { id: eventId } }))
      return { received: true };
    const payment = await this.db.paymentAttempt.findUnique({
      where: { reference },
    });
    if (payment) await this.confirm(reference, eventId);
    return { received: true };
  }

  private async confirm(reference: string, eventId?: string) {
    const verified = await this.paystack.verify(reference);
    await this.applyVerified(reference, verified, eventId);
  }

  async applyVerified(
    reference: string,
    verified: VerifiedPayment,
    eventId?: string,
  ) {
    await transaction(this.db, async (tx) => {
      if (
        eventId &&
        (await tx.paymentEvent.findUnique({ where: { id: eventId } }))
      )
        return;
      const payment = await tx.paymentAttempt.findUnique({
        where: { reference },
        include: { order: { include: { items: true } } },
      });
      if (!payment) throw new NotFoundException('Payment not found.');
      const order = payment.order;
      if (
        verified.reference !== reference ||
        verified.domain !== 'test' ||
        verified.currency !== order.currency ||
        !Number.isSafeInteger(verified.amount) ||
        verified.amount !== order.totalMinor
      )
        throw new ConflictException(
          'Payment details do not match the saved order. Contact support with your order ID.',
        );
      if (verified.status !== 'success') {
        if (payment.status !== 'SUCCESS') {
          const failed = ['failed', 'abandoned', 'reversed'].includes(
            verified.status,
          );
          await tx.paymentAttempt.update({
            where: { id: payment.id },
            data: {
              status: failed ? 'FAILED' : 'PENDING',
              lastCheckedAt: new Date(),
            },
          });
          if (failed && order.status === 'PENDING_PAYMENT')
            await this.release(tx, order, 'CANCELLED');
        }
        return;
      }
      const providerId = String(verified.id);
      if (
        !/^\d+$/.test(providerId) ||
        (typeof verified.id === 'number' && !Number.isSafeInteger(verified.id))
      )
        throw new ConflictException('Invalid provider transaction identifier.');
      if (payment.status !== 'SUCCESS') {
        let fulfil = order.status !== 'PAID' && order.status !== 'PAID_REVIEW';
        // Expired/cancelled checkouts may still be paid. Recheck real stock safely.
        if (!order.reservationHeld && fulfil) {
          for (const item of order.items) {
            const product = await tx.product.findUnique({
              where: { id: item.productId },
            });
            if (
              !product ||
              product.status !== 'ACTIVE' ||
              !product.available ||
              product.stockQuantity - product.reservedQuantity < item.quantity
            )
              fulfil = false;
          }
        }
        if (fulfil) {
          for (const item of order.items) {
            const current = await tx.product.findUniqueOrThrow({
              where: { id: item.productId },
            });
            await tx.product.update({
              where: { id: item.productId },
              data: {
                stockQuantity: { decrement: item.quantity },
                ...(order.reservationHeld
                  ? { reservedQuantity: { decrement: item.quantity } }
                  : {}),
                ...(current.status === 'ACTIVE' &&
                current.stockQuantity === item.quantity
                  ? { status: 'SOLD_OUT' }
                  : {}),
              },
            });
          }
        }
        if (!fulfil && order.reservationHeld)
          await this.release(tx, order, 'CANCELLED');
        await tx.paymentAttempt.update({
          where: { id: payment.id },
          data: {
            status: 'SUCCESS',
            providerTransactionId: providerId,
            lastCheckedAt: new Date(),
          },
        });
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: fulfil ? 'PAID' : 'PAID_REVIEW',
            fulfilmentStatus: fulfil ? 'PENDING_SHIPPING' : null,
            reservationHeld: false,
            paidAt: new Date(),
          },
        });
        const children = await tx.order.findMany({
          where: { parentOrderId: order.id },
          select: { id: true },
        });
        await tx.order.updateMany({
          where: { parentOrderId: order.id },
          data: {
            status: fulfil ? 'PAID' : 'PAID_REVIEW',
            fulfilmentStatus: fulfil ? 'PENDING_SHIPPING' : null,
            reservationHeld: false,
            paidAt: new Date(),
          },
        });
        for (const child of children)
          await this.sellerEmail.queue(tx, child.id);
        if (!children.length) await this.sellerEmail.queue(tx, order.id);
      }
      if (eventId)
        await tx.paymentEvent.create({ data: { id: eventId, reference } });
    });
  }

  private async release(
    tx: Prisma.TransactionClient,
    order: {
      id: string;
      reservationHeld: boolean;
      items: { productId: number; quantity: number }[];
    },
    status: 'EXPIRED' | 'CANCELLED',
  ) {
    if (order.reservationHeld)
      for (const item of order.items)
        await tx.product.update({
          where: { id: item.productId },
          data: { reservedQuantity: { decrement: item.quantity } },
        });
    await tx.order.update({
      where: { id: order.id },
      data: { status, reservationHeld: false },
    });
    await tx.order.updateMany({
      where: { parentOrderId: order.id, status: 'PENDING_PAYMENT' },
      data: { status, reservationHeld: false },
    });
  }

  async expireReservations() {
    const expired = await this.db.order.findMany({
      where: {
        status: 'PENDING_PAYMENT',
        reservationHeld: true,
        expiresAt: { lte: new Date() },
      },
      select: { id: true },
      take: 50,
    });
    for (const item of expired)
      await transaction(this.db, async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: item.id },
          include: { items: true },
        });
        if (
          order?.status === 'PENDING_PAYMENT' &&
          order.reservationHeld &&
          order.expiresAt <= new Date()
        )
          await this.release(tx, order, 'EXPIRED');
      });
  }

  async reconcile() {
    if (this.running || !this.paystack.enabled) return;
    this.running = true;
    try {
      await this.expireReservations();
      const pending = await this.db.paymentAttempt.findMany({
        where: {
          status: { in: ['INITIALIZING', 'PENDING', 'UNKNOWN'] },
          createdAt: {
            lt: new Date(Date.now() - 60_000),
            gt: new Date(Date.now() - 24 * 60 * 60_000),
          },
          OR: [
            { lastCheckedAt: null },
            { lastCheckedAt: { lt: new Date(Date.now() - 5 * 60_000) } },
          ],
        },
        orderBy: [
          { lastCheckedAt: { sort: 'asc', nulls: 'first' } },
          { createdAt: 'asc' },
        ],
        take: 5,
      });
      for (const payment of pending) {
        // Throttle failures as well as successful checks to avoid hammering the API.
        await this.db.paymentAttempt.update({
          where: { id: payment.id },
          data: { lastCheckedAt: new Date() },
        });
        try {
          await this.confirm(payment.reference);
        } catch {
          this.logger.warn(`Payment check deferred for ${payment.reference}`);
        }
      }
    } catch {
      this.logger.warn('Payment reconciliation will retry on the next tick.');
    } finally {
      this.running = false;
    }
  }
}
