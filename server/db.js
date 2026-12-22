import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import pg from 'pg';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
const LEGACY_JSON = path.join(DIR, 'db.json');
const SQLITE_FILE = path.join(DIR, 'kasaba.sqlite');
const require = createRequire(import.meta.url);

// Canlıda DATABASE_URL (PostgreSQL) varsa onu, yoksa yerelde SQLite dosyasını (server/data/kasaba.sqlite) kullanır.
export function createStore({ log = console.log } = {}) {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new pg.Pool({
      connectionString: url,
      ssl: url.includes('localhost') || url.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
    });
    const ready = pool
      .query('CREATE TABLE IF NOT EXISTS kasaba_kv (k TEXT PRIMARY KEY, v JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())')
      .then(() => log('[db] PostgreSQL bağlantısı hazır'))
      .catch((e) => log('[db] PostgreSQL hatası:', e.message));

    return {
      async load() {
        await ready;
        try {
          const r = await pool.query('SELECT v FROM kasaba_kv WHERE k = $1', ['main']);
          return r.rows[0]?.v || {};
        } catch (e) {
          log('[db] Okuma hatası:', e.message);
          return {};
        }
      },
      async save(data) {
        await ready;
        try {
          await pool.query(
            'INSERT INTO kasaba_kv (k, v, updated_at) VALUES ($1, $2::jsonb, NOW()) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, updated_at = NOW()',
            ['main', JSON.stringify(data)],
          );
        } catch (e) {
          log('[db] Yazma hatası:', e.message);
        }
      },
      async close() {
        await pool.end();
      },
    };
  }

  // node:sqlite yalnızca yerelde kullanılır (canlıda PostgreSQL olduğu için yüklenmez)
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(DIR, { recursive: true });
  const sql = new DatabaseSync(SQLITE_FILE);
  sql.exec(`
    CREATE TABLE IF NOT EXISTS users (
      key TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      display_name TEXT,
      name_changed_at INTEGER DEFAULT 0,
      character TEXT,
      hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profiles (
      name TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL
    );
  `);
  for (const col of ['display_name TEXT', 'name_changed_at INTEGER DEFAULT 0', 'character TEXT']) {
    try { sql.exec(`ALTER TABLE users ADD COLUMN ${col}`); } catch { /* zaten var */ }
  }

  const upsertUser = sql.prepare('INSERT INTO users (key, name, display_name, name_changed_at, character, hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET name=excluded.name, display_name=excluded.display_name, name_changed_at=excluded.name_changed_at, character=excluded.character, hash=excluded.hash');
  const upsertProfile = sql.prepare('INSERT INTO profiles (name, state, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at');
  const upsertMeta = sql.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v');

  const saveSync = (data) => {
    sql.exec('BEGIN');
    try {
      for (const [k, u] of Object.entries(data.users || {})) {
        upsertUser.run(k, u.name, u.displayName || u.name, u.nameChangedAt || 0, u.character ? JSON.stringify(u.character) : null, u.hash, u.createdAt || Date.now());
      }
      for (const [name, p] of Object.entries(data.profiles || {})) {
        upsertProfile.run(name, JSON.stringify(p.state), p.t || Date.now());
      }
      for (const k of ['pending', 'listings', 'market', 'nextId']) {
        if (data[k] !== undefined) upsertMeta.run(k, JSON.stringify(data[k]));
      }
      sql.exec('COMMIT');
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    }
  };

  // İlk açılışta eski db.json varsa otomatik SQLite'a aktar
  const hasAny = sql.prepare('SELECT COUNT(*) AS c FROM users').get().c + sql.prepare('SELECT COUNT(*) AS c FROM profiles').get().c;
  if (!hasAny && fs.existsSync(LEGACY_JSON)) {
    try {
      const legacy = JSON.parse(fs.readFileSync(LEGACY_JSON, 'utf8'));
      saveSync(legacy);
      log('[db] Eski db.json verileri server/data/kasaba.sqlite dosyasına aktarıldı');
    } catch (e) {
      log('[db] Eski db.json aktarım hatası:', e.message);
    }
  } else {
    log('[db] SQLite hazır: server/data/kasaba.sqlite');
  }

  return {
    async load() {
      const users = {};
      for (const r of sql.prepare('SELECT key, name, display_name, name_changed_at, character, hash, created_at FROM users').all()) {
        users[r.key] = {
          name: r.name,
          displayName: r.display_name || r.name,
          nameChangedAt: r.name_changed_at || 0,
          character: r.character ? JSON.parse(r.character) : null,
          hash: r.hash,
          createdAt: r.created_at,
        };
      }
      const profiles = {};
      for (const r of sql.prepare('SELECT name, state, updated_at FROM profiles').all()) {
        profiles[r.name] = { state: JSON.parse(r.state), t: r.updated_at };
      }
      const out = { users, profiles };
      for (const r of sql.prepare('SELECT k, v FROM meta').all()) {
        out[r.k] = JSON.parse(r.v);
      }
      return out;
    },
    async save(data) {
      saveSync(data);
    },
    async close() {
      sql.close();
    },
  };
}
