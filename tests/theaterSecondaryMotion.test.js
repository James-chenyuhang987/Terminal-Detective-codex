import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AnimationMixer, Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createAvatarAnimation, updateAvatarAnimation } from '../src/game/theaterMotion.js';
import { createSecondaryMotion, resetSecondaryMotion, updateSecondaryMotion } from '../src/game/theaterSecondaryMotion.js';
import { SPRINT_SPEED, WALK_SPEED } from '../src/game/theaterWorld.js';

const bytes = readFileSync(new URL('../public/assets/theater/detective.glb', import.meta.url));
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
const movingBones = ['Chest', 'Neck', 'ClavicleL', 'ClavicleR', 'HandL', 'HandR', 'CoatTipL', 'CoatTipR', 'Scarf'];
const angle = (a, b) => a.clone().normalize().angleTo(b.clone().normalize());
const worldRotation = bone => bone.getWorldQuaternion(new Quaternion()).normalize();
const worldPosition = bone => bone.getWorldPosition(new Vector3());
const updateSkin = model => {
  model.updateWorldMatrix(true, true);
  model.traverse(node => { if (node.isSkinnedMesh) node.skeleton.update(); });
};
const bonePose = model => {
  const result = new Map();
  model.traverse(node => {
    if (node.isBone) result.set(node.name, { quaternion: node.quaternion.clone(), position: node.position.clone(), scale: node.scale.clone() });
  });
  return result;
};

function actor(enhanced = true) {
  const model = clone(gltf.scene);
  const root = new Group();
  root.add(model);
  const animation = createAvatarAnimation(new AnimationMixer(model), gltf.animations);
  const secondary = enhanced ? createSecondaryMotion(model) : null;
  return {
    model, root, animation, secondary,
    frame(delta, options = {}) {
      const { speed = 0, turnRate = 0, talking = false, frozen = false, reducedMotion = false, heldPhase } = options;
      if (!frozen && secondary) resetSecondaryMotion(secondary);
      if (heldPhase !== undefined) {
        Object.assign(animation, { walkWeight: 1, startBlend: 1, stopBlend: 0, _wasWalking: true });
        animation.actions.Walk.time = heldPhase;
      }
      updateAvatarAnimation(animation, delta, {
        speed: heldPhase === undefined ? speed : 1.4,
        distance: heldPhase === undefined ? speed * delta : 0,
        talking, frozen, reducedMotion,
      });
      updateSkin(model);
      const authored = bonePose(model);
      const headRotation = worldRotation(model.getObjectByName('Head'));
      const feet = ['FootL', 'FootR'].map(name => worldPosition(model.getObjectByName(name)));
      if (secondary) updateSecondaryMotion(secondary, delta, {
        speed, turnRate, talking, talkWeight: animation.talkWeight, frozen, reducedMotion,
        gaitPhase: animation.gaitPhase,
      });
      updateSkin(model);
      return { authored, headRotation, feet };
    },
  };
}

function assertMatchesAuthored(subject, authored, names = movingBones, tolerance = 1e-6) {
  for (const name of names) {
    const bone = subject.model.getObjectByName(name);
    assert.ok(angle(bone.quaternion, authored.get(name).quaternion) < tolerance, `${name} returns to its authored rotation`);
    assert.deepEqual(bone.position.toArray(), authored.get(name).position.toArray());
    assert.deepEqual(bone.scale.toArray(), authored.get(name).scale.toArray());
  }
}

test('acceleration, braking and turns animate weighted secondary joints without moving the root or planted legs', () => {
  const subject = actor();
  const maxima = new Map(movingBones.map(name => [name, 0]));
  for (let frame = 0; frame < 240; frame++) {
    const t = frame / 60;
    const speed = t < .4 ? t * 6 : t < 1.2 ? 2.4 : t < 2 ? 0 : 1.4;
    const turnRate = t > .5 && t < 1 ? 5 : t > 2.2 && t < 2.7 ? -5 : 0;
    const { authored, headRotation, feet } = subject.frame(1 / 60, { speed, turnRate });
    for (const name of movingBones) {
      const bone = subject.model.getObjectByName(name);
      const offset = angle(bone.quaternion, authored.get(name).quaternion);
      maxima.set(name, Math.max(maxima.get(name), offset));
      assert.ok(offset < .25, `${name} adds a restrained secondary response`);
    }
    assertMatchesAuthored(subject, authored, ['Root', 'Hips', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR']);
    ['FootL', 'FootR'].forEach((name, index) => assert.ok(worldPosition(subject.model.getObjectByName(name)).distanceTo(feet[index]) < 1e-9));
    assert.ok(angle(worldRotation(subject.model.getObjectByName('Head')), headRotation) < 1e-6, 'secondary shoulder and neck motion preserves the authored gaze');
    assert.deepEqual(subject.root.position.toArray(), [0, 0, 0]);
    assert.deepEqual(subject.model.position.toArray(), [0, 0, 0]);
  }
  for (const [name, maximum] of maxima) assert.ok(maximum > .0005, `${name} visibly responds rather than remaining an unused helper`);
});

test('secondary offsets do not accumulate when the mixer holds a pose and fully settle without a perpetual render loop', () => {
  const subject = actor();
  let settled;
  for (let frame = 0; frame < 1200; frame++) {
    const { authored } = subject.frame(1 / 60, { speed: 2.4, turnRate: 4, heldPhase: .2 });
    if (frame === 599) settled = bonePose(subject.model);
    if (frame > 599) for (const name of movingBones) {
      const bone = subject.model.getObjectByName(name);
      assert.ok(angle(bone.quaternion, settled.get(name).quaternion) < .001, `${name} cannot accumulate another offset on each held sample`);
    }
    resetSecondaryMotion(subject.secondary);
    assertMatchesAuthored(subject, authored, [...authored.keys()]);
    resetSecondaryMotion(subject.secondary);
    assertMatchesAuthored(subject, authored, [...authored.keys()]);
  }
  let authored;
  for (let frame = 0; frame < 900; frame++) ({ authored } = subject.frame(1 / 60));
  assertMatchesAuthored(subject, authored, [...authored.keys()]);
  assert.equal(subject.secondary.needsUpdate, false, 'resting secondary joints stop requesting frames');
});

test('secondary response follows elapsed time consistently across 30, 60 and 144 Hz and irregular frames', () => {
  const samples = [];
  for (const hz of [30, 60, 144]) for (const uneven of [false, true]) {
    const subject = actor();
    const poses = [];
    let time = 0, frame = 0;
    for (const checkpoint of [.25, .5, .75, 1, 1.25, 1.75, 2.5]) {
      while (time < checkpoint - 1e-10) {
        const delta = Math.min((uneven ? (frame++ % 2 ? 1.25 : .75) : 1) / hz, checkpoint - time);
        time += delta;
        // Use the same continuous acceleration and turn signal at every
        // display rate; compare overlays on an identical held authored pose.
        const speed = time < .5 ? 4.8 * time : time < 1 ? 2.4 : Math.max(0, 2.4 - 4.8 * (time - 1));
        const turnRate = time < .5 || time > 1.5 ? 0 : 4 * Math.sin((time - .5) * Math.PI * 2);
        subject.frame(delta, { speed, turnRate, heldPhase: .2 });
      }
      poses.push(movingBones.map(name => subject.model.getObjectByName(name).quaternion.clone()));
    }
    samples.push({ label: `${hz}Hz${uneven ? ' irregular' : ''}`, poses });
  }
  const reference = samples.find(sample => sample.label === '144Hz');
  for (const sample of samples) sample.poses.forEach((pose, index) => pose.forEach((rotation, bone) => {
    assert.ok(angle(rotation, reference.poses[index][bone]) < .012,
      `${sample.label}/${movingBones[bone]} at checkpoint ${index}: response cannot depend visibly on display rate`);
  }));
});

test('background frames preserve the complete pose and resume without a stale braking impulse', () => {
  const subject = actor();
  for (let frame = 0; frame < 18; frame++) subject.frame(1 / 60, { speed: 2.4, turnRate: 5 });
  const frozenPose = bonePose(subject.model);
  const time = subject.animation.mixer.time;
  for (let frame = 0; frame < 1200; frame++) {
    subject.frame(.05, { speed: 0, turnRate: 0, frozen: true });
    for (const [name, pose] of frozenPose) {
      const bone = subject.model.getObjectByName(name);
      assert.deepEqual(bone.quaternion.toArray(), pose.quaternion.toArray(), `${name}: background frames retain the displayed pose`);
    }
  }
  assert.equal(subject.animation.mixer.time, time, 'background time does not advance the authored animation');
  subject.frame(1 / 144, { speed: 0, turnRate: 0 });
  for (const name of movingBones) assert.ok(angle(subject.model.getObjectByName(name).quaternion, frozenPose.get(name).quaternion) < .035,
    `${name}: resuming after a long background interval does not snap`);
  let authored;
  for (let frame = 0; frame < 180; frame++) ({ authored } = subject.frame(1 / 60));
  assertMatchesAuthored(subject, authored);
  assert.equal(subject.secondary.needsUpdate, false);
});

test('reduced motion immediately clears the additive pose and does not resurrect old acceleration on re-enable', () => {
  const subject = actor();
  for (let frame = 0; frame < 30; frame++) subject.frame(1 / 60, { speed: 2.4, turnRate: 5 });
  assert.ok(subject.secondary.needsUpdate);
  let authored;
  ({ authored } = subject.frame(1 / 60, { speed: 0, reducedMotion: true }));
  assertMatchesAuthored(subject, authored, [...authored.keys()]);
  assert.equal(subject.secondary.needsUpdate, false);
  for (let frame = 0; frame < 30; frame++) {
    ({ authored } = subject.frame(1 / 60, { speed: 0 }));
    assertMatchesAuthored(subject, authored, [...authored.keys()]);
    assert.equal(subject.secondary.needsUpdate, false);
  }
});

test('thinking gestures keep their actual glove and chin surfaces during the entire Talk fade', () => {
  const subject = actor(), reference = actor(false);
  const landmarks = [];
  updateSkin(reference.model);
  reference.model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let index = 0; index < position.count; index++) {
      const influences = [0, 1, 2, 3].filter(component => skinWeight.getComponent(index, component) > .001)
        .map(component => mesh.skeleton.bones[skinIndex.getComponent(index, component)].name);
      const hand = influences.every(name => name === 'HandR' || name === 'FingersR');
      const chin = mesh.material.name === 'skin-warm' && influences.includes('Jaw');
      if (hand || chin) landmarks.push({ reference: mesh, subject: subject.model.getObjectByName(mesh.name), index });
    }
  });
  assert.ok(landmarks.length > 100, 'sample real glove and lower jaw vertices');
  for (const hz of [30, 60, 144]) {
    for (let frame = 0; frame < hz; frame++) {
      const options = { speed: 2.4, turnRate: 5 };
      subject.frame(1 / hz, options); reference.frame(1 / hz, options);
    }
    for (let frame = 0; frame < hz * 3; frame++) {
      const options = { speed: 0, turnRate: 0, talking: frame < hz * 2 };
      const { authored } = subject.frame(1 / hz, options);
      reference.frame(1 / hz, options);
      if (options.talking || subject.animation.talkWeight > .001) {
        assertMatchesAuthored(subject, authored, [...authored.keys()]);
        for (const point of landmarks) {
          const actual = point.subject.getVertexPosition(point.index, new Vector3()).applyMatrix4(point.subject.matrixWorld);
          const expected = point.reference.getVertexPosition(point.index, new Vector3()).applyMatrix4(point.reference.matrixWorld);
          assert.ok(actual.distanceTo(expected) < 1e-7, 'inertial motion cannot disturb the validated glove-to-chin contact or clearance');
        }
      }
    }
  }
});

test('secondary motion owns its pose state and never mutates source clips, geometry or another actor', () => {
  const sourcePose = bonePose(gltf.scene);
  const geometry = new Map();
  gltf.scene.traverse(node => {
    if (node.isSkinnedMesh) geometry.set(node.geometry, node.geometry.attributes.position.array.slice());
  });
  const clips = gltf.animations.flatMap(clip => clip.tracks.map(track => [track, track.values.slice()]));
  const subject = actor(), other = actor();
  const otherPose = bonePose(other.model);
  for (let frame = 0; frame < 120; frame++) subject.frame(1 / 60, { speed: frame < 60 ? 2.4 : 0, turnRate: 4 });
  for (const [name, pose] of sourcePose) assert.deepEqual(gltf.scene.getObjectByName(name).quaternion.toArray(), pose.quaternion.toArray());
  for (const [name, pose] of otherPose) assert.deepEqual(other.model.getObjectByName(name).quaternion.toArray(), pose.quaternion.toArray());
  for (const [mesh, positions] of geometry) assert.deepEqual(mesh.attributes.position.array, positions);
  for (const [track, values] of clips) assert.deepEqual(track.values, values);
  const incomplete = createSecondaryMotion(new Group());
  resetSecondaryMotion(incomplete);
  updateSecondaryMotion(incomplete, 1 / 60, { speed: 2.4, turnRate: 4 });
  assert.equal(incomplete.needsUpdate, false, 'missing optional bones cannot keep an empty actor rendering');
});

function hemSurfaces(model) {
  const samples = [[], []];
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let index = 0; index < position.count; index++) {
      if (position.getY(index) >= .82) continue;
      for (let component = 0; component < 4; component++) {
        const name = mesh.skeleton.bones[skinIndex.getComponent(index, component)].name;
        const side = ['CoatTipL', 'CoatTipR'].indexOf(name);
        if (side >= 0 && skinWeight.getComponent(index, component) > .1) samples[side].push({ mesh, index });
      }
    }
  });
  assert.ok(samples.every(side => side.length > 8), 'both hem panels have real weighted surface samples');
  return samples;
}

function surfaceCenter(samples) {
  const center = new Vector3();
  for (const { mesh, index } of samples) center.add(mesh.getVertexPosition(index, new Vector3()).applyMatrix4(mesh.matrixWorld));
  return center.divideScalar(samples.length);
}

test('walking and sprinting separate the actual coat hems in opposite directions with more room at higher speed', () => {
  const separations = [];
  for (const speed of [WALK_SPEED, SPRINT_SPEED]) {
    const subject = actor(), reference = actor(false);
    const surfaces = hemSurfaces(subject.model), authoredSurfaces = hemSurfaces(reference.model);
    const minimum = [Infinity, Infinity], maximum = [-Infinity, -Infinity];
    let separation = 0;
    for (let frame = 0; frame < 240; frame++) {
      subject.frame(1 / 60, { speed });
      reference.frame(1 / 60, { speed });
      if (frame < 120) continue;
      const displacement = surfaces.map((surface, side) => surfaceCenter(surface).z - surfaceCenter(authoredSurfaces[side]).z);
      displacement.forEach((value, side) => {
        minimum[side] = Math.min(minimum[side], value);
        maximum[side] = Math.max(maximum[side], value);
        assert.ok(Math.abs(value) < .025, 'the added hem motion stays within a restrained 2.5 cm per panel');
      });
      if (Math.abs(displacement[0]) > .001) assert.ok(displacement[0] * displacement[1] < 0,
        'one panel follows the forward leg while the other trails backward');
      separation = Math.max(separation, Math.abs(displacement[0] - displacement[1]));
    }
    minimum.forEach(value => assert.ok(value < -.004, 'each panel visibly trails backward during its own half-stride'));
    maximum.forEach(value => assert.ok(value > .004, 'each panel visibly follows forward during the opposite half-stride'));
    assert.ok(separation > .01, 'the weighted skin gains visible separation during straight, steady travel');
    separations.push(separation);
  }
  assert.ok(separations[1] > separations[0] * 1.4, 'a sprint opens the hem more than a walk instead of only replaying the same cloth amplitude faster');
});

test('stride-driven hems stay continuous across loop seams and stop smoothly at different display rates', () => {
  const names = ['CoatTipL', 'CoatTipR'];
  const observations = [];
  for (const hz of [30, 60, 144]) {
    const subject = actor();
    const rotations = [];
    let time = 0, lastPhase = 0, previous, seamCount = 0;
    for (const checkpoint of [.5, 1, 1.5, 2, 2.1, 2.4, 3.5]) {
      while (time < checkpoint - 1e-10) {
        const delta = Math.min(1 / hz, checkpoint - time);
        const speed = time < 2 - 1e-10 ? SPRINT_SPEED : 0;
        const sample = subject.frame(delta, { speed });
        const offsets = names.map(name => sample.authored.get(name).quaternion.clone().invert()
          .multiply(subject.model.getObjectByName(name).quaternion).normalize());
        if (previous) offsets.forEach((rotation, side) => assert.ok(angle(rotation, previous[side]) < .8 * delta,
          'neither a phase wrap nor releasing movement snaps a hem panel'));
        if (subject.animation.gaitPhase < lastPhase) seamCount++;
        lastPhase = subject.animation.gaitPhase;
        previous = offsets;
        time += delta;
      }
      rotations.push(previous);
    }
    assert.ok(seamCount >= 3, 'exercise several complete running strides');
    assert.equal(subject.secondary.needsUpdate, false, 'cloth finishes settling after movement stops');
    observations.push({ hz, rotations });
  }
  const reference = observations.at(-1);
  for (const observation of observations) observation.rotations.forEach((sample, frame) => sample.forEach((rotation, side) => {
    assert.ok(angle(rotation, reference.rotations[frame][side]) < .006,
      `${observation.hz} Hz: cloth has the same visible phase and stop response as 144 Hz`);
  }));
});
