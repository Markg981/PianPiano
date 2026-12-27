import type { Repository } from '../storage/repository';
import { canonical, FIXED_STORES, hashText, localKey, mergeRow, rowKey, SYNC_STORES, type Row, type SyncStore } from './merge';

/**
 * Sincronizzazione tra l'archivio di questo dispositivo e l'account.
 *
 * L'app legge e scrive sempre e solo l'archivio locale: funziona uguale senza rete. Qui si tiene,
 * per ogni riga già sincronizzata, l'impronta del contenuto e la versione del server; confrontando
 * le impronte si scopre da soli che cosa è cambiato, aggiunto o eliminato, da qualunque schermata.
 * Se la stessa riga è cambiata anche altrove, il server rifiuta la scrittura e le due versioni
 * vengono unite (vedi merge.ts). Un'eliminazione voluta vince su una modifica.
 */
export interface RemoteRow {
  store: SyncStore;
  key: string;
  data: Row | null;
  deleted: boolean;
  rev: number;
}
export interface PushRow {
  store: SyncStore;
  key: string;
  base: number;
  data?: Row;
  deleted?: boolean;
}
export interface Remote {
  pull(after: number): Promise<{ records: RemoteRow[]; more: boolean }>;
  push(rows: PushRow[]): Promise<{ before: number; results: Array<{ store: SyncStore; key: string; ok: boolean; rev: number | null }> }>;
}

interface Entry {
  hash: string;
  rev: number;
}
export interface SyncState {
  userId: string;
  cursor: number;
  entries: Record<string, Entry>;
  lastSyncAt: number | null;
}
export interface SyncOutcome {
  /** Il server ha portato qualcosa di nuovo nell'archivio locale. */
  changed: boolean;
}

export const SYNC_META = 'accountSync';
const MAX_ROUNDS = 6;
const MAX_ROWS = 200;
const MAX_CHARS = 900_000;
/** Impronta che nessun contenuto può avere: la riga è stata eliminata qui e bisogna dirlo al server. */
const GONE = 'eliminata';

const entryId = (store: SyncStore, key: string) => `${store} ${key}`;
const splitId = (id: string): [SyncStore, string] => {
  const cut = id.indexOf(' ');
  return [id.slice(0, cut) as SyncStore, id.slice(cut + 1)];
};
const print = (store: SyncStore, row: Row) => (FIXED_STORES.has(store) ? 'fissa' : hashText(canonical(row)));

/** Il server è nostro, ma una riga rovinata non deve arrivare all'app: chiave e proprietario devono tornare. */
function sane(r: RemoteRow): boolean {
  if (!SYNC_STORES.includes(r.store) || typeof r.key !== 'string' || !Number.isSafeInteger(r.rev)) return false;
  if (r.deleted) return true;
  const d = r.data;
  if (!d || typeof d !== 'object' || rowKey(r.store, d) !== r.key) return false;
  if (r.store === 'profiles') return typeof d.name === 'string' && typeof d.ageBand === 'string' && !!d.prefs && Array.isArray(d.favorites);
  return typeof d.profileId === 'string';
}

export async function readSyncState(repo: Repository): Promise<SyncState | null> {
  return (await repo.getMeta<SyncState>(SYNC_META)) ?? null;
}

export async function forgetSyncState(repo: Repository): Promise<void> {
  await repo.deleteMeta(SYNC_META);
}

export async function syncOnce(repo: Repository, remote: Remote, userId: string, now = Date.now): Promise<SyncOutcome> {
  let state = await readSyncState(repo);
  if (!state || state.userId !== userId) state = { userId, cursor: 0, entries: {}, lastSyncAt: null };
  let changed = false;

  for (let round = 0; ; round++) {
    for (let more = true; more; ) {
      const page = await remote.pull(state.cursor);
      const rows = page.records.filter(sane);
      if (rows.length && (await applyPage(repo, state, rows))) changed = true;
      const last = page.records.at(-1);
      if (last && last.rev > state.cursor) state.cursor = last.rev;
      more = page.more && last !== undefined;
      await repo.setMeta(SYNC_META, state);
    }
    if (await repo.dropOrphans()) changed = true;

    const pending = await findChanges(repo, state);
    let conflict = false;
    for (const group of batches(pending)) {
      const answer = await remote.push(group.map(({ row }) => row));
      // Tra ciò che avevo letto e ciò che ho appena scritto non c'è nulla di altri: non serve rileggerlo.
      const alone = answer.before <= state.cursor;
      answer.results.forEach((r, i) => {
        const id = entryId(r.store, r.key);
        if (!r.ok || r.rev === null) {
          conflict = true;
          return;
        }
        if (group[i].row.deleted) delete state.entries[id];
        else state.entries[id] = { hash: group[i].hash, rev: r.rev };
        if (alone) state.cursor = Math.max(state.cursor, r.rev);
      });
      await repo.setMeta(SYNC_META, state);
    }
    if (!conflict || round + 1 >= MAX_ROUNDS) {
      if (conflict) throw new Error('conflict');
      state.lastSyncAt = now();
      await repo.setMeta(SYNC_META, state);
      return { changed };
    }
  }
}

async function applyPage(repo: Repository, state: SyncState, rows: RemoteRow[]): Promise<boolean> {
  return repo.syncTransaction(async (tx) => {
    let changed = false;
    for (const r of rows) {
      const id = entryId(r.store, r.key);
      const entry = state.entries[id] as Entry | undefined;
      const local = await tx.get(r.store, localKey(r.store, r.key));
      if (r.deleted || !r.data) {
        if (local) {
          changed = true;
          if (r.store === 'profiles') await tx.deleteProfile(r.key);
          else await tx.delete(r.store, localKey(r.store, r.key));
        }
        delete state.entries[id];
        continue;
      }
      const hash = print(r.store, r.data);
      if (!local) {
        if (entry) {
          // Eliminata qui: l'eliminazione vince, ripartendo dalla versione che ha il server adesso.
          state.entries[id] = { hash: GONE, rev: r.rev };
          continue;
        }
        await tx.put(r.store, r.data);
        changed = true;
      } else {
        const localHash = print(r.store, local);
        if (localHash !== hash) {
          const mine = entry ? localHash !== entry.hash : true;
          await tx.put(r.store, mine ? mergeRow(r.store, local, r.data) : r.data);
          changed = true;
        }
      }
      state.entries[id] = { hash, rev: r.rev };
    }
    return changed;
  });
}

interface Pending {
  row: PushRow;
  hash: string;
  size: number;
}

async function findChanges(repo: Repository, state: SyncState): Promise<Pending[]> {
  const out: Pending[] = [];
  const seen = new Set<string>();
  // I profili partono per primi: così ogni altra riga trova già il suo.
  for (const store of SYNC_STORES) {
    for (const row of await repo.allRows(store)) {
      const key = rowKey(store, row);
      const id = entryId(store, key);
      seen.add(id);
      const entry = state.entries[id] as Entry | undefined;
      if (entry && FIXED_STORES.has(store)) continue;
      const text = canonical(row);
      const hash = FIXED_STORES.has(store) ? print(store, row) : hashText(text);
      if (entry?.hash === hash) continue;
      out.push({ row: { store, key, base: entry?.rev ?? 0, data: JSON.parse(text) as Row }, hash, size: text.length });
    }
  }
  for (const [id, entry] of Object.entries(state.entries)) {
    if (seen.has(id)) continue;
    const [store, key] = splitId(id);
    out.push({ row: { store, key, base: entry.rev, deleted: true }, hash: '', size: 0 });
  }
  return out;
}

function* batches(all: Pending[]): Generator<Pending[]> {
  let group: Pending[] = [];
  let size = 0;
  for (const p of all) {
    if (group.length && (group.length >= MAX_ROWS || size + p.size > MAX_CHARS)) {
      yield group;
      group = [];
      size = 0;
    }
    group.push(p);
    size += p.size;
  }
  if (group.length) yield group;
}

