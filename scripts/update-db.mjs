/**
 * Bring an existing budget database up to date without touching its entries.
 *
 *   npm run db:update
 *
 * Databases first made with `prisma db push` have no migration history, and
 * their indexes can differ from the schema. This script:
 *   1. backs the database up next to itself,
 *   2. replaces indexes that differ from the committed migrations,
 *   3. records the migrations the database already has,
 *   4. applies the ones it does not,
 *   5. checks that no existing row changed and that the schema now matches.
 *
 * It stops before changing anything if a table's columns differ from the
 * migrations, because only a person can decide what to do with those.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
// better-sqlite3 comes with Prisma's adapter
const Database = createRequire(require.resolve('@prisma/adapter-better-sqlite3'))('better-sqlite3');

if (existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.DATABASE_URL || 'file:../data/loot-council.db';
if (!url.startsWith('file:')) throw new Error('DATABASE_URL must be a file: URL');
// Relative paths are resolved against prisma/, the same as src/lib/databaseUrl.ts.
const databasePath = path.resolve('prisma', url.slice('file:'.length));

class Stop extends Error {}

const quote = name => `"${name.replaceAll('"', '""')}"`;

function runPrisma(args, options = {}) {
    const cli = path.resolve('node_modules', 'prisma', 'build', 'index.js');
    return execFileSync(process.execPath, [cli, ...args], {
        env: { ...process.env, DATABASE_URL: `file:${databasePath}` },
        ...options,
    });
}

function tableNames(db) {
    return db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '_prisma_migrations'")
        .pluck().all().sort();
}

function columnsOf(db, table) {
    return db.pragma(`table_info(${quote(table)})`)
        .map(({ name, type, notnull, dflt_value: fallback, pk }) => [name, type, notnull, fallback, pk].join(' '))
        .sort().join('\n');
}

/** Index name -> the statement that makes it. Indexes SQLite makes itself have no statement. */
function indexesOf(db) {
    const rows = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name <> '_prisma_migrations'").all();
    return new Map(rows.map(({ name, sql }) => [name, sql.replace(/\s+/g, ' ').trim()]));
}

/** A digest of every row, to prove that entries are the same before and after. */
function digestRows(db, tables) {
    return new Map(tables.map(table => {
        const hash = createHash('sha256');
        for (const row of db.prepare(`SELECT * FROM ${quote(table)} ORDER BY rowid`).raw().safeIntegers().iterate()) {
            hash.update(JSON.stringify(row, (_, value) => (typeof value === 'bigint' ? `${value}n` : value)));
        }
        return [table, hash.digest('hex')];
    }));
}

function loadMigrations() {
    const root = path.resolve('prisma', 'migrations');
    return readdirSync(root, { withFileTypes: true })
        .filter(entry => entry.isDirectory())
        .map(entry => ({ name: entry.name, sql: readFileSync(path.join(root, entry.name, 'migration.sql'), 'utf8') }))
        .sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** The migrations a database already has: recorded ones, or without a record, those whose tables exist. */
function presentMigrations(db, migrations) {
    const recorded = db.prepare("SELECT 1 FROM sqlite_master WHERE name = '_prisma_migrations'").get();
    if (recorded) {
        const applied = new Set(db.prepare(
            'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
        ).pluck().all());
        if (applied.size > 0) return { recorded: true, present: migrations.filter(migration => applied.has(migration.name)) };
    }
    const tables = new Set(tableNames(db));
    const missing = migrations.findIndex(({ sql }) =>
        [...sql.matchAll(/CREATE TABLE "([^"]+)"/g)].some(([, table]) => !tables.has(table)));
    return { recorded: false, present: missing === -1 ? migrations : migrations.slice(0, missing) };
}

function repairIndexes(db, present) {
    const expected = new Database(':memory:');
    for (const { sql } of present) expected.exec(sql);

    const different = tableNames(expected).filter(table => columnsOf(db, table) !== columnsOf(expected, table));
    if (different.length > 0) {
        throw new Stop(`These tables differ from the migrations, so nothing was changed: ${different.join(', ')}`);
    }

    const wanted = indexesOf(expected);
    const actual = indexesOf(db);
    const drop = [...actual].filter(([name, sql]) => wanted.get(name) !== sql).map(([name]) => name);
    const create = [...wanted].filter(([name, sql]) => actual.get(name) !== sql);
    expected.close();
    // All or nothing: a unique index that existing rows break undoes the lot.
    db.transaction(() => {
        for (const name of drop) db.exec(`DROP INDEX ${quote(name)}`);
        for (const [, sql] of create) db.exec(sql);
    }).immediate();
    return { dropped: drop.length, created: create.length };
}

async function main() {
    if (!existsSync(databasePath)) throw new Stop(`No database at ${databasePath}. For a new one, run: npx prisma migrate deploy`);
    const migrations = loadMigrations();
    const db = new Database(databasePath, { fileMustExist: true, timeout: 2000 });

    const { present, recorded } = presentMigrations(db, migrations);
    if (present.length === 0) throw new Stop('This does not look like a Loot Council database, so nothing was changed.');

    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    const backupPath = databasePath.replace(/\.db$/, '') + `.backup-${stamp}-before-update.db`;
    await db.backup(backupPath);
    console.log(`Backup: ${backupPath}`);

    const tables = tableNames(db);
    const before = digestRows(db, tables);
    const { dropped, created } = repairIndexes(db, present);
    console.log(`Indexes: ${dropped} removed, ${created} created.`);
    db.close();

    if (!recorded) {
        for (const { name } of present) runPrisma(['migrate', 'resolve', '--applied', name], { stdio: 'pipe' });
        console.log(`Recorded ${present.length} migration(s) the database already had.`);
    }
    runPrisma(['migrate', 'deploy'], { stdio: 'pipe' });
    console.log(`Applied ${migrations.length - present.length} new migration(s).`);

    const diff = runPrisma(['migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--script'], { encoding: 'utf8' });
    const updated = new Database(databasePath, { readonly: true });
    const after = digestRows(updated, tables);
    const healthy = updated.pragma('integrity_check', { simple: true }) === 'ok';
    updated.close();
    const changed = tables.filter(table => before.get(table) !== after.get(table));

    // A migration may be meant to change rows, so this is reported, not undone.
    if (changed.length > 0) console.warn(`Rows changed in: ${changed.join(', ')}`);
    else console.log(`Checked ${tables.length} tables: every existing row is unchanged.`);
    if (!healthy) throw new Stop(`The integrity check failed. Restore the backup: ${backupPath}`);
    if (!/^\s*--\s*This is an empty migration\.\s*$/m.test(diff)) {
        throw new Stop(`The database still differs from the schema:\n${diff}`);
    }
    console.log('The database matches the schema.');
}

main().catch(error => {
    if (error?.code === 'SQLITE_BUSY') console.error('The database is in use. Close Loot Council and try again.');
    else if (error instanceof Stop) console.error(error.message);
    else console.error(error?.stderr?.toString() || error);
    process.exitCode = 1;
});
