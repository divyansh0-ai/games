import type { CoastData } from './coast.ts';

// Starter coasts. The first three teach one idea each; the tests check every
// par against the solver, so a typo here fails `npm run test:unit`.
export const COASTS: readonly CoastData[] = [
  {
    id: 'first-light',
    name: 'First Light',
    par: 1,
    hint: 'Tap the water to place a mirror. Light the ship.',
    map: [
      '...o...',
      '.......',
      '.......',
      '>......',
      '.......',
      '.......',
      '.......',
    ],
  },
  {
    id: 'the-reef',
    name: 'The Reef',
    par: 2,
    hint: 'Rocks stop the light.',
    map: [
      '>......',
      '.......',
      '.......',
      '......#',
      '.......',
      '.......',
      '......o',
    ],
  },
  {
    id: 'split-tide',
    name: 'Split Tide',
    par: 2,
    hint: 'A crystal splits the beam to both sides.',
    map: [
      'o.....o',
      '.......',
      '.......',
      '...*...',
      '.......',
      '.......',
      '...^...',
    ],
  },
  {
    id: 'harbour-mouth',
    name: 'Harbour Mouth',
    par: 2,
    map: [
      'o...#..',
      '...*...',
      '.#.....',
      '......o',
      '..#....',
      '.......',
      '...^...',
    ],
  },
  {
    id: 'three-sails',
    name: 'Three Sails',
    par: 4,
    map: [
      '..o....',
      '.#...#.',
      '...*...',
      '#.....o',
      '...#...',
      '.o.....',
      '......<',
    ],
  },
  {
    id: 'twin-crystals',
    name: 'Twin Crystals',
    par: 4,
    map: [
      'o..#..o',
      '.......',
      '..*.*..',
      '#.....#',
      '...o...',
      '.#...#.',
      '...^...',
    ],
  },
];
