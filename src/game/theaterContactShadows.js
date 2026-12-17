import { Matrix4, Vector3 } from 'three';

// The exported sole is flat between the same heel and toe pivots as the gait
// solver. Bind these positions in foot space once, then sample the displayed
// skeleton after locking, grounding and the camera-relative turn.
export function createContactShadows(model) {
  const skin = model.getObjectByProperty('isSkinnedMesh', true)?.skeleton;
  if (!skin) return null;
  const feet = [];
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'FootL' : 'FootR';
    const index = skin.bones.findIndex(bone => bone.name.replace('.', '') === name);
    if (index < 0) return null;
    const toFoot = skin.boneInverses[index];
    feet.push({
      bone: skin.bones[index],
      heel: new Vector3(.112 * side, 0, -.0695).applyMatrix4(toFoot),
      toe: new Vector3(.112 * side, 0, .1835).applyMatrix4(toFoot),
      localHeel: new Vector3(), localToe: new Vector3(),
      x: 0, z: 0, yaw: 0, opacity: 0, spread: 1,
    });
  }
  return { inverse: new Matrix4(), footMatrix: new Matrix4(), feet };
}

export function updateContactShadows(state, parentWorld) {
  state.inverse.copy(parentWorld).invert();
  for (const foot of state.feet) {
    state.footMatrix.multiplyMatrices(state.inverse, foot.bone.matrixWorld);
    const heel = foot.localHeel.copy(foot.heel).applyMatrix4(state.footMatrix);
    const toe = foot.localToe.copy(foot.toe).applyMatrix4(state.footMatrix);
    // Contact migrates from the heel to the ball as the sole rolls. A lifted
    // foot casts a wider, fainter shadow and never drags the actor with it.
    const height = Math.max(0, Math.min(heel.y, toe.y));
    const weight = .5 + .29 * Math.tanh((heel.y - toe.y) * 25);
    foot.x = heel.x + (toe.x - heel.x) * weight;
    foot.z = heel.z + (toe.z - heel.z) * weight;
    foot.yaw = Math.atan2(toe.x - heel.x, toe.z - heel.z);
    foot.opacity = .94 * Math.exp(-height * 17);
    foot.spread = 1 + Math.min(.6, height * 4);
  }
  return state.feet;
}
