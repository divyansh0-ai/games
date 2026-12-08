import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SHIPS, NAME_MAX, checkDraft, cleanName, emptyDraft } from '../shared/draft.ts';
import { COASTS } from '../shared/coasts.ts';
import { parseCoast } from '../shared/coast.ts';
import { traceBeam } from '../shared/beam.ts';

const problemOf = (name: unknown, map: unknown) => {
  const check = checkDraft(name, map);
  return check.ok ? null : check.problem;
};

describe('cleanName', () => {
  it('trims, collapses spaces and enforces the length', () => {
    assert.equal(cleanName('  Foggy   Bay '), 'Foggy Bay');
    assert.equal(cleanName('a\u0007b'), 'ab');
    assert.equal(cleanName(''), null);
    assert.equal(cleanName('   '), null);
    assert.equal(cleanName('x'.repeat(NAME_MAX + 1)), null);
    assert.equal(cleanName(42), null);
  });
});

describe('checkDraft', () => {
  it('accepts every starter coast and finds its par', () => {
    for (const coast of COASTS) {
      const check = checkDraft(coast.name, coast.map);
      assert.equal(check.ok, true, coast.name);
      if (check.ok) {
        assert.equal(check.coast.par, coast.par);
        assert.equal(traceBeam(parseCoast(coast.map), check.solution).solved, true);
      }
    }
  });

  it('explains what is missing while the player builds', () => {
    assert.match(String(problemOf('A', emptyDraft())), /lighthouse/);
    const lighthouseOnly = emptyDraft();
    lighthouseOnly[3] = '>......';
    assert.match(String(problemOf('A', lighthouseOnly)), /ship/);
  });

  it('rejects coasts with nothing to do', () => {
    assert.match(String(problemOf('A', ['>..o...', ...emptyDraft().slice(1)])), /already reaches/);
  });

  it('rejects coasts that cannot be solved', () => {
    const walled = ['>#....o', ...emptyDraft().slice(1)];
    walled[1] = '##.....';
    assert.match(String(problemOf('A', walled)), /No way/);
  });

  it('accepts pirates, and says when they make a coast impossible', () => {
    const map = emptyDraft();
    map[0] = '>...p..';
    map[6] = '......o';
    const check = checkDraft('Pirate Run', map);
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.coast.par, 2);

    const blocked = emptyDraft();
    blocked[0] = '>p....o';
    assert.match(String(problemOf('A', blocked)), /keep the pirates dark/);
  });

  it('rejects malformed boards, too many ships and missing names', () => {
    assert.match(String(problemOf('A', ['>o'])), /7 rows/);
    assert.match(String(problemOf('A', [...emptyDraft().slice(1), '>.x...o'])), /7 rows/);
    assert.match(String(problemOf('A', 'nope')), /7 rows/);
    const crowded = ['^oooooo', 'ooo....', ...emptyDraft().slice(2)];
    assert.match(String(problemOf('A', crowded)), new RegExp(`at most ${MAX_SHIPS}`));
    const fine = COASTS[1]?.map ?? [];
    assert.match(String(problemOf('', fine)), /name/);
  });
});
