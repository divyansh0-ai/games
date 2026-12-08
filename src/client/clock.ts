import { fixHour } from '../shared/skies.ts';

// The sky follows the player's clock. To see another time of day, set
// localStorage "lightkeeper.hour" to an hour such as 7 or 19.5 and reload.
export const readFixedHour = () => {
  try {
    const raw = localStorage.getItem('lightkeeper.hour');
    fixHour(raw === null ? null : Number.parseFloat(raw));
  } catch {
    fixHour(null);
  }
};
