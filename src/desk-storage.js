export const DESK_KEY = 'reading-room-v1';
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const strings = a => Array.isArray(a) && a.every(s => typeof s === 'string');
const page = p => record(p) && strings(p.lines) && (p.fmt == null || strings(p.fmt));

export function readableDesk(state) {
  if (!record(state) || ![undefined, 1, 2].includes(state.v)) return false;
  for (const k of ['sheets', 'binders', 'books', 'trash']) {
    if (state[k] != null && (!Array.isArray(state[k]) || !state[k].every(record))) return false;
  }
  return (state.draft == null || page(state.draft)) && (!state.sheets || state.sheets.every(page));
}

// An old tab could save after wrapping the last word but before ejecting
// the sheet. Restore that word in the carriage instead of clipping it.
export function splitDraft(draft, limit) {
  const sheets = [];
  let i = 0;
  while (draft && i + limit < draft.lines.length) {
    sheets.push({ ...draft, lines: draft.lines.slice(i, i + limit), fmt: draft.fmt?.slice(i, i + limit) });
    i += limit;
  }
  return { sheets, draft: i ? { ...draft, lines: draft.lines.slice(i), fmt: draft.fmt?.slice(i) } : draft };
}

// Returning an empty object after a failed read must never authorise a write.
// Keep the exact value read on entry, even while models are still loading.
export class DeskStorage {
  state = {};
  raw = null;
  error = null;
  constructor(storage) {
    try {
      this.storage = storage ?? window.localStorage;
      this.raw = this.storage.getItem(DESK_KEY);
      if (this.raw === null) return;
      const value = JSON.parse(this.raw);
      if (!readableDesk(value)) throw new Error('Unsupported desk');
      this.state = value;
    } catch { this.error = 'read'; }
  }
  current() {
    if (this.error === 'read' || this.error === 'conflict') return false;
    try {
      if (this.storage.getItem(DESK_KEY) === this.raw) return true;
      this.error = 'conflict';
    } catch { this.error = 'write'; }
    return false;
  }
  write(state) {
    if (!this.current()) return false;
    try {
      const raw = JSON.stringify(state);
      if (raw !== this.raw) this.storage.setItem(DESK_KEY, raw);
      this.raw = raw;
      this.error = null;
      return true;
    } catch { this.error = 'write'; return false; }
  }
}

// Only the written pages and draft. ZIP remains the full desk backup.
export function deskText(state) {
  const pages = [...(state.sheets ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (state.draft) pages.push(state.draft);
  return pages.map(p => p.lines.join('\n')).join('\n\n\f\n\n');
}

// Separate from the synchronous desk save, so a full or disabled IndexedDB
// cannot prevent normal writing. Keep at most eight distinct checkpoints.
function historyTransaction(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('exedra-writing', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('copies', { autoIncrement: true });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('copies', mode);
      db.close();
      const result = action(tx.objectStore('copies'));
      tx.oncomplete = () => resolve(result?.result);
      tx.onabort = () => reject(tx.error);
    };
  });
}

export async function checkpoint(state) {
  const text = deskText(state);
  if (!text.trim()) return;
  return historyTransaction('readwrite', store => {
    const last = store.openCursor(null, 'prev');
    last.onsuccess = () => {
      if (last.result?.value.text === text) return;
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result.slice(0, -7)) store.delete(key);
        store.add({ time: Date.now(), text });
      };
    };
  });
}

export const textCopies = () => historyTransaction('readonly', store => store.getAll());
export const clearCopies = () => historyTransaction('readwrite', store => store.clear());
