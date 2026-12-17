import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationMixer, Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createContactShadows, updateContactShadows } from '../src/game/theaterContactShadows.js';
import { fieldBearing, fieldFraming } from '../src/game/theaterVisuals.js';
import { createAvatarAnimation, updateAvatarAnimation } from '../src/game/theaterMotion.js';
import { createSprintRecoveryClip } from '../src/game/theaterSurveyWalk.js';

async function load(role) {
  const bytes = readFileSync(new URL(`../public/assets/theater/${role}.glb`, import.meta.url));
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
}
const detective = await load('detective');
const walk = detective.animations.find(clip => clip.name === 'Walk');

test('briefing frames the detective from the front without changing the saved orbit or player pose', () => {
  const position = Object.freeze([0, 0, 3]);
  const pose = Object.freeze({ position, actorYaw: Math.PI, yaw: 0, pitch: .55 });
  const frame = fieldFraming({ ...pose, overview: true, aspect: 1.6 });
  const wide = [...frame.target];
  assert.ok(Math.cos(frame.yaw - pose.actorYaw) > .5);
  assert.ok(frame.distance > 1 && frame.distance < 2);
  assert.ok(wide[0] < 0 && wide[2] < 3, 'leave space to the right for the file');
  const portrait = fieldFraming({ ...pose, overview: true, aspect: .46 }, frame);
  assert.equal(portrait.target[0], 0);
  assert.equal(portrait.target[2], 3);
  assert.ok(portrait.target[1] > wide[1]);
  const play = fieldFraming(pose, frame);
  assert.equal(play.yaw, pose.yaw);
  assert.deepEqual(play.target, [0, 1.16, 3]);
  assert.deepEqual(position, [0, 0, 3]);
});

test('the HUD tracks only a currently published, unverified local target and wraps the camera bearing', () => {
  const targets = [{ id: 'A', position: [0, 0, 2], radius: 1, completed: true }, { id: 'B', position: [3, 0, -4], radius: 1.25 }];
  const point = [0, 0, 0];
  assert.equal(fieldBearing(point, 0, targets, 'missing'), null);
  assert.equal(fieldBearing(point, 0, targets, 'A'), null);
  assert.equal(fieldBearing(point, NaN, targets, 'B'), null);
  assert.deepEqual(fieldBearing(point, 0, targets, 'B'), { number: '02', angle: 37, meters: '5.0', near: false });
  assert.equal(fieldBearing(point, Math.PI, targets, 'B').angle, -143);
  assert.equal(fieldBearing(point, -Math.PI, targets, 'B').angle, -143);
  assert.equal(fieldBearing([3, 0, -3], 0, targets, 'B').near, true);
});

test('the four actors have baked surface tint, a real weighted blink and no unused UV maps', async () => {
  for (const role of ['detective', 'security', 'scientist', 'witness']) {
    const gltf = role === 'detective' ? detective : await load(role);
    const actor = clone(gltf.scene);
    const lids = actor.getObjectByName('Eyelids');
    let count = 0;
    actor.traverse(node => {
      if (!node.isSkinnedMesh) return;
      const { uv, color, position, skinIndex, skinWeight } = node.geometry.attributes;
      assert.equal(uv, undefined);
      assert.equal(color.normalized, true);
      assert.ok(color.array instanceof Uint8Array);
      assert.equal(color.count, position.count);
      for (let i = 0; i < position.count; i++) {
        if (node.skeleton.bones[skinIndex.getX(i)] === lids && skinWeight.getX(i) > .99) count++;
      }
    });
    assert.ok(count > 70);
    const idle = gltf.animations.find(clip => clip.name === 'Idle');
    const mixer = new AnimationMixer(actor);
    mixer.clipAction(idle).play();
    let min = 1;
    for (let i = 0; i <= 120; i++) {
      mixer.setTime(i / 60);
      min = Math.min(min, lids.scale.y);
      assert.ok(lids.scale.y > .08 && lids.scale.y <= 1.00001);
    }
    assert.ok(min < .16);
    assert.ok(Math.abs(lids.scale.y - 1) < 1e-6);
  }
});

test('a sprint folds the airborne knee while preserving every supporting foot transform', () => {
  const sprint = createSprintRecoveryClip(detective.scene, walk);
  assert.ok(sprint);
  assert.equal(createSprintRecoveryClip(detective.scene, walk), sprint);
  const actors = [walk, sprint].map(clip => {
    const model = clone(detective.scene);
    const mixer = new AnimationMixer(model);
    mixer.clipAction(clip).play();
    return { model, mixer };
  });
  const lift = [0, 0];
  for (let i = 0; i < 240; i++) {
    const phase = i / 240;
    for (const actor of actors) actor.mixer.setTime(phase);
    for (const [index, side] of ['L', 'R'].entries()) {
      const cycle = (phase + index / 2) % 1;
      const bones = actors.map(({ model }) => model.getObjectByName('Foot' + side));
      const [walkPos, sprintPos] = bones.map(bone => bone.getWorldPosition(new Vector3()));
      if (cycle <= .56) {
        assert.ok(walkPos.distanceTo(sprintPos) < .00001);
        const [a, b] = bones.map(bone => bone.getWorldQuaternion(new Quaternion()).normalize());
        assert.ok(a.angleTo(b) < .0001);
      } else {
        lift[index] = Math.max(lift[index], sprintPos.y - walkPos.y);
      }
    }
  }
  assert.ok(lift.every(height => height > .095 && height < .13));
});

test('each contact shadow rolls toward the loaded end of its own sole and fades on lift', () => {
  const model = clone(detective.scene);
  const group = new Group();
  group.position.set(-1, 0, 4);
  group.rotation.y = 1.9;
  group.scale.setScalar(.98);
  group.add(model);
  const shadows = createContactShadows(model);
  const animation = createAvatarAnimation(new AnimationMixer(model), detective.animations);
  const pose = (phase, speed) => {
    animation.actions.Walk.time = phase;
    for (let i = 0; i < 90; i++) updateAvatarAnimation(animation, 1 / 60, { speed, distance: 0 });
    group.updateMatrixWorld(true);
    return updateContactShadows(shadows, group.matrixWorld);
  };
  const [heel, toe] = pose(0, 1.4);
  assert.ok(heel.z < (heel.localHeel.z + heel.localToe.z) / 2);
  assert.ok(toe.z > (toe.localHeel.z + toe.localToe.z) / 2);
  const [free, planted] = pose(.71, 2.4);
  assert.ok(free.opacity < planted.opacity / 3);
  assert.ok(free.spread > planted.spread);
  assert.ok(Math.abs(planted.x - .112) < .001);
  assert.ok(animation.sprintWeight > .999);
  const phase = animation.gaitPhase;
  updateAvatarAnimation(animation, .05, { frozen: true });
  assert.equal(animation.gaitPhase, phase);
  updateAvatarAnimation(animation, .05, { speed: 2.4, reducedMotion: true });
  assert.equal(animation.sprintWeight, 0);
  assert.equal(animation.sprintAction.getEffectiveWeight(), 0);
  assert.equal(createContactShadows(new Group()), null);
});
