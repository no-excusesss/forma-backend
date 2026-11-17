# Next.js marketplace frontend contract

Contract date: 2026-11-05. Based on the current Nest controllers, DTOs, response
selectors/services, and installed Better Auth 1.7.16. This describes implemented
HTTP behavior, not a proposed database schema. Backend runtime configuration and
routes are not changed by this document.

Companion files:

- `frontend-contract.ts`: request, response, enum, and pagination wire types.
- `frontend-client.ts`: typed browser fetch client for all marketplace routes and
  the five baseline authentication routes.
- `NEXTJS_BUILD_BRIEF.md`: a copyable brief for building the Next.js application.
- `MARKETPLACE_API.md`: backend implementation details and operator setup.

## 1. Supported application scope

Build a multi-seller marketplace with public catalogue/search, product details,
storefronts, profiles, authentication, account settings, seller onboarding,
seller inventory management, images, and product/seller reviews.

| Feature                                      | Existing backend capability                                                 |
| -------------------------------------------- | --------------------------------------------------------------------------- |
| Signup/login/logout/session                  | Better Auth email/password, cookie sessions.                                |
| Profile and picture                          | Own private profile and safe public username profile.                       |
| Seller onboarding/settings                   | One store per account, logo/banner, statistics.                             |
| Catalogue                                    | Active listings, categories, search, filters, sorting, pagination.          |
| Inventory                                    | Seller-only drafts, prices, stock, availability, images, archiving.         |
| Reputation                                   | Separate seller/product reviews, ownership, rating distributions.           |
| Admin actions                                | Seller verification, given a known target. Category creation also supports store owners.            |
| Cart                                         | No backend API; an optional clearly labelled browser-only cart is possible. |
| Orders/checkout/payments                     | Not implemented. Do not invent endpoints or success states.                 |
| Shipping/taxes/coupons/refunds               | Not implemented.                                                            |
| Wishlist/chat/notifications                  | No backend APIs.                                                            |
| OAuth/password recovery/email delivery       | Not configured as supported frontend flows.                                 |
| Seller directory/admin user directory        | No list endpoints.                                                          |
| Revenue/sales dashboard                      | No order data; show inventory/review statistics only.                       |
| Verified-purchase reviews/review attachments | Not implemented.                                                            |

This is a marketplace frontend contract, not a completed transaction/checkout
contract. Hide unsupported actions or clearly explain their unavailability.
Never simulate purchases or store real payment details in frontend storage.

## 2. Local setup and environments

Use **Nest on port 3000** and **Next on port 3001**. Do not start both on 3000.

Next project's `.env.local`:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:3000
```

Backend `.env` must include the frontend's exact origin before browser integration:

```dotenv
PORT=3000
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3000,http://localhost:3001
BETTER_AUTH_DASH_ENABLED=false
UPLOAD_PUBLIC_BASE_URL=http://localhost:3000/uploads
```

Keep the existing backend secret/database settings. Never copy `DATABASE_URL`,
`DIRECT_URL`, `BETTER_AUTH_SECRET`, or `BETTER_AUTH_API_KEY` into the Next app or
any `NEXT_PUBLIC_*` variable. A frontend API origin is public configuration.

Run in the backend folder:

```powershell
npm run start:dev
```

For a NEW frontend project, run in a separate terminal/workspace:

```powershell
npx create-next-app@latest marketplace-web --ts --tailwind --eslint --app --src-dir --use-npm
cd marketplace-web
npm run dev -- --port 3001
```

The Next CLI establishes the current supported App Router project; this contract
does not require copying the backend's tsconfig, Prisma client, or dependencies
into Next. Restart Nest after changing its `.env`. Restart Next after changing
its public environment variables. These commands are setup instructions, not
commands that have already been run to build a frontend here.

### Cookie and CORS rules

- Browser requests must use `credentials: 'include'`, including signup/login.
- Browsers supply the `Origin` header. Do not attempt to set it manually in
  browser fetch; configure trusted origins on the backend instead.
- All protected POST/PATCH/DELETE routes validate the Origin and session cookie.
- Use `localhost` consistently for both apps. Mixing `127.0.0.1` and `localhost`
  changes cookie hosts and origins.
- Do not use `Authorization: Bearer ...`; no JWT bearer contract is implemented.
- Better Auth session cookies are HttpOnly; frontend code should not read them.
- Do not persist or log raw session responses/tokens. Keep only needed user and
  session-expiry state in memory. Logout clears private query caches.
- No public tunnel or hosted Better Auth dashboard is needed for this local setup.

### Production topology

Use HTTPS origins on the same site, for example `https://shop.example.com` and
`https://api.example.com`, with both origins explicitly configured as needed.
Same-site subdomains are still different origins: credentialed CORS is required.
Cookies remain host-only in the current configuration.

Different registrable sites (for example an unrelated frontend deployment domain
and API hosting domain) need a deliberate cookie/proxy design; CORS plus
`credentials: 'include'` alone does not overcome SameSite/third-party-cookie rules.
Do not disable CSRF checks to fix a deployment mismatch.

Private SSR is a separate integration decision. A Next server fetch does not
automatically forward a browser's cookies. With production host-only API cookies,
the Next server may not receive that cookie at all. The baseline here uses
browser requests for authenticated data. A same-origin BFF/proxy can be designed
later, including correct Set-Cookie, Origin validation, and public auth URL handling.
Do not silently introduce a second auth server or database into Next.

## 3. Shared request/response rules

Copy `frontend-contract.ts` and `frontend-client.ts` into the Next app's `src/lib`
folder, keeping their names. Initialize a client in a frontend-only integration file:

```ts
import { createMarketplaceClient } from './frontend-client';

const origin = process.env.NEXT_PUBLIC_API_URL;
if (!origin) throw new Error('NEXT_PUBLIC_API_URL is missing');
export const api = createMarketplaceClient(origin);
```

The SDK uses fetch and has no React or Prisma dependencies. It throws
`MarketplaceApiError` on non-2xx responses. Its TypeScript types are compile-time
contracts, not runtime JSON schema validators. Add runtime parsing if required.

| Concern         | Contract                                                                            |
| --------------- | ----------------------------------------------------------------------------------- |
| API base        | Origin only, e.g. `http://localhost:3000`; no `/api` global prefix.                 |
| Auth prefix     | Only Better Auth uses `/api/auth`. Marketplace uses `/products`, etc.               |
| Entity IDs      | JSON numbers for marketplace entities and foreign keys.                             |
| Auth IDs        | Better Auth serializes account/session IDs as strings.                              |
| Money           | Response decimal strings; send prices as decimal strings.                           |
| Dates           | ISO strings; request birth date as `YYYY-MM-DD`.                                    |
| Enums           | Exact uppercase values in the TypeScript contract.                                  |
| JSON mutations  | `Content-Type: application/json`; only allowed DTO fields.                          |
| Multipart       | `FormData`, no manually assigned Content-Type header/boundary.                      |
| Empty filters   | Omit undefined/empty optional query values; do not send `search=`.                  |
| PATCH           | Omitted keys mean unchanged; allowed nullable fields can use JSON `null`.           |
| Errors          | Nest and Better Auth have different error envelopes; normalize both.                |
| Success wrapper | No global `{ data: ... }` envelope. Most routes return the object directly.         |
| Caching         | Browser SDK uses `cache: 'no-store'`; private data must not be shared across users. |

Never submit an entire fetched object as a write body: IDs, nested category/seller,
statistics, ratings, timestamps, keys, and image URLs are response-only. Construct
the DTO explicitly from editable form fields. Unknown keys return 400.

All marketplace POST endpoints return **201**. GET/PATCH/DELETE return **200**.
Baseline Better Auth signup/signin/signout return **200**. Image removal, review
deletion, and archiving return JSON rather than 204/empty responses.

Legacy endpoints remain: GET `/` returns the text `Hello World!`; GET `/user`
accepts optional `name` and returns `{ id: number, name: string }[]`. This legacy
list is not the public-profile directory or current-account endpoint.

### Pagination

```ts
type Page<T> = {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};
```

Defaults: page 1, limit 20. Page range 1–10000; limit range 1–100. Empty collections
return `items: []`, total 0 and totalPages 0. Reset page to 1 when filters change;
hide/disable pagination when there are no results.

## 4. Authentication and account bootstrap

| Method/path                    | Request                                             | Success response                                                      |
| ------------------------------ | --------------------------------------------------- | --------------------------------------------------------------------- |
| GET `/api/auth/ok`             | None                                                | `{ ok: true }`                                                        |
| POST `/api/auth/sign-up/email` | `SignUpInput`: name, email, password                | `SignUpResponse`: user and token; cookie is set.                      |
| POST `/api/auth/sign-in/email` | `SignInInput`: email, password, optional rememberMe | `SignInResponse`: user, token, redirect, optional url; cookie is set. |
| GET `/api/auth/get-session`    | Cookie                                              | `SessionResponse`: `{ user, session }` or **null with 200**.          |
| POST `/api/auth/sign-out`      | `{}` and cookie                                     | `{ success: true }`; cookie/session revoked.                          |

Password length defaults to 8–128 characters. Signup automatically signs in with
the current configuration. A successful signup does **not** create UserProfile
or SellerProfile. Do not treat an absent profile as a failed login.

Raw JSON example for signup:

```json
{
  "name": "Ada Obi",
  "email": "ada@example.com",
  "password": "a-long-unique-password"
}
```

Use the supplied SDK OR a matching Better Auth React client (`better-auth@1.7.16`).
The React SDK returns `{ data, error }`; the supplied raw HTTP SDK returns the
wire response or throws. Do not confuse these two response conventions. There
is no need for NextAuth/Auth.js, a second Better Auth server, or frontend Prisma.

### Authenticated UI bootstrap

1. Fetch session. While loading, show a loading shell rather than signed-out UI.
2. A null session means guest; a network/500 response means an error, not guest.
3. With a session, fetch `/users/me/profile` and `/sellers/me` independently.
4. Profile 404 means offer profile creation; seller 404 means offer seller onboarding.
5. Seller profile can exist without a personal profile. Do not gate all seller
   pages on the personal-profile request succeeding.
6. On 401 from a protected route, clear private state and request login. Preserve
   a safe same-origin relative return path (never an arbitrary redirect URL).
7. On logout, remove profile/store/own-listings/own-review cached data and user
   session state. Re-check session after navigation/focus as appropriate.

The session's `user.name` is a display name, not username/firstName/lastName.
Use the profile endpoints for those fields. Marketplace numeric user IDs are
distinct from seller-profile IDs. Do not compare a product's seller ID to an
auth user ID; compare it to `/sellers/me`.id.

### Admin discovery limitation

`User.role` is checked in PostgreSQL by the server's admin guard, but is not
exposed by the current session configuration. There is no `/me/permissions`,
admin list, or role-discovery endpoint. Do not invent `session.user.role`.

Optional operator pages can call the guarded actions and show a proper 403 for
nonadmins; do not show an admin navigation item based on a guessed role. A future
permissions endpoint is a backend enhancement, outside this existing contract.
The first administrator is provisioned by a trusted operator (see backend guide).

## 5. User profile endpoints and forms

| Method/path                          | Access                | Input                | Response             |
| ------------------------------------ | --------------------- | -------------------- | -------------------- |
| POST `/users/profile`                | Signed in             | `CreateProfileInput` | `OwnProfile`         |
| GET `/users/me/profile`              | Signed in             | None                 | `OwnProfile` or 404. |
| PATCH `/users/me/profile`            | Owner                 | `UpdateProfileInput` | `OwnProfile`         |
| GET `/users/me/profile/completeness` | Owner                 | None                 | `ProfileCompletion`  |
| POST `/users/me/profile-picture`     | Owner, profile exists | FormData `image`     | `OwnProfile`         |
| DELETE `/users/me/profile-picture`   | Owner                 | None                 | `OwnProfile`         |
| GET `/users/:username/profile`       | Public                | Encoded username     | `PublicProfile`      |

| Field                | Required to create? | Validation / clearing                                                  |
| -------------------- | ------------------- | ---------------------------------------------------------------------- |
| firstName, lastName  | Yes                 | Trimmed, 1–80 characters each; cannot be null.                         |
| username             | Yes                 | Lowercase/trimmed, 3–40, `[a-z0-9_]`; `me`/`profile` reserved; unique. |
| phoneNumber          | No                  | Nullable; backend pattern `^\+?[0-9 ()-]{7,30}$`.                      |
| bio                  | No                  | Nullable, maximum 2000.                                                |
| dateOfBirth          | No                  | Nullable, valid `YYYY-MM-DD`, 1900-01-01 through today.                |
| nationality, country | No                  | Nullable, 1–80 when supplied.                                          |
| state, city          | No                  | Nullable, 1–100 when supplied.                                         |
| gender               | No                  | Nullable; `Gender` enum from contract types.                           |
| preferredLanguage    | No                  | Nullable; language tag, 2–3 letters with optional subtags; max 20.     |
| address              | No                  | Nullable, maximum 500; private.                                        |

Email is read-only from the authenticated account. Never send `email`, `userId`,
`role`, `image`, `profilePicture`, or `pictureKey` to profile JSON write routes.
Use the upload endpoint for pictures. Updating first/last names also updates
the Better Auth account's display name. Read the returned canonical profile.
The personal `address` field is not an order/shipping-address API.

`OwnProfile.dateOfBirth` serializes as an ISO datetime; use `.slice(0, 10)` for
the date-input default to avoid timezone shifts. The PATCH input is date-only.

Completeness is supplied by the backend: firstName, lastName, username,
phoneNumber, nationality, country, state, city, preferredLanguage, and picture.
Use `completion.missingFields`, not a conflicting frontend completeness formula.
The public response deliberately omits account email, phone, birthday, private
address, gender, nationality, state, internal keys and account IDs. Do not show
public contact/email controls based on the private-profile response type.

## 6. Sellers and storefronts

| Method/path                       | Access                        | Input                    | Response                               |
| --------------------------------- | ----------------------------- | ------------------------ | -------------------------------------- |
| POST `/sellers`                   | Signed in; no existing seller | `CreateSellerInput`      | `OwnSeller`                            |
| GET `/sellers/me`                 | Signed in                     | None                     | `OwnSeller` or 404.                    |
| PATCH `/sellers/me`               | Owner                         | `UpdateSellerInput`      | `OwnSeller`                            |
| GET `/sellers/me/statistics`      | Owner                         | None                     | `OwnSellerStatistics`                  |
| POST `/sellers/me/logo`           | Owner                         | FormData `image`         | `OwnSeller`                            |
| POST `/sellers/me/banner`         | Owner                         | FormData `image`         | `OwnSeller`                            |
| DELETE `/sellers/me/logo`         | Owner                         | None                     | `OwnSeller`                            |
| DELETE `/sellers/me/banner`       | Owner                         | None                     | `OwnSeller`                            |
| GET `/sellers/:slug`              | Public                        | Store slug               | `Storefront`                           |
| GET `/sellers/:slug/products`     | Public                        | `ProductQuery`           | `Page<ProductListItem>`                |
| PATCH `/sellers/:id/verification` | Admin                         | `{ verificationStatus }` | `PublicSeller` **without statistics**. |

Create requires displayName (2–120), slug (3–80, lowercase hyphenated ASCII,
unique, reserved `me`/`id`/`stats`), description (10–5000), country (1–80),
state/city (1–100 each). Optional nullable private fields: businessName (1–160),
businessEmail (valid email, <=254, normalized lowercase), businessPhone (same
phone pattern), businessAddress (<=500). PATCH permits subsets and clearing
only nullable fields. Seller verification cannot be submitted in normal forms.

Public store data is exactly `PublicSeller` plus `statistics`; it excludes
business contact/address/name fields, userId, and storage keys. Avoid nonfunctional
"contact seller" buttons that assume those fields are publicly available.

`statistics.averageRating/totalReviews/ratingDistribution` are **seller-review**
statistics. `activeProducts` counts active+available+in-stock products.
`OwnSellerStatistics.productsByStatus` has only statuses with records; use
`productsByStatus.DRAFT ?? 0`, etc. Compute a total by summing those status counts.
Do not label inventory counts as sales or revenue. A VERIFIED badge appears only
for `VERIFIED`. Other verification states do not stop a seller from listing.

There is no GET `/sellers` directory. Homepage featured-store cards may be derived
from returned product seller cards, but must not claim to represent every store.

## 7. Categories, catalogue, and products

| Method/path                            | Access               | Input                                  | Response                                   |
| -------------------------------------- | -------------------- | -------------------------------------- | ------------------------------------------ |
| GET `/product-categories`              | Public               | None                                   | `Category[]` (bare array, sorted by name). |
| POST `/product-categories`             | Store owner or admin | `CreateCategoryInput`                  | `Category`                                 |
| GET `/products`                        | Public               | `ProductQuery`                         | `Page<ProductListItem>`                    |
| GET `/products/slug/:slug`             | Public               | Product slug                           | `ProductDetail`                            |
| GET `/products/:id`                    | Public               | Numeric product ID                     | `ProductDetail`                            |
| GET `/products/:id/related`            | Public               | `ProductQuery`                         | `Page<ProductListItem>`                    |
| POST `/products`                       | Seller               | `CreateProductInput` JSON or multipart | `Product` **without ratings**.             |
| PATCH `/products/:id`                  | Owning seller        | `UpdateProductInput` JSON or multipart | `Product` **without ratings**.             |
| DELETE `/products/:id`                 | Owning seller        | None                                   | `{ id, status: 'ARCHIVED' }`               |
| GET `/products/me/listings`            | Seller               | `OwnProductQuery`                      | `Page<ProductListItem>`                    |
| GET `/products/me/listings/:id`        | Owning seller        | Numeric product ID                     | `Product` **without ratings**.             |
| POST `/products/:id/images`            | Owning seller        | Repeated FormData `images`             | `Product` **without ratings**.             |
| DELETE `/products/:id/images/:imageId` | Owning seller        | Numeric IDs                            | `{ id: imageId, removed: true }`           |

Category creation requires name (2–100) and unique lowercase slug (2–80,
hyphenated ASCII). Authenticated store owners and administrators may create categories. If the list is empty, open an inline category-creation popup, select the returned category ID, and continue product creation without losing entered values. Never invent category IDs.

### Product form

| Field            | Required to create? | Rules                                                             |
| ---------------- | ------------------- | ----------------------------------------------------------------- |
| title            | Yes                 | 2–200 trimmed characters; JSON key is `title`, not `name`.        |
| description      | Yes                 | 10–10000 trimmed characters.                                      |
| price            | Yes                 | Decimal string, nonnegative, <=12 whole and <=2 fraction digits.  |
| currency         | Yes                 | Valid ISO 4217 code, normalized uppercase, e.g. NGN.              |
| categoryId       | Yes                 | Positive integer from category list.                              |
| stockQuantity    | Yes                 | Integer 0–2147483647; never a boolean.                            |
| country          | Yes                 | 1–80.                                                             |
| state, city      | Yes                 | 1–100 each.                                                       |
| slug             | No                  | Unique lowercase hyphenated ASCII, 3–100; generated when omitted. |
| shortDescription | No                  | Nullable, max 500.                                                |
| discountPrice    | No                  | Nullable decimal string, 0 <= discount <= price.                  |
| brand            | No                  | Nullable, max 100.                                                |
| condition        | No                  | NEW (default), USED, REFURBISHED.                                 |
| available        | No                  | Boolean, defaults true.                                           |
| status           | No                  | DRAFT (default), ACTIVE, SOLD_OUT, ARCHIVED.                      |

PATCH uses the same fields, all optional. Do not submit `id`, `sellerId`,
`category`, `seller`, `images` JSON arrays, ratings, or timestamps. Changing title
does not regenerate the existing slug unless you explicitly submit a new slug.

### Publication and inventory

- Public routes only return ACTIVE + available + stockQuantity > 0.
- Missing/draft/sold-out/unavailable/archived products yield 404 on public detail
  routes. Show "Product unavailable"; do not assume a 404 means physical deletion.
- Seller edit screens use `/products/me/listings/:id`, not public detail routes.
- ACTIVE with zero stock becomes SOLD_OUT. Restocking SOLD_OUT returns ACTIVE
  unless another status is explicitly supplied. Explicit SOLD_OUT needs zero stock.
- Set available=false to hide temporarily; do not call archive for a toggle.
- DELETE archives and marks unavailable; it preserves review/image history.
- Restore with PATCH `{ status: 'ACTIVE', available: true }` and positive stock.
- There is no backend requirement for seller verification, complete user profile,
  or at least one product image before publication. UX may recommend these, but
  should not describe them as backend requirements.

### Product query fields

`page`, `limit`, `search`, `categoryId`, `category` (slug), `sellerId`,
`minPrice`, `maxPrice`, `condition`, `country`, `state`, `city`, `sort`.

Search checks title and description case-insensitively. Country/state/city use
case-insensitive exact matches. Sort values: newest (default), oldest,
price_asc, price_desc. Price filters are inclusive on **base price**, not the
discount price. Minimum must not exceed maximum. There is no currency-conversion
or currency-filter endpoint; label each amount with its own currency.

Only own listings also accept `status`. Supplying it to public queries returns
400, not unpublished results. Related products fix category and exclude the
current product. Storefront product routes fix the seller. Reset page on filter
changes, debounce search, cancel stale requests and put filters in URL search params.

### Response variants that must remain distinct

- `Product`: base product + category + public seller card + images.
- `ProductListItem`: Product + `ratings: { averageRating, totalReviews }`.
- `ProductDetail`: Product + full RatingSummary, including distribution.
- The own detail and all product write/image-add responses lack `ratings`.
- Responses include nested `seller.id` and `category.id`, not root sellerId/categoryId.
- `discountPrice` may be the string `"0"`; use null checks, not numeric truthiness.
- Use exact decimal arithmetic for totals; converting to Number for display
  formatting is different from using floating-point values as the money model.
- Product image response is `{ id, url, sortOrder }`; no storageKey or alt field.
  Derive useful alt text from the product title and image position.

## 8. Reviews, ownership, and reputation

| Method/path                     | Access                        | Input               | Response                    |
| ------------------------------- | ----------------------------- | ------------------- | --------------------------- |
| POST `/products/:id/reviews`    | Signed in, not seller         | `CreateReviewInput` | `ProductReview`             |
| GET `/products/:id/reviews`     | Public active product         | `ReviewQuery`       | `ReviewPage<ProductReview>` |
| GET `/products/:id/ratings`     | Public active product         | None                | `RatingSummary`             |
| GET `/product-reviews/:id`      | Public active product         | None                | `ProductReview`             |
| PATCH `/product-reviews/:id`    | Review author; product active | `UpdateReviewInput` | `ProductReview`             |
| DELETE `/product-reviews/:id`   | Review author                 | None                | `{ id, deleted: true }`     |
| GET `/users/me/product-reviews` | Signed in                     | `ReviewQuery`       | `Page<OwnProductReview>`    |
| POST `/sellers/:id/reviews`     | Signed in, not this seller    | `CreateReviewInput` | `SellerReview`              |
| GET `/sellers/:slug/reviews`    | Public                        | `ReviewQuery`       | `ReviewPage<SellerReview>`  |
| GET `/sellers/:slug/ratings`    | Public                        | None                | `RatingSummary`             |
| GET `/seller-reviews/:id`       | Public                        | None                | `SellerReview`              |
| PATCH `/seller-reviews/:id`     | Review author                 | `UpdateReviewInput` | `SellerReview`              |
| DELETE `/seller-reviews/:id`    | Review author                 | None                | `{ id, deleted: true }`     |
| GET `/users/me/seller-reviews`  | Signed in                     | `ReviewQuery`       | `Page<OwnSellerReview>`     |

Seller-review writes use numeric seller-profile IDs; seller-review lists and
rating reads use the store **slug**. Keep these separate in route helpers.

Review create: rating is a JSON integer 1–5, comment is 1–5000 trimmed characters,
optional nullable title max 200. PATCH accepts subsets. No reviewer ID, target
ID, verification flag, or image attachment belongs in the body. Each user can
review a target only once; sellers cannot review themselves/their products.

Review queries: page, limit, optional rating 1–5, sort newest (default) or oldest.
The response's pagination.total describes the filtered collection; `ratings`
describes all reviews of the target. Zero reviews returns averageRating=0,
totalReviews=0, and all distribution buckets zero; render "No reviews yet".
Keys in ratingDistribution are strings `"1"` through `"5"`.

The reviewer object is `{ name, image, profile: { username } | null }` with no
user ID. Do not infer review ownership from matching display names. The safe
default is to expose edit/delete in **My Reviews**, whose endpoint guarantees
ownership. A public review may show owner controls only when its ID is known in
the authenticated own-review results. Keep product and seller review ID sets
separate. Own-review lists are paginated: a partial page cannot prove absence of
a review. Let the backend enforce duplicates and refresh after a 409.

Own-product-review responses have nested `product: { id, slug, title, status }`,
not root productId. Own-seller-review responses have nested
`seller: { id, slug, displayName }`, not root sellerId. Archived targets may
appear in My Reviews; allow deletion, but public product pages and product-review
editing may return 404. Do not label any review a verified purchase.

## 9. Upload contract and UI behavior

- Single picture/logo/banner field: `image`.
- Product create/PATCH/image-add field: `images`, repeated per file.
- JPEG, PNG, WebP only; max 5 * 1024 * 1024 bytes per file.
- At most ten stored images per product. Check existing count + pending additions.
- Server checks actual content, disallows animation, caps decoded pixels at
  16 million, fits within 2048x2048, strips EXIF, and returns managed WebP URLs.
- Do not trust filename or MIME alone. Client checks are convenience; server is
  authoritative. Do not upload FileList, base64 text, URLs, or binary JSON.
- New product images are **appended**, not a replacement array. Remove existing
  images explicitly using their returned image IDs.
- Product images have stable order; no reorder or alt-text-write API exists.
- Profile/store replacement and removal return full owner objects, not just URLs.
- Keep existing images until upload succeeds; display retry/error states.
- Use object URLs for local previews and revoke them when removed/unmounted.
- Display URLs as returned. Do not prepend API origin to an already absolute URL.
- Native fetch has no upload percentage callback; show an indeterminate busy
  state unless you intentionally use XMLHttpRequest or an upload-capable client.
- For local Next image rendering, use a plain img or unoptimized Image to avoid
  assuming the image optimizer can fetch private localhost addresses. Configure
  precise allowed origins/paths if enabling optimization in deployment.

JSON null has no native FormData equivalent. Omit untouched fields. To clear a
nullable field while uploading images, send a separate JSON PATCH with null;
do not send the string `"null"` or `"undefined"`. Two separate requests are not
atomic; report a failure of either step rather than claiming the whole edit succeeded.
The supplied SDK rejects null-valued multipart fields to make this explicit.

Example:

```ts
const updated = await api.products.update(
  productId,
  { title: 'Updated phone' },
  files,
);
await api.products.update(productId, { discountPrice: null });
```

## 10. Error and loading states

Nest errors: `{ statusCode, message: string | string[], error?: string }`.
Better Auth errors: typically `{ code, message }`. Do not assume fieldErrors,
errors.email, or a global data wrapper. Preserve safe server messages; show a
form-level summary when no field association is given. Never render raw HTML
error bodies. The SDK normalizes both into an Error with status/messages/body.

| Status/result                  | Frontend behavior                                                             |
| ------------------------------ | ----------------------------------------------------------------------------- |
| Session 200/null               | Guest state, not a server error.                                              |
| Profile/seller 404 after login | Offer creation; account/session still valid.                                  |
| Public product 404             | Product unavailable; browse-back link.                                        |
| 400                            | Input/unknown-field/image validation; retain editable values.                 |
| 401                            | Session expired/missing or incorrect signin credentials; context-specific UX. |
| 403                            | Owner/admin/origin/self-review restriction. Do not retry blindly.             |
| 409                            | Unique or concurrent conflict; show message and refresh relevant data.        |
| 413                            | File too large; point to 5 MiB limit.                                         |
| 503                            | Image storage unavailable; retry without losing form state.                   |
| Network/CORS/5xx               | Connection/error state; never silently treat as an empty catalogue.           |

Use frontend validation to provide field errors before submission, but the server
remains authoritative. Required text must be trimmed. Avoid sending empty strings
for optional constrained fields; use omission or JSON null where supported.

## 11. Next.js page map and data requirements

Suggested frontend routes (not additional backend endpoints):

| Next route                   | Required backend data / actions                                         |
| ---------------------------- | ----------------------------------------------------------------------- |
| `/`                          | Product/category reads; catalogue links, featured real listings.        |
| `/products`                  | Filter/search UI backed by GET /products; URL search state.             |
| `/products/[slug]`           | bySlug -> numeric id -> reviews/related; own review controls.           |
| `/stores/[slug]`             | Public storefront, seller products/reviews/ratings.                     |
| `/people/[username]`         | PublicProfile, no private contact fields.                               |
| `/sign-up`                   | auth.signUp, then profile onboarding.                                   |
| `/sign-in`                   | auth.signIn, session refresh, safe return navigation.                   |
| `/account/profile`           | OwnProfile create/edit, picture, completeness.                          |
| `/account/reviews`           | Both own-review collections, editing/deletion and target links.         |
| `/sell`                      | Seller onboarding or redirect to existing seller dashboard.             |
| `/seller`                    | OwnSellerStatistics: inventory and seller reviews, not revenue.         |
| `/seller/store`              | OwnSeller settings/logo/banner, public storefront link.                 |
| `/seller/products`           | Own listings with status filter and pagination.                         |
| `/seller/products/new`       | Categories, CreateProductInput, multiple images.                        |
| `/seller/products/[id]/edit` | Private ownDetail, update/stock/archive/restore/images.                 |
| `/seller/categories`         | Store-owner category list and creation; also offer an inline popup while adding a product. |
| `/admin/categories`          | Optional compatibility page for category management. |
| `/admin/verify-seller`       | Optional operator page: known store slug -> id -> guarded verification. |
| `/cart`                      | Optional browser-only saved selections; checkout unavailable.           |

Use server components for public layout/SEO/read-only public data where helpful.
Use client components for auth bootstrap, private data, forms, upload previews,
interactive filters and mutations. Frontend route guards improve UX; backend
guards enforce security. Do not cache one user's private data in a shared layout.

Suggested source organization:

```text
src/
  app/                    # routes, layouts, loading/error/not-found views
  components/             # accessible UI primitives, cards, empty states
  features/
    auth/                 # session provider and sign-in/up forms
    catalog/              # filters, catalogue, product detail/gallery
    profiles/             # profile forms, completion, public profile
    sellers/              # onboarding, storefront/settings, statistics
    listings/             # inventory table, create/edit/image management
    reviews/              # reviews, rating summary, own-review management
  lib/
    frontend-contract.ts
    frontend-client.ts
    api.ts                # configured client, no server secrets
    money.ts              # display/precise optional local-cart arithmetic
```

Choose a client data library if desired; the contract does not require one.
Use accessible labelled forms, keyboard-operable dialogs/galleries, focusable
errors, mobile layouts, loading skeletons, and real empty/error states. Render
descriptions/comments as text (no unsanitized HTML).

## 12. Mutation refresh/invalidation contract

Suggested cache-key families (include authenticated account identity in private
keys; include all filters/page in list keys):

`session`, `my-profile`, `public-profile`, `my-seller`, `seller-stats`,
`storefront`, `categories`, `products`, `product`, `seller-products`, `related`,
`my-listings`, `my-listing`, `product-reviews`, `product-ratings`,
`seller-reviews`, `seller-ratings`, `my-product-reviews`, `my-seller-reviews`.

| Mutation                             | Refresh at minimum                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Signup/signin                        | Session, own profile/store bootstrap; previous-account private caches.                                        |
| Signout                              | Clear session and all private cached collections.                                                             |
| Profile/name/picture                 | Own profile, session user, old/new public username, relevant reviewer displays.                               |
| Seller create/settings/images        | Own store/stats, storefront old/new slug, product seller cards, profile seller status.                        |
| Category create                      | Category list/selectors.                                                                                      |
| Product create/update/archive/images | Own listings/detail, public catalogue/detail old/new slug, related lists, storefront lists and active counts. |
| Product review create/edit/delete    | Product reviews/ratings/detail, product list card ratings, own product reviews.                               |
| Seller review create/edit/delete     | Seller reviews/ratings, storefront/own seller statistics, own seller reviews.                                 |
| Seller verification                  | Storefront, own store, profile seller status, product seller cards.                                           |

No real-time event API exists. Do not promise immediate cross-browser updates;
use appropriate re-fetching on focus/navigation. Fetch no-store does not itself
invalidate a separate client query library's in-memory cache.

## 13. Optional browser-only cart boundaries

If included, store product IDs and quantities on this device, optionally with a
display snapshot. Re-fetch products before showing current price/availability.
Never claim the cart reserves stock or is synced to the backend. Keep currencies
separate; no exchange-rate API exists. No checkout/payment/order button may
report success. Backend order/payment implementation is a separate project phase.

## 14. Acceptance checklist for the frontend build

- Browser signup/login set a working session; reload remains signed in; logout
  clears private UI. No token appears in localStorage or logs.
- Next runs on 3001 and Nest on 3000; trusted Origin/CORS is configured explicitly.
- Session loading/null/error states are distinct; profile/store 404s are onboarding.
- Catalogue filters use real supported query keys, preserve URL state, and reset
  pagination. All product amounts display their currency and exact money model.
- Product pages resolve by slug; edit pages use numeric IDs and the private route.
- Categories, products, storefronts, and public profiles come from real API data.
- Forms only submit DTO fields; changing email/role/verification through normal
  profile/seller forms is impossible. Private public-profile fields stay private.
- Uploads use correct field names, limits and FormData; full returned owner objects
  and append/remove semantics are handled correctly.
- Owner/seller/admin restrictions produce helpful 401/403 states, not false success.
- Own-review editing uses authoritative own-review results, not matching names.
- Seller/product reviews and rating distributions remain separate and refresh after changes.
- Archived/sold-out products are handled as unavailable on public pages; owner
  edit/list routes still work. Archiving requires confirmation and preserves data.
- No nonexistent checkout/orders/payment, seller-directory, password-recovery,
  role-discovery, cloud-upload-signature, or notification APIs are fabricated.
- Empty/error/loading, mobile, keyboard navigation, and validation feedback are tested.

## 15. Supporting references

Verification performed for this handoff: the two TypeScript companion files
compile in strict mode, and local mock-fetch checks pass for credential options,
query encoding, JSON/null handling, multipart upload names, seller ID/slug routes,
signed-out null sessions, and both error envelopes. No real HTTP calls or database
writes were made by these checks. A Next app and browser integration have not yet
been built/tested; the trusted-origin/environment changes above remain setup work
for that frontend project.

The backend source and companion wire types are the authority for this project.
Framework guidance used for the integration notes:

- [Next.js installation](https://nextjs.org/docs/app/getting-started/installation)
- [Next.js server fetch behavior](https://nextjs.org/docs/app/api-reference/functions/fetch)
- [Better Auth basic usage](https://better-auth.com/docs/basic-usage)
- [Better Auth cookies](https://better-auth.com/docs/concepts/cookies)
- [Better Auth session management](https://better-auth.com/docs/concepts/session-management)
