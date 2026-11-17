# Copyable Next.js frontend build brief

Give the frontend builder these four files together:

1. This build brief.
2. `FRONTEND_CONTRACT.md` (complete HTTP/UI contract).
3. `frontend-contract.ts` (wire types).
4. `frontend-client.ts` (browser SDK).

The application has not been built by these documentation files. The brief below
is an implementation request for a separate Next.js frontend project.

---

Build a responsive, accessible Next.js App Router ecommerce **marketplace
frontend** in a separate project using TypeScript and Tailwind CSS. Integrate
with the existing NestJS backend exactly as specified in the attached frontend
contract. Build real working pages, not just static mockups.

## Architecture and configuration

- Use the supplied HTTP types and client in `src/lib`; do not import Prisma or
  backend-generated TypeScript models into browser bundles.
- Backend origin: `http://localhost:3000`.
- Frontend origin: `http://localhost:3001`.
- Frontend `.env.local`: `NEXT_PUBLIC_API_URL=http://localhost:3000`.
- Document the required backend trusted origin `http://localhost:3001` and the
  need to restart Nest after adding it. Do not alter database credentials.
- Use the existing Better Auth cookie session. Do not add NextAuth/Auth.js,
  another auth server, frontend database credentials, JWT localStorage auth,
  or a fake authentication provider.
- Use client-side authenticated requests with credentials included. Browser
  Origin headers are automatic. Do not assume server fetch forwards API cookies.
- Use server components for public layouts/SEO/read-only public content when
  helpful, and client components for auth, private data, forms, filters, and uploads.
- Choose a consistent form/data-fetching strategy and centralize API calls.
- Keep secrets out of NEXT_PUBLIC variables and browser logs.

## Implement pages

- Home: real categories and featured active products, clear catalogue navigation.
- `/products`: search, category/condition/location/seller/price filters, sorting,
  pagination, URL-synchronized query state, loading/empty/error results.
- `/products/[slug]`: gallery, title, money/currency/discount, seller link,
  description, stock, product ratings/reviews, related products.
- `/stores/[slug]`: public store, logo/banner, verification badge, seller rating
  summary, products, and independent seller reviews.
- `/people/[username]`: safe public profile only.
- `/sign-up` and `/sign-in`: email/password forms, proper errors, session refresh,
  loading states, and safe return navigation.
- `/account/profile`: create/update private profile, picture replacement/removal,
  read-only account email, completion checklist.
- `/account/reviews`: separately paginated own product/seller reviews with edit/delete.
- `/sell`: create one seller profile or navigate to the existing seller area.
- `/seller`: inventory status counts, active product count, and seller reputation.
- `/seller/store`: own store settings, logo/banner uploads/removal, public store link.
- `/seller/products`: own listing table/cards, status filter, pagination, edit/archive.
- `/seller/products/new`: valid categories, full product DTO form, image previews/upload.
- `/seller/products/[id]/edit`: load the private own-product endpoint; edit fields,
  price/discount, stock, availability/status, and append/remove product images.
- Offer category creation directly in the product editor with a popup for store owners. `/seller/categories` may also manage category creation; seller verification remains an administrator action.
  with real 403 handling. There is no admin-role discovery endpoint or user/store
  directory. Do not fabricate session role fields or admin list APIs.
- Optional `/cart`: clearly labelled device-only saved selections, with refreshed
  prices/availability and no enabled checkout/payment workflow.

## Exact integration requirements

- Use `/products/slug/:slug` for a customer product page, never `/products/:slug`.
- Use numeric `/products/me/listings/:id` for seller edit/draft/archive views.
- Product list items have a short `ratings` overview; public detail has full
  distribution; product mutations/own detail return Product without ratings.
- Categories return an array, not a paginated envelope. Never invent category IDs.
- Product responses have nested category/seller objects; writes use categoryId
  and never accept sellerId. Preserve decimal strings rather than a floating-point
  database-money model. Display each product's own currency.
- Empty profile/store 404 after login means onboarding, not failed authentication.
  Query these independently; stores may exist without personal profiles.
- Product DELETE is archive. Preserve the user's understanding that it can be
  restored, and refresh catalogue/storefront/owner lists after changes.
- Publicly unavailable products return 404. Do not use public detail routes to
  load a seller's draft or archived product.
- Profile email is read-only. Public profiles/storefronts exclude private contact
  details. Do not spread fetched response objects into write payloads.
- Profile/store uploads use `image`; product uploads use repeated `images` fields.
  Use FormData with no manually set Content-Type. Enforce 5 MiB JPEG/PNG/WebP and
  ten images per product in the UI; the server validates actual image content.
- Product uploads append images. Explicitly delete removed existing image IDs.
  Do not send files, base64 strings, URLs, or image arrays in product JSON DTOs.
- Omit untouched values. Use JSON null only for nullable fields. Multipart string
  `"null"` is not null; split nullable-field clearing into a separate JSON PATCH.
- Show indeterminate native-fetch upload progress rather than fabricated percentages.
- Do not identify review owners by display name: public reviewer IDs are hidden.
  My Reviews endpoints provide authoritative ownership. Their lists are paginated.
- Product and seller reviews/rating statistics must stay separate. Seller review
  POST uses numeric seller ID, whereas its public GET list uses seller slug.
- Review duplicate/ownership/self-review rules come from the backend. No verified
  purchase badge or review-image attachment support is available.
- Treat null session, 400, 401, 403, 404, 409, 413, storage 503, and network/CORS
  failures distinctly. Retain form values after recoverable failures.
- Refetch/invalidate the contract's affected cache families after mutations;
  clear private cached data on logout or account switch.

## UI quality and honesty

- Use clear navigation for guests, signed-in accounts, and sellers, with a
  consistent responsive layout, semantic HTML, keyboard support, visible focus,
  labelled fields, and accessible form/dialog errors.
- Include real loading, empty, not-found, error, disabled, and success states.
- Render comments/descriptions as plain text unless a deliberate sanitization
  policy is implemented. Images need useful alt text and fallback placeholders.
- Never invent ratings, stock, store verification, sales, revenue, orders,
  payment success, user permissions, or API responses.
- There are no order, checkout, payment, shipping, refund, coupon, notification,
  chat, wishlist-sync, seller-directory, or configured password-recovery APIs.
  Do not create fake calls to them. Clearly identify backend enhancements needed
  for a later transactional ecommerce phase.
- Do not modify the existing backend architecture or add routes just to make the
  frontend appear complete. Report any backend changes that would be needed.

## Validation and delivery

- Implement the frontend, then verify its build, TypeScript, lint, and relevant
  UI/integration tests. Use real backend data when available; make development
  mocks explicitly opt-in, never the production data path.
- Test signup/signin/reload/signout, missing-profile onboarding, seller onboarding,
  products/filtering/pagination, owner restrictions, image replacement/removal,
  draft/archive flows, duplicate reviews, and cache refreshes.
- Do not claim an unexecuted browser scenario or unsupported checkout flow passed.
- Provide setup commands, environment-variable examples, a short file summary,
  and a brief learning note explaining each completed implementation stage.

Follow the attached `FRONTEND_CONTRACT.md` and wire types when examples or
assumptions conflict. State missing backend capabilities instead of inventing them.
