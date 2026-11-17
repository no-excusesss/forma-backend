import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import type { ProductStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { MAX_PRODUCT_IMAGES } from '../uploads/upload.options.js';
import { publicProductSelect } from '../common/public-selects.js';
import { ratingSummary, snapshot, transaction } from '../common/database.js';
import { pageResult } from '../common/validation.js';
import type {
  CreateCategoryDto,
  CreateProductDto,
  OwnProductQueryDto,
  ProductQueryDto,
  UpdateProductDto,
} from './dto/product.dto.js';

export const activeProductWhere = {
  status: 'ACTIVE',
  available: true,
  stockQuantity: { gt: 0 },
} satisfies Prisma.ProductWhereInput;
const literalSearch = (value: string) => value.replace(/[\\%_]/g, '\\$&');

function validatePrice(price: Prisma.Decimal, discount: Prisma.Decimal | null) {
  if (
    price.isNegative() ||
    (discount && (discount.isNegative() || discount.gt(price)))
  )
    throw new BadRequestException(
      'Prices cannot be negative and discountPrice cannot exceed price.',
    );
}

@Injectable()
export class ProductsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UploadsService) private readonly uploads: UploadsService,
  ) {}

  categories() {
    return this.prisma.productCategory.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, slug: true },
    });
  }
  async discovery() {
    const categories = await this.prisma.productCategory.findMany({
      where: { products: { some: activeProductWhere } },
      select: {
        id: true,
        name: true,
        slug: true,
        _count: { select: { products: { where: activeProductWhere } } },
        products: {
          where: activeProductWhere,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 6,
          select: {
            id: true,
            title: true,
            slug: true,
            price: true,
            discountPrice: true,
            currency: true,
            images: {
              orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
              take: 1,
              select: { url: true },
            },
            seller: { select: { displayName: true, slug: true } },
          },
        },
      },
    });
    for (let i = categories.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [categories[i], categories[j]] = [categories[j], categories[i]];
    }
    return categories.map(({ _count, ...category }) => ({
      ...category,
      productCount: _count.products,
    }));
  }
  async createCategory(userId: number, dto: CreateCategoryDto) {
    const account = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, sellerProfile: { select: { id: true } } },
    });
    if (!account || (account.role !== 'ADMIN' && !account.sellerProfile)) {
      throw new ForbiddenException(
        'Create a store before adding product categories.',
      );
    }
    return this.prisma.productCategory.create({
      data: dto,
      select: { id: true, name: true, slug: true },
    });
  }

  private async seller(tx: Prisma.TransactionClient, userId: number) {
    const seller = await tx.sellerProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!seller)
      throw new ForbiddenException(
        'Create a seller profile before managing products.',
      );
    return seller;
  }

  private async owned(
    tx: Prisma.TransactionClient,
    id: number,
    userId: number,
  ) {
    const product = await tx.product.findUnique({
      where: { id },
      include: { seller: { select: { userId: true } } },
    });
    if (!product) throw new NotFoundException('Product not found.');
    if (product.seller.userId !== userId)
      throw new ForbiddenException('You can only manage your own products.');
    return product;
  }

  async create(
    userId: number,
    dto: CreateProductDto,
    files: Express.Multer.File[] = [],
  ) {
    await this.seller(this.prisma, userId);
    const images = await this.uploads.saveMany(files);
    let id: number;
    try {
      id = await transaction(this.prisma, async (tx) => {
        const seller = await this.seller(tx, userId);
        if (
          !(await tx.productCategory.findUnique({
            where: { id: dto.categoryId },
            select: { id: true },
          }))
        )
          throw new NotFoundException('Category not found.');
        const price = new Prisma.Decimal(dto.price);
        const discountPrice =
          dto.discountPrice == null
            ? null
            : new Prisma.Decimal(dto.discountPrice);
        validatePrice(price, discountPrice);
        let status = dto.status ?? 'DRAFT';
        if (status === 'ACTIVE' && dto.stockQuantity === 0) status = 'SOLD_OUT';
        if (status === 'SOLD_OUT' && dto.stockQuantity > 0)
          throw new BadRequestException(
            'SOLD_OUT products must have zero stock.',
          );
        const slug =
          dto.slug ??
          `${
            dto.title
              .normalize('NFKD')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '')
              .slice(0, 70)
              .replace(/-+$/, '') || 'product'
          }-${randomUUID().slice(0, 8)}`;
        const product = await tx.product.create({
          data: {
            ...dto,
            slug,
            price,
            discountPrice,
            status,
            sellerId: seller.id,
            images: {
              create: images.map((image, index) => ({
                url: image.url,
                storageKey: image.key,
                sortOrder: index,
              })),
            },
          },
          select: { id: true },
        });
        return product.id;
      });
    } catch (error) {
      await this.uploads.cleanup(images.map((image) => image.key));
      throw error;
    }
    return this.getMine(id, userId);
  }

  async update(
    id: number,
    userId: number,
    dto: UpdateProductDto,
    files: Express.Multer.File[] = [],
  ) {
    await this.owned(this.prisma, id, userId);
    const images = await this.uploads.saveMany(files);
    try {
      await transaction(this.prisma, async (tx) => {
        const current = await this.owned(tx, id, userId);
        if (
          dto.categoryId !== undefined &&
          !(await tx.productCategory.findUnique({
            where: { id: dto.categoryId },
            select: { id: true },
          }))
        )
          throw new NotFoundException('Category not found.');
        const price =
          dto.price === undefined
            ? current.price
            : new Prisma.Decimal(dto.price);
        const discountPrice =
          dto.discountPrice === undefined
            ? current.discountPrice
            : dto.discountPrice === null
              ? null
              : new Prisma.Decimal(dto.discountPrice);
        validatePrice(price, discountPrice);
        const stockQuantity = dto.stockQuantity ?? current.stockQuantity;
        if (stockQuantity < current.reservedQuantity)
          throw new BadRequestException(
            'Stock cannot be lower than the quantity held by pending checkouts.',
          );
        let status: ProductStatus = dto.status ?? current.status;
        if (status === 'ACTIVE' && stockQuantity === 0) status = 'SOLD_OUT';
        if (
          dto.status === undefined &&
          current.status === 'SOLD_OUT' &&
          stockQuantity > 0
        )
          status = 'ACTIVE';
        if (status === 'SOLD_OUT' && stockQuantity > 0)
          throw new BadRequestException(
            'SOLD_OUT products must have zero stock.',
          );
        const count = await tx.productImage.count({ where: { productId: id } });
        if (count + images.length > MAX_PRODUCT_IMAGES)
          throw new BadRequestException(
            `A product can have at most ${MAX_PRODUCT_IMAGES} images.`,
          );
        const last = await tx.productImage.aggregate({
          where: { productId: id },
          _max: { sortOrder: true },
        });
        await tx.product.update({
          where: { id },
          data: {
            ...dto,
            price,
            discountPrice,
            status,
            stockQuantity,
            images: {
              create: images.map((image, index) => ({
                url: image.url,
                storageKey: image.key,
                sortOrder: (last._max.sortOrder ?? -1) + index + 1,
              })),
            },
          },
        });
      });
    } catch (error) {
      await this.uploads.cleanup(images.map((image) => image.key));
      throw error;
    }
    return this.getMine(id, userId);
  }

  async archive(id: number, userId: number) {
    await transaction(this.prisma, async (tx) => {
      await this.owned(tx, id, userId);
      await tx.product.update({
        where: { id },
        data: { status: 'ARCHIVED', available: false },
      });
    });
    return { id, status: 'ARCHIVED' };
  }

  private where(query: ProductQueryDto): Prisma.ProductWhereInput {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      new Prisma.Decimal(query.minPrice).gt(query.maxPrice)
    )
      throw new BadRequestException('minPrice cannot exceed maxPrice.');
    return {
      ...(query.search
        ? {
            OR: [
              {
                title: {
                  contains: literalSearch(query.search),
                  mode: 'insensitive',
                },
              },
              {
                description: {
                  contains: literalSearch(query.search),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.category ? { category: { slug: query.category } } : {}),
      ...(query.sellerId ? { sellerId: query.sellerId } : {}),
      ...(query.condition ? { condition: query.condition } : {}),
      ...(query.minPrice !== undefined || query.maxPrice !== undefined
        ? {
            price: {
              ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
              ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
            },
          }
        : {}),
      ...(query.country
        ? { country: { equals: query.country, mode: 'insensitive' } }
        : {}),
      ...(query.state
        ? { state: { equals: query.state, mode: 'insensitive' } }
        : {}),
      ...(query.city
        ? { city: { equals: query.city, mode: 'insensitive' } }
        : {}),
    };
  }

  private order(
    query: ProductQueryDto,
  ): Prisma.ProductOrderByWithRelationInput[] {
    switch (query.sort) {
      case 'oldest':
        return [{ createdAt: 'asc' }, { id: 'asc' }];
      case 'price_asc':
        return [{ price: 'asc' }, { id: 'asc' }];
      case 'price_desc':
        return [{ price: 'desc' }, { id: 'asc' }];
      default:
        return [{ createdAt: 'desc' }, { id: 'desc' }];
    }
  }

  private async listing(
    tx: Prisma.TransactionClient,
    query: ProductQueryDto,
    scope: Prisma.ProductWhereInput,
  ) {
    const where = { AND: [this.where(query), scope] };
    const total = await tx.product.count({ where });
    const products = await tx.product.findMany({
      where,
      select: publicProductSelect,
      orderBy: this.order(query),
      take: query.limit,
      skip: (query.page - 1) * query.limit,
    });
    const ratings = await tx.productReview.groupBy({
      by: ['productId'],
      where: { productId: { in: products.map((product) => product.id) } },
      _avg: { rating: true },
      _count: { _all: true },
    });
    const byId = new Map(ratings.map((rating) => [rating.productId, rating]));
    return pageResult(
      products.map((product) => ({
        ...product,
        ratings: {
          averageRating:
            Math.round((byId.get(product.id)?._avg.rating ?? 0) * 100) / 100,
          totalReviews: byId.get(product.id)?._count._all ?? 0,
        },
      })),
      total,
      query,
    );
  }

  list(query: ProductQueryDto) {
    return snapshot(this.prisma, (tx) =>
      this.listing(tx, query, activeProductWhere),
    );
  }

  mine(userId: number, query: OwnProductQueryDto) {
    return snapshot(this.prisma, async (tx) => {
      const seller = await this.seller(tx, userId);
      return this.listing(tx, query, {
        sellerId: seller.id,
        ...(query.status ? { status: query.status } : {}),
      });
    });
  }

  forSeller(slug: string, query: ProductQueryDto) {
    return snapshot(this.prisma, async (tx) => {
      const seller = await tx.sellerProfile.findUnique({
        where: { slug: slug.toLowerCase() },
        select: { id: true },
      });
      if (!seller) throw new NotFoundException('Seller not found.');
      return this.listing(
        tx,
        { ...query, sellerId: seller.id },
        { ...activeProductWhere, sellerId: seller.id },
      );
    });
  }

  detail(where: { id: number } | { slug: string }) {
    return snapshot(this.prisma, async (tx) => {
      const product = await tx.product.findFirst({
        where: { ...where, ...activeProductWhere },
        select: publicProductSelect,
      });
      if (!product) throw new NotFoundException('Active product not found.');
      const rows = await tx.productReview.groupBy({
        by: ['rating'],
        where: { productId: product.id },
        _count: { _all: true },
      });
      const ratings = ratingSummary(rows);
      return { ...product, ratings };
    });
  }

  getMine(id: number, userId: number) {
    return snapshot(this.prisma, async (tx) => {
      await this.owned(tx, id, userId);
      return tx.product.findUniqueOrThrow({
        where: { id },
        select: publicProductSelect,
      });
    });
  }

  related(id: number, query: ProductQueryDto) {
    return snapshot(this.prisma, async (tx) => {
      const product = await tx.product.findFirst({
        where: { id, ...activeProductWhere },
        select: { categoryId: true },
      });
      if (!product) throw new NotFoundException('Active product not found.');
      return this.listing(
        tx,
        { ...query, categoryId: product.categoryId },
        { ...activeProductWhere, id: { not: id } },
      );
    });
  }

  async addImages(
    id: number,
    userId: number,
    files: Express.Multer.File[] = [],
  ) {
    if (!files.length)
      throw new BadRequestException('At least one image is required.');
    return this.update(id, userId, {}, files);
  }

  async removeImage(id: number, imageId: number, userId: number) {
    const key = await transaction(this.prisma, async (tx) => {
      await this.owned(tx, id, userId);
      const image = await tx.productImage.findFirst({
        where: { id: imageId, productId: id },
      });
      if (!image) throw new NotFoundException('Product image not found.');
      await tx.productImage.delete({ where: { id: imageId } });
      return image.storageKey;
    });
    await this.uploads.cleanup([key]);
    return { id: imageId, removed: true };
  }
}
