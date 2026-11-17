import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { ratingSummary, snapshot, transaction } from '../common/database.js';
import { publicSellerSelect } from '../common/public-selects.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { SellerVerificationStatus } from '../generated/prisma/enums.js';
import type { CreateSellerDto, UpdateSellerDto } from './dto/seller.dto.js';

@Injectable()
export class SellersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UploadsService) private readonly uploads: UploadsService,
  ) {}

  async create(userId: number, dto: CreateSellerDto) {
    if (
      await this.prisma.sellerProfile.findUnique({
        where: { userId },
        select: { id: true },
      })
    )
      throw new ConflictException('You already have a seller profile.');
    await this.prisma.sellerProfile.create({ data: { ...dto, userId } });
    return this.mine(userId);
  }

  private async statistics(tx: Prisma.TransactionClient, sellerId: number) {
    const groups = await tx.sellerReview.groupBy({
      by: ['rating'],
      where: { sellerId },
      _count: { _all: true },
    });
    const activeProducts = await tx.product.count({
      where: {
        sellerId,
        status: 'ACTIVE',
        available: true,
        stockQuantity: { gt: 0 },
      },
    });
    return { ...ratingSummary(groups), activeProducts };
  }

  async mine(userId: number) {
    return snapshot(this.prisma, async (tx) => {
      const seller = await tx.sellerProfile.findUnique({ where: { userId } });
      if (!seller)
        throw new NotFoundException('Create your seller profile first.');
      const { logoKey: _logo, bannerKey: _banner, ...data } = seller;
      const statusCounts = await tx.product.groupBy({
        by: ['status'],
        where: { sellerId: seller.id },
        _count: { _all: true },
      });
      return {
        ...data,
        statistics: {
          ...(await this.statistics(tx, seller.id)),
          productsByStatus: Object.fromEntries(
            statusCounts.map((group) => [group.status, group._count._all]),
          ),
        },
      };
    });
  }

  async update(userId: number, dto: UpdateSellerDto) {
    const seller = await this.prisma.sellerProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!seller)
      throw new NotFoundException('Create your seller profile first.');
    await this.prisma.sellerProfile.update({ where: { userId }, data: dto });
    return this.mine(userId);
  }

  async storefront(slug: string) {
    return snapshot(this.prisma, async (tx) => {
      const seller = await tx.sellerProfile.findUnique({
        where: { slug: slug.toLowerCase() },
        select: publicSellerSelect,
      });
      if (!seller) throw new NotFoundException('Seller not found.');
      return { ...seller, statistics: await this.statistics(tx, seller.id) };
    });
  }

  async verify(sellerId: number, verificationStatus: SellerVerificationStatus) {
    const seller = await this.prisma.sellerProfile.update({
      where: { id: sellerId },
      data: { verificationStatus },
      select: publicSellerSelect,
    });
    return seller;
  }

  async image(
    userId: number,
    kind: 'logo' | 'banner',
    file?: Express.Multer.File,
  ) {
    if (
      !(await this.prisma.sellerProfile.findUnique({
        where: { userId },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Create your seller profile first.');
    const image = await this.uploads.save(file);
    let oldKey: string | null;
    try {
      oldKey = await transaction(this.prisma, async (tx) => {
        const seller = await tx.sellerProfile.findUniqueOrThrow({
          where: { userId },
        });
        await tx.sellerProfile.update({
          where: { userId },
          data:
            kind === 'logo'
              ? { logoUrl: image.url, logoKey: image.key }
              : { bannerUrl: image.url, bannerKey: image.key },
        });
        return kind === 'logo' ? seller.logoKey : seller.bannerKey;
      });
    } catch (error) {
      await this.uploads.cleanup([image.key]);
      throw error;
    }
    await this.uploads.cleanup([oldKey]);
    return this.mine(userId);
  }

  async removeImage(userId: number, kind: 'logo' | 'banner') {
    const key = await transaction(this.prisma, async (tx) => {
      const seller = await tx.sellerProfile.findUnique({ where: { userId } });
      if (!seller) throw new NotFoundException('Seller not found.');
      await tx.sellerProfile.update({
        where: { userId },
        data:
          kind === 'logo'
            ? { logoKey: null, logoUrl: null }
            : { bannerKey: null, bannerUrl: null },
      });
      return kind === 'logo' ? seller.logoKey : seller.bannerKey;
    });
    await this.uploads.cleanup([key]);
    return this.mine(userId);
  }
}
