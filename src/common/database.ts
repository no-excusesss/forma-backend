import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

export async function transaction<T>(
  prisma: PrismaService,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(action, {
        isolationLevel: 'Serializable',
        maxWait: 10_000,
        timeout: 20_000,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034' &&
        attempt < 3
      )
        continue;
      throw error;
    }
  }
}

export const snapshot = <T>(
  prisma: PrismaService,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
) =>
  prisma.$transaction(action, {
    isolationLevel: 'RepeatableRead',
    maxWait: 10_000,
    timeout: 20_000,
  });

export function ratingSummary(
  rows: { rating: number; _count: { _all: number } }[],
) {
  const distribution: Record<string, number> = {
    '1': 0,
    '2': 0,
    '3': 0,
    '4': 0,
    '5': 0,
  };
  let totalReviews = 0;
  let sum = 0;
  for (const row of rows) {
    distribution[row.rating] = row._count._all;
    totalReviews += row._count._all;
    sum += row.rating * row._count._all;
  }
  return {
    averageRating: totalReviews
      ? Math.round((sum / totalReviews) * 100) / 100
      : 0,
    totalReviews,
    ratingDistribution: distribution,
  };
}
