import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AnimationMixer, Bone, Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createAvatarAnimation, updateAvatarAnimation } from '../src/game/theaterMotion.js';
import { createSecondaryMotion, resetSecondaryMotion, updateSecondaryMotion } from '../src/game/theaterSecondaryMotion.js';

const bytes = readFileSync(new URL('../public/assets/theater/detective.glb', import.meta.url));
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
const rotation = bone => bone.getWorldQuaternion(new Quaternion()).normalize();
const position = bone => bone.getWorldPosition(new Vector3());
const difference = (a, b) => a.clone().normalize().angleTo(b.clone().normalize());
const pose = model => {
  const result = new Map();
  model.traverse(node => { if (node.isBone) result.set(node.name, node.quaternion.clone()); });
  return result;
};

function actor(surveyEnabled = true) {
  const model = clone(gltf.scene), root = new Group();
  root.add(model);
  const animation = createAvatarAnimation(new AnimationMixer(model), gltf.animations);
  const secondary = createSecondaryMotion(model);
  return {
    model, root, animation, secondary,
    frame(delta, options = {}) {
      const { speed = .82, surveyWalk = true, surveyFocus = null, sprinting = false,
        talking = false, frozen = false, reducedMotion = false, phase } = options;
      if (!frozen) resetSecondaryMotion(secondary);
      updateAvatarAnimation(animation, delta, { speed, distance: speed * delta, surveyWalk, talking, frozen, reducedMotion });
      model.updateWorldMatrix(true, true);
      const authored = pose(model);
      const feet = ['FootL', 'FootR'].map(name => position(model.getObjectByName(name)));
      updateSecondaryMotion(secondary, delta, {
        speed, surveyWalk: surveyEnabled && surveyWalk, surveyFocus, sprinting, talking,
        talkWeight: animation.talkWeight, frozen, reducedMotion, gaitPhase: phase ?? animation.gaitPhase,
      });
      model.updateWorldMatrix(true, true);
      return { authored, feet };
    },
  };
}

function lookOffset(subject, reference) {
  const relative = rotation(reference.model.getObjectByName('Head')).invert()
    .multiply(rotation(subject.model.getObjectByName('Head')));
  const forward = new Vector3(0, 0, 1).applyQuaternion(relative);
  return { yaw: Math.atan2(forward.x, forward.z), pitch: Math.atan2(-forward.y, Math.hypot(forward.x, forward.z)) };
}

test('survey narrows actual arm travel and adds occasional independent observations without moving the planted legs', () => {
  const subject = actor(), reference = actor(false);
  const excursion = [[], []], looks = [];
  for (let frame = 0; frame < 16 * 60; frame++) {
    const { authored, feet } = subject.frame(1 / 60);
    reference.frame(1 / 60);
    const look = lookOffset(subject, reference);
    looks.push({ time: (frame + 1) / 60, ...look });
    assert.ok(Math.abs(look.yaw) < .40 && Math.abs(look.pitch) < .20, 'observation remains anatomically restrained');
    for (const name of ['Root', 'Hips', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR']) {
      assert.ok(difference(subject.model.getObjectByName(name).quaternion, authored.get(name)) < 1e-6, `${name} retains the authored lower-body pose`);
    }
    ['FootL', 'FootR'].forEach((name, index) => assert.ok(position(subject.model.getObjectByName(name)).distanceTo(feet[index]) < 1e-9));
    if (frame > 60) [subject, reference].forEach((instance, index) => {
      excursion[index].push(position(instance.model.getObjectByName('HandL')).z - position(instance.model.getObjectByName('HandR')).z);
    });
  }
  const ranges = excursion.map(values => Math.max(...values) - Math.min(...values));
  assert.ok(ranges[0] < ranges[1] * .72 && ranges[0] > ranges[1] * .25, 'the real wrists retain a small alternating swing rather than becoming rigid');
  assert.ok(Math.min(...looks.filter(sample => sample.time < 4).map(sample => sample.yaw)) < -.17, 'first observation looks briefly left');
  assert.ok(Math.max(...looks.filter(sample => sample.time > 5 && sample.time < 9).map(sample => sample.yaw)) > .19, 'a later observation looks right');
  assert.ok(Math.max(...looks.filter(sample => sample.time > 10).map(sample => sample.pitch)) > .085, 'a later pass inspects the floor');
  for (const sample of looks.filter(sample => sample.time < .7 || sample.time > 3.8 && sample.time < 5 || sample.time > 13.4 && sample.time < 15.5)) {
    assert.ok(Math.hypot(sample.yaw, sample.pitch) < .018, 'long forward-looking gaps separate observations');
  }
  assert.deepEqual(subject.root.position.toArray(), [0, 0, 0]);
});

test('survey follows a visible focus with bounded head and neck motion and smooth target changes', () => {
  const subject = actor(), reference = actor(false);
  let maximum = 0, previous = null;
  for (let frame = 0; frame < 240; frame++) {
    const options = { surveyFocus: { yaw: frame < 105 ? .8 : -.8, pitch: .3 } };
    subject.frame(1 / 60, options); reference.frame(1 / 60, options);
    const look = lookOffset(subject, reference);
    maximum = Math.max(maximum, look.yaw);
    assert.ok(Math.abs(look.yaw) < .42 && look.pitch < .21);
    if (previous) assert.ok(Math.hypot(look.yaw - previous.yaw, look.pitch - previous.pitch) < .055, 'a new focus cannot snap the gaze across the face');
    previous = look;
  }
  assert.ok(maximum > .24, 'the first glance follows the positive-X target instead of the fallback left scan');
  assert.ok(Math.abs(previous.yaw) < .015, 'the target is released between observations');
});

test('survey observation timing is independent of gait phase and consistent across display rates', () => {
  const snapshots = [];
  for (const hz of [30, 60, 144]) {
    const subject = actor(), reference = actor(false), samples = [];
    let time = 0;
    for (const checkpoint of [1.3, 1.9, 3.8, 6.2, 8.5, 11.2]) {
      while (time < checkpoint - 1e-9) {
        const delta = Math.min(1 / hz, checkpoint - time);
        // Distinct arm/hem phases must not retime the observation gesture.
        const options = { phase: hz === 30 ? .1 : hz === 60 ? .6 : (time * 3.7) % 1 };
        subject.frame(delta, options); reference.frame(delta, options);
        time += delta;
      }
      samples.push(lookOffset(subject, reference));
    }
    snapshots.push(samples);
  }
  for (const samples of snapshots) samples.forEach((sample, index) => {
    const expected = snapshots.at(-1)[index];
    assert.ok(Math.hypot(sample.yaw - expected.yaw, sample.pitch - expected.pitch) < .008, 'glances follow elapsed moving time at every frame rate');
  });
});

test('survey freezes exactly, settles after a stop, and never modifies ordinary or sprinting motion', () => {
  const subject = actor();
  for (let frame = 0; frame < 100; frame++) subject.frame(1 / 60);
  const before = pose(subject.model), clock = subject.secondary.survey.clock;
  for (let frame = 0; frame < 100; frame++) subject.frame(.05, { speed: 0, frozen: true, surveyFocus: { yaw: .5, pitch: .1 } });
  for (const [name, quaternion] of before) assert.deepEqual(subject.model.getObjectByName(name).quaternion.toArray(), quaternion.toArray());
  assert.equal(subject.secondary.survey.clock, clock);
  subject.frame(1 / 144, { speed: 0 });
  assert.ok(difference(subject.model.getObjectByName('Head').quaternion, before.get('Head')) < .025, 'resume begins from the displayed gaze');
  for (let frame = 0; frame < 180; frame++) subject.frame(1 / 60, { speed: 0 });
  assert.equal(subject.secondary.needsUpdate, false, 'stopping or pausing leaves no observation render loop');
  for (const options of [{ speed: 1.4, surveyWalk: false }, { speed: 2.4, surveyWalk: true, sprinting: true }]) {
    const normal = actor(), reference = actor(false);
    for (let frame = 0; frame < 240; frame++) {
      normal.frame(1 / 60, options); reference.frame(1 / 60, options);
      for (const [name, quaternion] of pose(reference.model)) assert.ok(difference(normal.model.getObjectByName(name).quaternion, quaternion) < 1e-6, `${name}: ordinary gait and sprint remain identical`);
    }
  }
});

test('reduced motion and the complete Talk blend clear survey without disturbing the chin gesture', () => {
  for (const mode of ['reduced', 'talk']) {
    const subject = actor();
    for (let frame = 0; frame < 100; frame++) subject.frame(1 / 60);
    for (let frame = 0; frame < 120; frame++) {
      const options = { speed: 0, reducedMotion: mode === 'reduced', talking: mode === 'talk' && frame < 60 };
      const { authored } = subject.frame(1 / 60, options);
      if (options.reducedMotion || options.talking || subject.animation.talkWeight > .001) {
        for (const [name, quaternion] of authored) assert.ok(difference(subject.model.getObjectByName(name).quaternion, quaternion) < 1e-6, `${name}: survey releases every joint to the authored pose`);
        assert.equal(subject.secondary.survey.clock, 0);
      }
    }
  }
  const detached = new Bone(); detached.name = 'Head';
  const empty = createSecondaryMotion({ getObjectByName: name => name === 'Head' ? detached : null });
  resetSecondaryMotion(empty);
  updateSecondaryMotion(empty, 1 / 60, { speed: .82, surveyWalk: true });
  assert.equal(empty.needsUpdate, false, 'a detached bone substitute is not mistaken for an animated character');
});

test('survey restoration owns only its clone and returns every joint to the exact mixer pose', () => {
  const source = pose(gltf.scene), subject = actor(), other = actor();
  const untouched = pose(other.model);
  for (let frame = 0; frame < 140; frame++) {
    const { authored } = subject.frame(1 / 60, { surveyFocus: { yaw: .45, pitch: .15 } });
    if (frame < 90) continue;
    resetSecondaryMotion(subject.secondary);
    for (const [name, quaternion] of authored) {
      assert.deepEqual(subject.model.getObjectByName(name).quaternion.toArray(), quaternion.toArray(), `${name}: additive reset restores the exact authored quaternion`);
    }
  }
  for (const [name, quaternion] of source) assert.deepEqual(gltf.scene.getObjectByName(name).quaternion.toArray(), quaternion.toArray());
  for (const [name, quaternion] of untouched) assert.deepEqual(other.model.getObjectByName(name).quaternion.toArray(), quaternion.toArray());
});
