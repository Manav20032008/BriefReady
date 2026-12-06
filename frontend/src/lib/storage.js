/** Draft persistence. Browser localStorage ONLY: nothing is sent to a server. */
const KEY = 'briefready:drafts:v1';
const MAX_DRAFTS = 20;

export function newId() {
  return `d_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function createStore(storage = globalThis.localStorage) {
  const read = () => {
    try {
      const parsed = JSON.parse(storage.getItem(KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  const write = (drafts) => {
    try {
      storage.setItem(KEY, JSON.stringify(drafts.slice(0, MAX_DRAFTS)));
      return true;
    } catch {
      return false; // quota exceeded / private mode: the app keeps working in memory
    }
  };

  return {
    list: () => read().sort((a, b) => b.updatedAt - a.updatedAt),
    save(draft) {
      const rest = read().filter((d) => d.id !== draft.id);
      return write([{ ...draft, updatedAt: Date.now() }, ...rest]);
    },
    remove(id) {
      return write(read().filter((d) => d.id !== id));
    },
    clear() {
      try {
        storage.removeItem(KEY);
        return true;
      } catch {
        return false;
      }
    },
  };
}
