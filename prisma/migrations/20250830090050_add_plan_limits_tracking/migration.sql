-- AlterTable
ALTER TABLE "Shop" ADD COLUMN "plan" TEXT DEFAULT 'free';

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SocialAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopId" TEXT NOT NULL,
    "platformId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "profileName" TEXT NOT NULL,
    "followers" REAL NOT NULL DEFAULT 0,
    "likes" REAL NOT NULL DEFAULT 0,
    "views" REAL NOT NULL DEFAULT 0,
    "posts" REAL NOT NULL DEFAULT 0,
    "input_mode" TEXT NOT NULL DEFAULT 'manual',
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "expiresAt" DATETIME,
    "tokenScopes" TEXT,
    "blocked_by_plan" BOOLEAN NOT NULL DEFAULT false,
    "block_reason" TEXT,
    "last_block_at" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SocialAccount_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SocialAccount_platformId_fkey" FOREIGN KEY ("platformId") REFERENCES "Platform" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_SocialAccount" ("accessToken", "createdAt", "expiresAt", "followers", "id", "input_mode", "isActive", "likes", "platformId", "posts", "profileName", "refreshToken", "shopId", "tokenScopes", "updatedAt", "views") SELECT "accessToken", "createdAt", "expiresAt", "followers", "id", "input_mode", "isActive", "likes", "platformId", "posts", "profileName", "refreshToken", "shopId", "tokenScopes", "updatedAt", "views" FROM "SocialAccount";
DROP TABLE "SocialAccount";
ALTER TABLE "new_SocialAccount" RENAME TO "SocialAccount";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
