import { createPoseBlend, advancePoseBlend } from './theaterBlend.js';
import { Euler, Quaternion, Vector3 } from 'three';
import { createWalkExpression, resetWalkExpression, clearWalkExpression, updateWalkExpression } from './theaterWalkExpression.js';

const ANGLE_EPSILON = 1e-5;
const VELOCITY_EPSILON = 1e-4;
const PERIOD = 15.7;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const smooth = value => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };
const bone = (model, name) => {
  const found = model.getObjectByName(name) || model.getObjectByName(name.replace('.', ''));
  return found?.isBone ? found : null;
};

/** Survey uses moving time, with long forward-looking gaps independent of footsteps. */
function observation(time, focus) {
  const windows = [[.85, 2, -.27, .025], [5.15, 2.3, .30, .055], [10.25, 1.8, -.10, .13]];
  for (const [start, duration, yaw, pitch] of windows) {
    const elapsed = time - start;
    if (elapsed <= 0 || elapsed >= duration) continue;
    const envelope = smooth(elapsed / .55) * smooth((duration - elapsed) / .8);
    const targetYaw = Number.isFinite(focus?.yaw) ? Math.atan2(Math.sin(focus.yaw), Math.cos(focus.yaw)) : null;
    const visibleFocus = targetYaw !== null && Math.abs(targetYaw) < Math.PI / 2 && Number.isFinite(focus?.pitch);
    return {
      yaw: envelope * (visibleFocus ? clamp(targetYaw, -.38, .38) : yaw),
      pitch: envelope * (visibleFocus ? clamp(focus.pitch, -.07, .18) : pitch),
    };
  }
  return { yaw: 0, pitch: 0 };
}

export function createSurveyMotion(model) {
  /** @type {Array<[string, number, number, number]>} */
  const profiles = [
    ['Chest', .10, .08, 7], ['Neck', .25, .24, 12], ['Head', .65, .68, 16],
    ['Clavicle.L', .025, .025, 8], ['Clavicle.R', .025, .025, 8],
  ];
  const parts = profiles.map(([name, yawShare, pitchShare, response]) => ({
    bone: bone(model, name), yawShare, pitchShare, response,
    angle: new Vector3(), velocity: new Vector3(), authored: new Quaternion(), applied: false,
  })).filter(part => part.bone);
  const arms = ['L', 'R'].flatMap((suffix, index) => ['UpperArm', 'Forearm', 'Elbow'].map(name => ({
    bone: bone(model, `${name}.${suffix}`), name, side: index ? -1 : 1,
    authored: new Quaternion(), applied: false,
  }))).filter(part => part.bone);
  // Construction accepts incomplete test rigs without reading parent matrices.
  return { parts, arms, face: createWalkExpression(model), ...createPoseBlend(), clock: 0, needsUpdate: false, euler: new Euler(), rotation: new Quaternion() };
}

/** Survey is applied last, so restore it before the ordinary secondary offsets. */
export function resetSurveyMotion(state) {
  resetWalkExpression(state.face);
  for (const part of [...state.parts, ...state.arms]) {
    if (part.applied) part.bone.quaternion.copy(part.authored);
    part.applied = false;
  }
}

export function clearSurveyMotion(state) {
  resetSurveyMotion(state);
  clearWalkExpression(state.face);
  for (const part of state.parts) {
    part.angle.set(0, 0, 0);
    part.velocity.set(0, 0, 0);
  }
  state.weight = state.velocity = 0;
  state.clock = 0;
  state.needsUpdate = false;
}

function spring(part, axis, target, delta) {
  const displacement = part.angle[axis] - target;
  const combined = part.velocity[axis] + part.response * displacement;
  const decay = Math.exp(-part.response * delta);
  const next = target + (displacement + combined * delta) * decay;
  const maximumSpeed = axis === 'x' ? 1.6 * part.pitchShare : 2.4 * part.yawShare;
  part.angle[axis] += clamp(next - part.angle[axis], -maximumSpeed * delta, maximumSpeed * delta);
  part.velocity[axis] = clamp((part.velocity[axis] - part.response * combined * delta) * decay, -maximumSpeed, maximumSpeed);
  if (Math.abs(target) < ANGLE_EPSILON && Math.abs(part.angle[axis]) < ANGLE_EPSILON
    && Math.abs(part.velocity[axis]) < VELOCITY_EPSILON) {
    part.angle[axis] = 0;
    part.velocity[axis] = 0;
  }
}

/** Called only after the player's normal balance and authored-gaze stabilization. */
export function updateSurveyMotion(state, delta, { speed, surveyWalk, surveyFocus, sprinting, gaitPhase, footwork = null, release = false }) {
  if (!state.parts.length && !state.arms.length) return;
  const active = Boolean(surveyWalk && !sprinting && speed > .05);
  const targetWeight = active ? Math.min(1, speed / .82) : 0;
  advancePoseBlend(state, targetWeight, 19, delta);
  const midpoint = (state.clock + (active ? delta * .5 : 0)) % PERIOD;
  if (active) state.clock = (state.clock + delta) % PERIOD;
  const field = footwork && state.face;
  const scan = field ? observation(release ? 0 : footwork.movingTime % PERIOD, null) : observation(midpoint, surveyFocus);
  const gaze = updateWalkExpression(state.face, delta, footwork, surveyFocus, scan);
  const pitch = field ? gaze?.pitch ?? 0 : scan.pitch * state.weight;
  const yaw = field ? gaze?.yaw ?? 0 : scan.yaw * state.weight;
  state.needsUpdate = active || state.weight !== targetWeight;
  for (const part of state.parts) {
    spring(part, 'x', pitch * part.pitchShare, delta);
    spring(part, 'y', yaw * part.yawShare, delta);
    state.needsUpdate ||= part.velocity.lengthSq() > VELOCITY_EPSILON ** 2;
    if (part.angle.lengthSq() === 0) continue;
    part.authored.copy(part.bone.quaternion);
    state.euler.set(part.angle.x, part.angle.y, 0, 'XYZ');
    state.rotation.setFromEuler(state.euler);
    part.bone.quaternion.multiply(state.rotation);
    part.applied = true;
    state.needsUpdate = true;
  }
  if (!footwork && state.weight) {
    // Clip-only viewers retain the original short stride. The field rig
    // already narrows its swing through pivots, braking and dialogue blends.
    const swing = Number.isFinite(gaitPhase) ? Math.cos(2 * Math.PI * gaitPhase - .20) : 0;
    for (const part of state.arms) {
      const pitch = part.name === 'UpperArm' ? -.21 * swing * part.side : part.name === 'Forearm' ? .045 : .0225;
      part.authored.copy(part.bone.quaternion);
      part.bone.rotateX(pitch * state.weight);
      part.applied = true;
    }
  }
  if (!state.needsUpdate) state.clock = 0;
}
