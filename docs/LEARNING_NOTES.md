# Better Auth, Prisma, PostgreSQL, and TablePlus

The backend now includes marketplace profiles, sellers, products, uploads, and
reviews. See [Marketplace API and learning notes](MARKETPLACE_API.md) for the
implementation steps, endpoint examples, image configuration, and admin setup.

## What each tool does

| Tool        | Job                                                      |
| ----------- | -------------------------------------------------------- |
| NestJS      | Receives HTTP requests and runs the backend.             |
| Better Auth | Handles signup, password checks, sessions, and logout.   |
| Prisma      | Turns TypeScript database calls into PostgreSQL queries. |
| PostgreSQL  | Stores the actual tables and records.                    |
| TablePlus   | Lets you inspect the same PostgreSQL database visually.  |

Prisma and TablePlus connect to the same database. TablePlus does not replace
Prisma and does not need an authentication tunnel.

## 1. Start the compatible Node environment

From the `backend-nestjs` folder in PowerShell:

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 22.22.3
node --version
```

Key note: `fnm use` changes the Node version in the current terminal.

## 2. Understand the connection settings

The private `.env` file contains:

- `DATABASE_URL`: pooled PostgreSQL connection for normal app requests.
- `DIRECT_URL`: direct PostgreSQL connection for migrations and TablePlus.
- `BETTER_AUTH_URL`: local server origin, `http://localhost:3000`.
- `BETTER_AUTH_SECRET`: secret used to protect authentication data.
- `BETTER_AUTH_TRUSTED_ORIGINS`: exact browser origins allowed to call auth.
- `BETTER_AUTH_DASH_ENABLED=false`: keeps the optional hosted dashboard off.

Key note: local signup and login work without a Better Auth dashboard API key
or a public HTTPS tunnel. Keep `.env` private; `.env.example` uses placeholders.

## 3. Understand the schema and generated client

Edit `prisma/schema.prisma` when changing database models. The auth models are:

- `User`: name, email, profile fields, and numeric ID.
- `Account`: login provider and password hash (never a plaintext password).
- `Session`: login token and expiration; deleting it signs that session out.
- `Verification`: temporary verification tokens used by configured auth features.

After an intentional schema change, run:

```powershell
npm run prisma:migrate -- --name describe_your_change
npm run prisma:generate
```

The setup migrations have already been applied. Do not reset the database to
connect TablePlus. For a fresh database using the existing migrations, run
`npx prisma migrate deploy` instead of generating another `init` migration.

Key note: files in `src/generated/prisma` are generated; edit the schema and
regenerate rather than editing those files directly.

## 4. Connect TablePlus

With TablePlus installed, run:

```powershell
npm run tableplus
```

This opens the connection URL from `.env` in TablePlus without printing the
password. Review the connection and save it as `NestJS Backend`.

You can also add it manually:

1. Open TablePlus and create a new PostgreSQL connection.
2. Choose **Import from URL** and paste the `DIRECT_URL` value from `.env`
   (without its surrounding quotes).
3. Confirm the connection settings:

   | Setting         | Value                                  |
   | --------------- | -------------------------------------- |
   | Host            | `db.prisma.io`                         |
   | Port            | `5432`                                 |
   | Database        | `postgres`                             |
   | User / Password | The values imported from `DIRECT_URL`. |
   | SSL mode        | `REQUIRED`                             |

4. Click **Test**, then **Connect**, and save the connection.
5. Open the `public` schema. You should see `User`, `Account`, `Session`,
   `Verification`, and `_prisma_migrations`.

Key note: after an API signup, refresh TablePlus to see the new User and Account
rows. Prefer the signup endpoint for creating users so the password is hashed
and related account/session records are created correctly.

## 5. Run and check the API

```powershell
npm run start:dev
```

Open `http://localhost:3000/api/auth/ok`; it should return `{"ok":true}`.
`GET /user` lists users with only their IDs and names.

Key note: port 3000 must be free before Nest can start. Keep the dev terminal open.

## 6. Learn the signup and login requests

In Postman, send JSON to these URLs:

| Method / URL                                        | Body                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `POST http://localhost:3000/api/auth/sign-up/email` | `{"name":"Your Name","email":"you@example.com","password":"choose-a-long-unique-password"}` |
| `POST http://localhost:3000/api/auth/sign-in/email` | `{"email":"you@example.com","password":"the-same-password"}`                                |
| `GET http://localhost:3000/api/auth/get-session`    | No body; keep the session cookie.                                                           |
| `POST http://localhost:3000/api/auth/sign-out`      | `{}`                                                                                        |

Set `Content-Type: application/json` and `Origin: http://localhost:3000` on POST
requests. Keep Postman's cookie jar enabled. Browser clients should send
`credentials: 'include'` and their exact origin must be trusted.

Key note: the session cookie identifies a signed-in browser; signup, login, and
logout should go through Better Auth rather than manual database edits.

## 7. Verify changes

```powershell
npm run build
npm run lint
npm test
npm run test:e2e
```

Key note: HTTP tests connect to the configured database and remove only the
temporary accounts they create. Current application routes remain public;
adding authentication does not automatically protect every Nest controller.

## References

- [Better Auth setup](https://better-auth.com/docs/installation)
- [Prisma Postgres database editor connections](https://www.prisma.io/docs/guides/postgres/viewing-data)
- [TablePlus connection URLs](https://tableplus.com/docs/gui-tools/manage-connections)
