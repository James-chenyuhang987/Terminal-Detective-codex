import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AnimationMixer, Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  createAvatarAnimation, createFootLock, createSoleGrounding,
  soleGroundOffset, stepLocomotion, updateAvatarAnimation, updateFootLock,
} from '../src/game/theaterMotion.js';
import { SPRINT_SPEED, WALK_SPEED } from '../src/game/theaterWorld.js';
import { createFootPlant, resetFootPlant, updateFootPlant } from '../src/game/theaterFootPlant.js';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/theater/manifest.json', import.meta.url)));
const asset = manifest.characters.detective;
const bytes = readFileSync(new URL(`../public/assets/theater/${asset.file}`, import.meta.url));
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
const room = { bounds: { min: [-20, 0, -20], max: [20, 4, 20] }, spawn: [0, 0, 0], colliders: [] };
const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const angleDifference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function actor() {
  const root = new Group();
  const model = clone(gltf.scene);
  root.add(model);
  const state = { position: [0, 0, 0], rotationY: 0 };
  const animation = createAvatarAnimation(new AnimationMixer(model), gltf.animations, asset.gait);
  const lock = createFootLock(model);
  const plant = createFootPlant(model);
  const grounding = createSoleGrounding(model);
  return {
    root, model, state, animation, lock, plant,
    step(direction, delta, speed, allowed = true) {
      resetFootPlant(plant);
      stepLocomotion(state, direction, delta, room, { speed, allowed, sprinting: speed === SPRINT_SPEED });
      updateAvatarAnimation(animation, delta, {
        speed: state.speed, distance: state.distance, authoredSpeed: asset.locomotion.speed, gait: asset.gait,
      });
      // Include actor yaw: a test that translates only misses the planted foot
      // sweeping around the character during a sharp direction change.
      root.position.fromArray(state.position);
      root.rotation.y = state.rotationY;
      root.updateWorldMatrix(true, false);
      updateFootLock(lock, animation, model, {
        delta, stationary: !state.walking, enabled: animation.walkWeight > .0001,
      });
      updateFootPlant(plant, animation, { delta, stationary: !state.walking, enabled: animation.walkWeight > .0001 });
      model.position.y = animation.walkWeight > .0001 ? soleGroundOffset(grounding, model) : 0;
      model.updateWorldMatrix(true, true);
    },
  };
}

test('the bundled detective reveals its stride promptly and keeps startup support ankle drift below two millimetres', () => {
  for (const hz of [30, 60, 144]) for (const speed of [WALK_SPEED, SPRINT_SPEED]) {
    const subject = actor();
    const { animation, lock } = subject;
    const foot = new Vector3();
    const anchor = new Vector3();
    let previousSupport = null;
    let samples = 0;
    let maxDrift = 0;
    let strideReadyAt = null;
    for (let frame = 0; frame < hz; frame++) {
      subject.step([0, 1], 1 / hz, speed);
      if (strideReadyAt === null && animation.walkWeight >= .95) strideReadyAt = (frame + 1) / hz;
      const support = animation.contact.safe && !animation.contact.double ? animation.contact.support : null;
      if (support === 'left' || support === 'right') {
        lock.bones[support].getWorldPosition(foot);
        if (support === previousSupport) {
          maxDrift = Math.max(maxDrift, horizontalDistance(foot, anchor));
          samples++;
        } else anchor.copy(foot);
      }
      previousSupport = support;
    }
    assert.ok(strideReadyAt !== null && strideReadyAt <= .20, `${hz}Hz / ${speed}m/s: body travel must not outrun the visible stride`);
    assert.ok(samples >= 10, 'measure multiple actual left/right support intervals');
    assert.ok(maxDrift < .002, `${hz}Hz / ${speed}m/s: ${maxDrift}m support ankle drift during startup`);
  }
});

test('actual detective reversals limit yaw and correction speed, then freeze immediately on release or cancellation', () => {
  for (const hz of [30, 60, 144]) for (const speed of [WALK_SPEED, SPRINT_SPEED]) {
    const subject = actor();
    const { root, model, state, animation, lock } = subject;
    const delta = 1 / hz;
    for (let frame = 0; frame < hz; frame++) subject.step([0, 1], delta, speed);
    let previousYaw = root.rotation.y;
    const previousCorrection = lock.appliedWorld.clone();
    let turnSamples = 0;
    for (let frame = 0; frame < hz; frame++) {
      subject.step([0, -1], delta, speed);
      const turn = Math.abs(angleDifference(root.rotation.y, previousYaw));
      assert.ok(turn / delta <= Math.PI * 4 + 1e-6, `${hz}Hz: a reversal must not become a one-frame spin`);
      if (turn > .001) turnSamples++;
      assert.ok(lock.appliedWorld.distanceTo(previousCorrection) <= .6 * delta + 1e-6,
        'the foot correction remains bounded in world space while its parent rotates');
      assert.ok([...root.position, ...model.position, root.rotation.y, state.speed].every(Number.isFinite));
      previousCorrection.copy(lock.appliedWorld);
      previousYaw = root.rotation.y;
    }
    assert.ok(turnSamples > hz * .15, 'the turn is visibly distributed over multiple frames');
    assert.ok(Math.abs(angleDifference(root.rotation.y, Math.PI)) < .01, 'the turn settles toward actual travel');

    // Exercise both ordinary key release and the cancellation path used when
    // the viewport pauses or loses focus, including a partly completed turn.
    for (const cancelled of [false, true]) {
      for (let frame = 0; frame < Math.ceil(.10 * hz); frame++) subject.step([1, 0], delta, speed);
      const stoppedRoot = root.position.clone();
      const stoppedYaw = root.rotation.y;
      const stoppedModel = model.position.clone();
      const stoppedPhase = animation.actions.Walk.time;
      for (let frame = 0; frame < Math.ceil(.4 * hz); frame++) {
        subject.step(cancelled ? [1, 0] : [0, 0], delta, speed, !cancelled);
        assert.deepEqual(root.position.toArray(), stoppedRoot.toArray(), 'cancellation cannot coast the navigation root');
        assert.equal(root.rotation.y, stoppedYaw, 'stored angular velocity cannot continue turning after release');
        assert.ok(horizontalDistance(model.position, stoppedModel) < 1e-8, 'settling limbs cannot translate the model');
        assert.equal(animation.actions.Walk.time, stoppedPhase, 'settling does not invent another step');
        assert.equal(state.headingVelocity, 0, 'cancellation also clears angular inertia');
      }
      assert.equal(animation.walkWeight, 0);
    }
  }
});
