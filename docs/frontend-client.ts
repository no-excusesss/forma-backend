/** Framework-independent browser SDK. Copy beside frontend-contract.ts in Next.
 * Fetch wrapper throws MarketplaceApiError. It does not validate JSON at runtime.
 * Never use this browser wrapper to imply automatic SSR cookie forwarding.
 */
import type {
  ApiErrorBody,
  ArchiveResponse,
  Category,
  CreateCategoryInput,
  CreateProductInput,
  CreateProfileInput,
  CreateReviewInput,
  CreateSellerInput,
  Id,
  ImageRemovalResponse,
  OwnProductQuery,
  OwnProductReview,
  OwnProfile,
  OwnSeller,
  OwnSellerReview,
  OwnSellerStatistics,
  Page,
  Product,
  ProductDetail,
  ProductListItem,
  ProductQuery,
  ProductReview,
  ProfileCompletion,
  PublicProfile,
  PublicSeller,
  RatingSummary,
  ReviewDeletionResponse,
  ReviewPage,
  ReviewQuery,
  SellerReview,
  SessionResponse,
  SignInInput,
  SignInResponse,
  SignUpInput,
  SignUpResponse,
  Storefront,
  UpdateProductInput,
  UpdateProfileInput,
  UpdateReviewInput,
  UpdateSellerInput,
  VerificationStatus,
} from './frontend-contract.js';

export class MarketplaceApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly messages: string[],
    public readonly body: unknown,
  ) {
    super(messages.join('\n'));
    this.name = 'MarketplaceApiError';
  }
}

const segment = (value: string | number) => encodeURIComponent(String(value));
const MAX_FILE_SIZE = 5 * 1024 * 1024;

function appendFile(form: FormData, field: 'image' | 'images', file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > MAX_FILE_SIZE
  ) {
    throw new TypeError('Choose a JPEG, PNG, or WebP image up to 5 MiB.');
  }
  form.append(field, file);
}

function productBody(
  input: CreateProductInput | UpdateProductInput,
  files: File[],
) {
  if (!files.length) return { json: input };
  if (files.length > 10)
    throw new TypeError('At most 10 product images are supported.');
  const form = new FormData();
  for (const [field, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (value === null)
      throw new TypeError(
        'Use a separate JSON PATCH to clear nullable fields; multipart cannot encode JSON null.',
      );
    form.append(field, String(value));
  }
  for (const file of files) appendFile(form, 'images', file);
  return { form };
}

export function createMarketplaceClient(
  baseURL: string,
  fetcher: typeof fetch = globalThis.fetch,
) {
  const origin = new URL(baseURL);
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash ||
    origin.username ||
    origin.password
  ) {
    throw new TypeError(
      'API URL must be an HTTP(S) origin such as http://localhost:3000.',
    );
  }

  async function call<T>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
      query?: object;
      json?: unknown;
      form?: FormData;
      signal?: AbortSignal;
    } = {},
  ): Promise<T> {
    const url = new URL(path, origin);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined && value !== null && value !== '')
        url.searchParams.set(key, String(value));
    }
    const response = await fetcher(url.toString(), {
      method: options.method ?? 'GET',
      credentials: 'include',
      cache: 'no-store',
      signal: options.signal,
      ...(options.json !== undefined
        ? {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(options.json),
          }
        : {}),
      ...(options.form ? { body: options.form } : {}),
    });
    const text = await response.text();
    let result: unknown;
    try {
      result = text ? JSON.parse(text) : undefined;
    } catch {
      result = undefined;
    }
    if (!response.ok) {
      const body = result as Partial<ApiErrorBody> | undefined;
      const message = body?.message;
      const messages = Array.isArray(message)
        ? message
        : typeof message === 'string'
          ? [message]
          : [`Request failed (${response.status}).`];
      throw new MarketplaceApiError(response.status, messages, result);
    }
    return result as T;
  }

  const upload = <T>(path: string, file: File) => {
    const form = new FormData();
    appendFile(form, 'image', file);
    return call<T>(path, { method: 'POST', form });
  };

  return {
    auth: {
      health: () => call<{ ok: true }>('/api/auth/ok'),
      signUp: (input: SignUpInput) =>
        call<SignUpResponse>('/api/auth/sign-up/email', {
          method: 'POST',
          json: input,
        }),
      signIn: (input: SignInInput) =>
        call<SignInResponse>('/api/auth/sign-in/email', {
          method: 'POST',
          json: input,
        }),
      session: () => call<SessionResponse>('/api/auth/get-session'),
      signOut: () =>
        call<{ success: boolean }>('/api/auth/sign-out', {
          method: 'POST',
          json: {},
        }),
    },
    profiles: {
      create: (input: CreateProfileInput) =>
        call<OwnProfile>('/users/profile', { method: 'POST', json: input }),
      mine: () => call<OwnProfile>('/users/me/profile'),
      completion: () =>
        call<ProfileCompletion>('/users/me/profile/completeness'),
      update: (input: UpdateProfileInput) =>
        call<OwnProfile>('/users/me/profile', { method: 'PATCH', json: input }),
      public: (username: string) =>
        call<PublicProfile>(`/users/${segment(username)}/profile`),
      uploadPicture: (file: File) =>
        upload<OwnProfile>('/users/me/profile-picture', file),
      removePicture: () =>
        call<OwnProfile>('/users/me/profile-picture', { method: 'DELETE' }),
    },
    sellers: {
      create: (input: CreateSellerInput) =>
        call<OwnSeller>('/sellers', { method: 'POST', json: input }),
      mine: () => call<OwnSeller>('/sellers/me'),
      update: (input: UpdateSellerInput) =>
        call<OwnSeller>('/sellers/me', { method: 'PATCH', json: input }),
      statistics: () => call<OwnSellerStatistics>('/sellers/me/statistics'),
      storefront: (slug: string) =>
        call<Storefront>(`/sellers/${segment(slug)}`),
      products: (slug: string, query: ProductQuery = {}) =>
        call<Page<ProductListItem>>(`/sellers/${segment(slug)}/products`, {
          query,
        }),
      uploadLogo: (file: File) => upload<OwnSeller>('/sellers/me/logo', file),
      uploadBanner: (file: File) =>
        upload<OwnSeller>('/sellers/me/banner', file),
      removeLogo: () =>
        call<OwnSeller>('/sellers/me/logo', { method: 'DELETE' }),
      removeBanner: () =>
        call<OwnSeller>('/sellers/me/banner', { method: 'DELETE' }),
      verify: (id: Id, verificationStatus: VerificationStatus) =>
        call<PublicSeller>(`/sellers/${id}/verification`, {
          method: 'PATCH',
          json: { verificationStatus },
        }),
    },
    categories: {
      list: () => call<Category[]>('/product-categories'),
      create: (input: CreateCategoryInput) =>
        call<Category>('/product-categories', { method: 'POST', json: input }),
    },
    products: {
      list: (query: ProductQuery = {}, signal?: AbortSignal) =>
        call<Page<ProductListItem>>('/products', { query, signal }),
      byId: (id: Id) => call<ProductDetail>(`/products/${id}`),
      bySlug: (slug: string) =>
        call<ProductDetail>(`/products/slug/${segment(slug)}`),
      related: (id: Id, query: ProductQuery = {}) =>
        call<Page<ProductListItem>>(`/products/${id}/related`, { query }),
      mine: (query: OwnProductQuery = {}) =>
        call<Page<ProductListItem>>('/products/me/listings', { query }),
      ownDetail: (id: Id) => call<Product>(`/products/me/listings/${id}`),
      create: (input: CreateProductInput, files: File[] = []) =>
        call<Product>('/products', {
          method: 'POST',
          ...productBody(input, files),
        }),
      update: (id: Id, input: UpdateProductInput, files: File[] = []) =>
        call<Product>(`/products/${id}`, {
          method: 'PATCH',
          ...productBody(input, files),
        }),
      archive: (id: Id) =>
        call<ArchiveResponse>(`/products/${id}`, { method: 'DELETE' }),
      addImages: (id: Id, files: File[]) => {
        if (!files.length || files.length > 10)
          throw new TypeError('Choose 1–10 product images.');
        const form = new FormData();
        for (const file of files) appendFile(form, 'images', file);
        return call<Product>(`/products/${id}/images`, {
          method: 'POST',
          form,
        });
      },
      removeImage: (id: Id, imageId: Id) =>
        call<ImageRemovalResponse>(`/products/${id}/images/${imageId}`, {
          method: 'DELETE',
        }),
    },
    productReviews: {
      create: (productId: Id, input: CreateReviewInput) =>
        call<ProductReview>(`/products/${productId}/reviews`, {
          method: 'POST',
          json: input,
        }),
      list: (productId: Id, query: ReviewQuery = {}) =>
        call<ReviewPage<ProductReview>>(`/products/${productId}/reviews`, {
          query,
        }),
      ratings: (productId: Id) =>
        call<RatingSummary>(`/products/${productId}/ratings`),
      byId: (id: Id) => call<ProductReview>(`/product-reviews/${id}`),
      update: (id: Id, input: UpdateReviewInput) =>
        call<ProductReview>(`/product-reviews/${id}`, {
          method: 'PATCH',
          json: input,
        }),
      remove: (id: Id) =>
        call<ReviewDeletionResponse>(`/product-reviews/${id}`, {
          method: 'DELETE',
        }),
      mine: (query: ReviewQuery = {}) =>
        call<Page<OwnProductReview>>('/users/me/product-reviews', { query }),
    },
    sellerReviews: {
      create: (sellerId: Id, input: CreateReviewInput) =>
        call<SellerReview>(`/sellers/${sellerId}/reviews`, {
          method: 'POST',
          json: input,
        }),
      list: (slug: string, query: ReviewQuery = {}) =>
        call<ReviewPage<SellerReview>>(`/sellers/${segment(slug)}/reviews`, {
          query,
        }),
      ratings: (slug: string) =>
        call<RatingSummary>(`/sellers/${segment(slug)}/ratings`),
      byId: (id: Id) => call<SellerReview>(`/seller-reviews/${id}`),
      update: (id: Id, input: UpdateReviewInput) =>
        call<SellerReview>(`/seller-reviews/${id}`, {
          method: 'PATCH',
          json: input,
        }),
      remove: (id: Id) =>
        call<ReviewDeletionResponse>(`/seller-reviews/${id}`, {
          method: 'DELETE',
        }),
      mine: (query: ReviewQuery = {}) =>
        call<Page<OwnSellerReview>>('/users/me/seller-reviews', { query }),
    },
    legacyUsers: (name?: string) =>
      call<{ id: Id; name: string }[]>('/user', { query: { name } }),
  };
}
