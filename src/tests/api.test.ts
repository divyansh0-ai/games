import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCoast } from '../shared/coast.ts';
import { readMirrors, readPostData, shareText } from '../shared/api.ts';

const board = parseCoast(['>.o', '.#.', '*..']);

describe('readMirrors', () => {
  it('accepts mirrors on water', () => {
    const mirrors = readMirrors(board, [
      [1, '/'],
      [3, '\\'],
    ]);
    assert.ok(mirrors instanceof Map);
    assert.equal(mirrors.size, 2);
  });

  it('rejects anything a real player could not have placed', () => {
    assert.equal(typeof readMirrors(board, 'nope'), 'string');
    assert.match(String(readMirrors(board, [[4, '/']])), /not water/); // rock
    assert.match(String(readMirrors(board, [[0, '/']])), /not water/); // lighthouse
    assert.match(String(readMirrors(board, [[99, '/']])), /not water/);
    assert.match(String(readMirrors(board, [[1.5, '/']])), /whole number/);
    assert.match(String(readMirrors(board, [[1, '|']])), /bad mirror/);
    assert.match(
      String(
        readMirrors(board, [
          [1, '/'],
          [1, '\\'],
        ])
      ),
      /two mirrors/
    );
  });
});

describe('readPostData', () => {
  it('reads a daily post, with or without its kind, and ignores anything else', () => {
    const daily = { kind: 'daily', day: '2026-11-24', coastId: 'first-light' };
    assert.deepEqual(readPostData(daily), daily);
    assert.deepEqual(
      readPostData({ day: '2026-11-24', coastId: 'first-light' }),
      daily
    );
    assert.equal(readPostData(undefined), null);
    assert.equal(readPostData({ day: 3, coastId: 'x' }), null);
  });

  it('reads a community post and rejects a damaged one', () => {
    const community = {
      kind: 'community',
      author: 'keeper42',
      coast: {
        id: 'u-1',
        name: 'Foggy Bay',
        par: 2,
        map: ['>..', '...', '..o'],
      },
    };
    assert.deepEqual(readPostData(community), community);
    assert.equal(
      readPostData({
        ...community,
        coast: { ...community.coast, map: [1, 2] },
      }),
      null
    );
    assert.equal(readPostData({ kind: 'community', author: 'x' }), null);
  });
});

describe('shareText', () => {
  it('gives the score, never the answer', () => {
    assert.equal(
      shareText('Foggy Bay', 2, 2, 0),
      'Lit every ship on Foggy Bay with 2 mirrors, right on par.'
    );
    assert.equal(
      shareText('Foggy Bay', 1, 1, 1),
      'Lit every ship on Foggy Bay with 1 mirror, right on par.'
    );
    assert.equal(
      shareText('Foggy Bay', 4, 2, 5),
      'Lit every ship on Foggy Bay with 4 mirrors (par 2). 5 nights in a row.'
    );
  });
});
