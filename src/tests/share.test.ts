import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { safeName, shareLine } from '../shared/share.ts';

describe('safeName', () => {
  it('keeps ordinary names', () => {
    assert.equal(safeName('Harbour Mouth'), 'Harbour Mouth');
    assert.equal(safeName("Keeper's Rest, St. Ives!"), "Keeper's Rest, St. Ives!");
    assert.equal(safeName('Fjörd Nær 7'), 'Fjörd Nær 7');
  });

  it('drops markdown, mentions, spoilers and links', () => {
    assert.equal(safeName('**bold** _it_ ~~gone~~'), 'bold it gone');
    assert.equal(safeName('hi u/spez and r/all'), 'hi u spez and r all');
    assert.equal(safeName('>!spoiler!<'), '!spoiler!');
    assert.equal(safeName('[click](https://evil.example)'), 'click https evil example');
    assert.equal(safeName('visit example.com now'), 'visit example com now');
    assert.equal(safeName('# Heading\n> quote'), 'Heading quote');
  });

  it('never returns an empty name', () => {
    assert.equal(safeName(''), 'the coast');
    assert.equal(safeName('***'), 'the coast');
  });
});

describe('shareLine', () => {
  it('celebrates matching par and a streak', () => {
    assert.equal(
      shareLine({ coastName: 'Harbour Mouth', best: 2, par: 2, streak: 4 }),
      'Lit every ship on **Harbour Mouth** with 2 mirrors, matching par ⭐ · 🔥 4-night streak'
    );
  });

  it('gives par when over it, and leaves out a one-night streak', () => {
    assert.equal(
      shareLine({ coastName: 'The Reef', best: 3, par: 2, streak: 1 }),
      'Lit every ship on **The Reef** with 3 mirrors (par 2)'
    );
  });

  it('says mirror for one', () => {
    assert.equal(
      shareLine({ coastName: 'First Light', best: 1, par: 1, streak: 0 }),
      'Lit every ship on **First Light** with 1 mirror, matching par ⭐'
    );
  });

  it('cleans player-made names', () => {
    assert.equal(
      shareLine({ coastName: 'u/someone **wins**', best: 4, par: 4, streak: 0 }),
      'Lit every ship on **u someone wins** with 4 mirrors, matching par ⭐'
    );
  });
});
