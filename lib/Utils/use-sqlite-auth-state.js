import { proto } from 'protococktail';
import { initAuthCreds } from './auth-utils.js';
import { BufferJSON } from './generics.js';
const isBetterSqliteDatabase = (db) => typeof db.pragma === 'function' &&
    typeof db.transaction === 'function';
// Bun handles carry `inTransaction`; `node:sqlite` handles do not.
const isBunSqliteDatabase = (db) => typeof db.inTransaction === 'boolean';
const wrapBetterSqlite = (db) => ({
    driver: 'better-sqlite3',
    exec: sql => {
        db.exec(sql);
    },
    prepare: sql => db.prepare(sql),
    // better-sqlite3's `transaction()` defaults to DEFERRED: the write lock
    // is only taken on the first writing statement, which under concurrency
    // can produce `SQLITE_BUSY` when two callers race to upgrade. The
    // `.immediate` flavour takes the write lock up front.
    immediateTransaction: fn => {
        const tx = db.transaction(fn);
        return arg => tx.immediate(arg);
    },
    close: () => {
        db.close();
    }
});
/**
 * Starts a `BEGIN IMMEDIATE` transaction. Returns false when a transaction is
 * already open on the handle. `isTransaction` exists from Node 22.16; older
 * versions are detected by SQLite's nested-transaction error.
 */
const beginImmediate = (db) => {
    if (db.isTransaction === true)
        return false;
    if (db.inTransaction === true)
        return false;
    try {
        db.exec('BEGIN IMMEDIATE');
        return true;
    }
    catch (err) {
        if (db.isTransaction === undefined &&
            /within a transaction/i.test(err?.message ?? '')) {
            return false;
        }
        throw err;
    }
};
const SAVEPOINT = 'baileys_auth_state';
/** Runs `fn` in a savepoint of the caller's transaction; a throw undoes only this call. */
const runInSavepoint = (db, fn) => {
    db.exec(`SAVEPOINT ${SAVEPOINT}`);
    try {
        fn();
        db.exec(`RELEASE ${SAVEPOINT}`);
    }
    catch (err) {
        try {
            db.exec(`ROLLBACK TO ${SAVEPOINT}`);
            db.exec(`RELEASE ${SAVEPOINT}`);
        }
        catch {
            // the caller's transaction may already be gone; the original error wins.
        }
        throw err;
    }
};
const wrapBuiltinSqlite = (db, driver) => ({
    driver,
    exec: sql => {
        db.exec(sql);
    },
    prepare: sql => {
        const stmt = db.prepare(sql);
        return {
            get: (...params) => stmt.get(...params),
            run: (...params) => stmt.run(...params),
            iterate: (...params) => ({ [Symbol.iterator]: () => stmt.iterate(...params) })
        };
    },
    // `DatabaseSync` has no transaction helper, so do what better-sqlite3's
    // `.immediate` does: take the write lock up front and commit or roll
    // back the whole call. Inside a transaction the caller opened, nest
    // through a savepoint like better-sqlite3 does.
    immediateTransaction: fn => arg => {
        if (!beginImmediate(db)) {
            runInSavepoint(db, () => fn(arg));
            return;
        }
        try {
            fn(arg);
            db.exec('COMMIT');
        }
        catch (err) {
            try {
                db.exec('ROLLBACK');
            }
            catch {
                // SQLite may already have rolled back; the original error wins.
            }
            throw err;
        }
    },
    close: () => {
        // Bun's plain close leaves retained prepared statements (and their
        // native connection) alive. `close(true)` — Bun's `throwOnError`
        // flag — finalizes them in current Bun, though Bun's docs only
        // promise "throw if in use"; see BunSqliteDatabase.close. Node has
        // no such flag and does not need one.
        if (driver === 'bun:sqlite') {
            ;
            db.close(true);
        }
        else {
            db.close();
        }
    }
});
/**
 * Module loaders, kept in one object so the fallback order can be tested
 * without uninstalling packages.
 *
 * @internal
 */
export const sqliteDriverLoaders = {
    'better-sqlite3': async () => {
        // the inline catch tells bundlers that this optional package may be missing at build time
        const mod = (await import('better-sqlite3').catch(err => {
            throw err;
        }));
        return mod.default ?? mod;
    },
    'node:sqlite': async () => {
        // A variable specifier keeps TypeScript (whose Node 20 types lack
        // `node:sqlite`) and bundlers from resolving it at build time.
        const specifier = 'node:sqlite';
        const mod = (await import(specifier));
        const DatabaseSync = mod.DatabaseSync ?? mod.default?.DatabaseSync;
        if (typeof DatabaseSync !== 'function') {
            throw new Error('`node:sqlite` does not export `DatabaseSync`');
        }
        return DatabaseSync;
    },
    'bun:sqlite': async () => {
        // Same variable-specifier trick as `node:sqlite`: only Bun resolves
        // this specifier, and bundlers must not try at build time.
        const specifier = 'bun:sqlite';
        const mod = (await import(specifier));
        const Database = mod.Database ?? mod.default?.Database;
        if (typeof Database !== 'function') {
            throw new Error('`bun:sqlite` does not export `Database`');
        }
        return Database;
    }
};
const BETTER_SQLITE_HINT = 'install `better-sqlite3` (`npm install better-sqlite3`)';
const NODE_SQLITE_HINT = "use Node's built-in `node:sqlite` (Node 22.13+ or 23.4+, no flag needed)";
const errorMessage = (err) => (err instanceof Error ? err.message : String(err));
const withCause = (message, cause) => Object.assign(new Error(message), { cause });
/**
 * Open `dbPath` with the requested driver, or pick one: the built-in on Bun,
 * where better-sqlite3 cannot run; elsewhere better-sqlite3 if it imports,
 * else `node:sqlite`; else throw an error naming the options.
 */
async function openSqlite(dbPath, driver) {
    const openBuiltinSqlite = (Database, builtinDriver) => {
        const db = wrapBuiltinSqlite(new Database(dbPath), builtinDriver);
        // better-sqlite3 waits up to 5s on a locked database by default;
        // the built-in drivers do not wait at all unless told to.
        try {
            db.exec('PRAGMA busy_timeout = 5000');
        }
        catch (err) {
            db.close();
            throw err;
        }
        return db;
    };
    if (driver === 'better-sqlite3') {
        let Database;
        try {
            Database = await sqliteDriverLoaders['better-sqlite3']();
        }
        catch (err) {
            throw withCause(`\`better-sqlite3\` could not be loaded for \`useSqliteAuthState\`. Either ${BETTER_SQLITE_HINT}, or ${NODE_SQLITE_HINT} by passing \`driver: 'node:sqlite'\`.`, err);
        }
        return wrapBetterSqlite(new Database(dbPath));
    }
    if (driver === 'node:sqlite') {
        let DatabaseSync;
        try {
            DatabaseSync = await sqliteDriverLoaders['node:sqlite']();
        }
        catch (err) {
            throw withCause(`\`node:sqlite\` is not available in this Node.js runtime (${process.version}). Either ${NODE_SQLITE_HINT}, or ${BETTER_SQLITE_HINT} and pass \`driver: 'better-sqlite3'\`.`, err);
        }
        return openBuiltinSqlite(DatabaseSync, 'node:sqlite');
    }
    if (driver === 'bun:sqlite') {
        let Database;
        try {
            Database = await sqliteDriverLoaders['bun:sqlite']();
        }
        catch (err) {
            throw withCause(`\`bun:sqlite\` is not available in this runtime; it only exists on Bun. Either run on Bun, or ${BETTER_SQLITE_HINT} and pass \`driver: 'better-sqlite3'\`, or ${NODE_SQLITE_HINT} by passing \`driver: 'node:sqlite'\`.`, err);
        }
        return openBuiltinSqlite(Database, 'bun:sqlite');
    }
    if (driver !== undefined) {
        throw new Error(`Unknown \`useSqliteAuthState\` driver: ${String(driver)}. Use 'better-sqlite3', 'node:sqlite' or 'bun:sqlite'.`);
    }
    // Bun refuses to load better-sqlite3's native addon, and some versions crash on it.
    if (process.versions.bun) {
        let bunSqliteError;
        try {
            const Database = await sqliteDriverLoaders['bun:sqlite']();
            return openBuiltinSqlite(Database, 'bun:sqlite');
        }
        catch (err) {
            bunSqliteError = err;
        }
        try {
            const DatabaseSync = await sqliteDriverLoaders['node:sqlite']();
            return openBuiltinSqlite(DatabaseSync, 'node:sqlite');
        }
        catch (nodeSqliteError) {
            throw withCause("`useSqliteAuthState` could not open Bun's built-in SQLite. " +
                `(bun:sqlite: ${errorMessage(bunSqliteError)}; node:sqlite: ${errorMessage(nodeSqliteError)})`, [bunSqliteError, nodeSqliteError]);
        }
    }
    // Constructing the handle is inside the try because better-sqlite3 only
    // loads its native addon there; a missing or mismatched build (as on
    // Termux) fails at that point, not at import.
    let betterSqliteError;
    try {
        const Database = await sqliteDriverLoaders['better-sqlite3']();
        return wrapBetterSqlite(new Database(dbPath));
    }
    catch (err) {
        betterSqliteError = err;
    }
    let DatabaseSync;
    try {
        DatabaseSync = await sqliteDriverLoaders['node:sqlite']();
    }
    catch (nodeSqliteError) {
        throw withCause(`\`useSqliteAuthState\` needs a SQLite driver. Either ${BETTER_SQLITE_HINT}, or ${NODE_SQLITE_HINT}. ` +
            `(better-sqlite3: ${errorMessage(betterSqliteError)}; node:sqlite: ${errorMessage(nodeSqliteError)})`, [betterSqliteError, nodeSqliteError]);
    }
    return openBuiltinSqlite(DatabaseSync, 'node:sqlite');
}
const CREDS_ROW_KEY = '__creds__';
const CREATE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS creds (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS signal_keys (
  type TEXT NOT NULL,
  id TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (type, id)
);
CREATE INDEX IF NOT EXISTS signal_keys_type_idx ON signal_keys(type);
`;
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
export async function useSqliteAuthState(opts) {
    // Track whether this function created the handle. If we did and any
    // subsequent init step (pragma / exec / prepare / loadCreds) throws, we
    // need to close the native handle ourselves — otherwise the caller never
    // sees a `close()` to call and the file descriptor / WAL lock leaks on
    // the startup failure path.
    let db;
    const ownsDb = !opts.database;
    try {
        if (opts.database) {
            // Order matters: better-sqlite3 handles also carry `inTransaction`,
            // so they must be claimed before isBunSqliteDatabase sees them.
            db = isBetterSqliteDatabase(opts.database)
                ? wrapBetterSqlite(opts.database)
                : wrapBuiltinSqlite(opts.database, isBunSqliteDatabase(opts.database) ? 'bun:sqlite' : 'node:sqlite');
        }
        else {
            db = await openSqlite(opts.dbPath, opts.driver);
        }
        // WAL mode allows concurrent reads alongside a single writer; matches
        // what SQLite recommends for read-heavy workloads with sporadic writes.
        db.exec('PRAGMA journal_mode = WAL');
        db.exec('PRAGMA synchronous = NORMAL');
        db.exec(CREATE_SCHEMA_SQL);
        const stmts = {
            credsSelect: db.prepare('SELECT value FROM creds WHERE key = ?'),
            credsUpsert: db.prepare('INSERT INTO creds (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
            keySelect: db.prepare('SELECT value FROM signal_keys WHERE type = ? AND id = ?'),
            keyUpsert: db.prepare('INSERT INTO signal_keys (type, id, value) VALUES (?, ?, ?) ON CONFLICT(type, id) DO UPDATE SET value = excluded.value'),
            keyDelete: db.prepare('DELETE FROM signal_keys WHERE type = ? AND id = ?'),
            keyListIds: db.prepare('SELECT id FROM signal_keys WHERE type = ?'),
            keyList: db.prepare('SELECT id, value FROM signal_keys WHERE type = ?'),
            clearKeys: db.prepare('DELETE FROM signal_keys')
        };
        const loadCreds = () => {
            const row = stmts.credsSelect.get(CREDS_ROW_KEY);
            if (!row)
                return initAuthCreds();
            return JSON.parse(row.value, BufferJSON.reviver);
        };
        const persistCreds = (creds) => {
            stmts.credsUpsert.run(CREDS_ROW_KEY, JSON.stringify(creds, BufferJSON.replacer));
        };
        const creds = loadCreds();
        // One BEGIN IMMEDIATE transaction per `set` call covers every type +
        // every id at once. The write lock is taken up front, so the whole
        // call either gets the lock or fails fast, without leaving the
        // caller mid-write.
        const applySetTx = db.immediateTransaction((data) => {
            for (const category in data) {
                const type = category;
                const bucket = data[type];
                if (!bucket)
                    continue;
                for (const id in bucket) {
                    const value = bucket[id];
                    if (value === null) {
                        stmts.keyDelete.run(type, id);
                    }
                    else {
                        stmts.keyUpsert.run(type, id, JSON.stringify(value, BufferJSON.replacer));
                    }
                }
            }
        });
        // `db` is captured by `close` below; the non-null narrowing inside this
        // successful-init branch is local.
        const handle = db;
        return {
            state: {
                creds,
                keys: {
                    get: async (type, ids) => {
                        const out = {};
                        for (const id of ids) {
                            const row = stmts.keySelect.get(type, id);
                            if (!row)
                                continue;
                            let value = JSON.parse(row.value, BufferJSON.reviver);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            out[id] = value;
                        }
                        return out;
                    },
                    set: async (data) => {
                        applySetTx(data);
                    },
                    clear: async () => {
                        stmts.clearKeys.run();
                    },
                    list: async function* (type) {
                        for (const row of stmts.keyList.iterate(type)) {
                            let value = JSON.parse(row.value, BufferJSON.reviver);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            yield [row.id, value];
                        }
                    },
                    listIds: async function* (type) {
                        for (const row of stmts.keyListIds.iterate(type)) {
                            yield row.id;
                        }
                    }
                }
            },
            saveCreds: async () => {
                persistCreds(creds);
            },
            close: () => {
                handle.close();
            }
        };
    }
    catch (err) {
        // Init failed AFTER we opened the handle (or while opening it). If we
        // own the handle, close it so the file descriptor / WAL lock doesn't
        // leak — the caller never received a `close()` to call. If the caller
        // passed an existing `opts.database`, leave it alone; lifecycle is
        // theirs.
        if (ownsDb && db) {
            try {
                db.close();
            }
            catch {
                // best-effort — original error wins.
            }
        }
        throw err;
    }
}
