import assert from 'node:assert/strict';
import test from 'node:test';
import { stepLocomotion, stopLocomotion } from '../src/game/theaterMotion.js';
import { MAX_HEADING_SPEED } from '../src/game/theaterHeading.js';
import { SPRINT_SPEED, WALK_SPEED, isWalkable } from '../src/game/theaterWorld.js';

const room = { bounds: { min: [-20, 0, -20], max: [20, 4, 20] }, spawn: [0, 0, 0], colliders: [] };
const difference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

test('sharp turns brake into the requested direction without a backwards stride', () => {
  for (const hz of [30, 60, 144]) for (const speed of [WALK_SPEED, SPRINT_SPEED]) for (const direction of [[1, 0], [0, -1]]) {
    const state = { position: [0, 0, 0], rotationY: 0 };
    for (let frame = 0; frame < hz; frame++) stepLocomotion(state, [0, 1], 1 / hz, room, { speed });
    let slowest = speed;
    for (let frame = 0; frame < hz; frame++) {
      const before = [...state.position];
      stepLocomotion(state, direction, 1 / hz, room, { speed });
      const facingTravel = (state.position[0] - before[0]) * Math.sin(state.rotationY)
        + (state.position[2] - before[2]) * Math.cos(state.rotationY);
      assert.ok(facingTravel >= -1e-10, 'translation never opposes the body facing');
      assert.ok(Math.abs(state.turnRate) <= MAX_HEADING_SPEED + 1e-8);
      slowest = Math.min(slowest, state.speed);
    }
    assert.ok(slowest < speed * .8, 'a sharp change briefly brakes instead of maintaining a full-speed stride');
    assert.ok(Math.abs(difference(state.rotationY, Math.atan2(...direction))) < .001);
    assert.ok(state.speed > speed * .99, 'normal travel resumes after the pivot');
  }
});

test('a stationary opposite-facing actor turns before stepping and can cancel at any time', () => {
  const state = { position: [0, 0, 0], rotationY: 0 };
  for (let frame = 0; frame < 6; frame++) stepLocomotion(state, [0, -1], 1 / 60, room);
  assert.deepEqual(state.position, [0, 0, 0]);
  assert.ok(state.rotationY > .1, 'heading advances even while translation is waiting');
  assert.equal(state.walking, false);
  assert.equal(state.turning, true, 'the demand renderer still has visible work');
  const yaw = state.rotationY;
  stepLocomotion(state, [0, 0], 1 / 60, room);
  assert.deepEqual(state.position, [0, 0, 0]);
  assert.equal(state.rotationY, yaw);
  assert.equal(state.headingVelocity, 0);
  assert.equal(state.turning, false);
  stepLocomotion(state, [0, -1], 1 / 60, room);
  assert.ok(state.headingVelocity > 0);
  stopLocomotion(state);
  assert.equal(state.headingVelocity, 0);
  assert.equal(state.turning, false);
});

test('collision probes steer toward the reachable wall tangent and settle fully when blocked', () => {
  const wallRoom = { ...room, colliders: [{ min: [-4, 0], max: [4, .05] }] };
  const state = { position: [0, 0, .330001], rotationY: Math.PI };
  for (let frame = 0; frame < 60; frame++) {
    const before = [...state.position];
    stepLocomotion(state, [1, -1], 1 / 60, wallRoom);
    assert.ok(isWalkable(state.position, wallRoom));
    assert.ok((state.position[0] - before[0]) * Math.sin(state.rotationY)
      + (state.position[2] - before[2]) * Math.cos(state.rotationY) >= -1e-10);
  }
  assert.ok(state.position[0] > .7);
  assert.ok(Math.abs(state.position[2] - .33) < .00001);
  assert.ok(Math.abs(state.rotationY - Math.PI / 2) < .001);
  // A fresh blocked command cannot keep an angular or movement loop alive.
  stopLocomotion(state);
  const stopped = [...state.position];
  for (let frame = 0; frame < 30; frame++) stepLocomotion(state, [0, -1], 1 / 60, wallRoom);
  assert.deepEqual(state.position, stopped);
  assert.equal(state.turning, false);
  assert.equal(state.walking, false);
});

test('collision sliding cannot turn carried momentum into backwards movement at a corner', () => {
  const wallRoom = { ...room, colliders: [{ min: [-4, 0], max: [4, .05] }] };
  const state = { position: [0, 0, .330001], rotationY: .2, velocityX: 1, velocityZ: -1 };
  for (let frame = 0; frame < 60; frame++) {
    const before = [...state.position];
    stepLocomotion(state, [-1, -1], 1 / 60, wallRoom);
    assert.ok(isWalkable(state.position, wallRoom));
    const facingTravel = (state.position[0] - before[0]) * Math.sin(state.rotationY)
      + (state.position[2] - before[2]) * Math.cos(state.rotationY);
    assert.ok(facingTravel >= -1e-10);
  }
  assert.ok(state.position[0] < -.5, 'the actor continues along the reachable tangent after turning');
});

test('reduced motion bypasses pivot waiting without exceeding the requested speed', () => {
  const state = { position: [0, 0, 0], rotationY: 0 };
  stepLocomotion(state, [0, -1], 1 / 60, room, { reducedMotion: true });
  assert.ok(Math.abs(difference(state.rotationY, Math.PI)) < 1e-10);
  assert.ok(Math.abs(state.position[2] + WALK_SPEED / 60) < 1e-10);
  assert.equal(state.turning, false);
  assert.equal(state.headingVelocity, 0);
});
