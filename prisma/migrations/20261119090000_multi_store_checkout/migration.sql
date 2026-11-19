-- Existing orders keep their seller. A new seller-less parent represents one
-- combined payment; its children each belong to a single seller.
ALTER TABLE "Order" ALTER COLUMN "sellerId" DROP NOT NULL;
ALTER TABLE "Order" ADD COLUMN "parentOrderId" TEXT;
CREATE INDEX "Order_parentOrderId_idx" ON "Order"("parentOrderId");
ALTER TABLE "Order" ADD CONSTRAINT "Order_parentOrderId_fkey"
  FOREIGN KEY ("parentOrderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
