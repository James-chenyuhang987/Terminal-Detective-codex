// CPU-only transition measurements with the bundled detective and the runtime
// order: collision movement -> mixer -> actor yaw -> secondary motion -> foot
// lock -> leg IK -> sole grounding.
// Usage: node scripts/benchmark-theater-transitions.mjs [report.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { AnimationMixer, Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  createAvatarAnimation, createFootLock, createSoleGrounding,
  soleGroundOffset, stepLocomotion, updateAvatarAnimation, updateFootLock,
} from '../src/game/theaterMotion.js';
import { SPRINT_SPEED, WALK_SPEED } from '../src/game/theaterWorld.js';
import { createFootPlant, resetFootPlant, updateFootPlant } from '../src/game/theaterFootPlant.js';
import { createSecondaryMotion, resetSecondaryMotion, updateSecondaryMotion } from '../src/game/theaterSecondaryMotion.js';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/theater/manifest.json', import.meta.url)));
const asset = manifest.characters.detective;
const bytes = readFileSync(new URL(`../public/assets/theater/${asset.file}`, import.meta.url));
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
const room = { bounds: { min: [-20, 0, -20], max: [20, 4, 20] }, spawn: [0, 0, 0], colliders: [] };
const forward = [0, 1];
const still = [0, 0];
const angleDifference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const degrees = radians => radians * 180 / Math.PI;

function actor() {
  const root = new Group();
  const model = clone(gltf.scene);
  root.add(model);
  return {
    root, model,
    state: { position: [0, 0, 0], rotationY: 0 },
    animation: createAvatarAnimation(new AnimationMixer(model), gltf.animations, asset.gait),
    lock: createFootLock(model),
    plant: createFootPlant(model),
    grounding: createSoleGrounding(model),
    secondary: createSecondaryMotion(model),
    chest: model.getObjectByName('Chest'),
    authoredChest: new Quaternion(),
    chestOffset: 0,
  };
}

function step(subject, direction, delta, speed) {
  const { state, animation, root, model, lock, plant, grounding, secondary, chest, authoredChest } = subject;
  resetFootPlant(plant);
  resetSecondaryMotion(secondary);
  stepLocomotion(state, direction, delta, room, { speed, sprinting: speed === SPRINT_SPEED });
  updateAvatarAnimation(animation, delta, { speed: state.speed, distance: state.distance, authoredSpeed: asset.locomotion.speed, gait: asset.gait });
  root.position.fromArray(state.position);
  root.rotation.y = state.rotationY;
  root.updateWorldMatrix(true, false);
  authoredChest.copy(chest.quaternion);
  updateSecondaryMotion(secondary, delta, {
    speed: state.speed, sprinting: state.sprinting, gaitPhase: animation.gaitPhase,
    turnRate: state.turnRate || 0, talkWeight: animation.talkWeight,
  });
  subject.chestOffset = authoredChest.angleTo(chest.quaternion);
  updateFootLock(lock, animation, model, { delta, stationary: !state.walking, enabled: animation.walkWeight > .0001 });
  updateFootPlant(plant, animation, { delta, stationary: !state.walking, enabled: animation.walkWeight > .0001 });
  model.position.y = animation.walkWeight > .0001 ? soleGroundOffset(grounding, model) : 0;
  model.updateWorldMatrix(true, true);
}

const scenarios = [
  { name: 'start_walk', warmup: 0, duration: 1, speed: WALK_SPEED, direction: () => forward },
  { name: 'start_sprint', warmup: 0, duration: 1, speed: SPRINT_SPEED, direction: () => forward },
  { name: 'turn_90_walk', warmup: 1, duration: 1, speed: WALK_SPEED, direction: () => [1, 0] },
  { name: 'turn_90_sprint', warmup: 1, duration: 1, speed: SPRINT_SPEED, direction: () => [1, 0] },
  { name: 'reverse_walk', warmup: 1, duration: 1, speed: WALK_SPEED, direction: () => [0, -1] },
  { name: 'reverse_sprint', warmup: 1, duration: 1, speed: SPRINT_SPEED, direction: () => [0, -1] },
  { name: 'stop_walk', warmup: .75, duration: .5, speed: WALK_SPEED, direction: () => still },
  { name: 'stop_sprint', warmup: .75, duration: .5, speed: SPRINT_SPEED, direction: () => still },
  { name: 'quick_repress', warmup: .5, duration: 1, speed: WALK_SPEED, direction: t => t < .1 ? still : forward },
];

function measure(scenario, hz) {
  const subject = actor();
  const { root, model, state, animation, lock } = subject;
  const delta = 1 / hz;
  for (let frame = 0; frame < Math.round(scenario.warmup * hz); frame++) step(subject, forward, delta, scenario.speed);
  const result = {
    frames: 0, singleSupportSamples: 0, traveledMeters: 0, noInputTravelMeters: 0,
    maxYawSpeedDegreesPerSecond: 0, maxYawStepDegrees: 0, maxFacingTravelErrorDegrees: 0,
    maxPlantedFootDriftMeters: 0, maxPlantedFootSlideSpeed: 0,
    maxModelOffsetMeters: 0, maxGroundLiftMeters: 0, maxSecondaryChestDegrees: 0,
    secondsTo95PercentWalkWeight: null, distanceAt95PercentWalkWeight: null,
  };
  const previousRoot = root.position.clone();
  const anchor = new Vector3();
  const previousFoot = new Vector3();
  const foot = new Vector3();
  let side = null;
  let previousYaw = root.rotation.y;
  for (let frame = 0; frame < Math.round(scenario.duration * hz); frame++) {
    const direction = scenario.direction(frame / hz);
    step(subject, direction, delta, scenario.speed);
    result.frames++;
    result.traveledMeters += state.distance;
    if (!Math.hypot(...direction)) result.noInputTravelMeters += horizontalDistance(root.position, previousRoot);
    const yawStep = Math.abs(angleDifference(root.rotation.y, previousYaw));
    result.maxYawStepDegrees = Math.max(result.maxYawStepDegrees, degrees(yawStep));
    result.maxYawSpeedDegreesPerSecond = Math.max(result.maxYawSpeedDegreesPerSecond, degrees(yawStep) / delta);
    if (state.walking) {
      const travelYaw = Math.atan2(root.position.x - previousRoot.x, root.position.z - previousRoot.z);
      result.maxFacingTravelErrorDegrees = Math.max(result.maxFacingTravelErrorDegrees, degrees(Math.abs(angleDifference(root.rotation.y, travelYaw))));
    }
    const support = state.walking && animation.contact.safe && !animation.contact.double ? animation.contact.support : null;
    if (support === 'left' || support === 'right') {
      lock.bones[support].getWorldPosition(foot);
      if (support === side) {
        result.singleSupportSamples++;
        result.maxPlantedFootDriftMeters = Math.max(result.maxPlantedFootDriftMeters, horizontalDistance(foot, anchor));
        result.maxPlantedFootSlideSpeed = Math.max(result.maxPlantedFootSlideSpeed, horizontalDistance(foot, previousFoot) / delta);
      } else anchor.copy(foot);
      previousFoot.copy(foot);
    }
    side = support;
    result.maxModelOffsetMeters = Math.max(result.maxModelOffsetMeters, Math.hypot(model.position.x, model.position.z));
    result.maxGroundLiftMeters = Math.max(result.maxGroundLiftMeters, model.position.y);
    result.maxSecondaryChestDegrees = Math.max(result.maxSecondaryChestDegrees, degrees(subject.chestOffset));
    if (result.secondsTo95PercentWalkWeight === null && animation.walkWeight >= .95) {
      result.secondsTo95PercentWalkWeight = (frame + 1) / hz;
      result.distanceAt95PercentWalkWeight = result.traveledMeters;
    }
    previousYaw = root.rotation.y;
    previousRoot.copy(root.position);
  }
  result.finalWalkWeight = animation.walkWeight;
  result.finalYawDegrees = degrees(root.rotation.y);
  return result;
}

const report = {
  scope: 'CPU measurements of bundled GLB, production locomotion/mixer/secondary motion/foot lock/leg IK/grounding, and actual actor yaw. Foot drift measures X/Z of single-support ankles in authored flat-contact windows. Authored foot rotation remains free, so these numbers do not establish a fixed sole footprint. No rendering, GPU, terrain, or perfect foot-lock claims.',
  units: { distance: 'meters', time: 'seconds', slideSpeed: 'meters/second', yaw: 'degrees' },
  scenarios: Object.fromEntries(scenarios.map(scenario => [scenario.name, Object.fromEntries([30, 60, 144].map(hz => [hz, measure(scenario, hz)]))])),
};
const json = JSON.stringify(report, null, 2) + '\n';
if (process.argv[2]) writeFileSync(process.argv[2], json);
console.log(json);
