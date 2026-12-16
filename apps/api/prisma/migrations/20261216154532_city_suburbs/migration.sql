-- AlterTable
ALTER TABLE "cities" ADD COLUMN     "suburbs" TEXT[] DEFAULT ARRAY[]::TEXT[];
