// Database backups (Risk R2 "Make frequent backups", SRS 6.4 "back up data once
// a week") and restore (R2 emergency: "Restore data from the latest good backup").
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATA_TABLES } from './db.js';

const NAME_RE = /^backup-\d{8}-\d{6}(?:-\d+)?-(auto|manual|pre-restore)\.db$/;
const HOUR = 60 * 60 * 1000;

const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

export function createBackupService({ db, dir, keep = 10, intervalMs = 7 * 24 * HOUR, monitor, log = console }) {
  let timer = null;
  const enabled = !!dir;
  if (enabled) fs.mkdirSync(dir, { recursive: true });

  function fileInfo(name) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    return { name, size: st.size, createdAt: st.mtime.toISOString(), kind: NAME_RE.exec(name)[1] };
  }

  function list() {
    if (!enabled) return [];
    return fs.readdirSync(dir).filter((n) => NAME_RE.test(n)).map(fileInfo)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
  }

  function resolve(name) {
    if (!NAME_RE.test(String(name))) throw Object.assign(new Error('Unknown backup'), { status: 404 });
    const full = path.join(dir, name);
    if (!fs.existsSync(full)) throw Object.assign(new Error('Unknown backup'), { status: 404 });
    return full;
  }

  /** Opens a backup read-only and checks it is a healthy, complete database. */
  function verify(name) {
    const full = resolve(name);
    let bk;
    try {
      bk = new DatabaseSync(full, { readOnly: true });
      const integrity = bk.prepare('PRAGMA integrity_check').get().integrity_check;
      const counts = {};
      for (const t of ['users', 'events', 'saved_events']) counts[t] = bk.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
      return { name, ok: integrity === 'ok' && counts.users > 0, integrity, counts };
    } catch (err) {
      return { name, ok: false, integrity: err.message, counts: {} };
    } finally {
      bk?.close();
    }
  }

  function prune() {
    const autos = list().filter((b) => b.kind !== 'manual');
    for (const b of autos.slice(keep)) fs.rmSync(path.join(dir, b.name), { force: true });
  }

  function create(kind = 'manual') {
    if (!enabled) throw new Error('Backups are disabled');
    let name = `backup-${stamp()}-${kind}.db`;
    for (let i = 1; fs.existsSync(path.join(dir, name)); i++) name = `backup-${stamp()}-${i}-${kind}.db`;
    const full = path.join(dir, name);
    try {
      // VACUUM INTO writes a consistent snapshot while the app keeps running.
      db.prepare('VACUUM INTO ?').run(full);
      const check = verify(name);
      if (!check.ok) throw new Error(`Backup failed verification: ${check.integrity}`);
      monitor.record('backup_created', { detail: name });
      prune();
      return { ...fileInfo(name), verified: true, counts: check.counts };
    } catch (err) {
      fs.rmSync(full, { force: true });
      monitor.record('backup_failed', { detail: err.message });
      log.error('[backup] failed:', err.message);
      throw err;
    }
  }

  /**
   * Replaces all data with the backup's data in one transaction. A
   * "pre-restore" backup is taken first so a restore can itself be undone.
   * The audit log is kept so the restore stays on record.
   */
  function restore(name) {
    const full = resolve(name);
    const check = verify(name);
    if (!check.ok) throw Object.assign(new Error(`Backup ${name} is not healthy (${check.integrity}); choose another`), { status: 409 });
    const safety = create('pre-restore');

    db.exec('PRAGMA foreign_keys = OFF');
    db.prepare('ATTACH DATABASE ? AS bk').run(full);
    try {
      db.exec('BEGIN');
      try {
        for (const t of [...DATA_TABLES].reverse()) db.exec(`DELETE FROM main.${t}`);
        for (const t of DATA_TABLES) {
          const cols = db.prepare(`PRAGMA main.table_info(${t})`).all().map((c) => c.name);
          const have = new Set(db.prepare(`PRAGMA bk.table_info(${t})`).all().map((c) => c.name));
          if (have.size === 0) continue; // table did not exist when the backup was made
          const shared = cols.filter((c) => have.has(c)).join(', ');
          db.exec(`INSERT INTO main.${t} (${shared}) SELECT ${shared} FROM bk.${t}`);
        }
        const broken = db.prepare('PRAGMA main.foreign_key_check').all();
        if (broken.length) throw new Error(`Backup has ${broken.length} broken references`);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    } finally {
      db.exec('DETACH DATABASE bk');
      db.exec('PRAGMA foreign_keys = ON');
    }
    monitor.record('backup_restored', { detail: `${name} (safety copy: ${safety.name})` });
    return { restored: name, safetyBackup: safety.name, counts: check.counts };
  }

  function integrity() {
    try {
      return db.prepare('PRAGMA quick_check').get().quick_check;
    } catch (err) {
      return err.message;
    }
  }

  function status() {
    const latest = list()[0];
    const ageMs = latest ? Date.now() - new Date(latest.createdAt).getTime() : Infinity;
    return {
      enabled,
      intervalHours: Math.round(intervalMs / HOUR),
      integrity: integrity(),
      overdue: enabled && ageMs > intervalMs * 1.5,
      latest: latest ? { ...latest, ageHours: Math.floor(ageMs / HOUR) } : null,
      count: list().length,
    };
  }

  /** Takes a backup now if the last one is older than the interval, then on a timer. */
  function schedule() {
    if (!enabled || timer) return;
    const run = () => {
      const latest = list().find((b) => b.kind === 'auto');
      const age = latest ? Date.now() - new Date(latest.createdAt).getTime() : Infinity;
      if (age >= intervalMs) {
        try { create('auto'); } catch { /* recorded by create() */ }
      }
    };
    run();
    timer = setInterval(run, Math.min(intervalMs, HOUR));
    timer.unref();
  }

  const stop = () => { clearInterval(timer); timer = null; };

  return { list, create, verify, restore, status, schedule, stop, path: resolve };
}
