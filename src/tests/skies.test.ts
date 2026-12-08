import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SKY_STYLES, blendStyles, liveStyle, periodAtHour, styleAtHour } from '../shared/skies.ts';

describe('the real day', () => {
  it('lands on the named skies at their hours', () => {
    assert.equal(styleAtHour(2).page, SKY_STYLES.galaxy.page);
    assert.equal(styleAtHour(6.2).page, SKY_STYLES.dawn.page);
    assert.equal(styleAtHour(18.4).page, SKY_STYLES.sunset.page);
    assert.equal(styleAtHour(20).page, SKY_STYLES.night.page);
  });

  it('changes gradually, with no jumps from minute to minute', () => {
    for (let minute = 0; minute < 24 * 60; minute++) {
      const a = styleAtHour(minute / 60);
      const b = styleAtHour((minute + 1) / 60);
      assert.ok(Math.abs(a.keyIntensity - b.keyIntensity) < 0.05, `at minute ${minute}`);
      assert.ok(Math.abs(a.exposure - b.exposure) < 0.01, `at minute ${minute}`);
    }
  });

  it('blends colours half way', () => {
    const half = blendStyles(SKY_STYLES.night, SKY_STYLES.dawn, 0.5);
    assert.match(half.page, /^#[0-9a-f]{6}$/);
    assert.notEqual(half.page, SKY_STYLES.night.page);
    assert.notEqual(half.page, SKY_STYLES.dawn.page);
  });

  it('names the time of day, and keeps storms stormy', () => {
    assert.equal(periodAtHour(7), 'Morning');
    assert.equal(periodAtHour(13), 'Day');
    assert.equal(periodAtHour(19), 'Evening');
    assert.equal(periodAtHour(23), 'Night');
    assert.equal(liveStyle('storm', new Date()), SKY_STYLES.storm);
  });
});
