// Presentation data only: no private case fields, settlement, rewards or profile writes.
export const SCENE_ART = Object.freeze({
  office: { background: '#080d18', key: '#ffcf9a', accent: '#ffac50', fill: '#91abce', intensity: 1.51, fog: 24, rim: '#68b4ff', rimStrength: 2.5, practical: '#ffb762' },
  datacenter: { background: '#040b14', key: '#a8cfff', accent: '#56d7ff', fill: '#7890b6', intensity: 1.16, fog: 23, rim: '#39d9ff', rimStrength: 2.18, practical: '#ff7743' },
  lobby: { background: '#0d0c13', key: '#ffdcad', accent: '#ffbd70', fill: '#94a9c1', intensity: 1.46, fog: 26, rim: '#81bff7', rimStrength: 2.08, practical: '#ffa44c' },
  laboratory: { background: '#050e13', key: '#cbe3e2', accent: '#68dfc5', fill: '#7794b5', intensity: 1.32, fog: 24, rim: '#6ae5dc', rimStrength: 2.06, practical: '#ffb876' },
  balcony: { background: '#080c1c', key: '#a0b9ed', accent: '#ffb35f', fill: '#697dab', intensity: 1.12, fog: 43, rim: '#78c5ff', rimStrength: 2.35, practical: '#ff905e' },
});

const ACTIONS = new Set(['search_area', 'scan_environment', 'hack_terminal', 'reconstruct_timeline', 'analyze_evidence', 'cross_validate', 'interrogate', 'interrogate_npc', 'question_npc', 'recover']);
export function fieldProgress(state = {}) {
  const ids = Array.isArray(state.unlocked_clues) ? [...new Set(state.unlocked_clues.filter(id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id)))].slice(0, 32) : [];
  const action = typeof state.last_action === 'string' && ACTIONS.has(state.last_action) ? state.last_action : '';
  return { evidenceCount: ids.length, evidenceIds: ids, turn: Math.max(0, Math.min(9999, Number(state.turn_count) || 0)), terminalActive: ['hack_terminal', 'reconstruct_timeline'].includes(action), action };
}

/**
 * Count only already-public clues assigned to the active room. Hidden clue
 * entries are deliberately excluded from the 3D dressing layer.
 */
export function sceneEvidenceCount(caseData, zoneId, progress = {}) {
  const ids = new Set(Array.isArray(progress.evidenceIds) ? progress.evidenceIds : []);
  const dictionary = new Map((Array.isArray(caseData?.clue_dictionary) ? caseData.clue_dictionary : [])
    .filter(clue => typeof clue?.clue_id === 'string' && clue.unlock_turn === undefined)
    .map(clue => [clue.clue_id, clue]));
  const assigned = caseData?.zone_clue_map?.[zoneId];
  if (!Array.isArray(assigned)) return 0;
  return assigned.filter(clueId => dictionary.has(clueId) && ids.has(clueId)).length;
}

export function npcAppearance(caseId, npcId, role) {
  let seed = 2166136261;
  for (const letter of `${caseId}/${npcId}`) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619) >>> 0;
  const palette = role === 'security' ? ['#344251', '#3b4542', '#424054'] : role === 'scientist' ? ['#c7c5ae', '#acbbb4', '#bec2cc'] : ['#784652', '#526275', '#77614d'];
  return { coat: palette[seed % palette.length], phase: (seed % 997) / 997 * 2, stature: 0.98 + ((seed >>> 8) % 5) * .01 };
}

const DEMEANORS = Object.freeze({
  calm: Object.freeze({ headPitch: 0, bodyPitch: 0, hesitation: 0 }),
  shaken: Object.freeze({ headPitch: .06, bodyPitch: .025, hesitation: .018 }),
  broken: Object.freeze({ headPitch: .14, bodyPitch: .055, hesitation: .025 }),
});
// Only the already-visible emotion level influences posture; it implies no guilt or truth.
export function npcDemeanor(level) {
  return Object.hasOwn(DEMEANORS, level) ? DEMEANORS[level] : DEMEANORS.calm;
}

/** Keep the view outside open cutaway walls; actual geometry still constrains the lens. */
export function fieldFraming({ position, yaw, pitch, aspect = 1.6, contact = null, focus = null, overview = false, actorYaw = undefined }, output = { target: [0, 0, 0] }) {
  const target = output.target;
  target[0] = position[0]; target[1] = 1.16; target[2] = position[2];
  output.yaw = yaw;
  // Lower eye line in exploration keeps walls, people and the next
  // interaction in view without changing the orbit saved in the run.
  output.pitch = .23 + (pitch - .35) * .89;
  output.distance = aspect < .85 ? 5.9 : aspect < 1.3 ? 5.25 : 4.65;
  if (overview && Number.isFinite(actorYaw)) {
    // The briefing sees the same detective from a three-quarter angle. Frame
    // the face to the left of the dossier without turning the playable actor.
    const portrait = aspect < 1.1;
    output.yaw = actorYaw - .83;
    output.pitch = .17;
    output.distance = portrait ? 1.68 : 1.22;
    const offset = portrait ? 0 : Math.min(.46, aspect * .18);
    target[0] += Math.cos(output.yaw) * offset;
    target[1] = portrait ? 1.49 : 1.31;
    target[2] -= Math.sin(output.yaw) * offset;
  } else if (overview) {
    target[0] = 0; target[1] = .8; target[2] = -.8;
    output.yaw = .2; output.pitch = .39; output.distance = aspect < 1 ? 12.2 : 9.2;
  } else if (contact) {
    const dx = position[0] - contact.position[0];
    const dz = position[2] - contact.position[2];
    const separation = Math.hypot(dx, dz);
    target[0] = contact.position[0]; target[1] = 1.25; target[2] = contact.position[2];
    if (separation < 3.2) { target[0] = (target[0] + position[0]) / 2; target[2] = (target[2] + position[2]) / 2; }
    output.yaw = separation > .1 ? Math.atan2(dx, dz) + .85 : contact.rotationY + .65;
    output.pitch = .18; output.distance = aspect < 1 ? 4.5 : Math.max(2.75, Math.min(separation, 3) + 1.15);
  } else if (focus) {
    // Keep the collision origin above the inspection tray/core rather than inside it.
    target[0] = focus[0]; target[1] = focus[1] + .32; target[2] = focus[2];
    // Portrait inspection looks over the actor's shoulder and down onto the
    // work surface, keeping the detective's head out of the evidence view.
    output.yaw = Math.atan2(position[0] - focus[0], position[2] - focus[2]) + (aspect < 1 ? .75 : .38);
    output.pitch = aspect < 1 ? .65 : .39;
    output.distance = aspect < 1 ? 3.85 : 2.85;
  }
  if ((contact || focus) && aspect > 1.2) {
    // The shared investigation panel occupies the right side of a wide viewport.
    target[0] += Math.cos(output.yaw) * .85;
    target[2] -= Math.sin(output.yaw) * .85;
  }
  return output;
}

/** Room-local bearing in the same +Z-forward convention used by the camera.
 * Only an explicitly published target in the loaded room can be tracked.
 */
export function fieldBearing(position, yaw, targets, goalId) {
  if (!goalId || !Number.isFinite(yaw) || !Array.isArray(targets)) return null;
  const index = targets.findIndex(item => item.id === goalId && !item.completed);
  if (index < 0) return null;
  const target = targets[index];
  const dx = target.position[0] - position[0];
  const dz = target.position[2] - position[2];
  const meters = Math.hypot(dx, dz);
  if (!Number.isFinite(meters)) return null;
  const bearing = Math.atan2(dx, -dz) + yaw;
  const angle = Math.atan2(Math.sin(bearing), Math.cos(bearing)) * 180 / Math.PI;
  return {
    number: String(index + 1).padStart(2, '0'),
    meters: meters.toFixed(1),
    angle: Math.round(angle),
    near: meters <= target.radius,
  };
}
