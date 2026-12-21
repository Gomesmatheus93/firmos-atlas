-- DropForeignKey
ALTER TABLE "PurchaseItem" DROP CONSTRAINT "PurchaseItem_materialId_fkey";

-- AlterTable
ALTER TABLE "FinishedGoodStock" ADD COLUMN     "avgCost" DECIMAL(14,4) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "isService" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PurchaseItem" ADD COLUMN     "productId" TEXT,
ALTER COLUMN "materialId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "PurchaseItem_tenantId_productId_idx" ON "PurchaseItem"("tenantId", "productId");

-- AddForeignKey
ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- cada item de compra é OU matéria-prima OU mercadoria para revenda
ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_material_or_product_chk"
  CHECK ((("materialId" IS NOT NULL)::int + ("productId" IS NOT NULL)::int) = 1);
