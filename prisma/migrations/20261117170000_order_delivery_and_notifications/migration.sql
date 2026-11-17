CREATE TYPE "OrderFulfilmentStatus" AS ENUM ('ORDER_RECEIVED', 'PENDING_SHIPPING', 'SHIPPED', 'DELIVERED');
ALTER TABLE "Order" ADD COLUMN "shippingAddress" JSONB, ADD COLUMN "fulfilmentStatus" "OrderFulfilmentStatus";
ALTER TABLE "OrderItem" ADD COLUMN "imageUrl" TEXT;
UPDATE "Order" SET "fulfilmentStatus" = 'PENDING_SHIPPING' WHERE "status" = 'PAID';
CREATE TABLE "SellerOrderNotification" (
  "orderId" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "firstAttemptAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "providerId" TEXT,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SellerOrderNotification_pkey" PRIMARY KEY ("orderId")
);
CREATE INDEX "SellerOrderNotification_sentAt_nextAttemptAt_idx" ON "SellerOrderNotification"("sentAt", "nextAttemptAt");
ALTER TABLE "SellerOrderNotification" ADD CONSTRAINT "SellerOrderNotification_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
