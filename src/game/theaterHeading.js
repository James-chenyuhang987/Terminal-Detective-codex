import { MAX_FRAME_DELTA } from './theaterWorld.js';

export const MAX_HEADING_SPEED = Math.PI * 4; // 720 degrees/second.
export const MAX_HEADING_ACCELERATION = Math.PI * 80 / 3; // 4800 degrees/second².
const HEADING_RESPONSE = 20;
const MAX_HEADING_STEP = 1 / 240;

const clamp = (value, bound) => Math.max(-bound, Math.min(bound, value));

function headingDifference(target, current, preferredSign) {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  // atan2 can choose either sign for an exact half-turn depending on tiny
  // input/collision rounding differences. Continue the last chosen turn.
  return Math.abs(Math.abs(difference) - Math.PI) < 1e-5
    ? Math.PI * preferredSign : difference;
}

/**
 * Turn toward collision-resolved travel with bounded angular acceleration.
 * A critically damped spring eases into the heading without overshooting a
 * steady target. The speed cap prevents a reversal becoming a one-frame spin.
 * Small local integration steps keep the response alike at different display
 * rates; they do not advance locomotion, the animation clock or game state.
 * Callers clear headingVelocity when movement is cancelled or stopped.
 */
export function advanceTheaterHeading(state, targetYaw, rawDelta, { reducedMotion = false } = {}) {
  const delta = Number.isFinite(rawDelta) ? Math.max(0, Math.min(rawDelta, MAX_FRAME_DELTA)) : 0;
  if (!delta || !Number.isFinite(targetYaw) || !Number.isFinite(state.rotationY)) return state;
  const start = state.rotationY;
  let velocity = Number.isFinite(state.headingVelocity) ? clamp(state.headingVelocity, MAX_HEADING_SPEED) : 0;
  const preferredSign = Math.abs(velocity) > .001 ? Math.sign(velocity) : (state.headingTurnSign || 1);
  const target = start + headingDifference(targetYaw, start, preferredSign);
  if (reducedMotion) {
    state.rotationY = target;
    state.headingVelocity = 0;
    state.turnRate = 0;
    return state;
  }

  const steps = Math.ceil(delta / MAX_HEADING_STEP);
  const step = delta / steps;
  for (let index = 0; index < steps; index++) {
    const difference = target - state.rotationY;
    const acceleration = clamp(HEADING_RESPONSE ** 2 * difference - 2 * HEADING_RESPONSE * velocity, MAX_HEADING_ACCELERATION);
    const nextVelocity = clamp(velocity + acceleration * step, MAX_HEADING_SPEED);
    state.rotationY += (velocity + nextVelocity) * .5 * step;
    velocity = nextVelocity;
  }
  state.headingVelocity = velocity;
  state.turnRate = (state.rotationY - start) / delta;
  if (Math.abs(velocity) > .001) state.headingTurnSign = Math.sign(velocity);
  return state;
}
