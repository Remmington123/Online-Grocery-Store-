-- CreateEnum
CREATE TYPE "RatingTarget" AS ENUM ('STORE', 'SHOPPER', 'DRIVER');

-- CreateTable
CREATE TABLE "ratings" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "target" "RatingTarget" NOT NULL,
    "target_id" UUID NOT NULL,
    "stars" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ratings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ratings_target_target_id_idx" ON "ratings"("target", "target_id");

-- CreateIndex
CREATE UNIQUE INDEX "ratings_order_id_target_key" ON "ratings"("order_id", "target");

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
