// The comment a player can post under a coast after lighting it: how many
// mirrors they needed, never where. The server writes the comment from what
// it has saved; the result card shows the same line before it is posted.

const FALLBACK_NAME = 'the coast';

// Coast names come from players, and in a comment they must not turn into
// links, mentions, spoilers or formatting. Keep letters, numbers, spaces and
// plain punctuation; "u/name" becomes "u name", and a dot only stays before
// a space, so "example.com" can't become a link.
export const safeName = (name: string): string => {
  const cleaned = name
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} '’,.!?&-]/gu, ' ')
    .replace(/\.(?=\S)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || FALLBACK_NAME;
};

export type ShareResult = {
  coastName: string;
  // The player's fewest mirrors on this coast.
  best: number;
  par: number;
  // Nights in a row the player has lit the daily coast.
  streak: number;
};

// "Lit every ship on **Harbour Mouth** with 2 mirrors, matching par ⭐ · 🔥 4-night streak"
export const shareLine = ({ coastName, best, par, streak }: ShareResult): string => {
  const mirrors = `${best} ${best === 1 ? 'mirror' : 'mirrors'}`;
  const score = best <= par ? `${mirrors}, matching par ⭐` : `${mirrors} (par ${par})`;
  const nights = streak >= 2 ? ` · 🔥 ${streak}-night streak` : '';
  return `Lit every ship on **${safeName(coastName)}** with ${score}${nights}`;
};
