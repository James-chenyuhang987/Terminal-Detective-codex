import { Quaternion, Vector3 } from 'three';
import { advancePoseBlend, createPoseBlend } from './theaterBlend.js';

const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const ease = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
const BLINK_INTERVALS = [3.64, 2.83, 4.72, 3.13, 5.08];

/** Optional controls on the field detective. A clip viewer or an older
 * skeleton can continue using the authored gaze and lids by themselves. */
export function createWalkExpression(model) {
  const lids = model.getObjectByName('Eyelids');
  const rim = model.getObjectByName('UpperLids');
  const halves = ['L', 'R'].map((suffix, i) => ({
    side: i ? 1 : -1,
    iris: model.getObjectByName('Iris' + suffix), brow: model.getObjectByName('Brow' + suffix),
    lip: model.getObjectByName('LipCorner' + suffix),
    irisHome: new Vector3(), browHome: new Vector3(), lipHome: new Vector3(), browAngle: new Quaternion(),
  }));
  if (!lids?.isBone || !rim?.isBone || halves.some(h => h.iris?.parent !== lids || !h.brow?.isBone || !h.lip?.isBone)) return null;
  return {
    halves, lids, rim, lidHome: new Vector3(), rimHome: new Vector3(),
    aperture: 1, applied: false, blinkIn: 1.86, blinkIndex: 0,
    gazeX: createPoseBlend(), gazeY: createPoseBlend(), attention: createPoseBlend(),
    subject: null, sinceLook: 3, yaw: 0, pitch: 0,
  };
}

export function resetWalkExpression(face) {
  if (!face?.applied) return;
  face.lids.position.copy(face.lidHome);
  face.rim.position.copy(face.rimHome);
  face.lids.scale.y = face.aperture;
  for (const h of face.halves) {
    h.iris.position.copy(h.irisHome);
    h.brow.position.copy(h.browHome);
    h.brow.quaternion.copy(h.browAngle);
    h.lip.position.copy(h.lipHome);
  }
  face.applied = false;
}

export function clearWalkExpression(face) {
  if (!face) return;
  resetWalkExpression(face);
  face.subject = null;
  face.sinceLook = 3;
  face.yaw = face.pitch = 0;
  for (const axis of [face.gazeX, face.gazeY, face.attention]) axis.weight = axis.velocity = 0;
  // A blink interrupted by a dialogue must not resume half closed.
  if (face.blinkIn <= 0) face.blinkIn = 1.4;
}

// Asymmetric close, short hold, slower opening. Keep time across short key
// taps and pace changes. The underlying Idle and Talk have their own blinks.
function blink(face, delta) {
  face.blinkIn -= delta;
  const elapsed = -face.blinkIn;
  if (elapsed >= .23) {
    face.blinkIn += BLINK_INTERVALS[face.blinkIndex];
    face.blinkIndex = (face.blinkIndex + 1) % BLINK_INTERVALS.length;
  }
  return ease(elapsed / .072) * ease((.23 - elapsed) / .14);
}

/** Eyes acquire a subject before the slower neck/chest springs in survey
 * motion respond. One glance per approach avoids swapping between two desks
 * every frame. A turn takes precedence over attending to the room. */
export function updateWalkExpression(face, delta, field, focus, scan) {
  if (!face || !field?.active) {
    if (face && field) clearWalkExpression(face);
    return null;
  }
  const { effort, movingTime, survey, run, look } = field;
  const weight = effort * (1 - run);
  const visible = Number.isFinite(focus?.yaw) && Math.abs(focus.yaw) <= Math.PI / 3 && Number.isFinite(focus.pitch);
  const subject = visible ? focus.subject ?? focus : null;
  face.sinceLook += delta;
  if (subject && subject !== face.subject && face.sinceLook > 2.6 && weight > .8 && Math.abs(look) < .25) {
    face.subject = subject;
    face.sinceLook = 0;
  }
  const elapsed = face.sinceLook;
  const inspect = subject && subject === face.subject && elapsed < 1.18 + .83 * survey;
  const free = ease((elapsed - 2.12) / .65);
  const attention = weight * (1 - Math.abs(look));
  const envelope = ease((elapsed - .08) / .14) * ease((1.18 + .83 * survey - elapsed) / .45);
  const yaw = inspect ? clamp(focus.yaw, -.45, .45) * envelope : scan.yaw * free;
  const pitch = inspect ? clamp(focus.pitch, -.08, .21) * envelope : scan.pitch * free;
  const headShare = (.35 + .50 * survey) * attention;
  face.yaw = yaw * headShare;
  face.pitch = pitch * headShare;
  const interest = advancePoseBlend(face.attention, inspect ? envelope : .5 * free * Math.hypot(yaw, pitch), 12, delta);
  // An initial eye movement settles into a smaller eccentricity once the
  // head catches up. Keep a little independent motion between observations.
  const drift = .12 * Math.tanh(3 * Math.sin(movingTime * 2.09)) * (1 - interest);
  const horizontal = 2.7 * yaw * attention * (1 - .45 * interest) + .9 * look + drift;
  const vertical = -4.8 * pitch * attention + .15 * Math.sin(1.34 * movingTime);
  const dx = .0028 * advancePoseBlend(face.gazeX, clamp(horizontal, -1, 1), 48, delta) * weight;
  const dy = .00058 * advancePoseBlend(face.gazeY, clamp(vertical, -1, 1), 38, delta) * weight;
  const closure = blink(face, delta);
  face.lidHome.copy(face.lids.position);
  face.rimHome.copy(face.rim.position);
  face.aperture = face.lids.scale.y;
  face.lids.scale.y *= 1 - weight * (.078 + .045 * interest + .018 * Math.sin(movingTime * 2.6)
    + closure * (.84 - .045 * interest));
  // Retain the authored fraction of an Idle blink during a crossfade.
  // Lower the lash without thinning it, then tuck the aperture under it.
  const shut = face.aperture - face.lids.scale.y;
  face.rim.position.y -= .0083 * shut;
  face.lids.position.y -= .0021 * shut;
  face.lids.position.z -= .006 * (ease((.30 - face.lids.scale.y) / .18) - ease((.30 - face.aperture) / .18));
  for (const h of face.halves) {
    h.irisHome.copy(h.iris.position);
    h.browHome.copy(h.brow.position);
    h.browAngle.copy(h.brow.quaternion);
    h.lipHome.copy(h.lip.position);
    // Follow the shallow surface of the eye. Both irises and their highlights
    // inherit lid compression, so a blink cannot leave a detached pupil.
    h.iris.position.x += dx;
    h.iris.position.y += dy;
    h.iris.position.z -= h.side * dx * .31;
    const near = h.side * face.gazeX.weight;
    const breath = Math.sin(1.56 * movingTime + .34 * h.side);
    h.brow.position.y += weight * (.00055 * breath + (.00155 + .0014 * near) * interest - .0009 * closure);
    h.brow.position.z += weight * .00068 * interest;
    h.brow.rotateZ(h.side * weight * (.039 * interest - .029 * breath - .049));
    h.lip.position.y += weight * (.00165 + .00059 * breath + .00072 * near - .00087 * interest);
  }
  face.applied = true;
  return face;
}
