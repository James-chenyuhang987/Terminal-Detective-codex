import { Quaternion, Vector3 } from 'three';
import { MAX_FRAME_DELTA } from './theaterWorld.js';

const MAX_CORRECTION = .3;
const RELEASE_RATE = 22;
const MAX_EXTENSION = .995;
const EPSILON = 1e-8;

function findBone(model, name, side) {
  return model.getObjectByName(`${name}.${side}`) || model.getObjectByName(`${name}${side}`);
}

/** Owned per-avatar scratch state; loaded skeletons and clip data remain shared. */
export function createFootPlant(model) {
  const legs = ['L', 'R'].map((side, index) => ({
    side: index ? 'right' : 'left',
    thigh: findBone(model, 'Thigh', side),
    shin: findBone(model, 'Shin', side),
    foot: findBone(model, 'Foot', side),
    active: false,
    applied: false,
    anchor: new Vector3(),
    correction: new Vector3(),
    authoredThigh: new Quaternion(),
    authoredShin: new Quaternion(),
    authoredFoot: new Quaternion(),
  })).filter(leg => leg.thigh?.isBone && leg.shin?.isBone && leg.foot?.isBone
    && leg.shin.parent === leg.thigh && leg.foot.parent === leg.shin);
  return {
    model, legs, needsUpdate: false,
    hip: new Vector3(), knee: new Vector3(), ankle: new Vector3(),
    target: new Vector3(), direction: new Vector3(), pole: new Vector3(),
    authoredDirection: new Vector3(), solvedKnee: new Vector3(),
    from: new Vector3(), to: new Vector3(),
    footRotation: new Quaternion(), worldRotation: new Quaternion(),
    parentRotation: new Quaternion(), rotation: new Quaternion(),
  };
}

/** Remove our previous solve before the mixer evaluates (even a held phase). */
export function resetFootPlant(plant) {
  if (!plant) return;
  let changed = false;
  for (const leg of plant.legs) {
    if (!leg.applied) continue;
    leg.thigh.quaternion.copy(leg.authoredThigh);
    leg.shin.quaternion.copy(leg.authoredShin);
    leg.foot.quaternion.copy(leg.authoredFoot);
    leg.applied = false;
    changed = true;
  }
  if (changed) plant.model.updateWorldMatrix(true, true);
}

function aimBone(plant, bone, origin, childPosition, destination) {
  plant.from.subVectors(childPosition, origin).normalize();
  plant.to.subVectors(destination, origin).normalize();
  plant.rotation.setFromUnitVectors(plant.from, plant.to);
  bone.getWorldQuaternion(plant.worldRotation);
  plant.worldRotation.premultiply(plant.rotation);
  bone.parent.getWorldQuaternion(plant.parentRotation).invert();
  bone.quaternion.copy(plant.parentRotation).multiply(plant.worldRotation);
  bone.updateWorldMatrix(false, true);
}

/**
 * Correct only the current flat-contact ankle in world X/Z. Authored height and
 * foot orientation retain heel/toe roll and the existing sole-grounding model.
 * Call after the mixer, actor transform and model foot lock; before grounding.
 * Call resetFootPlant before the mixer, including when its phase is held.
 *
 * The two-bone solve uses real segment lengths and the authored knee plane.
 * Unreachable anchors slide within a 99.5% reach envelope rather than stretching
 * bones or snapping a straight knee. On toe-off the residual correction fades
 * in world space, while the authored foot can begin its recovery immediately.
 */
export function updateFootPlant(plant, animation, { delta = 0, enabled = true, stationary = false } = {}) {
  if (!plant?.model || animation?.footwork) return;
  const elapsed = Number.isFinite(delta) ? Math.max(0, Math.min(delta, MAX_FRAME_DELTA)) : 0;
  if (!elapsed) return;
  plant.model.updateWorldMatrix(true, true);
  plant.needsUpdate = false;
  const contact = animation?.contact;
  const support = enabled && !stationary && contact?.safe && !contact.double && animation.walkWeight > .05
    ? contact.support : null;
  for (const leg of plant.legs) {
    leg.thigh.getWorldPosition(plant.hip);
    leg.shin.getWorldPosition(plant.knee);
    leg.foot.getWorldPosition(plant.ankle);
    const active = support === leg.side;
    if (active) {
      if (!leg.active) leg.anchor.copy(plant.ankle).add(leg.correction);
      leg.correction.subVectors(leg.anchor, plant.ankle);
      leg.correction.y = 0;
      leg.correction.clampLength(0, MAX_CORRECTION);
    } else {
      leg.correction.multiplyScalar(enabled ? Math.exp(-RELEASE_RATE * elapsed) : 0);
    }
    leg.active = active;
    if (leg.correction.lengthSq() < EPSILON ** 2) {
      leg.correction.set(0, 0, 0);
      continue;
    }
    const upperLength = plant.hip.distanceTo(plant.knee);
    const lowerLength = plant.knee.distanceTo(plant.ankle);
    if (upperLength < EPSILON || lowerLength < EPSILON) continue;
    const maxReach = (upperLength + lowerLength) * MAX_EXTENSION;
    plant.target.copy(plant.ankle).add(leg.correction);
    // Preserve the authored ankle height while constraining horizontal reach.
    const vertical = plant.target.y - plant.hip.y;
    const horizontalReach = Math.sqrt(Math.max(0, maxReach ** 2 - vertical ** 2));
    plant.direction.subVectors(plant.target, plant.hip);
    const horizontal = Math.hypot(plant.direction.x, plant.direction.z);
    if (horizontal > horizontalReach && horizontal > EPSILON) {
      const scale = horizontalReach / horizontal;
      plant.target.x = plant.hip.x + plant.direction.x * scale;
      plant.target.z = plant.hip.z + plant.direction.z * scale;
    }
    // A model already outside the reachable vertical envelope has no safe
    // horizontal-only solve. Leave the authored pose intact for that frame.
    if (Math.abs(vertical) >= maxReach) continue;
    plant.direction.subVectors(plant.target, plant.hip);
    const reach = plant.direction.length();
    if (reach < Math.abs(upperLength - lowerLength) + EPSILON) continue;
    plant.direction.multiplyScalar(1 / reach);
    plant.authoredDirection.subVectors(plant.ankle, plant.hip).normalize();
    plant.pole.subVectors(plant.knee, plant.hip);
    plant.pole.addScaledVector(plant.authoredDirection, -plant.pole.dot(plant.authoredDirection));
    plant.pole.addScaledVector(plant.direction, -plant.pole.dot(plant.direction));
    if (plant.pole.lengthSq() < EPSILON) continue;
    plant.pole.normalize();
    const along = (upperLength ** 2 - lowerLength ** 2 + reach ** 2) / (2 * reach);
    const bend = Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2));
    plant.solvedKnee.copy(plant.hip).addScaledVector(plant.direction, along).addScaledVector(plant.pole, bend);
    leg.correction.subVectors(plant.target, plant.ankle);
    leg.authoredThigh.copy(leg.thigh.quaternion);
    leg.authoredShin.copy(leg.shin.quaternion);
    leg.authoredFoot.copy(leg.foot.quaternion);
    leg.applied = true;
    plant.needsUpdate = true;
    leg.foot.getWorldQuaternion(plant.footRotation);
    aimBone(plant, leg.thigh, plant.hip, plant.knee, plant.solvedKnee);
    leg.shin.getWorldPosition(plant.knee);
    leg.foot.getWorldPosition(plant.ankle);
    aimBone(plant, leg.shin, plant.knee, plant.ankle, plant.target);
    leg.foot.parent.getWorldQuaternion(plant.parentRotation).invert();
    leg.foot.quaternion.copy(plant.parentRotation).multiply(plant.footRotation);
    leg.foot.updateWorldMatrix(false, true);
  }
}
