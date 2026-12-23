-- CreateTable
CREATE TABLE "UpLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "upAccountId" TEXT NOT NULL,
    "upAccountName" TEXT NOT NULL,
    "syncFrom" DATETIME NOT NULL,
    "lastSyncedAt" DATETIME,
    "upBalance" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UpLink_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UpTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "linkId" TEXT NOT NULL,
    "upId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "amount" INTEGER NOT NULL,
    "payee" TEXT NOT NULL,
    "memo" TEXT,
    "transactionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UpTransaction_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "UpLink" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UpTransaction_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "UpLink_accountId_key" ON "UpLink"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "UpTransaction_transactionId_key" ON "UpTransaction"("transactionId");

-- CreateIndex
CREATE INDEX "UpTransaction_linkId_status_idx" ON "UpTransaction"("linkId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "UpTransaction_linkId_upId_key" ON "UpTransaction"("linkId", "upId");
