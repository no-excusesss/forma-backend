import { Test, TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/configure-app.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('AppController (e2e)', () => {
  let app: NestExpressApplication;
  let testEmail: string | undefined;

  beforeAll(() => {
    // Authentication tests exercise PostgreSQL without sending dashboard events.
    vi.stubEnv('BETTER_AUTH_DASH_ENABLED', 'false');
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    configureApp(app);
    await app.init();
  }, 30_000);

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('/user (GET) returns users from PostgreSQL', async () => {
    const response = await request(app.getHttpServer())
      .get('/user')
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
    for (const user of response.body) {
      expect(user).toEqual({
        id: expect.any(Number),
        name: expect.any(String),
      });
    }
  });

  it('/user?name= (GET) filters names without regard to case', async () => {
    const all = await request(app.getHttpServer()).get('/user').expect(200);
    const name = all.body[0]?.name.slice(0, 2).toUpperCase() || 'DAMI';
    const filtered = await request(app.getHttpServer())
      .get('/user')
      .query({ name })
      .expect(200);

    expect(filtered.body).toEqual(
      all.body.filter((user: { name: string }) =>
        user.name.toLowerCase().includes(name.toLowerCase()),
      ),
    );
  });

  it('/api/auth/ok (GET) confirms the authentication handler is mounted', async () => {
    await request(app.getHttpServer())
      .get('/api/auth/ok')
      .expect(200)
      .expect({ ok: true });
  });

  it('rejects authentication requests from untrusted origins', async () => {
    testEmail = `auth-test-${randomUUID()}@example.com`;
    await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', 'https://untrusted.example')
      .send({
        name: 'Untrusted',
        email: testEmail,
        password: 'test-password-123',
      })
      .expect(403);
  });

  it('supports sign-up, session cookies, sign-out, and password sign-in', async () => {
    testEmail = `auth-test-${randomUUID()}@example.com`;
    const password = `Test-${randomUUID()}`;
    const agent = request.agent(app.getHttpServer());
    const origin = new URL(
      process.env.BETTER_AUTH_URL ?? 'http://localhost:3000',
    ).origin;

    const signup = await agent
      .post('/api/auth/sign-up/email')
      .set('Origin', origin)
      .send({ name: 'Authentication Test', email: testEmail, password })
      .expect(200);
    expect(signup.body.user.email).toBe(testEmail);
    expect(signup.body.user).not.toHaveProperty('password');

    const session = await agent.get('/api/auth/get-session').expect(200);
    expect(session.body.user.email).toBe(testEmail);

    await agent
      .post('/api/auth/sign-out')
      .set('Origin', origin)
      .send({})
      .expect(200);
    const signedOut = await agent.get('/api/auth/get-session').expect(200);
    expect(signedOut.body).toBeNull();

    await agent
      .post('/api/auth/sign-in/email')
      .set('Origin', origin)
      .send({ email: testEmail, password: 'wrong-password' })
      .expect(401);

    await agent
      .post('/api/auth/sign-in/email')
      .set('Origin', origin)
      .send({ email: testEmail, password })
      .expect(200);
    const signedIn = await agent.get('/api/auth/get-session').expect(200);
    expect(signedIn.body.user.email).toBe(testEmail);

    const users = await agent.get('/user').expect(200);
    for (const user of users.body) {
      expect(Object.keys(user).sort()).toEqual(['id', 'name']);
    }
  }, 30_000);

  afterEach(async () => {
    try {
      if (testEmail) {
        // Only remove the uniquely named account created by this test.
        await app
          .get(PrismaService)
          .user.deleteMany({ where: { email: testEmail } });
        testEmail = undefined;
      }
    } finally {
      await app.close();
    }
  }, 30_000);
});
