<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

Forma marketplace API built with NestJS, Better Auth, PostgreSQL, and Paystack test-only checkout. See [the deployment and learning guide](docs/PAYSTACK-TESTING.md) for Render setup, private environment variables, webhooks, test cards, and the checkout code walkthrough.

## Project setup

For a beginner walkthrough with brief explanations, see
[Learning notes](docs/LEARNING_NOTES.md). To open this project's database in
TablePlus, run `npm run tableplus` after installing dependencies.

For profile, seller, product, image-upload, and review endpoints, see the
[Marketplace API and learning notes](docs/MARKETPLACE_API.md).

For a separate Next.js frontend, use the [Frontend contract](docs/FRONTEND_CONTRACT.md),
[wire types](docs/frontend-contract.ts), [browser client](docs/frontend-client.ts),
and [copyable build brief](docs/NEXTJS_BUILD_BRIEF.md).

```bash
$ npm install
```

## Database setup (Prisma 7 + PostgreSQL)

Use Node.js 22.22.3 (see `.node-version`). Copy `.env.example` to `.env` and
replace the placeholder credentials. `DATABASE_URL` is the pooled runtime
connection, and `DIRECT_URL` is the direct connection used by Prisma migrations.
Keep `.env` private; it is ignored by Git.

```bash
npm run prisma:generate
npm run prisma:migrate -- --name init
```

The initial schema defines a `User` with an auto-incrementing `id` and a `name`.
`PrismaModule` exposes `PrismaService` throughout the Nest application. Inject it
into a service to query the database, for example `this.prisma.user.findMany()`.
`GET /user` returns database users ordered by ID. `GET /user?name=dami` applies
a case-insensitive substring filter to the name. An empty table or a filter
with no matches returns `[]`.

The generated client lives in `src/generated/prisma` and is ignored by Git.
`npm run build` generates it automatically before compiling the application.

## Authentication (Better Auth)

Email/password authentication is mounted at `/api/auth` and shares Prisma's
`User` table. Sessions and hashed passwords are stored in separate `Session`
and `Account` tables. `/user` continues to expose only IDs and names.

Set `BETTER_AUTH_SECRET` to a random value of at least 32 characters and set
`BETTER_AUTH_URL` to your server's origin. `BETTER_AUTH_API_KEY` connects the
`@better-auth/infra` dashboard plugin; it is separate from the session secret.
These values belong in `.env`, which is ignored by Git. `.env.example` lists
the required settings without credentials.

Local authentication works at `http://localhost:3000`. The hosted dashboard is
optional and disabled by default (`BETTER_AUTH_DASH_ENABLED=false`). To opt in,
set that flag to `true` and configure the dashboard key and public server URL.

Available endpoints:

- `GET /api/auth/ok` — authentication health check.
- `POST /api/auth/sign-up/email` — JSON `{ "name": "Name", "email": "you@example.com", "password": "your-password" }`.
- `POST /api/auth/sign-in/email` — JSON `{ "email": "you@example.com", "password": "your-password" }`.
- `GET /api/auth/get-session` — current session (or `null`).
- `POST /api/auth/sign-out` — revoke the current session.

Keep cookies between requests (for example, use a Postman cookie jar or browser
`credentials: 'include'`). Add each frontend's exact origin to the comma-separated
`BETTER_AUTH_TRUSTED_ORIGINS` variable. Existing application routes retain their
current public access; authentication endpoints do not automatically protect them.

### Optional ngrok tunnel (hosted dashboard only)

Skip this section for local signup/login and TablePlus access.

Nest uses port `3000`. Stop any other application on that port before starting it.
In separate terminals, run:

```powershell
npm run start:dev
npx ngrok http 3000
```

`npm run tunnel` is an alias for the ngrok command. ngrok requires its own account
authtoken: configure it with `npx ngrok config add-authtoken YOUR_NGROK_TOKEN`.
The Better Auth API key is not an ngrok token.

Once ngrok prints its HTTPS forwarding URL, set `BETTER_AUTH_URL` to that exact
URL and add it to `BETTER_AUTH_TRUSTED_ORIGINS`, then restart Nest. Configure the
Better Auth dashboard with that HTTPS URL. Repeat if the tunnel URL changes.

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

### Render keep-alive with GitHub Actions

[The keep-alive workflow](.github/workflows/render-keep-alive.yml) requests the
existing public `GET /health` endpoint every 10 minutes. It checks for HTTP 200
and JSON `status: "ok"`, retries up to three times for cold starts or temporary
failures, and marks the run as failed if the backend does not recover. This
endpoint does not query the database or require authentication.

To enable it:

1. Commit and push the workflow to this repository's **default branch**.
2. In GitHub, open **Settings → Secrets and variables → Actions → Variables →
   New repository variable**. Set `RENDER_HEALTH_URL` to your actual public URL,
   for example `https://YOUR-SERVICE.onrender.com/health`, without a trailing
   slash. Use the backend URL, not the Render dashboard or frontend URL.
3. Open **Actions → Render keep-alive → Run workflow** to verify the setup.
   A successful run shows `Backend is awake and healthy (HTTP 200)`.

No Render API key, GitHub token, dependency installation, or backend redeploy is
needed. The workflow runs on GitHub even when your computer is off. To stop it,
disable **Render keep-alive** from its Actions menu.

This is a best-effort keep-alive:

- [Render free services](https://render.com/docs/free) sleep after 15 minutes
  without inbound traffic. Keeping a service running consumes the workspace's
  shared allowance of 750 free instance hours per month.
- [GitHub schedules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
  can be delayed or dropped. In public repositories, schedules are disabled
  after 60 days without repository activity. Check Actions if pings stop.
- This schedule creates 144 runs per day (4,320 in a 30-day month). Private
  repositories consume GitHub Actions runner minutes; check your account's
  included allowance and spending settings before enabling it.
- For an always-on service without idle spin-down, use a paid Render service
  instance. Pings do not guarantee uptime or prevent restarts.

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observer](https://observer.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
