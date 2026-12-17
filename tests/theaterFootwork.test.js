import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationMixer, Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  createAvatarAnimation, createFootLock, createSoleGrounding, soleGroundOffset,
  stepLocomotion, updateAvatarAnimation, updateFootLock,
} from '../src/game/theaterMotion.js';
import { createFootPlant, resetFootPlant, updateFootPlant } from '../src/game/theaterFootPlant.js';
import { createSecondaryMotion, resetSecondaryMotion, updateSecondaryMotion } from '../src/game/theaterSecondaryMotion.js';
import { createContactShadows, updateContactShadows } from '../src/game/theaterContactShadows.js';
import { createFootstepTracker, footstepContacts } from '../src/game/theaterAudio.js';
import { WALK_SPEED, SPRINT_SPEED, SURVEY_WALK_SPEED } from '../src/game/theaterWorld.js';

const bytes = readFileSync(new URL('../public/assets/theater/detective.glb', import.meta.url));
const detective = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
const hall = { bounds: { min: [-20, 0, -20], max: [20, 4, 20] }, colliders: [] };
const forward = [0, 1], stop = [0, 0];

function field(hz, room = hall) {
  const root = new Group(), model = clone(detective.scene);
  root.add(model);
  const actor = { position: [0, 0, 0], rotationY: 0 };
  const animation = createAvatarAnimation(new AnimationMixer(model), detective.animations, {}, actor);
  assert.ok(animation.footwork, 'the field rig opts in to world-space steps');
  const secondary = createSecondaryMotion(model), lock = createFootLock(model), plant = createFootPlant(model);
  const soles = createContactShadows(model), grounding = createSoleGrounding(model);
  const delta = 1 / hz;
  const point = name => model.getObjectByName(name).getWorldPosition(new Vector3());
  function step(direction, speed = WALK_SPEED, extra = {}) {
    resetFootPlant(plant);
    resetSecondaryMotion(secondary);
    stepLocomotion(actor, direction, delta, room, { speed, sprinting: speed === SPRINT_SPEED, ...extra });
    const position = [...actor.position], heading = actor.rotationY;
    root.position.fromArray(position);
    root.rotation.y = heading;
    const surveyWalk = actor.walking && speed === SURVEY_WALK_SPEED;
    const input = { speed: actor.speed, distance: actor.distance, surveyWalk, ...extra };
    updateAvatarAnimation(animation, delta, input);
    updateSecondaryMotion(secondary, delta, {
      ...input, sprinting: actor.sprinting, turnRate: actor.turnRate,
      gaitPhase: animation.footwork.bodyPhase, talkWeight: animation.talkWeight, footwork: animation.footwork,
    });
    const options = { delta, stationary: !actor.walking, enabled: animation.walkWeight > .0001 };
    updateFootLock(lock, animation, model, options);
    updateFootPlant(plant, animation, options);
    assert.deepEqual(actor.position, position);
    assert.equal(actor.rotationY, heading);
    assert.equal(lock.applied.lengthSq(), 0);
    assert.equal(plant.needsUpdate, false);
    model.position.y = animation.footwork.active || options.enabled ? soleGroundOffset(grounding, model) : 0;
    root.updateMatrixWorld(true);
    updateContactShadows(soles, root.matrixWorld);
    return soles.feet.map(foot => ({
      heel: root.localToWorld(foot.localHeel.clone()), toe: root.localToWorld(foot.localToe.clone()),
      height: Math.min(foot.localHeel.y, foot.localToe.y),
    }));
  }
  return { actor, animation, secondary, model, point, step };
}

test('the first step builds from the resting stance while the support shoe holds its ground', () => {
  const { actor, step, point, animation } = field(60);
  const origin = step(stop);
  for (let frame = 0; frame < 9; frame++) {
    const feet = step(forward);
    assert.ok(feet[0].heel.distanceTo(origin[0].heel) < .001);
    assert.ok(feet[0].toe.distanceTo(origin[0].toe) < .001);
  }
  const opening = point('FootR').z - point('FootL').z;
  assert.ok(actor.position[2] > .10 && actor.position[2] < .13);
  assert.ok(opening > .12 && opening < .24, 'no jump from idle to a full stride');
  assert.equal(animation.supportFoot, 'left');
  assert.ok(point('FootR').y > point('FootL').y + .025);
});

test('survey, walk and sprint have separate cadence, recovery and ground contacts at real display rates', () => {
  for (const hz of [30, 60, 144]) {
    const profiles = [];
    for (const speed of [SURVEY_WALK_SPEED, WALK_SPEED, SPRINT_SPEED]) {
      const { step, actor, animation, point } = field(hz);
      const tracker = createFootstepTracker();
      const sounds = [], heights = [], hands = [];
      let air = 0, lift = 0, previous = null, planted = 0;
      for (let frame = 0; frame < hz * 3; frame++) {
        const feet = step(forward, speed);
        const strikes = footstepContacts(tracker, { walking: actor.walking, distance: actor.distance, phase: animation.gaitPhase });
        for (const side of strikes) {
          assert.ok(feet[side === 'left' ? 0 : 1].height < .0001, 'audio lands on the correct physical sole');
          assert.notEqual(side, sounds.at(-1));
          sounds.push(side);
        }
        if (frame < hz) continue;
        if (feet.every(foot => foot.height > .001)) air++;
        for (const [index, foot] of feet.entries()) {
          assert.ok(foot.height > -.00001, 'grounded heel and toe');
          lift = Math.max(lift, foot.height);
          const prior = previous?.[index];
          if (prior && [foot.heel, foot.toe, prior.heel, prior.toe].every(p => p.y < .00001)) {
            assert.ok(foot.heel.distanceTo(prior.heel) < .0001 && foot.toe.distanceTo(prior.toe) < .0001);
            planted++;
          }
        }
        heights.push(point('Hips').y);
        hands.push(point('HandL').z - actor.position[2]);
        previous = feet;
      }
      // At 30 Hz the shorter running stance has only two to three samples
      // with a completely flat sole. Require repeated holds for every pace.
      assert.ok(planted >= sounds.length && planted > hz * .3);
      const range = values => Math.max(...values) - Math.min(...values);
      profiles.push({ air, lift, bob: range(heights), swing: range(hands), contacts: sounds.length });
    }
    const [slow, walk, run] = profiles;
    assert.equal(slow.air + walk.air, 0);
    assert.ok(run.air > 0 && run.air < hz * .55);
    for (const value of ['lift', 'bob', 'swing', 'contacts']) {
      assert.ok(slow[value] < walk[value] && walk[value] < run[value], hz + 'Hz ' + value + ' ' + JSON.stringify(profiles));
    }
  }
});

test('releasing during flight lands promptly, collects both feet and keeps the navigation root fixed', () => {
  const { step, animation, actor, point } = field(120);
  let airborne = 0;
  for (let trial = 0; trial < 24; trial++) {
    let feet;
    for (let i = 0; i < 92 + trial * 3; i++) feet = step(forward, SPRINT_SPEED);
    if (feet.every(foot => foot.height > .001)) airborne++;
    const held = [...actor.position], phase = animation.gaitPhase;
    for (let i = 0; i < 78; i++) {
      feet = step(stop);
      assert.deepEqual(actor.position, held);
      assert.ok(Math.abs(animation.gaitPhase - phase) < .00001);
      if (i >= 8) assert.ok(feet.some(foot => foot.height < .001), 'no suspended stop');
    }
    assert.equal(animation.footwork.active, false);
    assert.equal(animation.contact.support, 'double');
    assert.ok(feet.every(foot => Math.abs(foot.toe.y) < .00001 && Math.abs(foot.heel.y) < .00001));
    assert.ok(Math.abs(point('FootL').z - point('FootR').z) < .00001);
    actor.position[2] = 0;
    step(stop);
  }
  assert.ok(airborne > 0);
});

test('rapid re-presses, ninety-degree turns and reversals have continuous leg rotations and finite joints', () => {
  for (const hz of [30, 60, 144]) {
    const { step, model, point } = field(hz);
    const joints = ['ThighL', 'ThighR', 'ShinL', 'ShinR', 'FootL', 'FootR'].map(name => model.getObjectByName(name));
    const rotations = () => joints.map(bone => bone.quaternion.clone().normalize());
    let previous = rotations(), hip = point('Hips').y;
    const sequence = [
      [.22, [0, -1]], [.18, stop], [.15, [-1, 0]], [.1, stop], [.08, forward, 2.4],
      [.66, [0, -1]], [.6, stop], [1.14, forward, 2.4], [.8, [0, -1], 2.4], [.9, [-1, 0], 2.4], [.7, stop],
    ];
    for (const [time, direction, speed] of sequence) {
      for (let i = 0; i < Math.round(time * hz); i++) {
        step(direction, speed);
        const current = rotations();
        current.forEach((rotation, index) => {
          assert.ok(previous[index].angleTo(rotation) * hz < 26, joints[index].name + ' does not flip');
        });
        const height = point('Hips').y;
        assert.ok(Math.abs(height - hip) * hz < 1.4, 'pelvis carries through interrupted stops');
        assert.ok(point('FootL').distanceTo(point('FootR')) > .102);
        previous = current;
        hip = height;
      }
    }
  }
});

test('blocked input, a frozen frame and reduced motion do not leave a stale support foot', () => {
  const { actor, step, animation, model } = field(60, { ...hall, bounds: { ...hall.bounds, max: [4, 3, 1.5] } });
  for (let frame = 0; frame < 30; frame++) step(forward);
  const pose = () => model.getObjectByName('ShinL').quaternion.toArray();
  const before = pose(), phase = animation.gaitPhase;
  updateAvatarAnimation(animation, .1, { frozen: true });
  updateAvatarAnimation(animation, 0);
  assert.deepEqual(pose(), before);
  assert.equal(animation.gaitPhase, phase);
  for (let frame = 0; frame < 90; frame++) step(forward, SPRINT_SPEED);
  assert.equal(actor.walking, false);
  assert.equal(animation.footwork.active, false);
  const held = [...actor.position];
  for (let frame = 0; frame < 20; frame++) step([1, 1]);
  assert.ok(actor.position[0] > held[0] && actor.position[2] <= 1.22);
  assert.equal(animation.footwork.active, true);
  step([1, 0], WALK_SPEED, { reducedMotion: true });
  assert.equal(animation.footwork.active, false);
  assert.equal(animation.supportFoot, 'double');
  assert.equal(animation.walkWeight, 0);
  assert.equal(animation.footwork.applied, false);
});

test('ordinary clip players and incompatible skeletons keep the original layered gait', () => {
  const model = clone(detective.scene);
  const clipPlayer = createAvatarAnimation(new AnimationMixer(model), detective.animations);
  assert.equal(clipPlayer.footwork, null);
  assert.ok(clipPlayer.surveyAction && clipPlayer.sprintAction);
  const other = clone(detective.scene);
  other.getObjectByName('detective_rig').name = 'preview_rig';
  const viewer = createAvatarAnimation(new AnimationMixer(other), detective.animations, {}, { position: [0, 0, 0], rotationY: 0 });
  assert.equal(viewer.footwork, null);
});

test('a planted boot rolls around a contact edge during turns in both directions', () => {
  for (const hz of [30, 60, 144]) {
    const { step, actor } = field(hz);
    for (const sign of [-1, 1]) for (const degrees of [90, 180]) {
      const direction = degrees === 180 ? [0, -1] : [sign, 0];
      const trials = 12;
      let drift = 0, contacts = 0;
      for (let trial = 0; trial < trials; trial++) {
        actor.position = [0, 0, 0];
        actor.rotationY = 0;
        actor.headingTurnSign = sign;
        step(stop);
        let previous;
        for (let i = 0; i < Math.round((1.12 + trial * .083) * hz); i++) previous = step(forward);
        for (let i = 0; i < hz; i++) {
          const feet = step(direction);
          if (!i) assert.equal(Math.sign(actor.turnRate), sign);
          for (const [j, foot] of feet.entries()) {
            const last = previous[j];
            if (last.height >= .0001 || foot.height >= .0001) continue;
            // A pivot can move the heel or toe. Track the more stable
            // edge and require real contacts to exclude a hovering pose.
            drift += Math.min(last.heel.distanceTo(foot.heel), last.toe.distanceTo(foot.toe));
            contacts++;
          }
          previous = feet;
        }
        for (let i = 0; i < Math.ceil(.72 * hz); i++) step(stop);
      }
      assert.ok(contacts >= .9 * trials * hz);
      assert.ok(drift / trials < (degrees === 90 ? .16 : .20),
        hz + ' Hz turn ' + sign * degrees + '° averaged ' + drift / trials + ' m');
    }
  }
});

test('sprint release carries the shoulders through a held contact without snapping the wrists', () => {
  const hz = 120;
  const { step, actor, animation, point } = field(hz);
  const hands = () => ['HandL', 'HandR'].map(name => point(name).sub(new Vector3(...actor.position)));
  for (const destination of [stop, forward]) {
    let jump = 0;
    const trials = 12;
    for (let trial = 0; trial < trials; trial++) {
      actor.position = [0, 0, 0];
      step(stop);
      for (let i = 0; i < 142 + trial * 7; i++) step(forward, SPRINT_SPEED);
      const before = hands();
      step(forward, SPRINT_SPEED);
      const previous = hands(), phase = animation.gaitPhase, origin = [...actor.position];
      step(destination);
      for (const [i, hand] of hands().entries()) {
        const change = hand.sub(previous[i]).distanceTo(previous[i].sub(before[i])) * hz;
        assert.ok(change < (destination === stop ? 1.4 : 1.9), 'first frame wrist velocity change ' + change);
        jump += change;
      }
      if (destination === stop) {
        for (let i = 0; i < 12; i++) step(stop);
        assert.deepEqual(actor.position, origin);
        assert.equal(animation.gaitPhase, phase);
        const followThrough = (animation.footwork.bodyPhase - phase + 1) % 1;
        assert.ok(followThrough > .08 && followThrough < .18);
        assert.equal(actor.turnRemaining, 0);
      }
      for (let i = 0; i < hz * .8; i++) step(stop);
      assert.equal(animation.footwork.active, false);
      assert.equal(animation.footwork.cadence, 0);
    }
    assert.ok(jump / (trials * 2) < (destination === stop ? .75 : 1.1));
  }
});

test('survey and sprint interruptions preserve elbow motion and discard it on a preference reset', () => {
  for (const speed of [SURVEY_WALK_SPEED, SPRINT_SPEED]) {
    const { step, actor, animation, secondary } = field(120);
    const arm = speed === SPRINT_SPEED ? secondary.sprint : secondary.survey;
    for (let i = 0; i < 120; i++) step(forward, speed);
    assert.ok(arm.weight > .99);
    step(forward);
    assert.ok(arm.weight > .97 && arm.velocity < 0);
    const held = [arm.weight, arm.velocity];
    updateSecondaryMotion(secondary, .1, { frozen: true });
    assert.deepEqual([arm.weight, arm.velocity], held);
    step(forward, speed);
    assert.ok(arm.weight < held[0], 'momentum survives a one-frame interruption');
    for (let i = 0; i < 8; i++) step([-1, 0], speed);
    assert.ok(actor.turnRemaining < 0 && animation.footwork.corner < 0);
    step(forward, speed, { reducedMotion: true });
    assert.equal(arm.weight, 0);
    assert.equal(arm.velocity, 0);
    assert.equal(actor.turnRemaining, 0);
    assert.equal(animation.footwork.corner, 0);
    assert.equal(animation.footwork.armDrive, 1);
    assert.equal(animation.footwork.sprintBlend.velocity, 0);
    assert.equal(animation.footwork.surveyBlend.velocity, 0);
  }
});

test('each walking arm folds and follows through from shoulder to fingertips, including survey pace', () => {
  const hz = 144;
  const span = values => Math.max(...values) - Math.min(...values);
  for (const speed of [SURVEY_WALK_SPEED, WALK_SPEED]) {
    const { step, model, actor, point, animation } = field(hz);
    const survey = speed === SURVEY_WALK_SPEED;
    const samples = { L: [], R: [] };
    // Sample a complete heel-to-heel cycle after the acceleration has settled.
    let cycles = 0, phase = 0;
    for (let frame = 0; frame < hz * 5 && cycles < 3; frame++) {
      step(forward, speed);
      if (animation.gaitPhase < phase) cycles++;
      phase = animation.gaitPhase;
      if (cycles !== 2) continue;
      for (const side of ['L', 'R']) {
        const [shoulder, elbow, wrist] = ['UpperArm', 'Forearm', 'Hand'].map(name => point(name + side));
        const fingers = model.getObjectByName('Fingers' + side);
        const direction = wrist.clone().sub(elbow);
        const finger = fingers.localToWorld(new Vector3(0, -.06, 0));
        samples[side].push({
          shoulder: shoulder.z - actor.position[2], elbow: elbow.z - actor.position[2],
          wrist: wrist.z - actor.position[2], tip: finger.z - actor.position[2],
          fold: elbow.sub(shoulder).angleTo(direction), curl: fingers.rotation.z,
        });
      }
    }
    for (const poses of Object.values(samples)) {
      const range = name => span(poses.map(p => p[name]));
      const peak = name => poses.reduce((best, p, i) => p[name] > poses[best][name] ? i : best, 0);
      const delay = (a, b) => ((peak(b) - peak(a) + poses.length) % poses.length) / hz;
      assert.ok(poses.length > hz * .8);
      assert.ok(range('wrist') > (survey ? .18 : .32) && range('wrist') < (survey ? .29 : .45));
      assert.ok(range('fold') > .15 && range('fold') < .45);
      assert.ok(range('curl') > .09 && range('curl') < .28);
      assert.ok(delay('shoulder', 'elbow') < .10);
      assert.ok(delay('elbow', 'wrist') > .015 && delay('elbow', 'wrist') < .10);
      assert.ok(delay('wrist', 'tip') > .005 && delay('wrist', 'tip') < .10);
    }
  }
});

test('walking blinks follow elapsed time across pace changes and leave a curved upper rim', () => {
  const starts = [];
  for (const hz of [30, 60, 144]) {
    for (const speed of [SURVEY_WALK_SPEED, WALK_SPEED]) {
      const { step, model, animation } = field(hz);
      const lids = model.getObjectByName('Eyelids'), rim = model.getObjectByName('UpperLids');
      const height = rim.position.y, phases = [], times = [];
      let closed = false, minimum = 1;
      for (let i = 0; i < 9 * hz; i++) {
        step(forward, i > 4 * hz && i < 6 * hz ? WALK_SPEED : speed);
        const y = lids.scale.y;
        assert.ok(y > .035 && y <= 1.001);
        if (y < .22 && !closed) {
          times.push((i + 1) / hz);
          phases.push(animation.gaitPhase);
          assert.ok(height - rim.position.y > .006);
          assert.ok(Math.abs(rim.scale.y - 1) < 1e-6);
        }
        closed = y < .22;
        minimum = Math.min(minimum, y);
      }
      assert.equal(times.length, 3);
      assert.ok(minimum < .14);
      assert.ok(Math.abs((times[2] - times[1]) - (times[1] - times[0])) > .5);
      starts.push({ times, phase: phases[0] });
    }
  }
  for (const { times } of starts) {
    times.forEach((t, i) => assert.ok(Math.abs(t - starts[0].times[i]) < .04));
  }
  assert.ok(Math.abs(starts[0].phase - starts[1].phase) > .15);
});

test('both eyes acquire the target before the head, with a restrained glance and a smooth transition into Talk', () => {
  for (const hz of [30, 60, 144]) for (const speed of [WALK_SPEED, SURVEY_WALK_SPEED]) for (const sign of [-1, 1]) {
    const { step, model, secondary, animation } = field(hz);
    const surveyFocus = { subject: [sign, 1.4, 2], yaw: sign * .58, pitch: .14 };
    const node = name => model.getObjectByName(name);
    const home = name => node(name).position.clone();
    const eyes = ['IrisL', 'IrisR'].map(home);
    const lip = home('LipCornerR'), brow = home(sign > 0 ? 'BrowR' : 'BrowL');
    const head = () => node('Head').getWorldQuaternion(node('Head').quaternion.clone()).normalize();
    let acquired = -1, follows = -1, peak = 0;
    for (let i = 0; i < Math.round(.87 * hz); i++) {
      step(forward, speed, { surveyFocus });
      const dx = ['IrisL', 'IrisR'].map((name, n) => node(name).position.x - eyes[n].x);
      assert.ok(Math.abs(dx[0] - dx[1]) < 1e-6 && Math.abs(dx[0]) <= .00281);
      const yaw = secondary.survey.parts.reduce((sum, part) => sum + part.angle.y, 0) * sign;
      if (acquired < 0 && dx[0] * sign > .001) acquired = i;
      if (follows < 0 && yaw > .07) follows = i;
      peak = Math.max(peak, yaw);
    }
    assert.ok(acquired >= 0 && acquired < follows);
    assert.ok(peak > (speed === WALK_SPEED ? .12 : .28) && peak < (speed === WALK_SPEED ? .2 : .41));
    assert.ok(node(sign > 0 ? 'BrowR' : 'BrowL').position.y > brow.y + .001);
    assert.ok(node('LipCornerR').position.distanceTo(lip) > .0002);
    for (let i = 0; i < hz; i++) {
      const before = head();
      step(stop, speed, { talking: true });
      assert.ok(head().angleTo(before) * hz < 2.7, 'no one-frame glance reset on approach');
    }
    assert.equal(animation.talkWeight, 1);
    assert.equal(secondary.survey.needsUpdate, false);
    // The bind pose and the Talk clip's Float32 keys differ by fractions of a micrometre.
    assert.ok(node('IrisL').position.distanceTo(eyes[0]) < 1e-6);
    assert.ok(node('LipCornerR').position.distanceTo(lip) < 1e-6);
  }
});

test('suspending during a blink holds the displayed face and reduced motion restores exact mixer transforms', () => {
  const { step, model, animation, secondary } = field(60);
  const face = secondary.survey.face;
  const pose = () => [face.lids, face.rim, ...face.halves.flatMap(h => [h.iris, h.brow, h.lip])]
    .map(b => [b.scale.toArray(), b.position.toArray(), b.quaternion.toArray()]);
  for (let i = 0; i < 116; i++) step(forward);
  assert.ok(face.lids.scale.y < .18);
  const displayed = pose(), timer = face.blinkIn;
  for (let i = 0; i < 120; i++) {
    updateAvatarAnimation(animation, .05, { frozen: true });
    updateSecondaryMotion(secondary, .05, { frozen: true });
  }
  assert.deepEqual(pose(), displayed);
  assert.equal(face.blinkIn, timer);
  resetSecondaryMotion(secondary);
  const authored = pose();
  assert.ok(face.lids.scale.y > .99);
  updateSecondaryMotion(secondary, 1 / 60, { speed: WALK_SPEED, footwork: animation.footwork });
  assert.notDeepEqual(pose(), authored);
  updateSecondaryMotion(secondary, 1 / 60, { reducedMotion: true });
  assert.deepEqual(pose(), authored, 'restore the same mixer sample before switching to Idle');
  step(forward, WALK_SPEED, { reducedMotion: true });
  assert.equal(face.applied, false);
  assert.equal(secondary.needsUpdate, false);
  assert.ok(face.lids.scale.y > .99);
});

test('walking wrists retain momentum when the input stops at different points of a stride', () => {
  const hz = 120;
  for (const speed of [SURVEY_WALK_SPEED, WALK_SPEED]) {
    const { actor, step, point } = field(hz);
    const hands = () => ['HandL', 'HandR'].map(n => point(n).sub(new Vector3(...actor.position)));
    for (let sample = 0; sample < 12; sample++) {
      actor.position = [0, 0, 0];
      step(stop);
      for (let i = 0; i < hz + sample * 11; i++) step(forward, speed);
      const before = hands();
      step(forward, speed);
      const atRelease = hands();
      step(stop, speed);
      hands().forEach((p, side) => {
        const incoming = atRelease[side].clone().sub(before[side]);
        const change = incoming.distanceTo(p.sub(atRelease[side])) * hz;
        assert.ok(change < (speed === SURVEY_WALK_SPEED ? .22 : .39), 'first frame wrist velocity change ' + change);
      });
      for (let i = 0; i < hz; i++) step(stop, speed);
    }
  }
});
