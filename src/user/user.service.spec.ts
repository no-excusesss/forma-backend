import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { UserService } from './user.service.js';

describe('UserService', () => {
  let service: UserService;
  const prisma = { user: { findMany: vi.fn() } };

  beforeEach(async () => {
    prisma.user.findMany.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      providers: [UserService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  it('returns database users ordered by ID when no name is supplied', async () => {
    const users = [{ id: 10, name: 'Database User' }];
    prisma.user.findMany.mockResolvedValue(users);

    await expect(service.getUsers()).resolves.toEqual(users);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: {},
      orderBy: { id: 'asc' },
      select: { id: true, name: true },
    });
  });

  it('uses a case-insensitive substring filter for a supplied name', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 7, name: 'damilola' }]);

    await expect(service.getUsers('DAMI')).resolves.toEqual([
      { id: 7, name: 'damilola' },
    ]);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { name: { contains: 'DAMI', mode: 'insensitive' } },
      orderBy: { id: 'asc' },
      select: { id: true, name: true },
    });
  });

  it('returns an empty array when there are no matching users', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await expect(service.getUsers('unknown')).resolves.toEqual([]);
  });

  it('propagates database errors instead of returning sample users', async () => {
    const error = new Error('Database unavailable');
    prisma.user.findMany.mockRejectedValue(error);

    await expect(service.getUsers()).rejects.toBe(error);
  });
});
