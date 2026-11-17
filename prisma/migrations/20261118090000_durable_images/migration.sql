CREATE TABLE "UploadedImage" (
  "key" TEXT NOT NULL,
  "data" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UploadedImage_pkey" PRIMARY KEY ("key")
);
UPDATE "OrderItem" AS item SET "imageUrl" = (
  SELECT image."url" FROM "ProductImage" AS image
  WHERE image."productId" = item."productId"
  ORDER BY image."sortOrder", image."id" LIMIT 1
) WHERE item."imageUrl" IS NULL;
