import { Matrix4, Quaternion, Vector3 } from 'three';
import { createPoseBlend, advancePoseBlend } from './theaterBlend.js';
import { WALK_SPEED, SPRINT_SPEED } from './theaterWorld.js';

// All distances are metres. A step is half a cycle. A phase of zero marks
// left heel contact and .5 marks right heel contact.
const TAU = 2 * Math.PI;
// Bind-space measurements of the v9 detective and boot contact edges.
const HIP_HEIGHT = .96;
const ANKLE_HEIGHT = .145;
const HEEL = -.0695;
const TOE = .1835;
const WALK_STRIDE = 1.27;
const stanceLength = state => .55 + .026 * state.survey - .132 * state.run;
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const mix = (a, b, t) => a + (b - a) * t;
const softMin = (a, b, margin) => Math.min(a, b)
  - (margin > 0 ? Math.max(0, margin - Math.abs(a - b)) ** 2 / (4 * margin) : 0);
const wrap = value => value - Math.floor(value);
const angle = value => Math.atan2(Math.sin(value), Math.cos(value));
const ease = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const follow = (current, goal, rate, dt) => mix(current, goal, -Math.expm1(-rate * dt));

function sole() {
  return { x: 0, z: 0, yaw: 0, pitch: 0, lift: 0 };
}

function makeLeg(model, skin, side) {
  const bone = name => model.getObjectByName(name + (side < 0 ? 'L' : 'R'));
  const thigh = bone('Thigh'), shin = bone('Shin'), foot = bone('Foot');
  if (!thigh || shin?.parent !== thigh || foot?.parent !== shin) return null;
  const bind = skin.boneInverses[skin.bones.indexOf(foot)];
  if (!bind) return null;
  // The armature's rest frame is +Y up, +Z forward. The exported leg
  // joints have their local +Y along the segment. Reject other conventions.
  if (Math.abs(thigh.position.x - side * .112) > .002 ||
      Math.abs(shin.position.y - .410) > .002 || Math.abs(foot.position.y - .405) > .002) return null;
  return {
    thigh, shin, foot, side, home: thigh.position.x,
    upper: shin.position.length(), lower: foot.position.length(),
    // The mixer can be recreated with a pose already displayed.
    bindFoot: new Quaternion().setFromRotationMatrix(bind.clone().invert()).normalize(),
    yaw: 0, localX: 0, localZ: 0, clearance: 0,
    pose: sole(), from: sole(), landing: sole(), velocity: { x: 0, z: 0, pitch: 0, lift: 0 },
    hip: new Vector3(), ankle: new Vector3(),
    swinging: false, first: false, phase: 0, startPhase: 0, stance: .55, delay: 0, duration: 0, touchdown: 0,
  };
}

/** Each detective owns two world-space footprints and a scratch IK chain.
 * The caller supplies the collision-resolved actor. We never write to it.
 */
export function createFootwork(model, actor) {
  if (!actor?.position || !Number.isFinite(actor.rotationY) || !model.getObjectByName('detective_rig')) return null;
  const skin = model.getObjectByProperty('isSkinnedMesh', true)?.skeleton;
  if (!skin) return null;
  const hips = model.getObjectByName('Hips');
  const legs = [makeLeg(model, skin, -1), makeLeg(model, skin, 1)];
  if (!hips || legs.some(leg => !leg || leg.thigh.parent !== hips)) return null;
  const body = ['Spine', 'Chest', 'Neck', 'Head'].map(name => model.getObjectByName(name));
  const arms = ['L', 'R'].map((suffix, index) => {
    const joint = name => model.getObjectByName(name + suffix);
    return {
      side: index ? 1 : -1, shoulder: joint('Clavicle'), upper: joint('UpperArm'), forearm: joint('Forearm'),
      sleeve: joint('Elbow'), wrist: joint('Hand'), fingers: joint('Fingers'),
    };
  });
  if (!body.every(Boolean) || arms.some(arm => !arm.upper || !arm.forearm || !arm.sleeve)) return null;
  const bones = [hips, ...body, ...legs.flatMap(leg => [leg.thigh, leg.shin, leg.foot]),
    ...arms.flatMap(arm => [arm.shoulder, arm.upper, arm.forearm, arm.sleeve, arm.wrist, arm.fingers].filter(Boolean))];
  return {
    actor, legs, hips, body, arms, bones, saved: bones.map(() => new Quaternion()), savedPosition: new Vector3(),
    applied: false, active: false, moving: false, phase: 0, bodyPhase: 0, phaseOffset: 0,
    cadence: 0, stopPhase: 0, armDrive: 1, movingTime: 0,
    elapsed: 0, stopDuration: 0, startHeight: 0, startBalance: 0, restarting: false,
    yaw: actor.rotationY, lag: 0, corner: 0, centre: 0, x: actor.position[0], z: actor.position[2],
    stride: WALK_STRIDE, run: 0, survey: 0, sprintBlend: createPoseBlend(), surveyBlend: createPoseBlend(),
    travel: 0, effort: 0, look: 0, bank: 0, press: 0,
    support: 'double', balance: 0, height: 0, heightLimit: HIP_HEIGHT, stopHeight: 0, stopBalance: 0, stopEffort: 0,
    stopSide: 0, stopPress: 0, absorb: 0, heightSpeed: 0, balanceSpeed: 0,
    direction: new Vector3(), pole: new Vector3(), axis: new Vector3(), cross: new Vector3(),
    basis: new Matrix4(), thigh: new Quaternion(), tmp: new Quaternion(), orientation: new Quaternion(),
  };
}

// Three can reuse last frame's interpolated property if its action time is
// held. Restore the exact mixer state before evaluating the next sample.
export function resetFootwork(state) {
  if (!state?.applied) return;
  state.hips.position.copy(state.savedPosition);
  for (let i = 0; i < state.bones.length; i++) state.bones[i].quaternion.copy(state.saved[i]);
  state.applied = false;
}

function home(state, leg, out) {
  out.x = state.x + leg.home * Math.cos(state.yaw);
  out.z = state.z - leg.home * Math.sin(state.yaw);
  out.yaw = state.yaw;
  out.pitch = out.lift = 0;
}

// Leave the last contact phase intact for the footstep tracker. All rates
// and offsets belong to the step that ended, including after a room change.
function settle(state) {
  state.moving = state.active = false;
  state.run = state.survey = state.look = state.bank = state.press = state.absorb = 0;
  state.effort = state.height = state.balance = state.heightSpeed = state.balanceSpeed = 0;
  state.sprintBlend.weight = state.sprintBlend.velocity = 0;
  state.surveyBlend.weight = state.surveyBlend.velocity = 0;
  state.corner = state.lag = state.centre = state.cadence = 0;
  state.support = 'double';
  state.armDrive = 1;
  state.stride = WALK_STRIDE;
  for (const leg of state.legs) {
    const { velocity } = leg;
    velocity.x = velocity.z = velocity.lift = velocity.pitch = 0;
    leg.localX = leg.localZ = 0;
  }
}

function begin(state, turn) {
  const [left, right] = state.legs;
  state.restarting = state.active;
  state.startHeight = state.height;
  state.startBalance = state.balance;
  if (!state.active) {
    for (const leg of state.legs) home(state, leg, leg.pose);
  }
  // On a quick re-press finish lifting the foot that's already off the
  // ground. From rest, open a turn with the foot on the inside of the arc.
  const leftFree = Math.abs(left.pose.lift - right.pose.lift) > .002
    ? left.pose.lift > right.pose.lift : state.active ? left.phase > right.phase : turn < -.0001;
  const loaded = leftFree ? right : left;
  const free = leftFree ? left : right;
  const lead = (loaded.pose.x - state.x) * Math.sin(state.yaw) + (loaded.pose.z - state.z) * Math.cos(state.yaw);
  // A foot still high from a sprint needs time to unfold on a quick restart.
  const latest = .365 - .145 * ease(free.pose.lift / .15);
  const progress = clamp(.25 - lead / state.stride, .11, latest);
  state.phase = progress + (leftFree ? .5 : 0);
  // Retiming a half-finished step must not seek the shoulders or hips in
  // one frame. The footfall clock stays exact for contact sounds.
  state.phaseOffset = state.active ? angle(TAU * (state.bodyPhase - state.phase)) / TAU : 0;
  for (const leg of state.legs) {
    leg.phase = progress + (leg === loaded ? 0 : .5);
    leg.stance = .55;
    leg.swinging = leg !== loaded;
    leg.first = true;
    leg.startPhase = leg.phase;
    Object.assign(leg.from, leg.pose);
  }
  state.active = state.moving = true;
  state.elapsed = 0;
}

function aimLanding(state, leg, remaining, dt, fresh) {
  const goal = leg.landing;
  // Predict the *next* contact interval. An accelerating foot should land
  // under a running body even if it left the ground during a slower stride.
  const forward = (remaining + stanceLength(state) * .5) * state.stride - .044 - .012 * state.run;
  // Estimate the landing from travel and refresh it during steering. Separate
  // angular travel allows a stationary half-turn to take two smaller steps.
  const bend = Math.abs(state.corner);
  const lead = Math.max(0, forward) * state.travel * (1 - .48 * bend);
  const heading = state.yaw + state.look * .20 + state.corner * .36;
  const width = leg.side * (.096 - .017 * state.run + .016 * (1 - state.travel) + .056 * bend);
  const x = state.x + Math.sin(heading) * lead + Math.cos(heading) * width;
  const z = state.z + Math.cos(heading) * lead - Math.sin(heading) * width;
  const yaw = heading + .043 * leg.side;
  if (fresh) {
    goal.x = x; goal.z = z; goal.yaw = yaw;
    return;
  }
  const rate = -Math.expm1(-dt * (24 + 12 * bend)) * ease(remaining / .034);
  goal.x = mix(goal.x, x, rate);
  goal.z = mix(goal.z, z, rate);
  goal.yaw = mix(goal.yaw, yaw, rate);
}

// Roll a turning stance about the contact patch. Turning the ankle in
// place would sweep the entire toe across the floor on every change of yaw.
function swivel(state, leg, contact, dt) {
  const foot = leg.pose;
  const heading = state.yaw + state.lag;
  const relative = (foot.yaw - heading) * leg.side;
  const error = (clamp(relative, -.012, .16) - relative) * leg.side;
  const yaw = foot.yaw + clamp(error, -dt * 14, dt * 14);
  const centre = (state.x - foot.x) * Math.sin(foot.yaw) + (state.z - foot.z) * Math.cos(foot.yaw);
  const roll = ease((centre + .025) / .17);
  const pressure = Math.abs(state.look) * .10 * Math.sin(Math.PI * contact) ** 2;
  foot.pitch += pressure * (1 - 2 * roll);
  const pivot = Math.abs(foot.pitch) > .006 ? (foot.pitch > 0 ? HEEL : TOE) : (roll < .5 ? HEEL : TOE);
  foot.x += pivot * (Math.sin(foot.yaw) - Math.sin(yaw));
  foot.z += pivot * (Math.cos(foot.yaw) - Math.cos(yaw));
  foot.yaw = yaw;
}

function advanceLeg(state, leg, dt) {
  const cycle = wrap(state.phase + (leg.side > 0 ? .5 : 0));
  const foot = leg.pose;
  const heel = .135 - .042 * state.survey - .04 * state.run;
  if (cycle < leg.phase) {
    // Touchdown is the only point where the free target becomes an anchor.
    Object.assign(foot, leg.landing);
    leg.swinging = leg.first = false;
    leg.stance = stanceLength(state) - .044 * Math.abs(state.corner);
  }
  const previous = leg.phase;
  leg.phase = cycle;
  const toe = (.38 + .28 * state.run - .135 * state.survey) * (.2 + .8 * ease(state.travel / .53));
  if (cycle <= leg.stance) {
    const contact = cycle / leg.stance;
    const rise = ease((contact - .635) / .365);
    foot.pitch = (leg.first ? leg.from.pitch * (1 - ease((cycle - leg.startPhase) / .1))
      : heel * (1 - ease(contact / .203))) - toe * rise;
    swivel(state, leg, contact, dt);
    foot.lift = leg.first ? leg.from.lift * (1 - ease((cycle - leg.startPhase) / .09)) : 0;
    return;
  }
  const fresh = !leg.swinging || previous === leg.startPhase;
  if (!leg.swinging) {
    leg.startPhase = leg.stance;
    Object.assign(leg.from, foot);
    leg.from.pitch = Math.min(foot.pitch, -toe);
    leg.swinging = true;
  }
  aimLanding(state, leg, 1 - cycle, dt, fresh);
  const u = clamp((cycle - leg.startPhase) / (1 - leg.startPhase));
  const progress = ease((u - .125 * state.run) / (1 - .125 * state.run));
  foot.x = mix(leg.from.x, leg.landing.x, progress);
  foot.z = mix(leg.from.z, leg.landing.z, progress);
  // All footprint headings share one unwrapped branch. Re-selecting the
  // shortest arc each frame flips the knee when a goal passes 180 degrees.
  foot.yaw = mix(leg.from.yaw, leg.landing.yaw, ease(u / .9));
  const pulse = Math.sin(Math.PI * u);
  const peak = (.068 - .025 * state.survey + .117 * state.run) * (leg.first ? .74 : 1);
  const lift = Math.max(0, peak - .65 * leg.from.lift);
  foot.lift = leg.from.lift * (1 - ease(u)) + lift * pulse * pulse * (1 + .28 * Math.cos(Math.PI * u));
  foot.pitch = mix(leg.from.pitch, heel, ease((u - .075) / .72));
  // A runner folds the heel under the hamstring before the knee comes
  // through. The toe points down until the shin starts to unfold.
  foot.pitch -= state.run * .20 * Math.sin(TAU * u) * pulse;
}

function brake(state) {
  state.moving = false;
  state.sprintBlend.velocity = state.surveyBlend.velocity = 0;
  state.elapsed = 0;
  state.stopHeight = state.height;
  state.stopBalance = state.balance;
  state.stopEffort = state.effort;
  state.stopPress = state.press;
  state.stopPhase = state.bodyPhase;
  const [left, right] = state.legs;
  // In flight, finish the descending step where it is. Pulling that foot
  // back to idle first would leave both feet in the air for a full step.
  const incoming = left.phase > right.phase ? left : right;
  const catchStep = state.support === 'none' || incoming.phase > .87 && incoming.pose.lift > 0;
  let first = incoming;
  if (catchStep) first = incoming === left ? right : left;
  else if (Math.abs(left.pose.lift - right.pose.lift) > .001) first = left.pose.lift > right.pose.lift ? left : right;
  const other = first === left ? right : left;
  state.stopSide = other.side;
  for (const leg of state.legs) {
    Object.assign(leg.from, leg.pose);
    home(state, leg, leg.landing);
    leg.touchdown = 0;
    const distance = Math.hypot(leg.from.x - leg.landing.x, leg.from.z - leg.landing.z);
    leg.duration = .112 + Math.min(.12, .28 * distance + leg.from.lift * .42) + .02 * state.run;
  }
  if (catchStep) other.touchdown = clamp((1 - incoming.phase) * .7, .022, .075);
  first.delay = first.from.lift > 0 ? 0 : other.touchdown;
  other.delay = first.delay + first.duration;
  state.stopDuration = Math.max(.3, other.delay + other.duration);
}

// Preserve velocity at release, then return the offset and its rate to
// zero before the end of the recovery. Only used for the displayed pose.
function carryTime(time, horizon) {
  return time * (1 - clamp(time / horizon)) ** 3;
}

function collect(state, leg) {
  const { from, landing, pose } = leg;
  const u = clamp((state.elapsed - leg.delay) / leg.duration);
  const blend = ease(u);
  const distance = Math.hypot(from.x - landing.x, from.z - landing.z);
  const arc = Math.min(.053, distance * .19);
  pose.x = mix(from.x, landing.x, blend);
  pose.z = mix(from.z, landing.z, blend);
  pose.yaw = mix(from.yaw, landing.yaw, blend);
  const down = leg.touchdown ? ease(state.elapsed / leg.touchdown) : blend;
  const flat = leg.delay && from.pitch > 0 ? ease((state.elapsed - leg.touchdown) / .09) : blend;
  pose.pitch = from.pitch * (1 - flat);
  pose.lift = from.lift * (1 - down) + arc * Math.sin(Math.PI * u) ** 2;
  // A short Hermite tail preserves the next few centimetres of a swing.
  // It starts at the measured velocity and finishes at rest before contact.
  if (!leg.delay && from.lift > .001) {
    const horizon = Math.min(.13, leg.duration);
    const carry = carryTime(state.elapsed, horizon) * ease(from.lift / .035);
    pose.x += leg.velocity.x * carry;
    pose.z += leg.velocity.z * carry;
    pose.lift += leg.velocity.lift * carry;
    pose.pitch += leg.velocity.pitch * carry;
  }
}

/** Advance from the last two resolved positions, including slides and a
 * zero-translation pivot. No animation timer can pull the collision body.
 */
export function advanceFootwork(state, dt, speed, survey, reduced) {
  if (!dt && !reduced) return;
  const actor = state.actor;
  const x = actor.position[0], z = actor.position[2], yaw = actor.rotationY;
  const travel = Math.hypot(x - state.x, z - state.z);
  const turn = angle(yaw - state.yaw);
  const pivot = dt > 0 && Math.abs(turn) > dt * (actor.turning ? .06 : 1.35);
  const moving = (actor.walking && speed > .015 && travel > 0) || pivot;
  if (reduced || travel > .45 || Math.abs(turn) > 1.2) settle(state);
  else if (moving && !state.moving) begin(state, turn);
  state.x = x; state.z = z; state.yaw += turn;
  if (!state.active) return;
  // The reach constraint can release abruptly as the trailing toe comes up.
  // Limit only the recovery, since lowering must still satisfy both leg lengths.
  state.heightLimit = HIP_HEIGHT - state.height + .95 * dt;
  // Integrate a damped pelvis heading over the actual angular displacement.
  // Legs trail the eyes through a bend without adding player input latency.
  const response = dt * 21;
  const decay = Math.exp(-response);
  state.lag = clamp(state.lag * decay - turn * (1 - decay) / response, -.42, .42);
  if (moving) {
    state.elapsed += dt;
    state.movingTime += dt;
    const targetRun = ease((speed - WALK_SPEED) / (SPRINT_SPEED - WALK_SPEED));
    state.run = advancePoseBlend(state.sprintBlend, targetRun, 24, dt);
    state.survey = advancePoseBlend(state.surveyBlend, survey ? 1 : 0, 24, dt);
    state.stride = WALK_STRIDE - .316 * state.survey + .33 * state.run;
    const forward = travel / state.stride;
    const inside = state.legs[turn < 0 ? 0 : 1];
    const remaining = actor.turnRemaining || 0;
    // Take the inside foot off a little earlier in a tight pivot. A long
    // forward stance would force its heel across the opposite knee.
    const pivotLoad = inside.swinging ? 0 : ease((inside.localZ - .035) / .20);
    const loaded = pivotLoad * ease((Math.abs(remaining) - .45) / 1.14);
    const progress = Math.hypot(forward, turn / Math.PI * (.69 + loaded * .25));
    state.phase = wrap(state.phase + Math.min(.2, progress));
    state.cadence = follow(state.cadence, Math.min(1.65, progress / dt), 22, dt);
    const restart = state.restarting ? 1 - ease(state.elapsed / .15) : 0;
    state.bodyPhase = wrap(state.phase + state.phaseOffset * restart);
    // A wall slide can discard one velocity component for a single frame.
    // Filter the stance shape only, never the distance or the contact clock.
    const travelShare = progress > .00001 ? forward / progress : 0;
    state.travel = state.elapsed === dt && !state.restarting ? travelShare : follow(state.travel, travelShare, 23, dt);
    const intent = clamp(remaining / 1.25, -1, 1);
    const steer = clamp(turn / (dt * 8) + .42 * intent, -1, 1);
    state.corner = follow(state.corner, intent, 47, dt);
    state.look = follow(state.look, steer, 22, dt);
    // The feet can turn in place. Ease the shoulder swing down while
    // redirecting weight, then restore it with forward travel.
    const rotationShare = (1 - state.travel) * Math.abs(state.look);
    state.armDrive = follow(state.armDrive, 1 - .72 * rotationShare, 14, dt);
    state.bank = follow(state.bank, steer * clamp(speed / WALK_SPEED), 10, dt);
    state.press = follow(state.press, clamp(speed / WALK_SPEED), 8, dt);
    state.absorb = follow(state.absorb, 0, 21, dt);
    state.effort = follow(state.effort, 1, 15, dt);
    for (const leg of state.legs) {
      // Save the incoming world velocity only during a free swing. A boot
      // supporting weight must not carry the actor through a collision.
      const { pose, velocity } = leg;
      const x = pose.x, z = pose.z, lift = pose.lift, pitch = pose.pitch;
      advanceLeg(state, leg, dt);
      const rate = leg.swinging ? 1 / dt : 0;
      velocity.x = clamp((pose.x - x) * rate, -4, 4);
      velocity.z = clamp((pose.z - z) * rate, -4, 4);
      velocity.lift = clamp((pose.lift - lift) * rate, -.95, .95);
      velocity.pitch = clamp((pose.pitch - pitch) * rate, -4, 4);
    }
    const beat = TAU * state.bodyPhase;
    const rock = .041 - .014 * state.survey + (.024 - .012 * state.survey) * Math.cos(2 * beat - .22);
    const run = .078 - .030 * Math.cos(2 * beat + .73);
    const height = mix(.028, mix(rock, run, state.run), state.travel) * state.effort ** 2;
    const balance = -(.026 - .011 * state.run) * Math.sin(beat - .04) * state.effort;
    const nextHeight = mix(height, state.startHeight, restart);
    const nextBalance = mix(balance, state.startBalance, restart);
    state.heightSpeed = clamp((nextHeight - state.height) / dt, -.60, .60);
    state.balanceSpeed = clamp((nextBalance - state.balance) / dt, -.25, .25);
    state.height = nextHeight;
    state.balance = nextBalance;
  } else {
    if (state.moving) brake(state);
    state.elapsed += dt;
    const u = clamp(state.elapsed / state.stopDuration);
    // Continue the incoming shoulder velocity with a smooth deceleration.
    // The footfall phase stays fixed for contacts and audio.
    const duration = .16 + .055 * state.run;
    const t = clamp(state.elapsed / duration);
    state.bodyPhase = wrap(state.stopPhase + state.cadence * duration * (t - t ** 3 + .5 * t ** 4));
    state.look = follow(state.look, 0, 17, dt);
    state.corner = follow(state.corner, 0, 17, dt);
    state.bank = follow(state.bank, 0, 12, dt);
    state.press = follow(state.press, 0, 10, dt);
    state.effort = state.stopEffort * (1 - ease(u));
    // Absorb the impact through the knees, then transfer weight onto the
    // collected foot. The shoulders follow through before the coat settles.
    const load = Math.sin(Math.PI * u) ** 2 * state.stopEffort;
    // The chest catches up after the last planted step. Starting the walking
    // lean at full speed would reverse both wrists on the first stopped frame.
    const brace = mix(ease(state.elapsed / .074), 1, state.run);
    state.absorb = follow(state.absorb, state.stopPress * brace * ease(1 - u / .58), 23, dt);
    state.height = state.stopHeight * (1 - ease((u - .27) / .73)) + (.015 + .008 * state.run) * load;
    state.balance = state.stopBalance * (1 - ease(u)) + .017 * state.stopSide * Math.sin(TAU * u) * load;
    const carry = carryTime(state.elapsed, .16);
    state.height += state.heightSpeed * carry;
    state.balance += state.balanceSpeed * carry;
    for (const leg of state.legs) collect(state, leg);
    if (u >= 1) return settle(state);
  }
  projectFootprints(state, dt);
  const left = state.legs[0].pose.lift < .0001;
  const right = state.legs[1].pose.lift < .0001;
  state.support = left && right ? 'double' : left ? 'left' : right ? 'right' : 'none';
}

// A turning detective can step across the body centreline as long as the
// other shoe clears it. Let the leg taking weight set the separation plane.
function projectFootprints(state, dt) {
  const heading = state.yaw + state.lag;
  const c = Math.cos(heading), s = Math.sin(heading);
  let target = 0;
  for (const leg of state.legs) {
    const { pose, side } = leg;
    const dx = pose.x - state.x, dz = pose.z - state.z;
    leg.localX = c * dx - s * dz;
    leg.localZ = s * dx + c * dz;
    const yaw = clamp((pose.yaw - heading) * side, -.24, .64);
    leg.yaw = side * yaw + state.lag;
    // Reserve the entire projected shoe width, including the welt at
    // the inner toe when turning in or the outer heel when turning out.
    const outward = Math.sin(yaw);
    leg.clearance = .063 + Math.max(-.187 * outward, .073 * outward);
    const pressure = 1 - ease(pose.lift / .016);
    target += side * clamp(side * leg.localX - leg.clearance, -.076, 0) * pressure;
  }
  state.centre = follow(state.centre, target, 45, dt);
}

// A footprint stores the *flat sole* origin. Reconstruct the ankle at its
// actual height by rolling about the heel on landing and the ball on push-off.
function targetAnkle(state, leg) {
  const { pose, ankle, side } = leg;
  const pivot = pose.pitch >= 0 ? HEEL : TOE;
  const roll = pivot * (1 - Math.cos(pose.pitch)) - ANKLE_HEIGHT * Math.sin(pose.pitch);
  const yaw = leg.yaw - state.lag;
  const lateral = side * clamp(leg.localX * side, leg.clearance + side * state.centre, .248);
  ankle.set(lateral + Math.sin(yaw) * roll,
    ANKLE_HEIGHT * Math.cos(pose.pitch) - pivot * Math.sin(pose.pitch) + pose.lift,
    leg.localZ + Math.cos(yaw) * roll);
  ankle.applyAxisAngle(Y, state.lag);
  if (state.moving && !leg.swinging) {
    const change = lateral - leg.localX;
    pose.x += Math.cos(state.yaw + state.lag) * change;
    pose.z -= Math.sin(state.yaw + state.lag) * change;
  }
  // Avoid hanging from a knee when a short step is interrupted by sprint.
  const longitudinal = ankle.z - leg.hip.z;
  const reach = Math.sqrt(Math.max(0, (leg.upper + leg.lower - .002) ** 2
    - (ankle.y - .827 - leg.hip.y) ** 2 - (ankle.x - leg.hip.x) ** 2));
  // The reach limit becomes softer as the knee approaches full extension.
  // This matters especially when a short pivot feeds a much longer stride.
  const backward = .363 - .105 * Math.min(0, Math.sin(pose.pitch));
  const limit = Math.min(reach, longitudinal < 0 ? backward : .349);
  ankle.z = leg.hip.z + Math.sign(longitudinal) * softMin(Math.abs(longitudinal), limit, .048);
  const radiusSq = (ankle.x - leg.hip.x) ** 2 + (ankle.z - leg.hip.z) ** 2;
  const extension = leg.upper + leg.lower - .0009 - .0013 * state.effort;
  return ankle.y + Math.sqrt(Math.max(0, extension ** 2 - radiusSq)) - leg.hip.y;
}

// Solve in actor space so a large room origin, parent yaw or a differently
// scaled preview cannot change limb lengths. Only joint rotations are written.
function solveLeg(state, leg) {
  const { direction, pole, axis, cross, basis, thigh, tmp, orientation } = state;
  const { upper, lower, hip, ankle } = leg;
  direction.subVectors(ankle, hip);
  const reach = direction.length();
  direction.multiplyScalar(1 / reach);
  const kneeYaw = mix(state.lag, leg.yaw, .57) + .048 * leg.side * state.effort;
  pole.set(Math.sin(kneeYaw), 0, Math.cos(kneeYaw));
  axis.crossVectors(pole, direction).normalize();
  pole.crossVectors(direction, axis);
  const along = clamp((upper * upper + reach * reach - lower * lower) / (2 * upper * reach), -1, 1);
  direction.multiplyScalar(along).addScaledVector(pole, Math.sqrt(1 - along * along));
  cross.crossVectors(axis, direction);
  thigh.setFromRotationMatrix(basis.makeBasis(axis, direction, cross));
  leg.thigh.quaternion.copy(state.hips.quaternion).invert().multiply(thigh);
  const bend = Math.acos(clamp((reach * reach - upper * upper - lower * lower) / (2 * upper * lower), -1, 1));
  leg.shin.quaternion.setFromAxisAngle(X, bend);
  orientation.setFromAxisAngle(Y, leg.yaw).multiply(tmp.setFromAxisAngle(X, -leg.pose.pitch)).multiply(leg.bindFoot);
  leg.foot.quaternion.copy(thigh).multiply(leg.shin.quaternion).invert().multiply(orientation);
}

function swingArms(state, phase, amount, talkWeight) {
  const { run, survey, effort, movingTime } = state;
  const walk = amount * (1 - run);
  const swing = Math.cos(phase - .20);
  const spread = .098 * Math.abs(state.look) * effort;
  const clearHip = (.117 + .56 * Math.max(0, -state.centre)) * Math.sqrt(effort);
  const breath = Math.sin(1.56 * movingTime);
  for (const { side, shoulder, upper, forearm, sleeve, wrist, fingers } of state.arms) {
    // Left heel strike sends the left arm back. The clavicle leads, the
    // elbow opens on the way past the hip, then the palm finishes the arc.
    const beat = phase + (side > 0 ? Math.PI : 0);
    const back = -side * swing;
    const through = Math.sin(beat - .17);
    const reach = Math.cos(beat - .55);
    const loose = walk * (1 - .19 * survey) * (1 + .045 * breath + .025 * side);
    shoulder?.rotateZ(side * (.119 * Math.cos(beat + 1.05) - .038 * survey * Math.sin(beat)) * loose);
    shoulder?.rotateX((.022 * reach + .012 * breath) * loose);
    // Keep the authored arm spread near the coat. Soften the straight
    // pendulum at the ends with a shorter return past the leather bag.
    const sweep = (.076 + (-.074 - .085 * survey + .011 * side) * back
      - .014 * through + .016 * Math.cos(2 * beat - .8)) * walk;
    upper.rotateX(sweep + .128 * back * run * amount);
    upper.rotateZ(side * (.061 + .023 * reach) * loose);
    upper.rotateY(side * (.056 * through - .037 * reach) * loose);
    // The left hand clears the knee while Talk keeps its right-hand gesture.
    const clearance = side < 0 ? spread + clearHip * talkWeight : spread * (1 - talkWeight);
    upper.quaternion.premultiply(state.tmp.setFromAxisAngle(X, clearance));
    const running = -.52 + .093 * Math.sin(beat - .74) + .085 * back;
    const flex = (.137 * through + .025 * back - .022 * Math.sin(2 * beat - .6)) * loose
      + .045 * survey * walk + running * run * amount;
    forearm.rotateX(flex);
    sleeve.rotateX(.5 * flex);
    forearm.rotateY(side * (.044 - .065 * reach) * loose);
    wrist?.rotateX((.095 * Math.sin(beat - .46) + .018 * reach) * loose);
    wrist?.rotateZ(side * (.045 - .054 * reach) * loose);
    fingers?.rotateZ(-side * (.112 - .103 * Math.cos(beat - .94) + .021 * breath) * loose);
  }
}

function carryBody(state, weight, talkWeight) {
  const [spine, chest, neck, head] = state.body;
  const phase = TAU * state.bodyPhase;
  const amount = weight * (1 - talkWeight);
  const energy = state.effort * (1 - talkWeight);
  const walk = amount * (1 - state.run);
  // The shoulder opposite the advancing knee leads the arm. The head looks
  // into a bend before the torso catches up, with a smaller bank than the coat.
  const yaw = .143 * Math.cos(phase - .34) * amount;
  const turn = state.look * energy;
  const lean = (-.137 + .161 * state.run - .025 * state.survey) * amount + .079 * state.absorb * energy;
  const bank = -.119 * state.bank * energy;
  spine.rotateX(lean);
  spine.rotateY(-yaw + turn * .092 - .46 * state.lag * (1 - talkWeight));
  spine.rotateZ(bank);
  // Counter the hip turn earlier and let the eyes travel on a steadier
  // heading. This changes the shoulder line without touching either sole.
  chest.rotateY(.04 * turn + (.083 * Math.sin(phase) - .037 * Math.cos(phase)) * walk);
  chest.rotateZ(.014 * Math.sin(phase - .27) * amount);
  neck.rotateY(turn * .09 - .24 * state.lag * (1 - talkWeight));
  head.rotateY(yaw * .42 + turn * .112 - .30 * state.lag * (1 - talkWeight));
  head.rotateX(-lean * .82 - .061 * amount + (.008 * Math.sin(phase * 2 - .9) - .018) * walk);
  head.rotateZ(-bank * .7 + .016 * Math.cos(phase + .5) * walk);
  swingArms(state, phase, amount, talkWeight);
}

export function applyFootwork(state, animation) {
  if (!state?.active) return;
  const { hips, legs, effort } = state;
  state.savedPosition.copy(hips.position);
  for (let i = 0; i < state.bones.length; i++) state.saved[i].copy(state.bones[i].quaternion);
  state.applied = true;
  // Fore/aft momentum stays with the body inside the actor, keeping the
  // navigation position and camera exactly where the player released input.
  const beat = TAU * state.bodyPhase;
  hips.position.x = state.balance + state.centre * .12;
  hips.position.z = .018 * state.press * effort;
  hips.rotation.y = (.09 * Math.cos(beat) - .038 * state.look) * effort + state.lag;
  hips.rotation.z = .03 * Math.sin(beat - .23) * effort;
  let height = HIP_HEIGHT - state.height;
  for (const leg of legs) {
    leg.hip.copy(leg.thigh.position).applyQuaternion(hips.quaternion);
    leg.hip.x += hips.position.x;
    leg.hip.z += hips.position.z;
    const limit = targetAnkle(state, leg);
    height = softMin(height, limit, .027 * state.effort);
  }
  height = Math.min(height, state.heightLimit);
  hips.position.y = height;
  state.height = HIP_HEIGHT - height;
  for (const leg of legs) {
    leg.hip.y += height;
    solveLeg(state, leg);
  }
  carryBody(state, animation.walkWeight * state.armDrive, animation.talkWeight);
}
