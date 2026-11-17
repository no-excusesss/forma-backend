import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe.sequential(
  'Marketplace API with real PostgreSQL and Better Auth sessions',
  () => {
    let app: NestExpressApplication;
    let db: PrismaService;
    let seller: ReturnType<typeof request.agent>;
    let buyer: ReturnType<typeof request.agent>;
    let other: ReturnType<typeof request.agent>;
    const prefix = `market-${randomUUID().slice(0, 8)}`;
    const emails = [0, 1, 2].map((i) => `${prefix}-${i}@example.com`);
    const userIds: number[] = [];
    const categoryIds: number[] = [];
    let directory: string;
    let origin: string;
    let png: Buffer;
    let sellerId: number;
    let otherSellerId: number;
    let categoryId: number;
    let productId: number;
    let relatedId: number;
    let draftId: number;
    let longDraftId: number;
    let reviewId: number;
    let otherReviewId: number;
    let sellerReviewId: number;
    let imageId: number;
    const change = (
      agent: ReturnType<typeof request.agent>,
      method: 'post' | 'patch' | 'delete',
      path: string,
    ) => agent[method](path).set('Origin', origin);
    const profile = () => ({
      firstName: 'Ada',
      lastName: 'Obi',
      username: prefix.replaceAll('-', '_'),
      phoneNumber: '+2348012345678',
      bio: 'A public biography.',
      dateOfBirth: '1995-01-01',
      nationality: 'Nigeria',
      country: 'Nigeria',
      state: 'Lagos',
      city: 'Ikeja',
      preferredLanguage: 'en',
      address: 'Private home address',
    });
    const store = (slug = prefix) => ({
      displayName: 'Test Store',
      slug,
      description: 'A store created for integration tests.',
      businessEmail: 'private@example.com',
      businessPhone: '+2348012345678',
      businessAddress: 'Private business address',
      country: 'Nigeria',
      state: 'Lagos',
      city: 'Ikeja',
    });
    const product = (extra: Record<string, unknown> = {}) => ({
      title: `${prefix} Phone`,
      description: 'A marketplace phone with useful features.',
      price: '100.00',
      currency: 'NGN',
      categoryId,
      stockQuantity: 10,
      status: 'ACTIVE',
      condition: 'NEW',
      country: 'Nigeria',
      state: 'Lagos',
      city: 'Ikeja',
      ...extra,
    });

    beforeAll(async () => {
      directory = await mkdtemp(join(tmpdir(), 'marketplace-test-'));
      vi.stubEnv('UPLOAD_DIR', directory);
      vi.stubEnv('UPLOAD_PUBLIC_BASE_URL', 'http://localhost:3000/uploads');
      vi.stubEnv('UPLOAD_DRIVER', 'local');
      vi.stubEnv('BETTER_AUTH_DASH_ENABLED', 'false');
      origin = new URL(process.env.BETTER_AUTH_URL ?? 'http://localhost:3000')
        .origin;
      const module = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = module.createNestApplication<NestExpressApplication>({
        bodyParser: false,
      });
      configureApp(app);
      await app.init();
      db = app.get(PrismaService);
      [seller, buyer, other] = [
        request.agent(app.getHttpServer()),
        request.agent(app.getHttpServer()),
        request.agent(app.getHttpServer()),
      ];
      for (const [index, agent] of [seller, buyer, other].entries()) {
        const result = await change(agent, 'post', '/api/auth/sign-up/email')
          .send({
            name: `Marketplace test ${index}`,
            email: emails[index],
            password: `Test-${randomUUID()}`,
            role: 'ADMIN',
          })
          .expect(200);
        userIds.push(Number(result.body.user.id));
      }
      expect(
        await db.user.count({ where: { id: { in: userIds }, role: 'ADMIN' } }),
      ).toBe(0);
      // Bootstrap an administrator only within this test's own isolated fixture.
      await db.user.update({
        where: { id: userIds[1] },
        data: { role: 'ADMIN' },
      });
      png = await sharp({
        create: { width: 8, height: 8, channels: 3, background: 'blue' },
      })
        .png()
        .toBuffer();
    }, 90_000);

    afterAll(async () => {
      try {
        if (db) {
          const keys = directory ? await readdir(directory) : [];
          if (keys.length)
            await db.uploadedImage.deleteMany({ where: { key: { in: keys } } });
          await db.user.deleteMany({ where: { email: { in: emails } } });
          await db.productCategory.deleteMany({
            where: { id: { in: categoryIds }, slug: { startsWith: prefix } },
          });
        }
      } finally {
        await app?.close();
        vi.unstubAllEnvs();
        // Only recursively remove the unique temporary directory created above.
        if (
          directory &&
          resolve(directory).startsWith(
            `${resolve(tmpdir())}${sep}marketplace-test-`,
          )
        )
          await rm(directory, { recursive: true, force: true });
      }
    }, 60_000);

    it('protects all private entry points and requires a trusted Origin for mutations', async () => {
      for (const path of [
        '/users/me/profile',
        '/sellers/me',
        '/products/me/listings',
        '/users/me/product-reviews',
        '/users/me/seller-reviews',
      ])
        await request(app.getHttpServer()).get(path).expect(401);
      await request(app.getHttpServer())
        .post('/users/profile')
        .send(profile())
        .expect(401);
      await seller.post('/users/profile').send(profile()).expect(403);
      await seller
        .post('/users/profile')
        .set('Origin', 'https://untrusted.example')
        .send(profile())
        .expect(403);
    });

    it('rejects identity, email, role, and future-date mass assignment on profiles', async () => {
      for (const injected of [
        { userId: userIds[2] },
        { email: 'forged@example.com' },
        { role: 'ADMIN' },
        { dateOfBirth: '2999-01-01' },
      ])
        await change(seller, 'post', '/users/profile')
          .send({ ...profile(), ...injected })
          .expect(400);
      await seller.get('/users/me/profile').expect(404);
    });

    it('creates one profile per user and exposes personal details only to its owner', async () => {
      const created = await change(seller, 'post', '/users/profile')
        .send(profile())
        .expect(201);
      expect(created.body.email).toBe(emails[0]);
      expect(created.body.completion.missingFields).toEqual(['profilePicture']);
      await change(seller, 'post', '/users/profile')
        .send(profile())
        .expect(409);
      await change(other, 'post', '/users/profile').send(profile()).expect(409);
      const publicProfile = await request(app.getHttpServer())
        .get(`/users/${profile().username}/profile`)
        .expect(200);
      for (const field of [
        'email',
        'phoneNumber',
        'dateOfBirth',
        'address',
        'pictureKey',
        'userId',
        'role',
      ])
        expect(publicProfile.body).not.toHaveProperty(field);
      expect(publicProfile.body.username).toBe(profile().username);
      expect(publicProfile.body.accountCreatedAt).toBeTruthy();
    });

    it('updates only the authenticated profile and validates nullable fields', async () => {
      await change(seller, 'patch', '/users/me/profile')
        .send({ bio: 'Updated biography', firstName: 'Adanna' })
        .expect(200);
      await change(seller, 'patch', '/users/me/profile')
        .send({ firstName: null })
        .expect(400);
      await change(other, 'patch', '/users/me/profile')
        .send({ bio: 'Hijacked' })
        .expect(404);
      const updated = await seller.get('/users/me/profile').expect(200);
      expect(updated.body.bio).toBe('Updated biography');
      expect(updated.body.firstName).toBe('Adanna');
    });

    it('rejects invalid, spoofed, missing, and oversized profile images', async () => {
      await change(seller, 'post', '/users/me/profile-picture').expect(400);
      await change(seller, 'post', '/users/me/profile-picture')
        .attach('image', Buffer.from('<svg/>'), {
          filename: 'bad.svg',
          contentType: 'image/svg+xml',
        })
        .expect(400);
      await change(seller, 'post', '/users/me/profile-picture')
        .attach('image', Buffer.from('not png'), {
          filename: 'bad.png',
          contentType: 'image/png',
        })
        .expect(400);
      await change(seller, 'post', '/users/me/profile-picture')
        .attach('image', png, {
          filename: 'bad.jpg',
          contentType: 'image/jpeg',
        })
        .expect(400);
      await change(seller, 'post', '/users/me/profile-picture')
        .attach('image', Buffer.alloc(5 * 1024 * 1024 + 1), {
          filename: 'large.png',
          contentType: 'image/png',
        })
        .expect(413);
      expect(await readdir(directory)).toEqual([]);
    });

    it('uploads, replaces, serves, and removes profile pictures and updates completeness', async () => {
      const first = await change(seller, 'post', '/users/me/profile-picture')
        .attach('image', png, {
          filename: '../../same.png',
          contentType: 'image/png',
        })
        .expect(201);
      expect(first.body.completion.complete).toBe(true);
      const oldPath = new URL(first.body.profilePicture).pathname;
      const durableKey = oldPath.split('/').at(-1)!;
      expect(durableKey).toMatch(/^[0-9a-f-]{36}\.webp$/);
      expect(
        (
          await db.uploadedImage.findUniqueOrThrow({
            where: { key: durableKey },
          })
        ).data.length,
      ).toBeGreaterThan(0);
      // Simulate a Render restart losing its temporary filesystem.
      await unlink(join(directory, durableKey));
      await request(app.getHttpServer())
        .get(oldPath)
        .expect('Content-Type', /image\/webp/)
        .expect(200);
      const second = await change(seller, 'post', '/users/me/profile-picture')
        .attach('image', png, {
          filename: 'same.png',
          contentType: 'image/png',
        })
        .expect(201);
      expect(second.body.profilePicture).not.toBe(first.body.profilePicture);
      await request(app.getHttpServer()).get(oldPath).expect(404);
      const removed = await change(
        seller,
        'delete',
        '/users/me/profile-picture',
      ).expect(200);
      expect(removed.body.profilePicture).toBeNull();
      await request(app.getHttpServer())
        .get(new URL(second.body.profilePicture).pathname)
        .expect(404);
    });

    it('creates unique seller profiles and hides private business details', async () => {
      const response = await change(seller, 'post', '/sellers')
        .send(store())
        .expect(201);
      sellerId = response.body.id;
      expect(response.body.verificationStatus).toBe('UNVERIFIED');
      await change(seller, 'post', '/sellers')
        .send(store(`${prefix}-duplicate`))
        .expect(409);
      await change(other, 'post', '/sellers').send(store()).expect(409);
      const second = await change(other, 'post', '/sellers')
        .send(store(`${prefix}-other`))
        .expect(201);
      otherSellerId = second.body.id;
      const publicStore = await request(app.getHttpServer())
        .get(`/sellers/${prefix}`)
        .expect(200);
      for (const field of [
        'userId',
        'businessEmail',
        'businessPhone',
        'businessAddress',
        'businessName',
        'logoKey',
        'bannerKey',
      ])
        expect(publicStore.body).not.toHaveProperty(field);
      expect(publicStore.body.statistics.totalReviews).toBe(0);
      expect((await seller.get('/users/me/profile')).body.isSeller).toBe(true);
    });

    it('updates seller information only through the owner route', async () => {
      await change(seller, 'patch', '/sellers/me')
        .send({ displayName: 'Updated Store' })
        .expect(200);
      await change(seller, 'patch', '/sellers/me')
        .send({ userId: userIds[2] })
        .expect(400);
      await change(buyer, 'patch', '/sellers/me')
        .send({ displayName: 'Hijacked' })
        .expect(404);
      expect(
        (await request(app.getHttpServer()).get(`/sellers/${prefix}`)).body
          .displayName,
      ).toBe('Updated Store');
    });

    it('keeps verification administrator-only and allows store owners to create categories', async () => {
      await change(seller, 'patch', '/sellers/me')
        .send({ verificationStatus: 'VERIFIED' })
        .expect(400);
      await change(seller, 'patch', `/sellers/${sellerId}/verification`)
        .send({ verificationStatus: 'VERIFIED' })
        .expect(403);
      await change(buyer, 'patch', `/sellers/${sellerId}/verification`)
        .send({ verificationStatus: 'VERIFIED' })
        .expect(200);
      const sellerCategory = await change(seller, 'post', '/product-categories')
        .send({ name: `${prefix} Seller categories`, slug: `${prefix}-seller` })
        .expect(201);
      categoryIds.push(sellerCategory.body.id);
      const category = await change(buyer, 'post', '/product-categories')
        .send({ name: `${prefix} Phones`, slug: prefix })
        .expect(201);
      categoryId = category.body.id;
      categoryIds.push(categoryId);
      expect(
        (
          await request(app.getHttpServer()).get('/product-categories')
        ).body.some((item: { id: number }) => item.id === categoryId),
      ).toBe(true);
    });

    it('supports logo and banner uploads without leaking storage keys', async () => {
      for (const kind of ['logo', 'banner']) {
        const response = await change(seller, 'post', `/sellers/me/${kind}`)
          .attach('image', png, {
            filename: 'store.png',
            contentType: 'image/png',
          })
          .expect(201);
        expect(response.body[`${kind}Url`]).toMatch(/\.webp$/);
        expect(response.body).not.toHaveProperty(`${kind}Key`);
        await change(seller, 'delete', `/sellers/me/${kind}`).expect(200);
      }
    });

    it('requires a seller and validates product amounts, inventory, identities, and categories', async () => {
      await change(buyer, 'post', '/products').send(product()).expect(403);
      for (const invalid of [
        { price: '-1' },
        { stockQuantity: -1 },
        { discountPrice: '101' },
        { sellerId: otherSellerId },
        { price: '1.001' },
      ])
        await change(seller, 'post', '/products')
          .send(product(invalid))
          .expect(400);
      await change(seller, 'post', '/products')
        .send(product({ categoryId: 2147483647 }))
        .expect(404);
    });

    it('creates products with automatic slugs and supports seller-only drafts', async () => {
      const active = await change(seller, 'post', '/products')
        .send(product())
        .expect(201);
      productId = active.body.id;
      expect(active.body.slug).toMatch(new RegExp(`^${prefix}`));
      const related = await change(other, 'post', '/products')
        .send(
          product({
            title: `${prefix} Related phone`,
            price: '200',
            condition: 'USED',
          }),
        )
        .expect(201);
      relatedId = related.body.id;
      const draft = await change(seller, 'post', '/products')
        .send(product({ title: `${prefix} Draft`, status: 'DRAFT' }))
        .expect(201);
      draftId = draft.body.id;
      await request(app.getHttpServer())
        .get(`/products/${draftId}`)
        .expect(404);
      await seller.get(`/products/me/listings/${draftId}`).expect(200);
      const bySlug = await request(app.getHttpServer())
        .get(`/products/slug/${active.body.slug}`)
        .expect(200);
      expect(bySlug.body.id).toBe(productId);
    });

    it('handles long generated slugs and rejects duplicate custom slugs', async () => {
      const result = await change(seller, 'post', '/products')
        .send(
          product({
            title: `${'a'.repeat(69)} ${'z'.repeat(20)}`,
            status: 'DRAFT',
          }),
        )
        .expect(201);
      longDraftId = result.body.id;
      expect(result.body.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      const existing = await db.product.findUniqueOrThrow({
        where: { id: productId },
        select: { slug: true },
      });
      await change(seller, 'post', '/products')
        .send(product({ slug: existing.slug }))
        .expect(409);
    });

    it('enforces price and rating constraints even when DTO validation is bypassed', async () => {
      await expect(
        db.product.update({ where: { id: productId }, data: { price: '-1' } }),
      ).rejects.toThrow();
      await expect(
        db.productReview.create({
          data: {
            productId,
            reviewerId: userIds[1],
            rating: 0,
            comment: 'Invalid direct insert',
          },
        }),
      ).rejects.toThrow();
      await expect(
        db.sellerReview.create({
          data: {
            sellerId,
            reviewerId: userIds[1],
            rating: 6,
            comment: 'Invalid direct insert',
          },
        }),
      ).rejects.toThrow();
      expect(
        (
          await db.product.findUniqueOrThrow({ where: { id: productId } })
        ).price.toString(),
      ).toBe('100');
    });

    it('rejects updates, archives, and image changes by another seller', async () => {
      await change(other, 'patch', `/products/${productId}`)
        .send({ title: 'Hijacked product' })
        .expect(403);
      await change(other, 'delete', `/products/${productId}`).expect(403);
      await other.get(`/products/me/listings/${productId}`).expect(403);
      await change(other, 'post', `/products/${productId}/images`)
        .attach('images', png, {
          filename: 'bad.png',
          contentType: 'image/png',
        })
        .expect(403);
    });

    it('filters, sorts, paginates, and returns related products without drafts', async () => {
      const query = {
        search: prefix,
        categoryId,
        country: 'nigeria',
        state: 'LAGOS',
        city: 'ikeja',
        minPrice: '100',
        maxPrice: '200',
        sort: 'price_asc',
        limit: 1,
      };
      const first = await request(app.getHttpServer())
        .get('/products')
        .query(query)
        .expect(200);
      expect(first.body.items.map((item: { id: number }) => item.id)).toEqual([
        productId,
      ]);
      expect(first.body.pagination).toMatchObject({ total: 2, totalPages: 2 });
      const second = await request(app.getHttpServer())
        .get('/products')
        .query({ ...query, page: 2 })
        .expect(200);
      expect(second.body.items[0].id).toBe(relatedId);
      const used = await request(app.getHttpServer())
        .get('/products')
        .query({ search: prefix, condition: 'USED' })
        .expect(200);
      expect(used.body.items.map((item: { id: number }) => item.id)).toEqual([
        relatedId,
      ]);
      const ownPublic = await request(app.getHttpServer())
        .get(`/sellers/${prefix}/products`)
        .expect(200);
      expect(
        ownPublic.body.items.map((item: { id: number }) => item.id),
      ).toEqual([productId]);
      const drafts = await seller
        .get('/products/me/listings')
        .query({ status: 'DRAFT' })
        .expect(200);
      expect(drafts.body.items.map((item: { id: number }) => item.id)).toEqual([
        longDraftId,
        draftId,
      ]);
      const related = await request(app.getHttpServer())
        .get(`/products/${productId}/related`)
        .expect(200);
      expect(
        related.body.items.some(
          (item: { id: number }) => item.id === relatedId,
        ),
      ).toBe(true);
      for (const invalid of [
        { limit: 101 },
        { minPrice: 200, maxPrice: 1 },
        { status: 'DRAFT' },
        { sort: 'invalid' },
      ])
        await request(app.getHttpServer())
          .get('/products')
          .query(invalid)
          .expect(400);
    });

    it('supports multiple images in product create/update and removes only owned images', async () => {
      const created = await change(seller, 'post', '/products')
        .field('title', `${prefix} Uploaded`)
        .field('description', 'Product created with a multipart image.')
        .field('price', '50.00')
        .field('currency', 'NGN')
        .field('categoryId', String(categoryId))
        .field('stockQuantity', '2')
        .field('country', 'Nigeria')
        .field('state', 'Lagos')
        .field('city', 'Ikeja')
        .attach('images', png, {
          filename: 'same.png',
          contentType: 'image/png',
        })
        .expect(201);
      expect(created.body.images).toHaveLength(1);
      const result = await change(seller, 'patch', `/products/${productId}`)
        .field('title', `${prefix} Updated phone`)
        .attach('images', png, {
          filename: 'same.png',
          contentType: 'image/png',
        })
        .attach('images', png, {
          filename: 'same.png',
          contentType: 'image/png',
        })
        .expect(200);
      expect(result.body.images).toHaveLength(2);
      expect(
        new Set(result.body.images.map((image: { url: string }) => image.url))
          .size,
      ).toBe(2);
      imageId = result.body.images[0].id;
      expect(result.body.images[0]).not.toHaveProperty('storageKey');
      await change(
        other,
        'delete',
        `/products/${productId}/images/${imageId}`,
      ).expect(403);
      await change(
        seller,
        'delete',
        `/products/${productId}/images/${created.body.images[0].id}`,
      ).expect(404);
      await change(
        seller,
        'delete',
        `/products/${productId}/images/${imageId}`,
      ).expect(200);
    });

    it('rolls back stored files after invalid categories and excessive image batches', async () => {
      const before = (await readdir(directory)).sort();
      await change(seller, 'patch', `/products/${productId}`)
        .field('categoryId', '2147483647')
        .attach('images', png, {
          filename: 'rollback.png',
          contentType: 'image/png',
        })
        .expect(404);
      expect((await readdir(directory)).sort()).toEqual(before);
      let batch = change(seller, 'post', `/products/${productId}/images`);
      for (let i = 0; i < 10; i++)
        batch = batch.attach('images', png, {
          filename: 'too-many.png',
          contentType: 'image/png',
        });
      await batch.expect(400);
      expect((await readdir(directory)).sort()).toEqual(before);
    });

    it('enforces inventory state and supports availability changes', async () => {
      const sold = await change(seller, 'patch', `/products/${productId}`)
        .send({ stockQuantity: 0 })
        .expect(200);
      expect(sold.body.status).toBe('SOLD_OUT');
      await request(app.getHttpServer())
        .get(`/products/${productId}`)
        .expect(404);
      const restocked = await change(seller, 'patch', `/products/${productId}`)
        .send({ stockQuantity: 5 })
        .expect(200);
      expect(restocked.body.status).toBe('ACTIVE');
      await change(seller, 'patch', `/products/${productId}`)
        .send({ available: false })
        .expect(200);
      await request(app.getHttpServer())
        .get(`/products/${productId}`)
        .expect(404);
      await change(seller, 'patch', `/products/${productId}`)
        .send({ available: true, discountPrice: '80.00' })
        .expect(200);
      await change(seller, 'patch', `/products/${productId}`)
        .send({ price: '70.00' })
        .expect(400);
    });

    it('requires authentication and prevents fake reviewers, invalid ratings, and self-reviews', async () => {
      await request(app.getHttpServer())
        .post(`/products/${productId}/reviews`)
        .send({ rating: 5, comment: 'Review' })
        .expect(401);
      await change(seller, 'post', `/products/${productId}/reviews`)
        .send({ rating: 5, comment: 'My product' })
        .expect(403);
      await change(seller, 'post', `/sellers/${sellerId}/reviews`)
        .send({ rating: 5, comment: 'My store' })
        .expect(403);
      for (const invalid of [
        { rating: 6, comment: 'Review' },
        { rating: 5, comment: 'Review', reviewerId: userIds[2] },
        { rating: 5, comment: ' ' },
      ])
        await change(buyer, 'post', `/products/${productId}/reviews`)
          .send(invalid)
          .expect(400);
      await change(buyer, 'post', `/products/${draftId}/reviews`)
        .send({ rating: 5, comment: 'Draft review' })
        .expect(404);
    });

    it('creates product reviews and rejects duplicates including concurrent submissions', async () => {
      const first = await change(
        buyer,
        'post',
        `/products/${productId}/reviews`,
      )
        .send({ rating: 5, title: 'Excellent', comment: 'A useful product.' })
        .expect(201);
      reviewId = first.body.id;
      expect(first.body.reviewer).not.toHaveProperty('email');
      await change(buyer, 'post', `/products/${productId}/reviews`)
        .send({ rating: 4, comment: 'Duplicate' })
        .expect(409);
      const results = await Promise.all(
        [1, 2].map(() =>
          change(other, 'post', `/products/${productId}/reviews`).send({
            rating: 3,
            comment: 'Another user review.',
          }),
        ),
      );
      expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
      otherReviewId = results.find((result) => result.status === 201)!.body.id;
      const ratings = await request(app.getHttpServer())
        .get(`/products/${productId}/ratings`)
        .expect(200);
      expect(ratings.body).toMatchObject({
        totalReviews: 2,
        averageRating: 4,
        ratingDistribution: { '3': 1, '5': 1 },
      });
      const detail = await request(app.getHttpServer())
        .get(`/product-reviews/${reviewId}`)
        .expect(200);
      expect(detail.body.rating).toBe(5);
    });

    it('allows only the author to edit/delete reviews and recalculates product ratings', async () => {
      await change(other, 'patch', `/product-reviews/${reviewId}`)
        .send({ rating: 1 })
        .expect(403);
      await change(other, 'delete', `/product-reviews/${reviewId}`).expect(403);
      await change(buyer, 'patch', `/product-reviews/${reviewId}`)
        .send({ rating: 1, comment: 'Updated opinion.' })
        .expect(200);
      expect(
        (
          await request(app.getHttpServer()).get(
            `/products/${productId}/ratings`,
          )
        ).body.averageRating,
      ).toBe(2);
      await change(buyer, 'delete', `/product-reviews/${reviewId}`).expect(200);
      const ratings = await request(app.getHttpServer())
        .get(`/products/${productId}/ratings`)
        .expect(200);
      expect(ratings.body).toMatchObject({ averageRating: 3, totalReviews: 1 });
    });

    it('paginates and filters product reviews and retrieves the current user reviews', async () => {
      const result = await request(app.getHttpServer())
        .get(`/products/${productId}/reviews`)
        .query({ rating: 3, sort: 'oldest', limit: 1 })
        .expect(200);
      expect(
        result.body.items.map((review: { id: number }) => review.id),
      ).toEqual([otherReviewId]);
      expect(result.body.pagination.total).toBe(1);
      const mine = await other.get('/users/me/product-reviews').expect(200);
      expect(
        mine.body.items.some(
          (review: { id: number }) => review.id === otherReviewId,
        ),
      ).toBe(true);
    });

    it('keeps seller reviews separate and enforces duplicate and ownership rules', async () => {
      const first = await change(buyer, 'post', `/sellers/${sellerId}/reviews`)
        .send({ rating: 4, comment: 'Good seller communication.' })
        .expect(201);
      sellerReviewId = first.body.id;
      await change(buyer, 'post', `/sellers/${sellerId}/reviews`)
        .send({ rating: 3, comment: 'Duplicate seller review.' })
        .expect(409);
      await change(other, 'post', `/sellers/${sellerId}/reviews`)
        .send({ rating: 2, comment: 'Shipping could improve.' })
        .expect(201);
      const ratings = await request(app.getHttpServer())
        .get(`/sellers/${prefix}/ratings`)
        .expect(200);
      expect(ratings.body).toMatchObject({
        averageRating: 3,
        totalReviews: 2,
        ratingDistribution: { '2': 1, '4': 1 },
      });
      expect(
        (
          await request(app.getHttpServer()).get(
            `/products/${productId}/ratings`,
          )
        ).body.totalReviews,
      ).toBe(1);
      await change(other, 'patch', `/seller-reviews/${sellerReviewId}`)
        .send({ rating: 1 })
        .expect(403);
      await change(other, 'delete', `/seller-reviews/${sellerReviewId}`).expect(
        403,
      );
      await change(buyer, 'patch', `/seller-reviews/${sellerReviewId}`)
        .send({ rating: 2 })
        .expect(200);
      expect(
        (await request(app.getHttpServer()).get(`/sellers/${prefix}/ratings`))
          .body.averageRating,
      ).toBe(2);
      const filtered = await request(app.getHttpServer())
        .get(`/sellers/${prefix}/reviews`)
        .query({ rating: 2, sort: 'oldest', limit: 1 })
        .expect(200);
      expect(filtered.body.pagination.total).toBe(2);
      expect(
        (await buyer.get('/users/me/seller-reviews')).body.items.some(
          (review: { id: number }) => review.id === sellerReviewId,
        ),
      ).toBe(true);
      await change(buyer, 'delete', `/seller-reviews/${sellerReviewId}`).expect(
        200,
      );
      expect(
        (await request(app.getHttpServer()).get(`/sellers/${prefix}`)).body
          .statistics,
      ).toMatchObject({ totalReviews: 1, averageRating: 2, activeProducts: 1 });
    });

    it('discovery includes populated categories and only active products', async () => {
      const response = await request(app.getHttpServer())
        .get('/products/discovery')
        .expect(200);
      expect(Array.isArray(response.body)).toBe(true);
      for (const category of response.body) {
        expect(category.productCount).toBeGreaterThan(0);
        expect(category.products.length).toBeGreaterThan(0);
        expect(category.products.length).toBeLessThanOrEqual(6);
        for (const product of category.products) {
          const saved = await db.product.findUniqueOrThrow({
            where: { id: product.id },
          });
          expect(saved.status).toBe('ACTIVE');
          expect(saved.available).toBe(true);
          expect(saved.stockQuantity).toBeGreaterThan(0);
          expect(saved.categoryId).toBe(category.id);
        }
      }
    });

    it('archives without deleting history and hides the product from public routes', async () => {
      await change(seller, 'delete', `/products/${productId}`).expect(200);
      await request(app.getHttpServer())
        .get(`/products/${productId}`)
        .expect(404);
      await request(app.getHttpServer())
        .get(`/products/${productId}/reviews`)
        .expect(404);
      const own = await seller
        .get('/products/me/listings')
        .query({ status: 'ARCHIVED' })
        .expect(200);
      expect(
        own.body.items.some((item: { id: number }) => item.id === productId),
      ).toBe(true);
      expect(await db.productReview.count({ where: { productId } })).toBe(1);
    });
  },
);
