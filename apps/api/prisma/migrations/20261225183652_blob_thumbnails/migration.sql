-- AlterTable
ALTER TABLE "Blob" ADD COLUMN     "thumbnailAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "thumbnailError" TEXT,
ADD COLUMN     "thumbnailHeight" INTEGER,
ADD COLUMN     "thumbnailKey" TEXT,
ADD COLUMN     "thumbnailMimeType" TEXT,
ADD COLUMN     "thumbnailStatus" TEXT NOT NULL DEFAULT 'NONE',
ADD COLUMN     "thumbnailUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "thumbnailWidth" INTEGER;

-- CreateIndex
CREATE INDEX "Blob_thumbnailStatus_thumbnailUpdatedAt_idx" ON "Blob"("thumbnailStatus", "thumbnailUpdatedAt");

-- Backfill: blobs de imagem já existentes passam a aguardar thumbnail.
UPDATE "Blob"
SET "thumbnailStatus" = 'PENDING', "thumbnailUpdatedAt" = NOW()
WHERE "mimeType" IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/tiff');
