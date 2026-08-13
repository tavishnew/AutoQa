-- CreateEnum
CREATE TYPE "ProviderConnectionStatus" AS ENUM ('CONNECTED', 'FAILED');

-- AlterTable
ALTER TABLE "AIProviderConfig" ADD COLUMN     "apiKeyLastFour" TEXT,
ADD COLUMN     "lastConnectionStatus" "ProviderConnectionStatus",
ADD COLUMN     "lastTestedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TestCase" ADD COLUMN     "generatedModel" TEXT,
ADD COLUMN     "generatedProvider" "AIProvider";

-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "defaultAIProvider" "AIProvider",
ADD COLUMN     "fallbackAIProvider" "AIProvider",
ADD COLUMN     "fallbackEnabled" BOOLEAN NOT NULL DEFAULT false;
