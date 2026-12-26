-- Owner decisions D-11, D-12, D-15, D-16, D-17 (2026-12-26). Additive only.

-- D-16: a marketplace payment method (Flipkart collects and settles later).
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'MARKETPLACE';

-- D-17: a cancellation after dispatch is a return when the parcel comes back.
ALTER TYPE "ChannelOrderStatus" ADD VALUE IF NOT EXISTS 'RETURN_PENDING';
ALTER TYPE "ChannelOrderStatus" ADD VALUE IF NOT EXISTS 'RETURNED';

-- D-12 / D-15: chosen per channel when it is set up. Existing channels keep today's behaviour.
CREATE TYPE "ChannelStockScope" AS ENUM ('LINKED_STORE', 'ALL_STORES');
CREATE TYPE "ChannelPriceSource" AS ENUM ('GPOS', 'MARKETPLACE');

ALTER TABLE "commerce_channels"
  ADD COLUMN "stockScope" "ChannelStockScope" NOT NULL DEFAULT 'ALL_STORES',
  ADD COLUMN "priceSource" "ChannelPriceSource" NOT NULL DEFAULT 'GPOS';

-- D-11: Flipkart's invoice number beside the G-POS bill number. D-17: the return and its times.
ALTER TABLE "channel_orders"
  ADD COLUMN "externalInvoiceNumber" TEXT,
  ADD COLUMN "saleReturnId" TEXT,
  ADD COLUMN "returnPendingAt" TIMESTAMP(3),
  ADD COLUMN "returnedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "channel_orders_saleReturnId_key" ON "channel_orders"("saleReturnId");
