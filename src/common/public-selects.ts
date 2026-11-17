import type { Prisma } from '../generated/prisma/client.js';

export const publicSellerSelect = {
  id: true,
  displayName: true,
  slug: true,
  description: true,
  logoUrl: true,
  bannerUrl: true,
  country: true,
  state: true,
  city: true,
  verificationStatus: true,
  createdAt: true,
} as const;

export const publicProductSelect = {
  id: true,
  title: true,
  slug: true,
  description: true,
  shortDescription: true,
  price: true,
  currency: true,
  discountPrice: true,
  brand: true,
  condition: true,
  stockQuantity: true,
  available: true,
  status: true,
  country: true,
  state: true,
  city: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true, slug: true } },
  seller: {
    select: {
      id: true,
      displayName: true,
      slug: true,
      logoUrl: true,
      verificationStatus: true,
    },
  },
  images: {
    select: { id: true, url: true, sortOrder: true },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ProductSelect;

export const publicReviewSelect = {
  id: true,
  rating: true,
  title: true,
  comment: true,
  createdAt: true,
  updatedAt: true,
  reviewer: {
    select: {
      name: true,
      image: true,
      profile: { select: { username: true } },
    },
  },
} as const;
