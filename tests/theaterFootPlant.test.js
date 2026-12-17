import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { AnimationMixer, Box3, Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createFootPlant, resetFootPlant, updateFootPlant } from '../src/game/theaterFootPlant.js';
import {
  createAvatarAnimation, createFootLock, createSoleGrounding, soleGroundOffset,
  stepLocomotion, updateAvatarAnimation, updateFootLock,
} from '../src/game/theaterMotion.js';
import { SPRINT_SPEED, WALK_SPEED } from '../src/game/theaterWorld.js';

const bytes = readFileSync(new URL('../public/assets/theater/detective.glb', import.meta.url));
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
const room = { bounds: { min: [-20, 0, -20], max: [20, 4, 20] }, spawn: [0, 0, 0], colliders: [] };
const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);

function actor() {
  const root = new Group();
  const model = clone(gltf.scene);
  root.add(model);
  return {
    root, model,
    state: { position: [0, 0, 0], rotationY: 0 },
    animation: createAvatarAnimation(new AnimationMixer(model), gltf.animations),
    lock: createFootLock(model),
    plant: createFootPlant(model),
    grounding: createSoleGrounding(model),
  };
}

function frame(subject, direction, delta, speed = WALK_SPEED, enabled = true) {
  const { state, root, model, animation, lock, plant, grounding } = subject;
  resetFootPlant(plant);
  stepLocomotion(state, direction, delta, room, { speed, sprinting: speed === SPRINT_SPEED });
  updateAvatarAnimation(animation, delta, { speed: state.speed, distance: state.distance });
  root.position.fromArray(state.position);
  root.rotation.y = state.rotationY;
  root.updateWorldMatrix(true, false);
  updateFootLock(lock, animation, model, { delta, stationary: !state.walking, enabled: animation.walkWeight > .0001 });
  const before = root.position.clone();
  const beforeModel = model.position.clone();
  updateFootPlant(plant, animation, { delta, enabled, stationary: !state.walking });
  assert.deepEqual(root.position, before, 'leg IK does not change collision position');
  assert.deepEqual(model.position, beforeModel, 'leg IK does not move the whole model');
  model.position.y = animation.walkWeight > .0001 ? soleGroundOffset(grounding, model) : 0;
  model.updateWorldMatrix(true, true);
  model.traverse(node => { if (node.isSkinnedMesh) node.skeleton.update(); });
}

test('actual sprint turns retain a planted ankle through 90/180 degree turns at 30/60/144 Hz', () => {
  for (const hz of [30, 60, 144]) for (const direction of [[1, 0], [0, -1]]) {
    const subject = actor();
    for (let index = 0; index < hz; index++) frame(subject, [0, 1], 1 / hz, SPRINT_SPEED);
    let side = null;
    let anchor = null;
    let samples = 0;
    for (let index = 0; index < hz; index++) {
      frame(subject, direction, 1 / hz, SPRINT_SPEED);
      const leg = subject.plant.legs.find(entry => entry.active);
      if (leg) {
        const foot = leg.foot.getWorldPosition(new Vector3());
        if (side === leg.side) {
          assert.ok(horizontalDistance(foot, anchor) < .002, `${hz}Hz: support foot stays within 2mm during a turn`);
          samples++;
        } else anchor = foot;
      }
      side = leg?.side;
      if (index % 6 === 0) {
        const minimum = new Box3().setFromObject(subject.model, true).min.y;
        // The baked rolling boot has sub-0.1mm interpolation residue outside
        // the cached flat-sole vertices; IK must not add visible penetration.
        assert.ok(minimum >= -.0001, `${hz}Hz / ${direction} / frame ${index}: corrected skin reaches ${minimum}m`);
      }
    }
    assert.ok(samples >= 8, 'the turn exercises repeated real support poses');
  }
});

test('held animation samples do not accumulate IK and retain foot height and authored orientation', () => {
  const subject = actor();
  const { animation, root, plant, model } = subject;
  Object.assign(animation, { walkWeight: 1, startBlend: 1, stopBlend: 0, _wasWalking: true });
  const leg = plant.legs[0];
  let anchor;
  for (let index = 0; index < 120; index++) {
    resetFootPlant(plant);
    animation.actions.Walk.time = .2;
    updateAvatarAnimation(animation, 1 / 60, { speed: WALK_SPEED, distance: 0 });
    root.rotation.y = Math.min(index, 12) * .015;
    root.position.x = Math.min(index, 12) * .002;
    root.updateWorldMatrix(true, true);
    const authoredPosition = leg.foot.getWorldPosition(new Vector3());
    const authoredRotation = leg.foot.getWorldQuaternion(new Quaternion()).normalize();
    updateFootPlant(plant, animation, { delta: 1 / 60 });
    const foot = leg.foot.getWorldPosition(new Vector3());
    anchor ||= foot.clone();
    assert.ok(horizontalDistance(foot, anchor) < .00001);
    close(foot.y, authoredPosition.y);
    assert.ok(authoredRotation.angleTo(leg.foot.getWorldQuaternion(new Quaternion()).normalize()) < .00001);
  }
  assert.ok(leg.correction.length() > .04, 'exercise a visible correction across repeated unchanged mixer samples');
  const posed = leg.foot.quaternion.clone();
  resetFootPlant(plant);
  assert.ok(leg.foot.quaternion.angleTo(posed) > .001, 'reset removes the previous IK before a frozen or held mixer sample');
  const restored = leg.foot.quaternion.clone();
  resetFootPlant(plant);
  assert.deepEqual(leg.foot.quaternion.toArray(), restored.toArray(), 'reset is idempotent');
  assert.equal(plant.model, model);
});

test('unreachable anchors preserve segment lengths, ankle height, and a softly bent knee', () => {
  const subject = actor();
  const { animation, plant, root } = subject;
  Object.assign(animation, { walkWeight: 1, startBlend: 1, stopBlend: 0, _wasWalking: true });
  const leg = plant.legs[0];
  for (let index = 0; index < 30; index++) {
    resetFootPlant(plant);
    animation.actions.Walk.time = .2;
    updateAvatarAnimation(animation, 1 / 60, { speed: WALK_SPEED, distance: 0 });
    root.position.z = index * .05;
    root.updateWorldMatrix(true, true);
    const hip = leg.thigh.getWorldPosition(new Vector3());
    const knee = leg.shin.getWorldPosition(new Vector3());
    const ankle = leg.foot.getWorldPosition(new Vector3());
    const upper = hip.distanceTo(knee);
    const lower = knee.distanceTo(ankle);
    updateFootPlant(plant, animation, { delta: 1 / 60 });
    const nextKnee = leg.shin.getWorldPosition(new Vector3());
    const nextAnkle = leg.foot.getWorldPosition(new Vector3());
    close(hip.distanceTo(nextKnee), upper);
    close(nextKnee.distanceTo(nextAnkle), lower);
    close(nextAnkle.y, ankle.y);
    assert.ok(hip.distanceTo(nextAnkle) / (upper + lower) < .996);
    assert.ok(leg.correction.length() <= .3 + 1e-6, 'unreachable anchors cannot stretch into an unbounded offset');
  }
});

test('stopping releases leg corrections without actor travel, and disabled/restarted plants have no stale anchor', () => {
  const subject = actor();
  for (let index = 0; index < 60; index++) frame(subject, [0, 1], 1 / 60, SPRINT_SPEED);
  for (let index = 0; index < 10; index++) frame(subject, [1, 0], 1 / 60, SPRINT_SPEED);
  assert.ok(subject.plant.legs.some(leg => leg.correction.length() > .01), 'start from a real turning correction');
  const root = subject.root.position.clone();
  for (let index = 0; index < 60; index++) {
    frame(subject, [0, 0], 1 / 60);
    assert.deepEqual(subject.root.position, root);
    assert.ok(subject.plant.legs.every(leg => !leg.active), 'no support anchor survives a stop');
  }
  assert.equal(subject.plant.needsUpdate, false, 'settled legs stop requesting demand frames');
  for (const leg of subject.plant.legs) assert.equal(leg.correction.length(), 0);
  for (let index = 0; index < 20; index++) frame(subject, [1, 0], 1 / 60);
  frame(subject, [1, 0], 1 / 60, WALK_SPEED, false);
  assert.equal(subject.plant.needsUpdate, false);
  assert.ok(subject.plant.legs.every(leg => !leg.active && !leg.applied && !leg.correction.length()));
  frame(subject, [1, 0], 1 / 60);
  assert.ok(subject.plant.legs.every(leg => leg.correction.length() < .00001), 're-enabled contact captures its current pose');
});

test('the helper tolerates incomplete rigs without mutating cached source skeletons or geometry', () => {
  const sourceBones = [];
  const sourceGeometry = [];
  gltf.scene.traverse(node => {
    if (node.isBone) sourceBones.push([node, node.quaternion.clone()]);
    if (node.isSkinnedMesh) sourceGeometry.push([node.geometry.attributes.position.array, node.geometry.attributes.position.array.slice()]);
  });
  const subject = actor();
  for (let index = 0; index < 120; index++) frame(subject, index < 60 ? [0, 1] : [1, 0], 1 / 60, SPRINT_SPEED);
  for (const [bone, quaternion] of sourceBones) assert.deepEqual(bone.quaternion.toArray(), quaternion.toArray());
  for (const [array, original] of sourceGeometry) assert.deepEqual(array, original);
  const incomplete = createFootPlant(new Group());
  resetFootPlant(incomplete);
  updateFootPlant(incomplete, subject.animation, { delta: 1 / 60 });
  assert.equal(incomplete.needsUpdate, false);
});
