import { AnimationClip, AnimationMixer, Object3D, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
import { SURVEY_WALK_SPEED, WALK_SPEED } from './theaterWorld.js';

export const SURVEY_WALK_DURATION = 1.2;
export const SURVEY_WALK_STRIDE = SURVEY_WALK_SPEED * SURVEY_WALK_DURATION;
const SAMPLES = 120;
const clipCache = new WeakMap();
const sprintCache = new WeakMap();
const lowerTrack = track => /^(?:Root|Hips|(?:Coat(?:Tip)?|Thigh|Shin|Foot)\.?[LR])\./.test(track.name);
const wrap = phase => ((phase % 1) + 1) % 1;
const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * t * (t * (6 * t - 15) + 10);
};

function septic(start, end, startVelocity, endVelocity, t) {
  const d = end - start - startVelocity;
  const v = endVelocity - startVelocity;
  return start + startVelocity * t + (35 * d - 15 * v) * t ** 4
    + (-84 * d + 39 * v) * t ** 5 + (70 * d - 34 * v) * t ** 6 + (-20 * d + 10 * v) * t ** 7;
}

function footTarget(phase, stance) {
  const stride = SURVEY_WALK_STRIDE;
  if (phase <= stance) return [stride * (stance / 2 - phase), 0];
  const u = (phase - stance) / (1 - stance);
  const ratio = stride / WALK_SPEED;
  const start = -stride * stance / 2;
  const end = stride * stance / 2;
  const velocity = -stride * (1 - stance);
  let z;
  if (u <= .22) z = septic(start, -.235 * ratio, velocity * .22, 1.15 * ratio * .22, u / .22);
  else if (u <= .72) z = septic(-.235 * ratio, .19 * ratio, 1.15 * ratio * .50, .75 * ratio * .50, (u - .22) / .50);
  else z = septic(.19 * ratio, end, .75 * ratio * .28, velocity * .28, (u - .72) / .28);
  let lift;
  if (u <= .22) lift = septic(0, .044, 0, 0, u / .22);
  else if (u <= .36) lift = septic(.044, .039, 0, 0, (u - .22) / .14);
  else if (u <= .55) lift = .039;
  else lift = septic(.039, 0, 0, 0, (u - .55) / .45);
  return [z, lift];
}

function footPitch(phase, { stance, heelEnd, toeStart }) {
  if (phase <= heelEnd) return .1152 * (1 - smooth(phase / heelEnd));
  if (phase <= toeStart) return 0;
  if (phase <= stance) return -.1512 * smooth((phase - toeStart) / (stance - toeStart));
  const u = (phase - stance) / (1 - stance);
  if (u <= .22) return -.1512;
  if (u <= .55) return -.1512 * (1 - smooth((u - .22) / .33));
  return .1152 * smooth((u - .55) / .45);
}

function supportRise(phase) {
  const bump = value => {
    const p = wrap(value);
    if (p <= .08 || p > .48) return 0;
    if (p <= .20) return septic(0, 1, 0, 0, (p - .08) / .12);
    if (p <= .34) return 1;
    return septic(1, 0, 0, 0, (p - .34) / .14);
  };
  return .018 * (bump(phase) ** 6 + bump(phase + .5) ** 6) ** (1 / 6);
}

/** Copy only the lower bone hierarchy; meshes and their geometry are never cloned. */
function lowerSkeleton(model, tracks) {
  const required = new Set(tracks.map(track => track.name.split('.')[0]));
  const originals = new Map();
  model.traverse(node => { if (node.isBone && required.has(node.name)) originals.set(node.name, node); });
  const nodes = new Set();
  for (const bone of originals.values()) for (let node = bone; node && node !== model; node = node.parent) nodes.add(node);
  const root = new Object3D();
  const copies = new Map([[model, root]]);
  const copy = node => {
    if (copies.has(node)) return copies.get(node);
    const result = node.clone(false);
    copies.set(node, result);
    copy(node.parent).add(result);
    return result;
  };
  for (const node of nodes) copy(node);
  return { root, bones: new Map([...originals].map(([name, bone]) => [name, copies.get(bone)])) };
}

/**
 * Bake once while the detective loads, using a small independent bone chain.
 * The source GLB's Walk, skeleton and shared geometry remain untouched. Older
 * rigs and other roles simply keep their original movement clips.
 */
export function createSurveyWalkClip(model, walk, gait = {}) {
  return bakeLowerBody(model, walk, gait, false);
}

/**
 * Heel recovery for a quick indoor run. Keep the exact source contact keys
 * and pelvis motion. Only the swinging leg changes, so a mid-step pace change
 * cannot pull the supporting heel or toe off its existing world anchor.
 */
export function createSprintRecoveryClip(model, walk, gait = {}) {
  return bakeLowerBody(model, walk, gait, true);
}

function bakeLowerBody(model, walk, gait, sprint) {
  const cache = sprint ? sprintCache : clipCache;
  const duration = sprint ? walk?.duration : SURVEY_WALK_DURATION;
  const samples = sprint ? 240 : SAMPLES;
  if (!walk || !model.getObjectByName('detective_rig') || !model.getObjectByName('Chest') || !model.getObjectByName('Neck')) return null;
  const profile = { stance: .56, heelEnd: .10, toeStart: .40, ...gait };
  if (Math.abs(profile.stance - .56) > .001 || Math.abs(profile.heelEnd - .10) > .001 || Math.abs(profile.toeStart - .40) > .001) return null;
  const cached = cache.get(walk);
  if (cached) return cached;
  const sourceTracks = walk.tracks.filter(lowerTrack);
  const { root, bones } = lowerSkeleton(model, sourceTracks);
  const bone = (name, side = '') => bones.get(`${name}${side}`) || bones.get(`${name}.${side}`);
  const hips = bone('Hips');
  const legs = ['L', 'R'].map(side => ({ side, thigh: bone('Thigh', side), shin: bone('Shin', side), foot: bone('Foot', side),
    upperLength: 0, lowerLength: 0, restRotation: new Quaternion(), restPosition: new Vector3() }));
  if (!hips || legs.some(leg => !leg.thigh || leg.shin?.parent !== leg.thigh || leg.foot?.parent !== leg.shin)) return null;
  root.updateMatrixWorld(true);
  const restHip = hips.position.clone();
  const restHipsRotation = hips.quaternion.clone();
  for (const leg of legs) {
    leg.upperLength = leg.shin.position.length();
    leg.lowerLength = leg.foot.position.length();
    leg.foot.getWorldQuaternion(leg.restRotation);
    leg.foot.getWorldPosition(leg.restPosition);
    if (Math.abs(leg.restPosition.y - .145) > .002 || Math.abs(leg.restPosition.x) < .10) return null;
  }
  const source = new AnimationMixer(root);
  source.clipAction(new AnimationClip('Locomotion source', walk.duration, sourceTracks)).play();
  const times = new Float32Array(samples + 1);
  const replacements = new Map();
  const positionValues = new Float32Array((samples + 1) * 3);
  replacements.set(`${hips.name}.position`, positionValues);
  const rotationBones = [hips, ...legs.flatMap(leg => [leg.thigh, leg.shin, leg.foot])];
  for (const item of rotationBones) replacements.set(`${item.name}.quaternion`, new Float32Array((samples + 1) * 4));
  const hip = new Vector3(), knee = new Vector3(), ankle = new Vector3(), target = new Vector3();
  const direction = new Vector3(), pole = new Vector3(), solvedKnee = new Vector3();
  const from = new Vector3(), to = new Vector3(), contact = new Vector3();
  const rotation = new Quaternion(), world = new Quaternion(), parent = new Quaternion(), roll = new Quaternion();
  const axis = new Vector3(1, 0, 0);
  const aim = (item, origin, child, destination) => {
    rotation.setFromUnitVectors(from.subVectors(child, origin).normalize(), to.subVectors(destination, origin).normalize());
    item.getWorldQuaternion(world).premultiply(rotation);
    item.parent.getWorldQuaternion(parent).invert();
    item.quaternion.copy(parent).multiply(world);
    item.updateWorldMatrix(false, true);
  };
  for (let frame = 0; frame <= samples; frame++) {
    // Sampling phase zero again gives a bit-identical loop seam.
    const phase = frame === samples ? 0 : frame / samples;
    source.setTime(phase * walk.duration);
    if (!sprint) {
      hips.position.x *= .5;
      hips.position.y = restHip.y - .060 - .004 * Math.cos(phase * Math.PI * 4) + supportRise(phase);
      hips.quaternion.slerp(restHipsRotation, .4);
    }
    root.updateMatrixWorld(true);
    for (const leg of legs) {
      const cycle = wrap(phase + (leg.side === 'R' ? .5 : 0));
      if (sprint && cycle <= profile.stance) continue;
      leg.thigh.getWorldPosition(hip);
      leg.shin.getWorldPosition(knee);
      leg.foot.getWorldPosition(ankle);
      if (sprint) {
        const u = (cycle - profile.stance) / (1 - profile.stance);
        // Smooth velocity and acceleration at toe-off and heel strike. The
        // heel trails the knee in recovery, then the shin unfolds to land.
        const fold = smooth(u / .34) * smooth((.89 - u) / .55);
        const drive = smooth((u - .19) / .43) * smooth((1 - u) / .38);
        target.copy(ankle);
        target.z += -.067 * fold + .026 * drive;
        target.y += .097 * fold + .026 * drive;
        leg.foot.getWorldQuaternion(world);
        roll.setFromAxisAngle(axis, .245 * fold - .043 * drive).multiply(world);
      } else {
        const [z, lift] = footTarget(cycle, profile.stance);
        const pitch = footPitch(cycle, profile);
        const edge = pitch >= 0 ? -.0695 : .1835;
        roll.setFromAxisAngle(axis, -pitch);
        contact.set(0, -leg.restPosition.y, edge).applyQuaternion(roll);
        target.set(leg.restPosition.x, -contact.y + lift, z + edge - contact.z);
        roll.multiply(leg.restRotation);
      }
      direction.subVectors(target, hip);
      const reach = direction.length();
      if (reach >= leg.upperLength + leg.lowerLength || reach < Math.abs(leg.upperLength - leg.lowerLength)) return null;
      direction.multiplyScalar(1 / reach);
      pole.set(0, 0, 1).addScaledVector(direction, -direction.z).normalize();
      const along = (leg.upperLength ** 2 - leg.lowerLength ** 2 + reach ** 2) / (2 * reach);
      solvedKnee.copy(hip).addScaledVector(direction, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, leg.upperLength ** 2 - along ** 2)));
      aim(leg.thigh, hip, knee, solvedKnee);
      leg.shin.getWorldPosition(knee);
      leg.foot.getWorldPosition(ankle);
      aim(leg.shin, knee, ankle, target);
      leg.foot.parent.getWorldQuaternion(parent).invert();
      leg.foot.quaternion.copy(parent).multiply(roll);
      leg.foot.updateWorldMatrix(false, true);
    }
    times[frame] = frame / samples * duration;
    hips.position.toArray(positionValues, frame * 3);
    for (const item of rotationBones) item.quaternion.toArray(replacements.get(`${item.name}.quaternion`), frame * 4);
  }
  source.stopAllAction();
  source.uncacheRoot(root);
  const tracks = sourceTracks.map(track => {
    const values = replacements.get(track.name);
    if (values) return track.name.endsWith('.position')
      ? new VectorKeyframeTrack(track.name, times, values)
      : new QuaternionKeyframeTrack(track.name, times, values);
    const result = track.clone();
    result.times = result.times.map(time => time / walk.duration * duration);
    return result;
  });
  const result = new AnimationClip(sprint ? 'SprintRecovery' : 'SurveyWalk', duration, tracks);
  cache.set(walk, result);
  return result;
}
