import { Quaternion, Vector3 } from 'three';
import { MAX_FRAME_DELTA } from './theaterWorld.js';

export const MAX_ATTENTION_YAW = Math.PI / 6;
const RESPONSE = 24;
const MAX_SPEED = Math.PI * 4 / 3;
const FULL_CONE = Math.PI * 5 / 9;
const REAR_CONE = Math.PI * 29 / 36;
const ANGLE_EPSILON = 1e-5;
const VELOCITY_EPSILON = 1e-4;
const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

/** Owned additive gaze; the torso, authored nod, arms and feet stay untouched. */
export function createConversationAttention(model) {
  /** @type {Array<[string, number]>} */
  const profiles = [['Neck', .28], ['Head', .72]];
  const parts = profiles.map(([name, share]) => ({
    bone: model.getObjectByName(name), share, authored: new Quaternion(), applied: false,
  })).filter(part => part.bone?.isBone);
  const totalShare = parts.reduce((total, part) => total + part.share, 0);
  for (const part of parts) part.share /= totalShare;
  return {
    parts, angle: 0, velocity: 0, needsUpdate: false,
    axis: new Vector3(0, 1, 0), rotation: new Quaternion(),
  };
}

/** Restore before the mixer and before subtracting the previous nod offsets. */
export function resetConversationAttention(state) {
  if (!state) return;
  for (const part of state.parts) {
    if (part.applied) part.bone.quaternion.copy(part.authored);
    part.applied = false;
  }
}

/**
 * Briefly lead a conversation turn using the residual AFTER the torso moves.
 * Rear targets fade out before the ±PI seam, so the head never tries to turn
 * behind the shoulders or flips sides as a target crosses that seam.
 */
export function updateConversationAttention(state, rawDelta, {
  residualYaw = 0, engaged = false, reducedMotion = false, frozen = false,
} = {}) {
  if (!state || frozen) return;
  if (reducedMotion || !state.parts.length) {
    resetConversationAttention(state);
    state.angle = 0;
    state.velocity = 0;
    state.needsUpdate = false;
    return;
  }
  const delta = Number.isFinite(rawDelta) ? Math.max(0, Math.min(rawDelta, MAX_FRAME_DELTA)) : 0;
  if (!delta) return;
  const residual = Number.isFinite(residualYaw) ? Math.atan2(Math.sin(residualYaw), Math.cos(residualYaw)) : 0;
  const rearBlend = Math.max(0, Math.min(1, (REAR_CONE - Math.abs(residual)) / (REAR_CONE - FULL_CONE)));
  const visibility = rearBlend * rearBlend * (3 - 2 * rearBlend);
  const target = engaged ? clamp(residual, MAX_ATTENTION_YAW) * visibility : 0;
  // Exact critically damped response for a fixed target during this frame.
  const displacement = state.angle - target;
  const combined = state.velocity + RESPONSE * displacement;
  const decay = Math.exp(-RESPONSE * delta);
  const desired = target + (displacement + combined * delta) * decay;
  const step = clamp(desired - state.angle, MAX_SPEED * delta);
  state.angle = clamp(state.angle + step, MAX_ATTENTION_YAW);
  state.velocity = clamp((state.velocity - RESPONSE * combined * delta) * decay, MAX_SPEED);
  if (Math.abs(target) < ANGLE_EPSILON && Math.abs(state.angle) < ANGLE_EPSILON
    && Math.abs(state.velocity) < VELOCITY_EPSILON) {
    state.angle = 0;
    state.velocity = 0;
  }
  state.needsUpdate = Math.abs(state.angle) > 0 || Math.abs(state.velocity) > VELOCITY_EPSILON;
  if (!state.angle) return;
  for (const part of state.parts) {
    part.authored.copy(part.bone.quaternion);
    state.rotation.setFromAxisAngle(state.axis, state.angle * part.share);
    part.bone.quaternion.multiply(state.rotation);
    part.applied = true;
  }
}
