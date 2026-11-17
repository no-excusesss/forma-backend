import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { pageResult } from '../common/validation.js';
import { ratingSummary, snapshot, transaction } from '../common/database.js';
import { publicReviewSelect } from '../common/public-selects.js';
import { activeProductWhere } from '../products/products.service.js';
import type {
  CreateReviewDto,
  ReviewQueryDto,
  UpdateReviewDto,
} from './dto/review.dto.js';

type Kind = 'product' | 'seller';

@Injectable()
export class ReviewsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async target(tx: Prisma.TransactionClient, kind: Kind, id: number) {
    if (kind === 'product') {
      const product = await tx.product.findFirst({
        where: { id, ...activeProductWhere },
        select: { seller: { select: { userId: true } } },
      });
      if (!product) throw new NotFoundException('Active product not found.');
      return product.seller.userId;
    }
    const seller = await tx.sellerProfile.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!seller) throw new NotFoundException('Seller not found.');
    return seller.userId;
  }

  create(
    kind: Kind,
    targetId: number,
    reviewerId: number,
    dto: CreateReviewDto,
  ) {
    return transaction(this.prisma, async (tx) => {
      const ownerId = await this.target(tx, kind, targetId);
      if (ownerId === reviewerId)
        throw new ForbiddenException(
          'You cannot review yourself or your own products.',
        );
      if (kind === 'product')
        return tx.productReview.create({
          data: { ...dto, productId: targetId, reviewerId },
          select: { ...publicReviewSelect, productId: true },
        });
      return tx.sellerReview.create({
        data: { ...dto, sellerId: targetId, reviewerId },
        select: { ...publicReviewSelect, sellerId: true },
      });
    });
  }

  update(kind: Kind, id: number, reviewerId: number, dto: UpdateReviewDto) {
    return transaction(this.prisma, async (tx) => {
      if (kind === 'product') {
        const review = await tx.productReview.findUnique({ where: { id } });
        if (!review) throw new NotFoundException('Review not found.');
        if (review.reviewerId !== reviewerId)
          throw new ForbiddenException('You can only modify your own reviews.');
        await this.target(tx, kind, review.productId);
        return tx.productReview.update({
          where: { id },
          data: dto,
          select: { ...publicReviewSelect, productId: true },
        });
      }
      const review = await tx.sellerReview.findUnique({ where: { id } });
      if (!review) throw new NotFoundException('Review not found.');
      if (review.reviewerId !== reviewerId)
        throw new ForbiddenException('You can only modify your own reviews.');
      return tx.sellerReview.update({
        where: { id },
        data: dto,
        select: { ...publicReviewSelect, sellerId: true },
      });
    });
  }

  remove(kind: Kind, id: number, reviewerId: number) {
    return transaction(this.prisma, async (tx) => {
      const review =
        kind === 'product'
          ? await tx.productReview.findUnique({ where: { id } })
          : await tx.sellerReview.findUnique({ where: { id } });
      if (!review) throw new NotFoundException('Review not found.');
      if (review.reviewerId !== reviewerId)
        throw new ForbiddenException('You can only delete your own reviews.');
      if (kind === 'product') await tx.productReview.delete({ where: { id } });
      else await tx.sellerReview.delete({ where: { id } });
      return { id, deleted: true };
    });
  }

  detail(kind: Kind, id: number) {
    return snapshot(this.prisma, async (tx) => {
      if (kind === 'product') {
        const review = await tx.productReview.findUnique({
          where: { id },
          select: { ...publicReviewSelect, productId: true },
        });
        if (!review) throw new NotFoundException('Review not found.');
        await this.target(tx, kind, review.productId);
        return review;
      }
      const review = await tx.sellerReview.findUnique({
        where: { id },
        select: { ...publicReviewSelect, sellerId: true },
      });
      if (!review) throw new NotFoundException('Review not found.');
      return review;
    });
  }

  private async summary(tx: Prisma.TransactionClient, kind: Kind, id: number) {
    const rows =
      kind === 'product'
        ? await tx.productReview.groupBy({
            by: ['rating'],
            where: { productId: id },
            _count: { _all: true },
          })
        : await tx.sellerReview.groupBy({
            by: ['rating'],
            where: { sellerId: id },
            _count: { _all: true },
          });
    return ratingSummary(rows);
  }

  list(kind: Kind, target: number | string, query: ReviewQueryDto) {
    return snapshot(this.prisma, async (tx) => {
      let id: number;
      if (typeof target === 'string') {
        const seller = await tx.sellerProfile.findUnique({
          where: { slug: target.toLowerCase() },
          select: { id: true },
        });
        if (!seller) throw new NotFoundException('Seller not found.');
        id = seller.id;
      } else id = target;
      await this.target(tx, kind, id);
      const rating = query.rating === undefined ? {} : { rating: query.rating };
      const order = query.sort === 'oldest' ? 'asc' : 'desc';
      const paging = {
        take: query.limit,
        skip: (query.page - 1) * query.limit,
        orderBy: [{ createdAt: order }, { id: order }],
      } satisfies Pick<
        Prisma.ProductReviewFindManyArgs,
        'take' | 'skip' | 'orderBy'
      >;
      let items;
      let total;
      if (kind === 'product') {
        const where = { productId: id, ...rating };
        total = await tx.productReview.count({ where });
        items = await tx.productReview.findMany({
          where,
          ...paging,
          select: { ...publicReviewSelect, productId: true },
        });
      } else {
        const where = { sellerId: id, ...rating };
        total = await tx.sellerReview.count({ where });
        items = await tx.sellerReview.findMany({
          where,
          ...paging,
          select: { ...publicReviewSelect, sellerId: true },
        });
      }
      return {
        ...pageResult<(typeof items)[number]>(items, total, query),
        ratings: await this.summary(tx, kind, id),
      };
    });
  }

  mine(kind: Kind, reviewerId: number, query: ReviewQueryDto) {
    return snapshot(this.prisma, async (tx) => {
      const where = {
        reviewerId,
        ...(query.rating === undefined ? {} : { rating: query.rating }),
      };
      const order = query.sort === 'oldest' ? 'asc' : 'desc';
      if (kind === 'product') {
        const total = await tx.productReview.count({ where });
        const items = await tx.productReview.findMany({
          where,
          select: {
            ...publicReviewSelect,
            product: {
              select: { id: true, slug: true, title: true, status: true },
            },
          },
          orderBy: [{ createdAt: order }, { id: order }],
          take: query.limit,
          skip: (query.page - 1) * query.limit,
        });
        return pageResult(items, total, query);
      }
      const total = await tx.sellerReview.count({ where });
      const items = await tx.sellerReview.findMany({
        where,
        select: {
          ...publicReviewSelect,
          seller: { select: { id: true, slug: true, displayName: true } },
        },
        orderBy: [{ createdAt: order }, { id: order }],
        take: query.limit,
        skip: (query.page - 1) * query.limit,
      });
      return pageResult(items, total, query);
    });
  }
}
