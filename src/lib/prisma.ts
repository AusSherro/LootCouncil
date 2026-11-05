import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { resolveDatabaseUrl } from './databaseUrl';

// Reuse one client across hot reloads in development.
const globalForPrisma = globalThis as unknown as {
    prisma: PrismaClient | undefined;
};

const prisma =
    globalForPrisma.prisma ??
    new PrismaClient({
        // Existing databases store DateTime as Unix-epoch milliseconds (Prisma 6 format).
        // The adapter defaults to ISO-8601 text, which makes every date-range filter
        // (month activity, reports, spending) silently match nothing.
        adapter: new PrismaBetterSqlite3({ url: resolveDatabaseUrl() }, { timestampFormat: "unixepoch-ms" }),
    });

if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = prisma;
}

export default prisma;
