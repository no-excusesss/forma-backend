import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { CategoriesController } from './categories.controller.js';
import { ProductsService } from './products.service.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';

const origin = 'http://localhost:3101';
const dto = { name: 'Home & living', slug: 'home-living' };
const category = { id: 42, ...dto };
let app: INestApplication;
let accountId: number | null = 10;
const create = vi.fn().mockResolvedValue(category);
const accounts: Record<
  number,
  { role: string; sellerProfile: { id: number } | null }
> = {
  10: { role: 'USER', sellerProfile: { id: 7 } },
  20: { role: 'USER', sellerProfile: null },
  30: { role: 'ADMIN', sellerProfile: null },
};

beforeAll(async () => {
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('BETTER_AUTH_TRUSTED_ORIGINS', origin);
  const module = await Test.createTestingModule({
    controllers: [CategoriesController],
    providers: [
      ProductsService,
      SessionAuthGuard,
      {
        provide: AuthService,
        useValue: {
          auth: {
            api: {
              getSession: vi.fn(async () =>
                accountId ? { user: { id: String(accountId) } } : null,
              ),
            },
          },
        },
      },
      {
        provide: PrismaService,
        useValue: {
          user: {
            findUnique: vi.fn(
              async ({ where }: { where: { id: number } }) =>
                accounts[where.id] || null,
            ),
          },
          productCategory: {
            create,
            findMany: vi.fn().mockResolvedValue([category]),
          },
        },
      },
      { provide: UploadsService, useValue: {} },
    ],
  }).compile();
  app = module.createNestApplication();
  await app.init();
});
beforeEach(() => {
  accountId = 10;
  create.mockClear();
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});

describe('Category endpoint authorization', () => {
  it('allows public browsing without a session', async () => {
    accountId = null;
    const response = await request(app.getHttpServer())
      .get('/product-categories')
      .expect(200);
    expect(response.body).toEqual([category]);
  });
  it('requires a real session for creation', async () => {
    accountId = null;
    await request(app.getHttpServer())
      .post('/product-categories')
      .set('Origin', origin)
      .send(dto)
      .expect(401);
    expect(create).not.toHaveBeenCalled();
  });
  it('keeps Origin protection for store owners', async () => {
    await request(app.getHttpServer())
      .post('/product-categories')
      .send(dto)
      .expect(403);
    await request(app.getHttpServer())
      .post('/product-categories')
      .set('Origin', 'https://untrusted.example')
      .send(dto)
      .expect(403);
    expect(create).not.toHaveBeenCalled();
  });
  it('lets a store owner create the first category', async () => {
    const response = await request(app.getHttpServer())
      .post('/product-categories')
      .set('Origin', origin)
      .send(dto)
      .expect(201);
    expect(response.body).toEqual(category);
  });
  it('keeps accounts without stores out of category creation', async () => {
    accountId = 20;
    await request(app.getHttpServer())
      .post('/product-categories')
      .set('Origin', origin)
      .send(dto)
      .expect(403);
    expect(create).not.toHaveBeenCalled();
  });
  it('preserves administrator access', async () => {
    accountId = 30;
    await request(app.getHttpServer())
      .post('/product-categories')
      .set('Origin', origin)
      .send(dto)
      .expect(201);
  });
  it('rejects attempts to submit another seller identity', async () => {
    await request(app.getHttpServer())
      .post('/product-categories')
      .set('Origin', origin)
      .send({ ...dto, userId: 999, sellerId: 999 })
      .expect(400);
    expect(create).not.toHaveBeenCalled();
  });
});
