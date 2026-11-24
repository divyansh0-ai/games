// Best mirror count per coast, kept in this browser only. It is a convenience
// until scores are saved on the server; storage can be missing or blocked,
// so every read and write is allowed to fail quietly.

const KEY = 'lightkeeper.best.v1';

export type Best = Readonly<Record<string, number>>;

export const loadBest = (): Best => {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    const best: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === 'number') best[id] = value;
    }
    return best;
  } catch {
    return {};
  }
};

export const saveBest = (best: Best) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(best));
  } catch {
    // Not saved; the game still works.
  }
};
