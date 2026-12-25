-- AlterTable
ALTER TABLE "UploadSession" ADD COLUMN     "multipartUploadId" TEXT,
ADD COLUMN     "partSize" BIGINT,
ADD COLUMN     "totalParts" INTEGER,
ADD COLUMN     "uploadMode" TEXT NOT NULL DEFAULT 'SINGLE';
