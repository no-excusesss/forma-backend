BEGIN;

CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'NON_BINARY', 'OTHER', 'PREFER_NOT_TO_SAY');
CREATE TYPE "SellerVerificationStatus" AS ENUM ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED');
CREATE TYPE "ProductCondition" AS ENUM ('NEW', 'USED', 'REFURBISHED');
CREATE TYPE "ProductStatus" AS ENUM ('DRAFT', 'ACTIVE', 'SOLD_OUT', 'ARCHIVED');
ALTER TABLE "User" ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'USER';

CREATE TABLE "UserProfile" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL,
  "firstName" VARCHAR(80) NOT NULL,
  "lastName" VARCHAR(80) NOT NULL,
  "username" VARCHAR(40) NOT NULL,
  "phoneNumber" VARCHAR(30),
  "bio" VARCHAR(2000),
  "dateOfBirth" DATE,
  "nationality" VARCHAR(80),
  "country" VARCHAR(80),
  "state" VARCHAR(100),
  "city" VARCHAR(100),
  "gender" "Gender",
  "preferredLanguage" VARCHAR(20),
  "address" VARCHAR(500),
  "pictureKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserProfile_username_format" CHECK ("username" ~ '^[a-z0-9_]{3,40}$' AND "username" NOT IN ('me', 'profile')),
  CONSTRAINT "UserProfile_birth_date" CHECK ("dateOfBirth" IS NULL OR "dateOfBirth" BETWEEN DATE '1900-01-01' AND CURRENT_DATE)
);

CREATE TABLE "SellerProfile" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL,
  "displayName" VARCHAR(120) NOT NULL,
  "slug" VARCHAR(80) NOT NULL,
  "description" VARCHAR(5000) NOT NULL,
  "logoUrl" TEXT,
  "logoKey" TEXT,
  "bannerUrl" TEXT,
  "bannerKey" TEXT,
  "businessName" VARCHAR(160),
  "businessEmail" VARCHAR(254),
  "businessPhone" VARCHAR(30),
  "country" VARCHAR(80) NOT NULL,
  "state" VARCHAR(100) NOT NULL,
  "city" VARCHAR(100) NOT NULL,
  "businessAddress" VARCHAR(500),
  "verificationStatus" "SellerVerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SellerProfile_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" NOT IN ('me', 'id', 'stats'))
);

CREATE TABLE "ProductCategory" (
  "id" SERIAL PRIMARY KEY,
  "name" VARCHAR(100) NOT NULL,
  "slug" VARCHAR(80) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductCategory_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

CREATE TABLE "Product" (
  "id" SERIAL PRIMARY KEY,
  "sellerId" INTEGER NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "slug" VARCHAR(100) NOT NULL,
  "description" VARCHAR(10000) NOT NULL,
  "shortDescription" VARCHAR(500),
  "price" DECIMAL(14,2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "discountPrice" DECIMAL(14,2),
  "categoryId" INTEGER NOT NULL,
  "brand" VARCHAR(100),
  "condition" "ProductCondition" NOT NULL DEFAULT 'NEW',
  "stockQuantity" INTEGER NOT NULL DEFAULT 0,
  "available" BOOLEAN NOT NULL DEFAULT true,
  "status" "ProductStatus" NOT NULL DEFAULT 'DRAFT',
  "country" VARCHAR(80) NOT NULL,
  "state" VARCHAR(100) NOT NULL,
  "city" VARCHAR(100) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Product_price_nonnegative" CHECK ("price" >= 0),
  CONSTRAINT "Product_discount_valid" CHECK ("discountPrice" IS NULL OR ("discountPrice" >= 0 AND "discountPrice" <= "price")),
  CONSTRAINT "Product_stock_valid" CHECK ("stockQuantity" >= 0 AND ("status" <> 'ACTIVE' OR "stockQuantity" > 0) AND ("status" <> 'SOLD_OUT' OR "stockQuantity" = 0)),
  CONSTRAINT "Product_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "Product_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

CREATE TABLE "ProductImage" (
  "id" SERIAL PRIMARY KEY,
  "productId" INTEGER NOT NULL,
  "url" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductImage_order_nonnegative" CHECK ("sortOrder" >= 0)
);

CREATE TABLE "ProductReview" (
  "id" SERIAL PRIMARY KEY,
  "productId" INTEGER NOT NULL,
  "reviewerId" INTEGER NOT NULL,
  "rating" INTEGER NOT NULL,
  "title" VARCHAR(200),
  "comment" VARCHAR(5000) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductReview_rating_range" CHECK ("rating" BETWEEN 1 AND 5)
);

CREATE TABLE "SellerReview" (
  "id" SERIAL PRIMARY KEY,
  "sellerId" INTEGER NOT NULL,
  "reviewerId" INTEGER NOT NULL,
  "rating" INTEGER NOT NULL,
  "title" VARCHAR(200),
  "comment" VARCHAR(5000) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SellerReview_rating_range" CHECK ("rating" BETWEEN 1 AND 5)
);

CREATE UNIQUE INDEX "UserProfile_userId_key" ON "UserProfile"("userId");
CREATE UNIQUE INDEX "UserProfile_username_key" ON "UserProfile"("username");
CREATE UNIQUE INDEX "SellerProfile_userId_key" ON "SellerProfile"("userId");
CREATE UNIQUE INDEX "SellerProfile_slug_key" ON "SellerProfile"("slug");
CREATE INDEX "SellerProfile_country_state_city_idx" ON "SellerProfile"("country", "state", "city");
CREATE UNIQUE INDEX "ProductCategory_name_key" ON "ProductCategory"("name");
CREATE UNIQUE INDEX "ProductCategory_slug_key" ON "ProductCategory"("slug");
CREATE UNIQUE INDEX "Product_slug_key" ON "Product"("slug");
CREATE INDEX "Product_status_available_createdAt_id_idx" ON "Product"("status", "available", "createdAt", "id");
CREATE INDEX "Product_sellerId_status_idx" ON "Product"("sellerId", "status");
CREATE INDEX "Product_categoryId_status_price_idx" ON "Product"("categoryId", "status", "price");
CREATE INDEX "Product_country_state_city_idx" ON "Product"("country", "state", "city");
CREATE INDEX "Product_condition_price_idx" ON "Product"("condition", "price");
CREATE UNIQUE INDEX "ProductImage_storageKey_key" ON "ProductImage"("storageKey");
CREATE INDEX "ProductImage_productId_sortOrder_id_idx" ON "ProductImage"("productId", "sortOrder", "id");
CREATE INDEX "ProductReview_productId_rating_createdAt_idx" ON "ProductReview"("productId", "rating", "createdAt");
CREATE INDEX "ProductReview_reviewerId_createdAt_idx" ON "ProductReview"("reviewerId", "createdAt");
CREATE UNIQUE INDEX "ProductReview_productId_reviewerId_key" ON "ProductReview"("productId", "reviewerId");
CREATE INDEX "SellerReview_sellerId_rating_createdAt_idx" ON "SellerReview"("sellerId", "rating", "createdAt");
CREATE INDEX "SellerReview_reviewerId_createdAt_idx" ON "SellerReview"("reviewerId", "createdAt");
CREATE UNIQUE INDEX "SellerReview_sellerId_reviewerId_key" ON "SellerReview"("sellerId", "reviewerId");

ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SellerProfile" ADD CONSTRAINT "SellerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ProductCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SellerReview" ADD CONSTRAINT "SellerReview_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SellerReview" ADD CONSTRAINT "SellerReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
