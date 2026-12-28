/** Runs scripts/update-db.mjs against a database shaped like one made by an old `prisma db push`. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

interface Db {
    exec(sql: string): void;
    prepare(sql: string): { pluck(): { all(): string[] } };
    close(): void;
}
const require = createRequire(import.meta.url);
const Database = createRequire(require.resolve('@prisma/adapter-better-sqlite3'))('better-sqlite3') as new (file: string) => Db;

const migration = (name: string) => readFileSync(path.resolve('prisma/migrations', name, 'migration.sql'), 'utf8');

/** Unique indexes from before profiles, and what replaced them. */
const OLD_INDEXES = [
    ['Account_profileId_ynabId_key', 'Account', 'ynabId'],
    ['CategoryGroup_profileId_ynabId_key', 'CategoryGroup', 'ynabId'],
    ['Category_ynabId_idx', 'Category', 'ynabId'],
    ['Transaction_ynabId_idx', 'Transaction', 'ynabId'],
    ['Payee_profileId_ynabId_key', 'Payee', 'ynabId'],
    ['AllocationTarget_profileId_assetClass_key', 'AllocationTarget', 'assetClass'],
];

let folder: string;
let file: string;

function open<T>(run: (db: Db) => T): T {
    const db = new Database(file);
    try {
        return run(db);
    } finally {
        db.close();
    }
}
const list = (sql: string) => open(db => db.prepare(sql).pluck().all());
const update = () => {
    const result = spawnSync(process.execPath, ['scripts/update-db.mjs'], {
        env: { ...process.env, DATABASE_URL: `file:${file}` }, encoding: 'utf8',
    });
    return { status: result.status, output: result.stdout + result.stderr };
};

beforeEach(() => {
    folder = mkdtempSync(path.join(tmpdir(), 'loot-council-'));
    file = path.join(folder, 'budget.db');
    open(db => {
        db.exec(migration('20260726120000_init'));
        db.exec(migration('20261223081645_up_bank_sync'));
        for (const [current, table, column] of OLD_INDEXES) {
            db.exec(`DROP INDEX "${current}"; CREATE UNIQUE INDEX "${table}_${column}_key" ON "${table}"("${column}");`);
        }
        db.exec(`INSERT INTO "Profile" ("id", "name", "updatedAt") VALUES ('p1', 'Demo', 0);
            INSERT INTO "Account" ("id", "name", "type", "profileId", "ynabId", "updatedAt") VALUES ('a1', 'Everyday', 'checking', 'p1', 'y1', 0);
            INSERT INTO "Transaction" ("id", "date", "amount", "accountId", "updatedAt") VALUES ('t1', 0, -1234, 'a1', 0);`);
    });
});

afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('npm run db:update', () => {
    it('repairs old indexes, adds new tables and leaves entries alone', { timeout: 60_000 }, () => {
        const first = update();
        expect(first.output).toContain('Indexes: 6 removed, 6 created.');
        expect(first.output).toContain('every existing row is unchanged');
        expect(first.output).toContain('The database matches the schema.');
        expect(first.status).toBe(0);

        const indexes = list("SELECT name FROM sqlite_master WHERE type = 'index'");
        for (const [current, table, column] of OLD_INDEXES) {
            expect(indexes).toContain(current);
            expect(indexes).not.toContain(`${table}_${column}_key`);
        }
        expect(list("SELECT name FROM sqlite_master WHERE name = 'Contributor'")).toHaveLength(1);
        expect(list('SELECT id FROM "Transaction" WHERE amount = -1234')).toEqual(['t1']);
        expect(readdirSync(folder).filter(name => name.includes('before-update'))).toHaveLength(1);

        const second = update();
        expect(second.output).toContain('Indexes: 0 removed, 0 created.');
        expect(second.output).toContain('Applied 0 new migration(s).');
        expect(second.status).toBe(0);
    });

    it('stops without changing anything when columns differ', { timeout: 60_000 }, () => {
        open(db => db.exec('ALTER TABLE "Account" ADD COLUMN "extra" TEXT'));
        const result = update();
        expect(result.status).toBe(1);
        expect(result.output).toContain('nothing was changed: Account');
        expect(list("SELECT name FROM sqlite_master WHERE name = 'Account_ynabId_key'")).toHaveLength(1);
        expect(list("SELECT name FROM sqlite_master WHERE name = '_prisma_migrations'")).toHaveLength(0);
    });
});
