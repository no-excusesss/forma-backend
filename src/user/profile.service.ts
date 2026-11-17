import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { transaction } from '../common/database.js';
import type { CreateProfileDto, UpdateProfileDto } from './dto/profile.dto.js';

const ownerInclude = {
  user: {
    select: {
      email: true,
      image: true,
      createdAt: true,
      sellerProfile: {
        select: { id: true, slug: true, verificationStatus: true },
      },
    },
  },
} as const;

@Injectable()
export class ProfileService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UploadsService) private readonly uploads: UploadsService,
  ) {}

  private data(dto: CreateProfileDto | UpdateProfileDto) {
    const { dateOfBirth, ...data } = dto;
    if (
      dateOfBirth &&
      (dateOfBirth > new Date().toISOString().slice(0, 10) ||
        dateOfBirth < '1900-01-01')
    ) {
      throw new BadRequestException(
        'Date of birth must be between 1900-01-01 and today.',
      );
    }
    return {
      ...data,
      ...(dateOfBirth !== undefined
        ? {
            dateOfBirth: dateOfBirth
              ? new Date(`${dateOfBirth}T00:00:00Z`)
              : null,
          }
        : {}),
    };
  }

  async create(userId: number, dto: CreateProfileDto) {
    await transaction(this.prisma, async (tx) => {
      if (await tx.userProfile.findUnique({ where: { userId } }))
        throw new ConflictException('You already have a profile.');
      await tx.userProfile.create({
        data: {
          ...this.data(dto),
          firstName: dto.firstName,
          lastName: dto.lastName,
          username: dto.username,
          userId,
        },
      });
      await tx.user.update({
        where: { id: userId },
        data: { name: `${dto.firstName} ${dto.lastName}` },
      });
    });
    return this.mine(userId);
  }

  async mine(userId: number) {
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
      include: ownerInclude,
    });
    if (!profile) throw new NotFoundException('Create your profile first.');
    const { pictureKey: _key, user, ...data } = profile;
    const required = [
      'firstName',
      'lastName',
      'username',
      'phoneNumber',
      'nationality',
      'country',
      'state',
      'city',
      'preferredLanguage',
    ] as const;
    const missingFields: string[] = required.filter((field) => !profile[field]);
    if (!user.image) missingFields.push('profilePicture');
    return {
      ...data,
      email: user.email,
      profilePicture: user.image,
      accountCreatedAt: user.createdAt,
      isSeller: !!user.sellerProfile,
      seller: user.sellerProfile,
      completion: { complete: missingFields.length === 0, missingFields },
    };
  }

  async update(userId: number, dto: UpdateProfileDto) {
    await transaction(this.prisma, async (tx) => {
      const current = await tx.userProfile.findUnique({ where: { userId } });
      if (!current) throw new NotFoundException('Create your profile first.');
      const profile = await tx.userProfile.update({
        where: { userId },
        data: this.data(dto),
      });
      if (dto.firstName !== undefined || dto.lastName !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: { name: `${profile.firstName} ${profile.lastName}` },
        });
      }
    });
    return this.mine(userId);
  }

  async publicProfile(username: string) {
    const profile = await this.prisma.userProfile.findUnique({
      where: { username: username.toLowerCase() },
      select: {
        firstName: true,
        lastName: true,
        username: true,
        bio: true,
        country: true,
        city: true,
        preferredLanguage: true,
        user: {
          select: {
            image: true,
            createdAt: true,
            sellerProfile: {
              select: {
                slug: true,
                displayName: true,
                verificationStatus: true,
              },
            },
          },
        },
      },
    });
    if (!profile) throw new NotFoundException('Profile not found.');
    const { user, ...data } = profile;
    return {
      ...data,
      profilePicture: user.image,
      accountCreatedAt: user.createdAt,
      isSeller: !!user.sellerProfile,
      seller: user.sellerProfile,
    };
  }

  async picture(userId: number, file?: Express.Multer.File) {
    if (
      !(await this.prisma.userProfile.findUnique({
        where: { userId },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Create your profile first.');
    const image = await this.uploads.save(file);
    let oldKey: string | null;
    try {
      oldKey = await transaction(this.prisma, async (tx) => {
        const profile = await tx.userProfile.findUniqueOrThrow({
          where: { userId },
        });
        await tx.userProfile.update({
          where: { userId },
          data: { pictureKey: image.key },
        });
        await tx.user.update({
          where: { id: userId },
          data: { image: image.url },
        });
        return profile.pictureKey;
      });
    } catch (error) {
      await this.uploads.cleanup([image.key]);
      throw error;
    }
    await this.uploads.cleanup([oldKey]);
    return this.mine(userId);
  }

  async removePicture(userId: number) {
    const key = await transaction(this.prisma, async (tx) => {
      const profile = await tx.userProfile.findUnique({ where: { userId } });
      if (!profile) throw new NotFoundException('Profile not found.');
      await tx.userProfile.update({
        where: { userId },
        data: { pictureKey: null },
      });
      await tx.user.update({ where: { id: userId }, data: { image: null } });
      return profile.pictureKey;
    });
    await this.uploads.cleanup([key]);
    return this.mine(userId);
  }
}
