import { ForbiddenException } from '@nestjs/common';
import { ProductsService } from './products.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { UploadsService } from '../uploads/uploads.service.js';

const dto = { name: 'Home & living', slug: 'home-living' };
const category = { id: 42, ...dto };
function setup(
  account: { role: string; sellerProfile: { id: number } | null } | null,
) {
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(account) },
    productCategory: { create: vi.fn().mockResolvedValue(category) },
  };
  const service = new ProductsService(
    prisma as unknown as PrismaService,
    {} as UploadsService,
  );
  return { service, prisma };
}

describe('Category creation permissions', () => {
  it('allows a store owner without granting administrator privileges', async () => {
    const { service, prisma } = setup({
      role: 'USER',
      sellerProfile: { id: 7 },
    });
    await expect(service.createCategory(10, dto)).resolves.toEqual(category);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 10 },
      select: { role: true, sellerProfile: { select: { id: true } } },
    });
    expect(prisma.productCategory.create).toHaveBeenCalledWith({
      data: dto,
      select: { id: true, name: true, slug: true },
    });
  });

  it('preserves administrator category creation without requiring a store', async () => {
    const { service } = setup({ role: 'ADMIN', sellerProfile: null });
    await expect(service.createCategory(2, dto)).resolves.toEqual(category);
  });

  it('rejects an account without a store before writing any category', async () => {
    const { service, prisma } = setup({ role: 'USER', sellerProfile: null });
    await expect(service.createCategory(3, dto)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.productCategory.create).not.toHaveBeenCalled();
  });

  it('rejects a missing account before writing any category', async () => {
    const { service, prisma } = setup(null);
    await expect(service.createCategory(999, dto)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.productCategory.create).not.toHaveBeenCalled();
  });
});
