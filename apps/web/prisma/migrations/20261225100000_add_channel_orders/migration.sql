-- INV-RACE-01 / KI-3: marketplace orders tracked from receipt (stock reserved) to dispatch (a Sale).
-- Additive only: one enum, one table, its indexes and composite (id, tenantId) foreign keys.

-- CreateEnum
CREATE TYPE "ChannelOrderStatus" AS ENUM ('RESERVED', 'SHORT', 'CANCELLED', 'DISPATCHED');

-- CreateTable
CREATE TABLE "channel_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "externalOrderId" TEXT NOT NULL,
    "status" "ChannelOrderStatus" NOT NULL DEFAULT 'RESERVED',
    "orderId" TEXT NOT NULL,
    "saleId" TEXT,
    "lastError" TEXT,
    "dispatchedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "channel_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "channel_orders_tenantId_status_idx" ON "channel_orders"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "channel_orders_tenantId_channelId_externalOrderId_key" ON "channel_orders"("tenantId", "channelId", "externalOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "channel_orders_orderId_key" ON "channel_orders"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "channel_orders_saleId_key" ON "channel_orders"("saleId");

-- AddForeignKey
ALTER TABLE "channel_orders" ADD CONSTRAINT "channel_orders_channelId_tenantId_fkey" FOREIGN KEY ("channelId", "tenantId") REFERENCES "commerce_channels"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_orders" ADD CONSTRAINT "channel_orders_orderId_tenantId_fkey" FOREIGN KEY ("orderId", "tenantId") REFERENCES "orders"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_orders" ADD CONSTRAINT "channel_orders_saleId_tenantId_fkey" FOREIGN KEY ("saleId", "tenantId") REFERENCES "sales"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

