# Marketplace API and learning notes

## What changed

The existing NestJS, Better Auth, Prisma, PostgreSQL connection, numeric IDs,
`GET /user`, and TablePlus setup are reused. No second authentication system or
database was created. New modules add profiles, sellers, products/categories,
reviews, and uploads. `UserModule` now includes profile endpoints.

### Learning steps

1. **Database models:** `prisma/schema.prisma` defines the new tables and relations.
   A user has at most one personal profile and one seller profile.
2. **Migration:** the additive `20261104230000_marketplace` migration creates those
   tables, indexes, foreign keys, and SQL CHECK constraints. Existing auth records
   are retained. The new `User.role` defaults to `USER`.
3. **Authentication:** the session guard calls the existing Better Auth session
   API. It derives the user ID from the cookie, never from submitted ownership IDs.
4. **Validation:** DTOs use class-validator/class-transformer. Explicit DTO pipes
   validate JSON, query strings, and multipart text fields and reject unknown keys.
5. **Services:** business rules and transactions live in services. Controllers
   describe HTTP routes, authentication, validation, and multipart file handling.
6. **Privacy:** public responses use explicit field selections, excluding account
   email, phone, birth date, addresses, roles, passwords, tokens, and storage keys.
7. **Images:** uploaded bytes are decoded, validated, re-encoded as WebP, and saved
   to disk. The database holds URLs/keys, not image binary data.
8. **Ratings:** ratings are calculated from review rows in repeatable-read
   transactions. Product and seller reviews use different tables. There are no
   cached counters to become stale after edits/deletions.
9. **Tests:** real HTTP tests sign in through Better Auth, check ownership and
   validation, and clean up only their own temporary accounts/files/categories.

## Run and migrate

Use the existing Node 22.22.3 environment, then run in the backend terminal:

```powershell
npx prisma migrate deploy
npm run prisma:generate
npm run start:dev
```

The migration has already been applied to the configured development database.
`migrate deploy` is safe to rerun and applies pending migration files. Do not reset
the database. Future intentional model changes use `prisma migrate dev` locally.
The project uses oxlint (`npm run lint`), not ESLint.

## Authentication and request conventions

- Base URL: `http://localhost:3000` (or the configured backend origin).
- Authenticate using the existing `/api/auth/sign-up/email` and
  `/api/auth/sign-in/email` endpoints. Keep the returned session cookie.
- Authenticated POST/PATCH/DELETE requests require `Origin: http://localhost:3000`
  or another exact origin in `BETTER_AUTH_TRUSTED_ORIGINS`.
- JSON requests use `Content-Type: application/json`.
- Multipart requests let Postman/the browser create the Content-Type boundary.
- POST succeeds with 201; GET/PATCH/DELETE generally return 200. Deletes return a
  confirmation object. A product DELETE archives rather than physically deleting.
- Unknown DTO properties are rejected. `userId`, `reviewerId`, `sellerId`, role,
  verification status, image URL, and storage key cannot be mass-assigned through
  profile/seller/product/review write DTOs. (`sellerId` is a permitted public
  product **query filter**, not a product write field.)
- Pagination returns `{ items, pagination: { page, limit, total, totalPages } }`.
  Review lists additionally return `ratings` for **all** reviews of that target,
  independent of the page/rating filter.
- Decimal prices serialize as JSON strings, preserving monetary precision.

## User profiles

| Method | Path                             | Access / purpose                                                          |
| ------ | -------------------------------- | ------------------------------------------------------------------------- |
| POST   | `/users/profile`                 | Signed in; create your one profile.                                       |
| GET    | `/users/me/profile`              | Signed in; own private profile, account email, seller status, completion. |
| PATCH  | `/users/me/profile`              | Signed in; update only your profile.                                      |
| GET    | `/users/me/profile/completeness` | Signed in; `{ complete, missingFields }`.                                 |
| POST   | `/users/me/profile-picture`      | Signed in; multipart field `image`.                                       |
| DELETE | `/users/me/profile-picture`      | Signed in; remove your managed picture.                                   |
| GET    | `/users/:username/profile`       | Public, privacy-filtered profile.                                         |

Create body:

```json
{
  "firstName": "Ada",
  "lastName": "Obi",
  "username": "ada_obi",
  "phoneNumber": "+2348012345678",
  "bio": "About me",
  "dateOfBirth": "1995-01-01",
  "nationality": "Nigeria",
  "country": "Nigeria",
  "state": "Lagos",
  "city": "Ikeja",
  "gender": "PREFER_NOT_TO_SAY",
  "preferredLanguage": "en",
  "address": "Private address"
}
```

Only `firstName`, `lastName`, and `username` are required at creation. Username
is normalized to lowercase, 3–40 characters, using letters/digits/underscores.
Birth dates must be valid dates between 1900-01-01 and today. Gender values:
`MALE`, `FEMALE`, `NON_BINARY`, `OTHER`, `PREFER_NOT_TO_SAY`. Nullable personal
details can be cleared with `null`; required names/username cannot.

Completion requires first/last names, username, phone, nationality, country,
state, city, preferred language, and a picture. Bio, gender, birth date, and
address are optional. Email is read from the authenticated account and cannot
be changed through these endpoints. Updating names also updates the account's
display name. Public profiles expose names, username, bio, country/city,
language, account creation date, picture, and public seller identity only.

## Sellers

| Method        | Path                        | Access / purpose                                                |
| ------------- | --------------------------- | --------------------------------------------------------------- |
| POST          | `/sellers`                  | Signed in; become a seller.                                     |
| GET           | `/sellers/me`               | Signed in; own seller details and statistics.                   |
| PATCH         | `/sellers/me`               | Signed in; update own store.                                    |
| GET           | `/sellers/me/statistics`    | Signed in; own ratings and product status counts.               |
| POST / DELETE | `/sellers/me/logo`          | Signed in; upload (`image`) or remove logo.                     |
| POST / DELETE | `/sellers/me/banner`        | Signed in; upload (`image`) or remove banner.                   |
| GET           | `/sellers/:slug`            | Public storefront, seller rating summary, active product count. |
| GET           | `/sellers/:slug/products`   | Public active listings with product filters/pagination.         |
| PATCH         | `/sellers/:id/verification` | Admin only; `{ "verificationStatus": "VERIFIED" }`.             |

Create body:

```json
{
  "displayName": "Ada's Store",
  "slug": "adas-store",
  "description": "A description of the shop and its products.",
  "country": "Nigeria",
  "state": "Lagos",
  "city": "Ikeja"
}
```

Optional private details: `businessName`, `businessEmail`, `businessPhone`,
`businessAddress`. They appear only in the owner's response. Public storefronts
include store name/slug/description, logo/banner, country/state/city, creation
date, verification status, and statistics. Store slugs are unique, lowercase
letters/digits with hyphens. Reserved route names such as `me` cannot be slugs.
Verification statuses: `UNVERIFIED`, `PENDING`, `VERIFIED`, `REJECTED`.

### Provision the first administrator

There is intentionally no public role-upgrade endpoint. A trusted operator can
promote an existing account in TablePlus using its exact email:

```sql
UPDATE "User" SET "role" = 'ADMIN' WHERE "email" = 'your-admin@example.com';
```

Do this only for an account you control and intend to administer. The guard
reads the current role from PostgreSQL, so a client cannot forge an admin flag.

## Categories and products

| Method | Path                            | Access / purpose                                                          |
| ------ | ------------------------------- | ------------------------------------------------------------------------- |
| GET    | `/product-categories`           | Public list of categories.                                                |
| POST   | `/product-categories`           | Store owner or admin; `{ "name": "Electronics", "slug": "electronics" }`. |
| POST   | `/products`                     | Seller only; create JSON or multipart product.                            |
| GET    | `/products`                     | Public, active available products with positive stock.                    |
| GET    | `/products/slug/:slug`          | Public active product by slug, including rating distribution.             |
| GET    | `/products/:id`                 | Public active product by numeric ID.                                      |
| GET    | `/products/:id/related`         | Public products in the same category, excluding this product.             |
| GET    | `/products/me/listings`         | Seller only; own listings including drafts/archives.                      |
| GET    | `/products/me/listings/:id`     | Seller only; own draft/active/archived product.                           |
| PATCH  | `/products/:id`                 | Owning seller only; JSON or multipart update.                             |
| DELETE | `/products/:id`                 | Owning seller only; archive and mark unavailable.                         |
| POST   | `/products/:id/images`          | Owning seller only; multipart `images` files.                             |
| DELETE | `/products/:id/images/:imageId` | Owning seller only; remove one image.                                     |

A signed-in store owner or administrator can create a category before selecting its returned `categoryId`. The request must carry a valid session and a trusted Origin. No external taxonomy or fictional category IDs are assumed.

Create body:

```json
{
  "title": "Android phone",
  "description": "A detailed description of the phone and its condition.",
  "shortDescription": "128 GB, boxed",
  "price": "150000.00",
  "discountPrice": "140000.00",
  "currency": "NGN",
  "categoryId": 1,
  "brand": "Example brand",
  "condition": "NEW",
  "stockQuantity": 5,
  "available": true,
  "status": "ACTIVE",
  "country": "Nigeria",
  "state": "Lagos",
  "city": "Ikeja"
}
```

Use a real category ID from `GET /product-categories`. `slug` is optional and
generated uniquely when omitted. `shortDescription`, `discountPrice`, and
`brand` are nullable. `condition` defaults to `NEW`, `available` to true, and
`status` to `DRAFT`. Other fields in the example are required except the ones
with these defaults. Conditions: `NEW`, `USED`, `REFURBISHED`. Statuses:
`DRAFT`, `ACTIVE`, `SOLD_OUT`, `ARCHIVED`.

Prices are nonnegative decimal values with at most 12 integer and two decimal
digits. Discount cannot exceed price. Stock is a nonnegative integer. Reducing
an active product's stock to zero marks it `SOLD_OUT`; restocking it returns it
to `ACTIVE` unless another status is explicitly supplied. `SOLD_OUT` requires
zero stock. Set `{ "available": false }` to hide a listing temporarily. Restore
an archived product with `{ "status": "ACTIVE", "available": true }` and
positive stock. Product DELETE preserves its images and review history.

Product query parameters (public listings, storefront listings, related):

| Parameter                  | Meaning                                                                  |
| -------------------------- | ------------------------------------------------------------------------ |
| `page`, `limit`            | Page >= 1 (max 10000), limit 1–100; defaults 1 and 20.                   |
| `search`                   | Case-insensitive substring of title or description.                      |
| `categoryId`, `category`   | Category numeric ID or slug.                                             |
| `sellerId`                 | Seller-profile ID.                                                       |
| `minPrice`, `maxPrice`     | Inclusive base-price range; minimum cannot exceed maximum.               |
| `condition`                | `NEW`, `USED`, `REFURBISHED`.                                            |
| `country`, `state`, `city` | Case-insensitive exact location.                                         |
| `sort`                     | `newest` (default), `oldest`, `price_asc`, `price_desc`; ID breaks ties. |

Only the private own-listings route also accepts a `status` filter. Public
clients cannot request drafts/archives by adding a status parameter. Storefront
routes fix the seller scope; related routes fix the category and exclude the
current product. Product responses include public category/store details, image
URLs/IDs/order, and ratings; storage keys and private seller contact data are excluded.

## Reviews and ratings

| Method         | Path                        | Access / purpose                                         |
| -------------- | --------------------------- | -------------------------------------------------------- |
| POST           | `/products/:id/reviews`     | Signed in; review an active product once.                |
| GET            | `/products/:id/reviews`     | Public, paginated reviews and unfiltered rating summary. |
| GET            | `/products/:id/ratings`     | Public product average, count, distribution.             |
| GET            | `/product-reviews/:id`      | Public review of an active product.                      |
| PATCH / DELETE | `/product-reviews/:id`      | Review author only.                                      |
| GET            | `/users/me/product-reviews` | Signed in; own reviews including archived targets.       |
| POST           | `/sellers/:id/reviews`      | Signed in; review a seller by numeric seller ID.         |
| GET            | `/sellers/:slug/reviews`    | Public seller reviews, addressed by storefront slug.     |
| GET            | `/sellers/:slug/ratings`    | Public seller average, count, distribution.              |
| GET            | `/seller-reviews/:id`       | Public individual seller review.                         |
| PATCH / DELETE | `/seller-reviews/:id`       | Review author only.                                      |
| GET            | `/users/me/seller-reviews`  | Signed in; own seller reviews.                           |

Create review body:

```json
{
  "rating": 5,
  "title": "Excellent",
  "comment": "A description of my experience."
}
```

`rating` is an integer 1–5; `comment` is required (1–5000 characters); title is
optional (max 200). PATCH accepts any subset of these fields. Reviewer IDs and
target changes cannot be submitted in the body. Duplicate reviews return 409,
including concurrent submissions. Users can edit/delete only their own review.
Sellers cannot review their own store or products. Product review creation and
editing require a publicly active product; authors may delete an archived
product's existing review. Seller and product ratings are never mixed.

Review query parameters: `page`, `limit`, `rating` (1–5), `sort` (`newest` default
or `oldest`). The rating summary is:

```json
{
  "averageRating": 4.5,
  "totalReviews": 2,
  "ratingDistribution": { "1": 0, "2": 0, "3": 0, "4": 1, "5": 1 }
}
```

There is no order/purchase module, so these are authenticated reviews, not
verified-purchase reviews. Add an order eligibility check in the review service
if a real order system is introduced. Review-image attachments are not supported;
product/profile/store images are supported.

## Image storage setup

No cloud storage account is required for the implemented local provider.
Optional environment variables (defaults shown):

```dotenv
UPLOAD_DRIVER=local
UPLOAD_DIR=uploads
UPLOAD_PUBLIC_BASE_URL=http://localhost:3000/uploads
```

`UPLOAD_PUBLIC_BASE_URL` defaults to the Better Auth server origin plus `/uploads`
when omitted. Set it to the real externally reachable API/CDN URL when deployed.
The upload directory is ignored by Git and must be persistent and writable.

- JPEG/PNG/WebP only; MIME type must match decoded image content.
- Maximum 5 MiB per file; no animated images; maximum 16 million decoded pixels.
- Images are rotated/resized to fit 2048x2048 and re-encoded as WebP without EXIF.
- Filenames use random UUIDs and exclusive creation, independent of client names.
- Maximum ten images per product; multipart field `images` may be repeated.
- Profile/logo/banner field name is `image`.
- Creation and PATCH support both JSON and multipart text fields plus images.
- Multipart booleans use `true`/`false`; prices are decimal strings.
- Replacing a profile/store image deletes the previous managed file after commit.
- Failed batches/database writes clean up newly stored files. Removal deletes the
  database reference before storage cleanup. Failed cleanup is logged for retry;
  a production cleanup worker is not included.
- `/uploads/` serves only files in the configured directory, with directory
  indexes/dotfiles disabled and `X-Content-Type-Options: nosniff`.

The `ImageStorage` abstraction is the provider boundary. To use S3/Cloudinary,
implement `save`/`remove`, register the provider in `UploadsModule`, and provision
that provider's bucket/account/credentials through deployment secrets. No cloud
credentials or unimplemented cloud upload methods are assumed. Multi-instance
production deployments should use shared object storage rather than local disk.

## Errors and database integrity

Errors use Nest's `{ statusCode, message, ... }` JSON structure:

| Status | Meaning                                                                                     |
| ------ | ------------------------------------------------------------------------------------------- |
| 400    | Invalid DTO/unknown field, image MIME/content, price/stock constraint, image count.         |
| 401    | Missing/invalid/expired Better Auth session.                                                |
| 403    | Wrong owner, no seller profile, admin required, self-review, untrusted mutation origin.     |
| 404    | Missing profile/seller/category/product/review/image, or nonpublic product.                 |
| 409    | Duplicate username/store slug/product slug/review/profile or conflicting concurrent update. |
| 413    | Multipart file exceeds size limit.                                                          |
| 503    | Storage backend cannot save an image.                                                       |

Foreign keys and composite unique review constraints protect relationships even
under concurrent requests. SQL CHECKs enforce nonnegative amounts/stock, valid
discounts, rating ranges, username/slug format, and birth dates. Serializable
write transactions retry serialization conflicts; repeatable-read queries keep
page totals and rating data consistent within a response.

## Verification

```powershell
npx prisma validate
npm run build
npm run lint
npm test
npm run test:e2e
```

Existing root/user/auth tests remain. Marketplace HTTP tests create three isolated
accounts, an administrator fixture, a test category and products, and temporary
images; they remove their own data afterward. They do not promote existing users
or reset the database. Set up a separate database for automated CI runs.

Swagger, order verification, payments, cloud credentials, review-image uploads,
and new rate-limiting infrastructure are not added because they are not present
in the existing application (review images are optional in the requirements).
The existing optional Nest Observe telemetry configuration is unchanged.

New dependencies: `class-validator`, `class-transformer`, `multer`, `sharp`;
development types: `@types/multer`.

## File manifest

Created:

- `src/auth/session-auth.guard.ts`
- `src/common/validation.ts`, `validation.spec.ts`, `database.ts`,
  `database-exception.filter.ts`, `public-selects.ts`
- `src/user/profile.controller.ts`, `profile.service.ts`, `dto/profile.dto.ts`
- `src/sellers/sellers.module.ts`, `sellers.controller.ts`, `sellers.service.ts`,
  `dto/seller.dto.ts`
- `src/products/products.module.ts`, `products.controller.ts`,
  `products.service.ts`, `categories.controller.ts`, `dto/product.dto.ts`
- `src/reviews/reviews.module.ts`, `reviews.controller.ts`, `reviews.service.ts`,
  `dto/review.dto.ts`
- `src/uploads/uploads.module.ts`, `uploads.service.ts`,
  `uploads.service.spec.ts`, `upload.options.ts`,
  `storage/storage.interface.ts`, `storage/local.storage.ts`
- `test/marketplace.e2e-spec.ts`
- `prisma/migrations/20261104230000_marketplace/migration.sql`
- `docs/MARKETPLACE_API.md`

Modified:

- `prisma/schema.prisma`: seven marketplace models, five enums, User relations/role.
- `src/auth/auth.module.ts`: export reusable session/admin guards globally.
- `src/user/user.module.ts`: register the profile controller/service and uploads.
- `src/app.module.ts`: register marketplace modules.
- `src/configure-app.ts`: database error filter and managed image serving.
- `package.json`, `package-lock.json`: the missing runtime dependencies and types.
- `.gitignore`: exclude local uploaded images.
- `.env.example`: document local storage defaults.
- `vitest.config.e2e.ts`: bounded remote-database test timeouts and sequential files.
- `README.md`, `docs/LEARNING_NOTES.md`: link the marketplace walkthrough.

The generated Prisma client is regenerated automatically and remains ignored by
Git. Existing Better Auth configuration, PrismaService, authentication tables,
root endpoint, legacy user controller/service, and existing tests were reused.

## Verified implementation results

- Prisma schema validation: passed.
- Marketplace migration: applied; migration status up to date.
- Database-to-schema diff: no differences.
- Nest production build, full TypeScript `--noEmit` check, and oxlint: passed.
- Unit tests: 17 passed.
- HTTP tests: 31 passed (25 marketplace checks and 6 existing API/auth checks).
- HTTP tests cover role injection, privacy, uploads, ownership, filters,
  pagination, concurrent duplicates, SQL CHECK constraints, ratings, and archives.
- Test teardown removed its isolated accounts, associated records, test category,
  and temporary image directory.

There are 45 new marketplace routes documented above. Provisioning the first
administrator remains an operator action; store owners can create catalog categories;
no existing user was promoted automatically. The existing Nest Observe telemetry
warning and pg SSL/deprecation notices can still appear during testing and are
independent of these passing checks.
