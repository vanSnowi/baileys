import type BetterSqlite3Module from 'better-sqlite3';
import type { AuthenticationState } from '../Types/index.js';
/** A live `better-sqlite3` database handle (the instance type, not the constructor). */
type BetterSqliteDatabase = BetterSqlite3Module.Database;
/** The constructor exposed by `better-sqlite3`'s `export =` default. */
type BetterSqliteConstructor = typeof BetterSqlite3Module;
/** The SQLite drivers `useSqliteAuthState` can run on. */
export type SqliteAuthStateDriver = 'better-sqlite3' | 'node:sqlite' | 'bun:sqlite';
/**
 * The parts of a `node:sqlite` `DatabaseSync` handle this adapter uses.
 * Declared here because the package's `@types/node` baseline (Node 20)
 * has no `node:sqlite` types; a real `DatabaseSync` fits this shape.
 */
export interface NodeSqliteDatabase {
    /** whether a transaction is open; present from Node 22.16 */
    readonly isTransaction?: boolean;
    exec(sql: string): void;
    prepare(sql: string): NodeSqliteStatement;
    close(): void;
}
interface NodeSqliteStatement {
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): unknown;
    iterate(...params: unknown[]): Iterator<unknown>;
}
type NodeSqliteConstructor = new (path: string) => NodeSqliteDatabase;
/**
 * The parts of a `bun:sqlite` `Database` handle this adapter uses. Declared
 * here so the package needs no Bun types; a real Bun `Database` fits this
 * shape. Bun reports an open transaction as `inTransaction` where
 * `node:sqlite` uses `isTransaction`.
 */
export interface BunSqliteDatabase {
    readonly inTransaction: boolean;
    exec(sql: string): void;
    prepare(sql: string): NodeSqliteStatement;
    /**
     * Bun names this parameter `throwOnError` ("throw if in use"). Passing
     * `true` also finalizes retained prepared statements and releases the
     * file in current Bun, but that release is observed behaviour, not what
     * Bun's docs promise — do not "simplify" callers back to a plain
     * `close()`, which leaves retained statements and the native
     * connection alive.
     */
    close(throwOnError?: boolean): void;
}
type BunSqliteConstructor = new (path: string) => BunSqliteDatabase;
/** A pre-opened handle from any supported driver. */
type SqliteDatabaseHandle = BetterSqliteDatabase | NodeSqliteDatabase | BunSqliteDatabase;
/**
 * Module loaders, kept in one object so the fallback order can be tested
 * without uninstalling packages.
 *
 * @internal
 */
export declare const sqliteDriverLoaders: {
    'better-sqlite3': () => Promise<BetterSqliteConstructor>;
    'node:sqlite': () => Promise<NodeSqliteConstructor>;
    'bun:sqlite': () => Promise<BunSqliteConstructor>;
};
type SqliteAuthStateOptions = {
    /**
     * Filesystem path to the SQLite database file. The file will be created if
     * it does not exist. Use `':memory:'` for an in-process ephemeral store
     * (useful in tests).
     */
    dbPath: string;
    /**
     * Which SQLite driver opens `dbPath`. When omitted, Bun uses its built-in
     * `bun:sqlite`; elsewhere `better-sqlite3` is used if it can be imported,
     * otherwise `node:sqlite`. Every driver reads and writes the same file
     * format and schema.
     */
    driver?: SqliteAuthStateDriver;
    /**
     * A pre-opened handle to use instead of opening `dbPath`: a
     * `better-sqlite3` `Database`, a `node:sqlite` `DatabaseSync`, or a
     * `bun:sqlite` `Database`. The driver is detected from the handle, and
     * `close()` still closes it.
     */
    database?: SqliteDatabaseHandle;
};
/**
 * SQLite-backed authentication state for Baileys.
 *
 * Why this and not `useMultiFileAuthState`?
 *   - cross-process safe (SQLite handles file locking);
 *   - true per-call atomicity via `BEGIN IMMEDIATE; …; COMMIT` — a multi-type
 *     `set({ session, 'identity-key' })` either commits both types or rolls
 *     back the whole call (closes the cross-file H3/H5 gap that the multi-file
 *     adapter can only approximate);
 *   - constant-time point reads under arbitrarily large state;
 *   - efficient `list`/`listIds` enumeration for bulk operations and migration.
 *
 * Lifecycle:
 *   - the returned `close()` closes the underlying SQLite handle.
 *   - The same `dbPath` can be reopened after `close()` to resume.
 *
 * For migrating an existing on-disk `useMultiFileAuthState` folder to this
 * store, see {@link migrateAuthState}.
 */
export declare function useSqliteAuthState(opts: SqliteAuthStateOptions): Promise<{
    state: AuthenticationState;
    saveCreds: () => Promise<void>;
    close: () => void;
}>;
export {};
