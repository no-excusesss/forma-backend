/** HTTP wire types for the existing Nest marketplace. Copy into the Next app.
 * Dates are JSON strings. Money is decimal text. These are NOT Prisma models.
 * Baseline: Better Auth dashboard disabled; no orders/checkout/payment API.
 */
export type Id = number;
export type AuthId = string; // Better Auth serializes IDs as strings.
export type ISODateTime = string;
export type DateOnly = string;
export type Money = string;
export type Gender =
  'MALE' | 'FEMALE' | 'NON_BINARY' | 'OTHER' | 'PREFER_NOT_TO_SAY';
export type VerificationStatus =
  'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
export type ProductCondition = 'NEW' | 'USED' | 'REFURBISHED';
export type ProductStatus = 'DRAFT' | 'ACTIVE' | 'SOLD_OUT' | 'ARCHIVED';
export type ProductSort = 'newest' | 'oldest' | 'price_asc' | 'price_desc';
export type ReviewSort = 'newest' | 'oldest';
export type Rating = 1 | 2 | 3 | 4 | 5;

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
export interface Page<T> {
  items: T[];
  pagination: Pagination;
}
export interface RatingOverview {
  averageRating: number;
  totalReviews: number;
}
export interface RatingSummary extends RatingOverview {
  ratingDistribution: Record<'1' | '2' | '3' | '4' | '5', number>;
}
export interface ReviewPage<T> extends Page<T> {
  ratings: RatingSummary;
}
export interface PaginationQuery {
  page?: number;
  limit?: number;
}
export interface ProductQuery extends PaginationQuery {
  search?: string;
  categoryId?: Id;
  category?: string;
  sellerId?: Id;
  minPrice?: Money;
  maxPrice?: Money;
  condition?: ProductCondition;
  country?: string;
  state?: string;
  city?: string;
  sort?: ProductSort;
}
export interface OwnProductQuery extends ProductQuery {
  status?: ProductStatus;
}
export interface ReviewQuery extends PaginationQuery {
  rating?: Rating;
  sort?: ReviewSort;
}

// Raw Better Auth responses, not the { data, error } Better Auth React SDK envelope.
export interface AuthUser {
  id: AuthId;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  // No role, sellerId, username, firstName, or lastName in the current auth config.
}
export interface AuthSession {
  id: AuthId;
  userId: AuthId;
  expiresAt: ISODateTime;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  token: string; // Sensitive; never persist/log this or turn it into a bearer JWT.
  ipAddress?: string | null;
  userAgent?: string | null;
}
export type SessionResponse = { user: AuthUser; session: AuthSession } | null;
export interface SignUpInput {
  name: string;
  email: string;
  password: string;
}
export interface SignInInput {
  email: string;
  password: string;
  rememberMe?: boolean;
}
export interface SignUpResponse {
  user: AuthUser;
  token: string | null;
}
export interface SignInResponse {
  user: AuthUser;
  token: string;
  redirect: boolean;
  url?: string;
}

export interface CreateProfileInput {
  firstName: string;
  lastName: string;
  username: string;
  phoneNumber?: string | null;
  bio?: string | null;
  dateOfBirth?: DateOnly | null;
  nationality?: string | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  gender?: Gender | null;
  preferredLanguage?: string | null;
  address?: string | null;
}
export type UpdateProfileInput = Partial<CreateProfileInput>;
export interface ProfileCompletion {
  complete: boolean;
  missingFields: string[];
}
export interface OwnProfile {
  id: Id;
  userId: Id;
  firstName: string;
  lastName: string;
  username: string;
  phoneNumber: string | null;
  bio: string | null;
  dateOfBirth: ISODateTime | null; // Render the date portion; request input is YYYY-MM-DD.
  nationality: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  gender: Gender | null;
  preferredLanguage: string | null;
  address: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  email: string;
  profilePicture: string | null;
  accountCreatedAt: ISODateTime;
  isSeller: boolean;
  seller: {
    id: Id;
    slug: string;
    verificationStatus: VerificationStatus;
  } | null;
  completion: ProfileCompletion;
}
export interface PublicProfile {
  firstName: string;
  lastName: string;
  username: string;
  bio: string | null;
  country: string | null;
  city: string | null;
  preferredLanguage: string | null;
  profilePicture: string | null;
  accountCreatedAt: ISODateTime;
  isSeller: boolean;
  seller: {
    slug: string;
    displayName: string;
    verificationStatus: VerificationStatus;
  } | null;
}

export interface CreateSellerInput {
  displayName: string;
  slug: string;
  description: string;
  country: string;
  state: string;
  city: string;
  businessName?: string | null;
  businessEmail?: string | null;
  businessPhone?: string | null;
  businessAddress?: string | null;
}
export type UpdateSellerInput = Partial<CreateSellerInput>;
export interface PublicSeller {
  id: Id; // Seller-profile ID, not user-account ID.
  displayName: string;
  slug: string;
  description: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  country: string;
  state: string;
  city: string;
  verificationStatus: VerificationStatus;
  createdAt: ISODateTime;
}
export interface SellerStatistics extends RatingSummary {
  activeProducts: number;
}
export interface OwnSellerStatistics extends SellerStatistics {
  productsByStatus: Partial<Record<ProductStatus, number>>; // Missing statuses mean zero.
}
export interface Storefront extends PublicSeller {
  statistics: SellerStatistics;
}
export interface OwnSeller extends PublicSeller {
  userId: Id;
  businessName: string | null;
  businessEmail: string | null;
  businessPhone: string | null;
  businessAddress: string | null;
  updatedAt: ISODateTime;
  statistics: OwnSellerStatistics;
}
export type SellerCard = Pick<
  PublicSeller,
  'id' | 'displayName' | 'slug' | 'logoUrl' | 'verificationStatus'
>;
export interface Category {
  id: Id;
  name: string;
  slug: string;
}
export interface CreateCategoryInput {
  name: string;
  slug: string;
}
export interface ProductImage {
  id: Id;
  url: string;
  sortOrder: number;
}
export interface CreateProductInput {
  title: string;
  slug?: string;
  description: string;
  shortDescription?: string | null;
  price: Money;
  currency: string;
  discountPrice?: Money | null;
  categoryId: Id;
  brand?: string | null;
  condition?: ProductCondition;
  stockQuantity: number;
  available?: boolean;
  status?: ProductStatus;
  country: string;
  state: string;
  city: string;
}
export type UpdateProductInput = Partial<CreateProductInput>;
// Product writes and GET /products/me/listings/:id return this base shape.
export interface Product {
  id: Id;
  title: string;
  slug: string;
  description: string;
  shortDescription: string | null;
  price: Money;
  currency: string;
  discountPrice: Money | null;
  brand: string | null;
  condition: ProductCondition;
  stockQuantity: number;
  available: boolean;
  status: ProductStatus;
  country: string;
  state: string;
  city: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  category: Category;
  seller: SellerCard;
  images: ProductImage[];
}
export interface ProductListItem extends Product {
  ratings: RatingOverview;
}
export interface ProductDetail extends Product {
  ratings: RatingSummary;
}

export interface CreateReviewInput {
  rating: Rating;
  title?: string | null;
  comment: string;
}
export type UpdateReviewInput = Partial<CreateReviewInput>;
export interface ReviewAuthor {
  name: string;
  image: string | null;
  profile: { username: string } | null;
  // No reviewer/user ID: use the authenticated user's own-review endpoints.
}
export interface Review {
  id: Id;
  rating: Rating;
  title: string | null;
  comment: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  reviewer: ReviewAuthor;
}
export interface ProductReview extends Review {
  productId: Id;
}
export interface SellerReview extends Review {
  sellerId: Id;
}
export interface OwnProductReview extends Review {
  product: Pick<Product, 'id' | 'slug' | 'title' | 'status'>;
  // No root productId in this endpoint's response.
}
export interface OwnSellerReview extends Review {
  seller: Pick<PublicSeller, 'id' | 'slug' | 'displayName'>;
  // No root sellerId in this endpoint's response.
}
export interface ArchiveResponse {
  id: Id;
  status: 'ARCHIVED';
}
export interface ImageRemovalResponse {
  id: Id;
  removed: true;
}
export interface ReviewDeletionResponse {
  id: Id;
  deleted: true;
}

export interface NestErrorBody {
  statusCode: number;
  message: string | string[];
  error?: string;
}
export interface AuthErrorBody {
  code?: string;
  message: string;
}
export type ApiErrorBody = NestErrorBody | AuthErrorBody;
