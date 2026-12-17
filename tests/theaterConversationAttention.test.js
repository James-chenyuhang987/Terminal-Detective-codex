import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AnimationMixer, Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  createConversationAttention, resetConversationAttention, updateConversationAttention,
} from '../src/game/theaterConversationAttention.js';

const roles = ['witness', 'security', 'scientist'];
const gltfs = new Map(await Promise.all(roles.map(async role => {
  const bytes = readFileSync(new URL(`../public/assets/theater/${role}.glb`, import.meta.url));
  return [role, await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')];
})));
const difference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const rotationDifference = (a, b) => a.clone().normalize().angleTo(b.clone().normalize());
const yaw = bone => {
  const forward = new Vector3(0, 0, 1).applyQuaternion(bone.getWorldQuaternion(new Quaternion()));
  return Math.atan2(forward.x, forward.z);
};
const pose = model => {
  const result = new Map();
  model.traverse(node => {
    if (node.isBone) result.set(node.name, { rotation: node.quaternion.clone(), position: node.position.clone(), scale: node.scale.clone() });
  });
  return result;
};

function actor(role) {
  const gltf = gltfs.get(role), model = clone(gltf.scene), root = new Group();
  root.add(model);
  const mixer = new AnimationMixer(model);
  mixer.clipAction(gltf.animations.find(clip => clip.name === 'Talk')).play();
  const attention = createConversationAttention(model);
  const head = model.getObjectByName('Head'), neck = model.getObjectByName('Neck');
  let nodded = false;
  return {
    model, root, mixer, attention, head, neck,
    frame(options = {}, delta = 1 / 60) {
      resetConversationAttention(attention);
      if (nodded) { head.rotation.x -= .024; head.rotation.y += .012; }
      mixer.setTime(.37);
      // Represent the existing NPC nod and listening sway on top of Talk.
      head.rotation.x += .024;
      head.rotation.y -= .012;
      nodded = true;
      const authored = pose(model), authoredYaw = yaw(head);
      updateConversationAttention(attention, delta, { engaged: true, residualYaw: .9, ...options });
      return { authored, authoredYaw };
    },
  };
}

function assertPose(subject, expected, except = []) {
  for (const [name, saved] of expected) {
    const bone = subject.model.getObjectByName(name);
    if (!except.includes(name)) assert.ok(rotationDifference(bone.quaternion, saved.rotation) < 1e-7, `${name} retains its authored rotation`);
    assert.deepEqual(bone.position.toArray(), saved.position.toArray(), `${name} position is unchanged`);
    assert.deepEqual(bone.scale.toArray(), saved.scale.toArray(), `${name} scale is unchanged`);
  }
}

test('real NPC rigs share bounded attention between neck and head while preserving authored nods and planted legs', () => {
  for (const role of roles) for (const direction of [-1, 1]) {
    const subject = actor(role);
    let sample;
    for (let index = 0; index < 180; index++) {
      sample = subject.frame({ residualYaw: direction * 1.2 });
      const look = difference(yaw(subject.head), sample.authoredYaw);
      assert.ok(direction * look > 0, `${role}: gaze starts toward the conversation target`);
      assert.ok(Math.abs(look) < .55, `${role}: total attention stays near a natural thirty-degree limit`);
      assert.ok(rotationDifference(subject.head.quaternion, sample.authored.get('Head').rotation) < .40, `${role}: head rotation remains bounded`);
      assert.ok(rotationDifference(subject.neck.quaternion, sample.authored.get('Neck').rotation) < .16, `${role}: neck rotation remains bounded`);
      assertPose(subject, sample.authored, ['Head', 'Neck']);
    }
    assert.ok(rotationDifference(subject.head.quaternion, sample.authored.get('Head').rotation) > .25, `${role}: the head contributes visibly`);
    assert.ok(rotationDifference(subject.neck.quaternion, sample.authored.get('Neck').rotation) > .08, `${role}: the neck shares the turn`);
    resetConversationAttention(subject.attention);
    assertPose(subject, sample.authored);
    resetConversationAttention(subject.attention);
    assertPose(subject, sample.authored);
    assert.deepEqual(subject.root.position.toArray(), [0, 0, 0]);
    assert.deepEqual(subject.model.position.toArray(), [0, 0, 0]);
  }
});

test('attention chooses the short direction around full turns and relaxes for rear or ended conversations', () => {
  for (const residualYaw of [.4 + 2 * Math.PI, -.4 - 2 * Math.PI]) {
    const subject = actor('witness');
    let sample;
    for (let index = 0; index < 90; index++) sample = subject.frame({ residualYaw });
    assert.ok(Math.sign(difference(yaw(subject.head), sample.authoredYaw)) === Math.sign(residualYaw), 'equivalent wrapped targets retain their short-turn direction');
    const engagedPose = pose(subject.model);
    subject.frame({ engaged: false });
    assert.ok(rotationDifference(subject.head.quaternion, engagedPose.get('Head').rotation) < .04, 'disengaging relaxes the head without a one-frame snap');
    for (let index = 0; index < 180; index++) sample = subject.frame({ engaged: false });
    assertPose(subject, sample.authored);
    assert.equal(subject.attention.needsUpdate, false, 'ended attention does not keep an idle canvas rendering');
    for (let index = 0; index < 180; index++) sample = subject.frame({ residualYaw: Math.PI });
    assertPose(subject, sample.authored);
    assert.equal(subject.attention.needsUpdate, false, 'a target directly behind is handled by the torso without a backwards head twist');
  }
});

test('frozen attention preserves the displayed pose and reduced motion clears it without stale motion on return', () => {
  const subject = actor('security');
  for (let index = 0; index < 12; index++) subject.frame();
  const displayed = pose(subject.model);
  for (let index = 0; index < 180; index++) {
    updateConversationAttention(subject.attention, .05, { residualYaw: -1, engaged: false, frozen: true });
    assertPose(subject, displayed);
  }
  subject.frame({}, 1 / 144);
  assert.ok(rotationDifference(subject.head.quaternion, displayed.get('Head').rotation) < .025, 'resuming keeps the existing gaze continuous');
  let sample = subject.frame({ reducedMotion: true });
  assertPose(subject, sample.authored);
  assert.equal(subject.attention.needsUpdate, false);
  for (let index = 0; index < 30; index++) {
    sample = subject.frame({ engaged: false });
    assertPose(subject, sample.authored);
    assert.equal(subject.attention.needsUpdate, false, 're-enabling motion cannot resurrect the previous turn');
  }
});

test('attention on one skeleton clone never changes another actor, source bones or shared animation tracks', () => {
  const gltf = gltfs.get('scientist');
  const sourcePose = pose(gltf.scene), untouched = actor('scientist'), untouchedPose = pose(untouched.model);
  const tracks = gltf.animations.flatMap(clip => clip.tracks.map(track => ({ track, times: track.times.slice(), values: track.values.slice() })));
  const subject = actor('scientist');
  for (let index = 0; index < 120; index++) subject.frame({ residualYaw: Math.sin(index / 20) });
  assertPose({ model: gltf.scene }, sourcePose);
  assertPose(untouched, untouchedPose);
  for (const { track, times, values } of tracks) {
    assert.deepEqual(track.times, times);
    assert.deepEqual(track.values, values);
  }
});
