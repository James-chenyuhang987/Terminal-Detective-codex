import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceTheaterHeading, MAX_HEADING_ACCELERATION, MAX_HEADING_SPEED } from '../src/game/theaterHeading.js';

const close = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const degrees = radians => radians * 180 / Math.PI;

test('quarter and half turns ease in with bounded speed/acceleration without overshooting', () => {
  for (const hz of [30, 60, 144]) for (const target of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const state = { rotationY: 0 };
    let previousVelocity = 0;
    let previousYaw = 0;
    for (let frame = 0; frame < hz; frame++) {
      advanceTheaterHeading(state, target, 1 / hz);
      assert.ok(Math.abs(state.headingVelocity) <= MAX_HEADING_SPEED + 1e-8);
      assert.ok(Math.abs(state.turnRate) <= MAX_HEADING_SPEED + 1e-8);
      assert.ok(Math.abs(state.headingVelocity - previousVelocity) * hz <= MAX_HEADING_ACCELERATION + 1e-8);
      assert.ok((state.rotationY - previousYaw) * Math.sign(target) >= -1e-8, 'the body approaches the target monotonically');
      assert.ok(Math.abs(state.rotationY) <= Math.abs(target) + 1e-8, 'the body does not swing past the intended heading');
      if (!frame) assert.ok(Math.abs(degrees(state.rotationY)) < 3, 'a large direction change starts gently');
      previousVelocity = state.headingVelocity;
      previousYaw = state.rotationY;
    }
    close(state.rotationY, target, .0001);
  }
});

test('quarter turns settle within half a second consistently at 30/60/144 Hz', () => {
  const headings = [];
  for (const hz of [30, 60, 144]) {
    const state = { rotationY: 0 };
    for (let frame = 0; frame < hz / 2; frame++) advanceTheaterHeading(state, Math.PI / 2, 1 / hz);
    assert.ok(Math.abs(degrees(state.rotationY) - 90) < .2);
    headings.push(state.rotationY);
  }
  for (const heading of headings) close(heading, headings[0], .0001);
});

test('headings cross the angle wrap through the shortest arc', () => {
  for (const sign of [-1, 1]) {
    const state = { rotationY: sign * 179 * Math.PI / 180 };
    const original = state.rotationY;
    const target = -sign * 179 * Math.PI / 180;
    for (let frame = 0; frame < 60; frame++) advanceTheaterHeading(state, target, 1 / 60);
    close(degrees(state.rotationY - original), sign * 2, .001);
  }
});

test('half-turn direction stays stable under tiny target rounding and honors the previous turn', () => {
  for (const sign of [-1, 1]) {
    const state = { rotationY: 0, headingTurnSign: sign };
    for (let frame = 0; frame < 60; frame++) {
      const target = frame % 2 ? Math.PI - 1e-10 : -Math.PI + 1e-10;
      advanceTheaterHeading(state, target, 1 / 60);
      assert.equal(Math.sign(state.headingVelocity), sign);
    }
    close(state.rotationY, sign * Math.PI, .0001);
  }
});

test('changing direction mid-turn brakes before reversing without an angular impulse', () => {
  for (const hz of [30, 60, 144]) {
    const state = { rotationY: 0 };
    for (let frame = 0; frame < Math.ceil(hz * .1); frame++) advanceTheaterHeading(state, Math.PI / 2, 1 / hz);
    const oldVelocity = state.headingVelocity;
    advanceTheaterHeading(state, -Math.PI / 2, 1 / hz);
    assert.ok(state.headingVelocity > 0 && state.headingVelocity < oldVelocity, 'the turn decelerates before reversing');
    let previousVelocity = state.headingVelocity;
    for (let frame = 0; frame < hz; frame++) {
      advanceTheaterHeading(state, -Math.PI / 2, 1 / hz);
      assert.ok(Math.abs(state.headingVelocity - previousVelocity) * hz <= MAX_HEADING_ACCELERATION + 1e-8);
      previousVelocity = state.headingVelocity;
    }
    close(state.rotationY, -Math.PI / 2, .001);
  }
});

test('reduced motion snaps to the shortest heading and clears angular momentum', () => {
  const state = { rotationY: Math.PI - .1, headingVelocity: 8, turnRate: 8 };
  advanceTheaterHeading(state, -Math.PI + .1, 1 / 60, { reducedMotion: true });
  close(state.rotationY, Math.PI + .1);
  close(state.headingVelocity, 0);
  close(state.turnRate, 0);
});

test('frame spikes are bounded and invalid frames do not corrupt heading state', () => {
  const state = { rotationY: 0 };
  const reference = { rotationY: 0 };
  advanceTheaterHeading(state, Math.PI, 100);
  advanceTheaterHeading(reference, Math.PI, .05);
  assert.deepEqual(state, reference);
  for (const delta of [0, -1, NaN, Infinity]) {
    advanceTheaterHeading(state, 0, delta);
    assert.deepEqual(state, reference);
  }
  advanceTheaterHeading(state, NaN, 1 / 60);
  assert.deepEqual(state, reference);
});
