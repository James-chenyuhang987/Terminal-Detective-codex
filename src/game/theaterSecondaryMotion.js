import { createPoseBlend, advancePoseBlend } from './theaterBlend.js';
import { Euler, Quaternion, Vector3 } from 'three';
import { MAX_FRAME_DELTA, SPRINT_SPEED, WALK_SPEED } from './theaterWorld.js';
import { MAX_HEADING_SPEED } from './theaterHeading.js';
import { createSurveyMotion, resetSurveyMotion, clearSurveyMotion, updateSurveyMotion } from './theaterSurveyMotion.js';

const SPEED_RESPONSE = 9;
const ROTATION_EPSILON = 1e-5;
const VELOCITY_EPSILON = 1e-4;
const AXES = ['x', 'y', 'z'];
const clamp = (value, limit = 1) => Math.max(-limit, Math.min(limit, value));

function findBone(model, name) {
  const bone = model.getObjectByName(name) || model.getObjectByName(name.replace('.', ''));
  return bone?.isBone ? bone : null;
}

// Forearm and its half-bend sleeve joint are siblings on the detective rig.
// Rotating both keeps the cloth following the bent arm during a sprint.
function sprintArms(model) {
  return ['L', 'R'].map((suffix, index) => {
    const joint = name => {
      const bone = findBone(model, name + '.' + suffix);
      return bone ? { bone, authored: new Quaternion() } : null;
    };
    return { side: index ? -1 : 1, upper: joint('UpperArm'), forearm: joint('Forearm'), elbow: joint('Elbow') };
  });
}

function addPitch(joint, radians) {
  if (joint) {
    joint.authored.copy(joint.bone.quaternion);
    joint.bone.rotateX(radians);
  }
}

function updateSprintArms(state, speed, sprinting, phase, delta) {
  const target = sprinting ? Math.min(1, Math.max(0, (speed - WALK_SPEED) / (SPRINT_SPEED - WALK_SPEED))) : 0;
  // Carry the rate of elbow flexion through sprint release and quick
  // re-presses. A first-order fade would straighten the arm on frame one.
  const weight = advancePoseBlend(state.sprint, target, 22, delta);
  if (!weight) return;
  // Follow the shoulders through the last fraction of a stride.
  const swing = Math.cos(2 * Math.PI * phase - .20);
  for (const arm of state.arms) {
    const stride = swing * arm.side;
    const flex = (-.55 + .10 * stride) * weight;
    addPitch(arm.upper, (.12 + .12 * stride) * weight);
    addPitch(arm.forearm, flex);
    addPitch(arm.elbow, flex * .5);
  }
  state.armsApplied = true;
  state.needsUpdate ||= weight !== target;
}

/** Per-clone joint offsets; the loaded rig, clips and geometry remain immutable. */
export function createSecondaryMotion(model) {
  // Each axis combines acceleration, yaw rate and speed-weighted cornering.
  // Body response leads the looser wrist/cloth response without another gait
  // oscillator. The authored clip remains responsible for regular footsteps.
  /** @type {Array<[string, number, number[], number[], number[]]>} */
  const profiles = [
    ['Chest', 21, [.012, 0, 0], [0, -.024, 0], [0, 0, -.030]],
    ['Neck', 25, [-.004, 0, 0], [0, .010, 0], [0, 0, .012]],
  ];
  for (const [index, suffix] of ['L', 'R'].entries()) {
    const side = index ? 1 : -1;
    profiles.push(
      [`Clavicle.${suffix}`, 17, [.003, side * .003, 0], [0, side * .004, 0], [side * .003, 0, 0]],
      [`Hand.${suffix}`, 13, [-.008, 0, 0], [0, side * .005, 0], [side * .003, 0, 0]],
      [`CoatTip.${suffix}`, 10, [-.050, 0, 0], [0, -.020, 0], [0, -.025, 0]],
    );
  }
  profiles.push(['Scarf', 11, [-.035, 0, 0], [0, -.015, 0], [0, -.035, 0]]);
  return {
    model,
    survey: createSurveyMotion(model),
    arms: sprintArms(model), sprint: createPoseBlend(), armsApplied: false,
    parts: profiles.map(([name, response, x, y, z]) => ({
      name, bone: findBone(model, name), response, axes: [x, y, z],
      strideSide: name === 'CoatTip.L' ? 1 : name === 'CoatTip.R' ? -1 : 0,
      angle: new Vector3(), velocity: new Vector3(), authored: new Quaternion(), applied: false,
    })).filter(part => part.bone),
    head: findBone(model, 'Head'),
    headAuthored: new Quaternion(), headWorld: new Quaternion(), headParent: new Quaternion(), headApplied: false,
    euler: new Euler(), rotation: new Quaternion(),
    filteredSpeed: 0, previousGaitPhase: null, resumePending: false, needsUpdate: false,
  };
}

/** Restore the exact prior mixer pose before evaluating another (possibly held) frame. */
export function resetSecondaryMotion(state) {
  if (!state) return;
  resetSurveyMotion(state.survey);
  if (state.armsApplied) {
    for (const { upper, forearm, elbow } of state.arms) {
      if (upper) upper.bone.quaternion.copy(upper.authored);
      if (forearm) forearm.bone.quaternion.copy(forearm.authored);
      if (elbow) elbow.bone.quaternion.copy(elbow.authored);
    }
    state.armsApplied = false;
  }
  for (const part of state.parts) {
    if (part.applied) part.bone.quaternion.copy(part.authored);
    part.applied = false;
  }
  if (state.headApplied) state.head.quaternion.copy(state.headAuthored);
  state.headApplied = false;
}

function clearSecondaryMotion(state, speed, releaseGaze = false) {
  resetSecondaryMotion(state);
  if (!releaseGaze) clearSurveyMotion(state.survey);
  for (const part of state.parts) {
    part.angle.set(0, 0, 0);
    part.velocity.set(0, 0, 0);
  }
  state.filteredSpeed = speed;
  state.previousGaitPhase = null;
  state.sprint.weight = state.sprint.velocity = 0;
  state.resumePending = false;
  state.needsUpdate = false;
}

/** Exact critically damped response to a constant target over one frame. */
function spring(part, axis, target, delta) {
  const displacement = part.angle[axis] - target;
  const combined = part.velocity[axis] + part.response * displacement;
  const decay = Math.exp(-part.response * delta);
  part.angle[axis] = target + (displacement + combined * delta) * decay;
  part.velocity[axis] = (part.velocity[axis] - part.response * combined * delta) * decay;
  if (Math.abs(target) < ROTATION_EPSILON && Math.abs(part.angle[axis]) < ROTATION_EPSILON
    && Math.abs(part.velocity[axis]) < VELOCITY_EPSILON) {
    part.angle[axis] = 0;
    part.velocity[axis] = 0;
  }
}

/**
 * Input-driven upper-body balance and cloth follow-through after mixer/root yaw,
 * before foot locking and grounding. No navigation, model position, Hips or leg
 * transform is written. Foreground callers reset before the mixer; background
 * callers leave the displayed pose intact and pass frozen:true.
 */
export function updateSecondaryMotion(state, rawDelta, {
  speed = 0, turnRate = 0, talking = false, talkWeight = 0,
  reducedMotion = false, frozen = false, sprinting = false, gaitPhase = null,
  surveyWalk = false, surveyFocus = null, footwork = null,
} = {}) {
  if (!state?.model) return;
  if (frozen) {
    // The marker primes the speed sensor on resume without advancing springs
    // or undoing the last displayed offsets while the scene is suspended.
    state.resumePending = true;
    return;
  }
  const currentSpeed = Number.isFinite(speed) ? Math.max(0, Math.min(speed, 4)) : 0;
  const delta = Number.isFinite(rawDelta) ? Math.max(0, Math.min(rawDelta, MAX_FRAME_DELTA)) : 0;
  if (reducedMotion || talking || talkWeight > .001) {
    // Preserve the authored hand/chin relationship and scarf clearance through
    // the Talk blend. Let an existing field glance finish as the hand rises.
    const releaseGaze = !reducedMotion && footwork && state.survey.face && talkWeight < .999
      && (footwork.active || state.survey.needsUpdate);
    clearSecondaryMotion(state, currentSpeed, releaseGaze);
    if (releaseGaze && delta) {
      updateSurveyMotion(state.survey, delta, {
        footwork, speed: 0, sprinting: false, surveyWalk: false, surveyFocus: null, gaitPhase, release: true,
      });
      state.needsUpdate = state.survey.needsUpdate;
    }
    return;
  }
  if (!delta || !state.parts.length) return;
  if (state.resumePending) {
    state.filteredSpeed = currentSpeed;
    state.previousGaitPhase = null;
    state.resumePending = false;
  }
  const speedDecay = Math.exp(-SPEED_RESPONSE * delta);
  const speedDifference = currentSpeed - state.filteredSpeed;
  // Average the lag residual across the frame. It is bounded in m/s and does
  // not divide an instantaneous key-release velocity change by frame time.
  const acceleration = clamp(speedDifference * (1 - speedDecay) / (SPEED_RESPONSE * delta) / .9);
  state.filteredSpeed = currentSpeed - speedDifference * speedDecay;
  if (Math.abs(currentSpeed - state.filteredSpeed) < .0001) state.filteredSpeed = currentSpeed;
  const turn = Number.isFinite(turnRate) ? clamp(turnRate / MAX_HEADING_SPEED) : 0;
  const corner = turn * Math.min(1, currentSpeed / WALK_SPEED);
  // Follow the distance-driven stride already used by the legs. The two hem
  // panels trail opposite legs; faster travel gives them more room to part.
  // The existing cloth spring delays and releases this target, so stopping
  // neither advances an independent cloth cycle nor snaps the panels shut.
  const phase = Number.isFinite(gaitPhase) ? gaitPhase : null;
  const phaseStep = phase !== null && state.previousGaitPhase !== null
    ? Math.atan2(Math.sin(2 * Math.PI * (phase - state.previousGaitPhase)), Math.cos(2 * Math.PI * (phase - state.previousGaitPhase))) : 0;
  // Sample the middle of the travelled phase interval, including loop wraps,
  // so a low frame rate does not push the cloth ahead of the same footstep.
  const stride = phase !== null
    ? .045 * Math.min(currentSpeed / WALK_SPEED, 2) ** 2 * Math.sin(2 * Math.PI * phase - phaseStep * .5 + .65) : 0;
  state.previousGaitPhase = phase;
  state.needsUpdate = Math.abs(currentSpeed - state.filteredSpeed) > .0001;
  updateSprintArms(state, currentSpeed, sprinting, Number.isFinite(gaitPhase) ? gaitPhase : 0, delta);
  state.model.updateWorldMatrix(true, true);
  if (state.head) state.head.getWorldQuaternion(state.headWorld);
  let stabilizeHead = false;
  for (const part of state.parts) {
    for (let index = 0; index < AXES.length; index++) {
      const axis = AXES[index];
      const weights = part.axes[index];
      const target = weights[0] * acceleration + weights[1] * turn + weights[2] * corner
        + (axis === 'x' ? part.strideSide * stride : 0);
      spring(part, axis, target, delta);
    }
    if (part.velocity.lengthSq() > VELOCITY_EPSILON ** 2) state.needsUpdate = true;
    if (part.angle.lengthSq() === 0) continue;
    part.authored.copy(part.bone.quaternion);
    state.euler.set(part.angle.x, part.angle.y, part.angle.z, 'XYZ');
    state.rotation.setFromEuler(state.euler);
    part.bone.quaternion.multiply(state.rotation);
    part.applied = true;
    state.needsUpdate = true;
    stabilizeHead ||= part.name === 'Chest' || part.name === 'Neck';
  }
  if (state.head?.parent && stabilizeHead) {
    state.headAuthored.copy(state.head.quaternion);
    state.head.parent.getWorldQuaternion(state.headParent).invert();
    state.head.quaternion.copy(state.headParent).multiply(state.headWorld);
    state.headApplied = true;
  }
  updateSurveyMotion(state.survey, delta, { speed: currentSpeed, surveyWalk, surveyFocus, sprinting, gaitPhase: phase, footwork });
  state.needsUpdate ||= state.survey.needsUpdate;
}
