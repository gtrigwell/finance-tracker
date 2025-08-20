-- CreateEnum
CREATE TYPE "PortfolioProvider" AS ENUM ('TRADING212', 'KRAKEN', 'OTHER');

-- CreateEnum
CREATE TYPE "PortfolioType" AS ENUM ('INVEST', 'ISA', 'CRYPTO', 'LISA');

-- AlterEnum
ALTER TYPE "AccountType" ADD VALUE 'SPENDING_ACCOUNT';

-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "lastResetDate" TIMESTAMP(3),
ADD COLUMN     "totalSpent" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "portfolio_accounts" (
    "id" TEXT NOT NULL,
    "provider" "PortfolioProvider" NOT NULL,
    "accountType" "PortfolioType" NOT NULL,
    "accountName" TEXT NOT NULL,
    "totalValue" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "unrealisedPL" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastUpdated" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portfolio_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "investment_positions" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "name" TEXT,
    "isin" TEXT,
    "quantity" DECIMAL(18,8) NOT NULL,
    "avgPrice" DECIMAL(12,4) NOT NULL,
    "currentPrice" DECIMAL(12,4) NOT NULL,
    "currentValue" DECIMAL(12,2) NOT NULL,
    "unrealisedPL" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "lastUpdated" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "investment_positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_history" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT,
    "sourceType" TEXT NOT NULL,
    "fileName" TEXT,
    "importDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordsImported" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "summary" TEXT,

    CONSTRAINT "import_history_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "investment_positions" ADD CONSTRAINT "investment_positions_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "portfolio_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_history" ADD CONSTRAINT "import_history_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "portfolio_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
