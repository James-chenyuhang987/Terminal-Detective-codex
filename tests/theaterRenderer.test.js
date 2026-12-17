import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import test from 'node:test';
import React from 'react';
import ts from 'typescript';
import { AnimationMixer, Group, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as world from '../src/game/theaterWorld.js';
import * as motion from '../src/game/theaterMotion.js';
import * as cameraCollision from '../src/game/theaterCamera.js';
import * as visuals from '../src/game/theaterVisuals.js';
import * as attention from '../src/game/theaterConversationAttention.js';

const source = ts.createSourceFile('TheaterScene.jsx', readFileSync(new URL('../src/components/game/theater/TheaterScene.jsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'World');
const { outputText } = ts.transpileModule(`const result = (${declaration.getText()});`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } });
const inputDeclaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'useViewportInput');
const { outputText: inputOutputText } = ts.transpileModule(`const result = (${inputDeclaration.getText()});`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } });

function inputHarness() {
  const listeners = new Map();
  const windowListeners = new Map();
  const documentListeners = new Map();
  const viewport = {
    contains: target => target === viewport,
    closest: () => null,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: name => listeners.delete(name),
    hasPointerCapture: () => false,
    releasePointerCapture: () => {},
    setPointerCapture: () => {},
    focus: () => {},
  };
  const document = { hidden: false, hasFocus: () => true, addEventListener: (name, fn) => documentListeners.set(name, fn), removeEventListener: name => documentListeners.delete(name) };
  const window = { addEventListener: (name, fn) => windowListeners.set(name, fn), removeEventListener: name => windowListeners.delete(name) };
  let cleanup;
  const live = { current: { paused: false, suspended: false } };
  const controlsRef = { current: { forward: false, backward: false, left: false, right: false, sprint: false } };
  const input = { current: { windowActive: true, focused: true, orbitX: 0, orbitY: 0, keys: { forward: false, backward: false, left: false, right: false, sprint: false }, invalidate: () => {}, stopMotion: () => {} } };
  const bindings = {
    EMPTY_CONTROLS: { forward: false, backward: false, left: false, right: false, sprint: false },
    KEY_DIRECTIONS: { KeyW: 'forward', ArrowUp: 'forward', KeyS: 'backward', ArrowDown: 'backward', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' },
    isViewportKeyTarget: (target, element) => target === element,
    useEffect: fn => { cleanup = fn(); },
    document,
    window,
  };
  const hook = compileFunction(`${inputOutputText}\nreturn result;`, Object.keys(bindings))(...Object.values(bindings));
  hook({ current: viewport }, controlsRef, live, input, () => {});
  const fire = (name, event = {}) => listeners.get(name)?.({ target: viewport, preventDefault: () => {}, ...event });
  return {
    input,
    controlsRef,
    live,
    document,
    fire,
    windowBlur: () => windowListeners.get('blur')?.(),
    visibility: () => documentListeners.get('visibilitychange')?.(),
    cleanup,
  };
}

function harness({ deferEffects = false, npcs = [], selectedNpcId = null, interactionNpcId = null } = {}) {
  const camera = new PerspectiveCamera();
  const gltf = { scene: new Group() };
  const cleanups = [];
  const effects = [];
  const runEffect = fn => { const cleanup = fn(); if (cleanup) cleanups.push(cleanup); };
  let frame;
  let invalidations = 0;
  const bindings = {
    ...world, ...motion, ...cameraCollision, ...visuals, MathUtils, Vector3, React,
    ASSET_ROOT: '/assets/theater/', EMPTY_CONTROLS: { forward: false, backward: false, left: false, right: false, sprint: false },
    useMemo: fn => fn(), useRef: current => ({ current }),
    useState: initial => [initial, () => {}], useThree: () => ({ camera, invalidate: () => invalidations++ }),
    useEffect: fn => { if (deferEffects) effects.push(fn); else runEffect(fn); },
    useFrame: callback => { frame = callback; }, useGLTF: () => gltf,
    document: { hidden: false }, window: { setTimeout: fn => fn(), clearTimeout: () => {} },
    RoomModel: () => null, Avatar: () => null, HotspotRing: () => null, FieldLighting: () => null, FootShadow: () => null, FieldFeedback: () => null,
  };
  const component = compileFunction(`${outputText}\nreturn result;`, Object.keys(bindings))(...Object.values(bindings));
  const controlsRef = { current: { forward: false, backward: false, left: false, right: false, sprint: false } };
  const input = { current: { windowActive: true, focused: true, orbitX: 0, orbitY: 0, keys: { forward: false, backward: false, left: false, right: false, sprint: false }, clear: () => { Object.assign(controlsRef.current, { forward: false, backward: false, left: false, right: false, sprint: false }); Object.assign(input.current.keys, { forward: false, backward: false, left: false, right: false, sprint: false }); input.current.stopMotion?.(); } } };
  const live = { current: { paused: false, suspended: false, reducedMotion: false } };
  const manifest = world.validateTheaterManifest(JSON.parse(readFileSync(new URL('../public/assets/theater/manifest.json', import.meta.url), 'utf8')));
  const spatialRef = { current: {} };
  const tree = component({ caseData: { case_id: 'test', npcs }, zoneId: 'datacenter', manifest, selectedNpcId, interactionNpcId, controlsRef, spatialRef, live, input, nearbyRef: { current: null }, sceneReady: () => {}, quality: { shadows: false } });
  const detective = React.Children.toArray(tree.props.children).find(child => child.props.role === 'detective');
  return { tree, state: detective.props.player.current, live, input, controlsRef, camera, document: bindings.document, frame: delta => frame({}, delta), flushEffects: () => effects.splice(0).forEach(runEffect), cleanup: () => cleanups.reverse().forEach(fn => fn()), spatialRef, manifest, invalidations: () => invalidations };
}

test('detective keeps the conversation pose and facing target when 3D mounts during an open dialogue', () => {
  const npc = { npc_id: 'witness', name: 'Witness' };
  for (const selection of [{ interactionNpcId: npc.npc_id }, { selectedNpcId: npc.npc_id }]) {
    const h = harness({ npcs: [npc], ...selection });
    const detective = React.Children.toArray(h.tree.props.children).find(child => child.props.role === 'detective');
    assert.equal(detective.props.interacting, true);
    const staged = world.stageNpcs([npc], h.manifest.scenes.datacenter, 'test');
    assert.deepEqual(detective.props.interactionTarget.current.position, staged[0].position);
    h.cleanup();
  }
  const h = harness({ npcs: [npc] });
  const detective = React.Children.toArray(h.tree.props.children).find(child => child.props.role === 'detective');
  assert.equal(detective.props.interacting, false);
  assert.equal(detective.props.interactionTarget, null);
  h.cleanup();
});

test('a frame before passive setup cannot leave the stationary nearby interaction disabled', () => {
  const h = harness({ deferEffects: true });
  const spot = h.manifest.scenes.datacenter.hotspots[0];
  h.state.position = [...spot.position];
  const notifications = [];
  h.live.current.onNearbyChange = target => notifications.push(target?.id ?? null);
  h.frame(1 / 60);
  assert.equal(notifications.at(-1), spot.id);
  h.flushEffects();
  assert.equal(notifications.at(-1), null, 'Room setup clears the previous interaction');
  h.frame(1 / 60);
  assert.equal(notifications.at(-1), spot.id, 'The first stable frame restores the interaction without requiring movement');
  assert.deepEqual(h.state.position, spot.position);
  h.cleanup();
});

test('real World frame stops movement under Home suspension even when paused is false and keys remain held', () => {
  const h = harness();
  h.controlsRef.current.forward = true;
  for (let frame = 0; frame < 20; frame++) h.frame(1 / 60);
  assert.ok(h.state.position[2] < 3);
  for (const flag of ['suspended', 'paused', 'hidden', 'inactive']) {
    const position = [...h.state.position];
    if (flag === 'hidden') h.document.hidden = true;
    else if (flag === 'inactive') h.input.current.windowActive = false;
    else h.live.current[flag] = true;
    h.frame(1 / 60);
    assert.deepEqual(h.state.position, position, flag);
    assert.equal(h.state.speed, 0, flag);
    assert.equal(h.state.walking, false, flag);
    h.document.hidden = false; h.input.current.windowActive = true;
    h.live.current.paused = false; h.live.current.suspended = false;
  }
  h.input.current.clear();
  const position = [...h.state.position];
  h.frame(1 / 60);
  assert.deepEqual(h.state.position, position, 'resume cannot restore cleared movement');
  h.cleanup();
  assert.deepEqual(h.spatialRef.current.rooms['["test","datacenter"]'].position, position);
});

test('World requires a direction with R to sprint and clears sprint on pause or hidden page', () => {
  const h = harness();
  const start = [...h.state.position];
  h.controlsRef.current.sprint = true;
  for (let frame = 0; frame < 30; frame++) h.frame(1 / 60);
  assert.deepEqual(h.state.position, start, 'R alone cannot move the actor');
  assert.equal(h.state.sprinting, false);

  h.controlsRef.current.forward = true;
  for (let frame = 0; frame < 120; frame++) h.frame(1 / 60);
  assert.equal(h.state.sprinting, true);
  assert.ok(h.state.speed <= world.SPRINT_SPEED + 1e-8);
  assert.ok(h.state.speed > h.manifest.characters.detective.locomotion.speed);

  h.live.current.paused = true;
  h.frame(1 / 60);
  assert.equal(h.state.sprinting, false);
  assert.equal(h.state.speed, 0);
  h.live.current.paused = false;
  h.document.hidden = true;
  h.frame(1 / 60);
  assert.equal(h.state.sprinting, false);
  assert.equal(h.state.speed, 0);
  h.cleanup();
});

test('World applies survey speed only while walking, lets sprint override it and resumes the selected pace afterward', () => {
  const h = harness();
  h.controlsRef.current.surveyWalk = true;
  const start = [...h.state.position];
  h.frame(1 / 60);
  assert.deepEqual(h.state.position, start, 'selecting survey walk cannot move a stopped actor');
  assert.equal(h.state.surveyWalk, false);
  h.controlsRef.current.forward = true;
  for (let index = 0; index < 45; index++) h.frame(1 / 60);
  assert.equal(h.state.surveyWalk, true);
  assert.ok(h.state.speed > world.SURVEY_WALK_SPEED * .99 && h.state.speed <= world.SURVEY_WALK_SPEED + 1e-8);
  h.controlsRef.current.sprint = true;
  for (let index = 0; index < 45; index++) h.frame(1 / 60);
  assert.equal(h.state.surveyWalk, false);
  assert.equal(h.state.sprinting, true);
  assert.ok(h.state.speed > world.WALK_SPEED && h.state.speed <= world.SPRINT_SPEED + 1e-8);
  h.controlsRef.current.sprint = false;
  for (let index = 0; index < 45; index++) h.frame(1 / 60);
  assert.equal(h.state.surveyWalk, true);
  assert.equal(h.state.sprinting, false);
  assert.ok(h.state.speed <= world.SURVEY_WALK_SPEED + 1e-8, 'releasing R restores the slower selected pace');
  const stopped = [...h.state.position];
  h.controlsRef.current.forward = false;
  h.frame(1 / 60);
  assert.deepEqual(h.state.position, stopped);
  assert.equal(h.state.surveyWalk, false, 'the walking pose is gated off on key release');
  assert.equal(h.controlsRef.current.surveyWalk, true, 'the mode remains selected for the next step');
  assert.deepEqual(Object.keys(h.spatialRef.current.rooms['["test","datacenter"]']).sort(), ['pitch', 'position', 'rotationY', 'yaw']);
  h.cleanup();
});

test('pause, background and input clearing stop the effective survey pose without forgetting its selected mode', () => {
  for (const reason of ['paused', 'suspended', 'hidden', 'inactive', 'clear']) {
    const h = harness();
    h.controlsRef.current.surveyWalk = true; h.controlsRef.current.forward = true;
    for (let frame = 0; frame < 20; frame++) h.frame(1 / 60);
    assert.equal(h.state.surveyWalk, true);
    const position = [...h.state.position];
    if (reason === 'hidden') h.document.hidden = true;
    else if (reason === 'inactive') h.input.current.windowActive = false;
    else if (reason === 'clear') h.input.current.clear();
    else h.live.current[reason] = true;
    h.frame(1 / 60);
    assert.deepEqual(h.state.position, position, reason);
    assert.equal(h.state.surveyWalk, false, reason);
    assert.equal(h.state.walking, false, reason);
    assert.equal(h.controlsRef.current.surveyWalk, true, reason);
    h.cleanup();
  }
});

test('World publishes a position-only live snapshot before cleanup so pagehide can preserve the current frame', () => {
  const h = harness();
  h.controlsRef.current.forward = true;
  h.controlsRef.current.sprint = true;
  h.frame(1 / 60);
  const saved = h.spatialRef.current.rooms['["test","datacenter"]'];
  assert.deepEqual(saved.position, h.state.position);
  assert.equal(saved.rotationY, h.state.rotationY);
  assert.deepEqual(Object.keys(saved).sort(), ['pitch', 'position', 'rotationY', 'yaw']);
  const position = [...saved.position];
  h.state.position[0] += .1;
  assert.deepEqual(saved.position, position, 'the workspace snapshot must not alias mutable locomotion arrays');
  h.cleanup();
});

test('movement onboarding only advances once after actual collision-resolved travel', () => {
  const h = harness();
  let notifications = 0;
  h.live.current.onActualMove = () => notifications++;
  h.controlsRef.current.sprint = true;
  for (let frame = 0; frame < 60; frame++) h.frame(1 / 60);
  assert.equal(notifications, 0, 'R without a direction cannot complete movement');
  h.controlsRef.current.forward = true;
  h.live.current.paused = true;
  for (let frame = 0; frame < 60; frame++) h.frame(1 / 60);
  assert.equal(notifications, 0, 'held movement during a pause cannot complete the tutorial');
  h.live.current.paused = false;
  h.frame(1 / 60);
  assert.equal(notifications, 0, 'one sub-threshold frame is insufficient');
  for (let frame = 0; frame < 180; frame++) h.frame(1 / 60);
  assert.equal(notifications, 1, 'genuine movement reports once, including subsequent frames');
  h.cleanup();
});

test('viewport input treats R as a held sprint key and clears it on release, blur, or hidden page', () => {
  const h = inputHarness();
  h.fire('keydown', { code: 'KeyR', repeat: false });
  assert.equal(h.input.current.keys.sprint, true);
  h.fire('keydown', { code: 'KeyR', repeat: true });
  assert.equal(h.input.current.keys.sprint, true, 'repeated keydown does not toggle sprint off');
  h.fire('keyup', { code: 'KeyR' });
  assert.equal(h.input.current.keys.sprint, false);

  h.fire('keydown', { code: 'KeyR', repeat: false });
  h.fire('keydown', { code: 'KeyW', repeat: false });
  assert.equal(h.input.current.keys.sprint, true);
  assert.equal(h.input.current.keys.forward, true);
  h.windowBlur();
  assert.equal(h.input.current.keys.sprint, false);
  assert.equal(h.input.current.keys.forward, false);

  h.fire('keydown', { code: 'KeyR', repeat: false });
  h.document.hidden = true;
  h.visibility();
  assert.equal(h.input.current.keys.sprint, false);
  assert.equal(h.controlsRef.current.sprint, false);
  h.cleanup?.();
});

test('double-tapping any WASD key sprints on the second press and consumes the pair on release', () => {
  for (const [code, direction] of Object.entries({ KeyW: 'forward', KeyA: 'left', KeyS: 'backward', KeyD: 'right' })) {
    const h = inputHarness();
    const keys = h.input.current.keys;
    h.fire('keydown', { code, timeStamp: 0 });
    assert.equal(keys[direction], true, 'the first tap moves immediately');
    h.fire('keydown', { code, timeStamp: 50, repeat: true });
    h.fire('keydown', { code, timeStamp: 80 });
    assert.equal(keys.sprint, false, 'a release is required between presses');
    h.fire('keyup', { code, timeStamp: 110 });
    h.fire('keydown', { code, timeStamp: 300 });
    assert.equal(keys.sprint, true, code);
    h.fire('keydown', { code, timeStamp: 800, repeat: true });
    assert.equal(keys.sprint, true, 'holding the second press continues sprinting');
    h.fire('keyup', { code, timeStamp: 820 });
    assert.equal(keys[direction], false);
    assert.equal(keys.sprint, false);
    h.fire('keydown', { code, timeStamp: 850 });
    assert.equal(keys.sprint, false, 'the previous sprint press cannot start another pair');
    h.cleanup();
  }
});

test('slow taps, other directions, arrow keys and focus changes cannot complete a sprint gesture', () => {
  const h = inputHarness();
  const tap = (code, timeStamp, extra = {}) => {
    h.fire('keydown', { code, timeStamp, ...extra });
    assert.equal(h.input.current.keys.sprint, false, code + ' at ' + timeStamp);
    h.fire('keyup', { code, timeStamp: timeStamp + 20 });
  };
  tap('KeyW', 0);
  tap('KeyW', 301);
  tap('KeyA', 360);
  tap('KeyW', 410);
  tap('ArrowUp', 470);
  tap('ArrowUp', 510);
  tap('KeyW', 570);
  h.windowBlur();
  tap('KeyW', 610);
  h.input.current.clear();
  tap('KeyW', 645);
  tap('KeyD', 700, { ctrlKey: true });
  tap('KeyD', 780);
  h.fire('keydown', { code: 'KeyD', timeStamp: 850 });
  assert.equal(h.input.current.keys.sprint, true);
  h.windowBlur();
  assert.equal(h.input.current.keys.sprint, false);
  tap('KeyD', 910);
  h.cleanup();
});

test('held sprint sources release independently and arrow aliases keep their direction', () => {
  const h = inputHarness();
  const keys = h.input.current.keys;
  const doubleTap = (code, timeStamp) => {
    h.fire('keydown', { code, timeStamp });
    h.fire('keyup', { code, timeStamp: timeStamp + 30 });
    h.fire('keydown', { code, timeStamp: timeStamp + 100 });
  };
  doubleTap('KeyW', 100);
  h.fire('keydown', { code: 'KeyR', timeStamp: 220 });
  h.fire('keyup', { code: 'KeyR' });
  assert.equal(keys.sprint, true);
  doubleTap('KeyD', 300);
  h.fire('keydown', { code: 'ArrowUp', timeStamp: 420 });
  h.fire('keyup', { code: 'KeyW' });
  assert.ok(keys.forward && keys.right && keys.sprint);
  h.fire('keydown', { code: 'KeyR', timeStamp: 500 });
  h.fire('keyup', { code: 'KeyD' });
  assert.ok(keys.forward && !keys.right && keys.sprint);
  h.fire('keyup', { code: 'KeyR' });
  assert.equal(keys.sprint, false);
  h.cleanup();
});

test('the second W press overrides survey pace in the field and releasing it restores survey walk', () => {
  const keyboard = inputHarness();
  const field = harness();
  field.input.current.keys = keyboard.input.current.keys;
  field.controlsRef.current.surveyWalk = true;
  keyboard.fire('keydown', { code: 'KeyW', timeStamp: 0 });
  field.frame(1 / 60);
  assert.equal(field.state.surveyWalk, true);
  keyboard.fire('keyup', { code: 'KeyW', timeStamp: 60 });
  field.frame(1 / 60);
  keyboard.fire('keydown', { code: 'KeyW', timeStamp: 150 });
  for (let i = 0; i < 40; i++) field.frame(1 / 60);
  assert.ok(field.state.sprinting && !field.state.surveyWalk);
  assert.ok(field.state.speed > world.SPRINT_SPEED * .98);
  keyboard.fire('keydown', { code: 'KeyD', timeStamp: 850 });
  keyboard.fire('keyup', { code: 'KeyW', timeStamp: 870 });
  for (let i = 0; i < 40; i++) field.frame(1 / 60);
  assert.ok(field.state.surveyWalk && !field.state.sprinting);
  assert.ok(Math.abs(field.state.speed - world.SURVEY_WALK_SPEED) < .01);
  keyboard.fire('keyup', { code: 'KeyD' });
  const position = [...field.state.position];
  field.frame(1 / 60);
  assert.deepEqual(field.state.position, position);
  keyboard.cleanup();
  field.cleanup();
});

test('World keeps a stationary camera stable and freezes its pose while suspended', () => {
  const h = harness();
  for (let frame = 0; frame < 100; frame++) h.frame(1 / 60);
  const position = h.camera.position.clone();
  for (let frame = 0; frame < 100; frame++) h.frame(1 / 60);
  assert.ok(position.distanceTo(h.camera.position) < 1e-8);
  h.live.current.suspended = true;
  h.input.current.orbitX = 80;
  const invalidations = h.invalidations();
  h.frame(1 / 60);
  assert.ok(position.distanceTo(h.camera.position) < 1e-8);
  assert.equal(h.invalidations(), invalidations);
  h.cleanup();
});

test('portrait arrival framing leaves room above its panel and restores projection after closing', () => {
  const h = harness();
  h.camera.aspect = .46;
  h.camera.updateProjectionMatrix();
  const position = [...h.state.position];
  h.live.current.overview = true;
  h.live.current.paused = true;
  h.frame(1 / 60);
  assert.equal(h.camera.view.enabled, true);
  assert.equal(h.camera.view.offsetY, 180);
  for (let frame = 0; frame < 100; frame++) h.frame(1 / 60);
  assert.deepEqual(h.state.position, position);
  h.live.current.overview = false;
  h.live.current.paused = false;
  h.frame(1 / 60);
  assert.equal(h.camera.view.enabled, false);
  assert.deepEqual(h.state.position, position);
  h.cleanup();
});

function avatarFrame({ root, player = null, talking = false, interacting = false, interactionTarget = null, targetPosition = null, live, bindings: overrides = {} }) {
  const avatar = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'Avatar');
  let callback;
  const visit = node => {
    if (ts.isCallExpression(node) && node.expression.getText() === 'useFrame') callback = node.arguments[0];
    ts.forEachChild(node, visit);
  };
  visit(avatar);
  const { outputText } = ts.transpileModule(`const result = (${callback.getText()});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  const bindings = {
    MAX_FRAME_DELTA: world.MAX_FRAME_DELTA, MathUtils, root: { current: root }, player,
    talking, interacting, interactionTarget, targetPosition, live,
    input: { current: { windowActive: true } }, document: { hidden: false },
    spine: null, appliedSpineOffset: { current: { x: 0, y: 0, z: 0 } },
    animation: { walkWeight: 0, talkWeight: 0 }, updateAvatarAnimation: () => {},
    locomotion: { speed: world.WALK_SPEED }, gait: {}, position: [0, 0, 0], rotationY: 0,
    npcDemeanor: visuals.npcDemeanor, emotion: 'calm', appearance: null,
    footLock: { lockWeight: 0, applied: new Vector3() }, updateFootLock: () => {},
    footPlant: { needsUpdate: false }, resetFootPlant: () => {}, updateFootPlant: () => {},
    secondaryMotion: { needsUpdate: false }, resetSecondaryMotion: () => {}, updateSecondaryMotion: () => {},
    conversationAttention: { needsUpdate: false }, resetConversationAttention: () => {}, updateConversationAttention: () => {},
    model: new Group(), grounding: {}, soleGroundOffset: () => 0,
    ...overrides,
  };
  return compileFunction(`${outputText}\nreturn result;`, Object.keys(bindings))(...Object.values(bindings));
}

test('ending a conversation preserves the detective facing instead of snapping to the old walking direction', () => {
  for (const reducedMotion of [false, true]) {
    const root = new Group();
    const player = { current: { position: [0, 0, 0], rotationY: 0, speed: 0, distance: 0 } };
    const live = { current: { suspended: false, paused: true, reducedMotion } };
    const speaking = avatarFrame({ root, player, live, interacting: true, interactionTarget: { current: { position: [0, 0, -2] } } });
    for (let index = 0; index < 90; index++) speaking({}, 1 / 60);
    const facing = root.rotation.y;
    assert.ok(Math.abs(facing) > 3, 'the detective has turned to face the person behind them');
    const idle = avatarFrame({ root, player, live });
    idle({}, 1 / 60);
    assert.ok(Math.abs(root.rotation.y - facing) < 1e-8, 'closing dialogue cannot undo the rendered turn');
    assert.equal(player.current.rotationY, facing, 'spatial persistence and the next movement start from the visible facing');
    assert.deepEqual(player.current.position, [0, 0, 0], 'conversation orientation cannot move the collision body');
  }
});

test('stopping, pausing or suspending an Avatar never recenters its visible foot-lock offset', () => {
  for (const reason of ['released', 'paused', 'suspended', 'blurred', 'hidden', 'reduced']) {
    const root = new Group();
    const model = new Group();
    root.add(model);
    const footLock = motion.createFootLock(model);
    // A turn or a partially blended stride can have a nonzero presentation
    // correction when input stops. Never trade that offset for visible drift.
    footLock.applied.set(.018, 0, -.032);
    footLock.appliedWorld.copy(footLock.applied);
    footLock.lockWeight = 1;
    footLock.activeSide = 'left';
    model.position.copy(footLock.applied);
    const released = model.position.clone();
    const player = { current: { position: [1, 0, 2], rotationY: 0, speed: 0, distance: 0, walking: reason !== 'released' } };
    const live = { current: { suspended: reason === 'suspended', paused: reason === 'paused', reducedMotion: reason === 'reduced' } };
    let invalidations = 0;
    const frame = avatarFrame({ root, player, live, bindings: {
      model, footLock, updateFootLock: motion.updateFootLock,
      input: { current: { windowActive: reason !== 'blurred', invalidate: () => invalidations++ } },
      document: { hidden: reason === 'hidden' },
    } });
    for (let index = 0; index < 60; index++) frame({}, 1 / 60);
    assert.deepEqual(model.position.toArray(), released.toArray(), `${reason}: the model stays at its last displayed position`);
    assert.deepEqual(root.position.toArray(), player.current.position);
    assert.equal(footLock.activeSide, null, 'the old world-space anchor is discarded');
    assert.equal(footLock.lockWeight, 0);
    if (reason === 'released') assert.equal(invalidations, 0, 'a held offset must not keep the idle canvas rendering');
    const nextSceneLock = motion.createFootLock(new Group());
    assert.equal(nextSceneLock.applied.length(), 0, 'a fresh scene cannot inherit the old offset');
  }
});

test('an NPC turns toward the detective during pending conversation without waiting for the dialogue panel', () => {
  const root = new Group();
  const live = { current: { suspended: false, paused: true, reducedMotion: false } };
  const frame = avatarFrame({ root, live, interacting: true, targetPosition: { current: { position: [2, 0, 0] } } });
  frame({}, 1 / 60);
  assert.ok(root.rotation.y > 0, 'a newly interacting NPC turns with the talk gesture');
  const facing = root.rotation.y;
  live.current.suspended = true;
  frame({}, 1 / 60);
  assert.equal(root.rotation.y, facing, 'background conversation remains frozen');
});

test('Avatar restores secondary offsets before mixing and applies them after the actor transform but before foot correction', () => {
  const root = new Group();
  const player = { current: { position: [1, 0, 2], rotationY: .7, speed: 1.4, distance: 1.4 / 60, turnRate: 3, walking: true } };
  const live = { current: { suspended: false, paused: false, reducedMotion: false } };
  const events = [];
  const animation = { walkWeight: .5, talkWeight: 0, gaitPhase: .37 };
  const secondaryMotion = { needsUpdate: true };
  let invalidations = 0;
  const frame = avatarFrame({ root, player, live, bindings: {
    animation, secondaryMotion,
    input: { current: { windowActive: true, invalidate: () => invalidations++ } },
    resetFootPlant: () => events.push('reset legs'),
    resetSecondaryMotion: () => events.push('reset secondary'),
    updateAvatarAnimation: () => events.push('mixer'),
    updateSecondaryMotion: (_, __, options) => {
      events.push('secondary');
      assert.deepEqual(root.position.toArray(), player.current.position);
      assert.equal(root.rotation.y, player.current.rotationY, 'head stabilization uses this frame’s published actor yaw');
      assert.equal(options.speed, player.current.speed);
      assert.equal(options.turnRate, player.current.turnRate);
      assert.equal(options.gaitPhase, animation.gaitPhase, 'coat panels follow the exact distance-driven leg phase');
    },
    updateFootLock: () => events.push('foot lock'),
    updateFootPlant: () => events.push('foot plant'),
    soleGroundOffset: () => { events.push('grounding'); return 0; },
  } });
  frame({}, 1 / 60);
  assert.deepEqual(events, ['reset legs', 'reset secondary', 'mixer', 'secondary', 'foot lock', 'foot plant', 'grounding']);
  // A completed Walk fade must still render the final cloth settling frames.
  animation.walkWeight = 0;
  player.current.speed = 0;
  player.current.distance = 0;
  player.current.walking = false;
  invalidations = 0;
  frame({}, 1 / 60);
  assert.equal(invalidations, 1, 'secondary settling keeps the demand canvas alive after the gait stops');
  secondaryMotion.needsUpdate = false;
  invalidations = 0;
  frame({}, 1 / 60);
  assert.equal(invalidations, 0, 'settled clothes do not keep rendering an idle canvas');
});

test('Avatar preserves secondary poses while backgrounded and passes pause, reduced-motion and interaction suppression', () => {
  for (const reason of ['suspended', 'blurred', 'hidden']) {
    const root = new Group();
    const player = { current: { position: [0, 0, 0], rotationY: 0, speed: 0, distance: 0, turnRate: 0, walking: false } };
    const live = { current: { suspended: reason === 'suspended', paused: false, reducedMotion: false } };
    const events = [];
    let invalidations = 0;
    const frame = avatarFrame({ root, player, live, bindings: {
      secondaryMotion: { needsUpdate: true },
      input: { current: { windowActive: reason !== 'blurred', invalidate: () => invalidations++ } },
      document: { hidden: reason === 'hidden' },
      resetFootPlant: () => events.push('reset legs'),
      resetSecondaryMotion: () => events.push('reset secondary'),
      updateAvatarAnimation: (_, __, options) => { assert.equal(options.frozen, true); events.push('frozen mixer'); },
      updateSecondaryMotion: (_, __, options) => { assert.equal(options.frozen, true); events.push('frozen secondary'); },
      updateFootLock: () => events.push('hold foot offset'),
      updateFootPlant: () => events.push('foot plant'),
    } });
    frame({}, 1 / 60);
    assert.deepEqual(events, ['frozen mixer', 'frozen secondary', 'hold foot offset'], `${reason}: no reset removes the last displayed offsets`);
    assert.equal(invalidations, 0);
  }
  const root = new Group();
  const player = { current: { position: [0, 0, 0], rotationY: 0, speed: 2.4, distance: .04, turnRate: 6, walking: false } };
  const live = { current: { suspended: false, paused: true, reducedMotion: true } };
  let options, invalidations = 0;
  const frame = avatarFrame({ root, player, live, interacting: true, bindings: {
    secondaryMotion: { needsUpdate: true },
    input: { current: { windowActive: true, invalidate: () => invalidations++ } },
    updateSecondaryMotion: (_, __, next) => { options = next; },
  } });
  frame({}, 1 / 60);
  assert.equal(options.speed, 0, 'a paused actor cannot continue feeding old acceleration');
  assert.equal(options.turnRate, 0, 'a paused actor cannot continue feeding old cornering');
  assert.equal(options.reducedMotion, true);
  assert.equal(options.talking, true, 'pending proximity interaction protects the thinking pose before the panel opens');
  assert.equal(invalidations, 0, 'reduced motion does not schedule inertial settling');
});

test('background NPCs retain their displayed lean, nod and arm gesture until foreground mixing resumes', () => {
  for (const reason of ['suspended', 'blurred', 'hidden']) {
    const root = new Group(), model = new Group(), spine = new Group(), head = new Group(), forearm = new Group();
    root.add(model); model.add(spine); spine.add(head, forearm);
    const authored = [[.10, .02, -.03], [.04, -.02, .01], [-.2, .03, .02]];
    const joints = [spine, head, forearm];
    joints.forEach((joint, index) => joint.rotation.set(...authored[index]));
    const live = { current: { suspended: false, paused: true, reducedMotion: false } };
    const input = { current: { windowActive: true } }, document = { hidden: false };
    const appliedSpineOffset = { current: { x: 0, y: 0, z: 0 } };
    const appliedConversation = { current: { headX: 0, headY: 0, forearmX: 0 } };
    let foregroundFrames = 0, frozenFrames = 0;
    const frame = avatarFrame({ root, live, talking: true, bindings: {
      model, spine, input, document, appliedSpineOffset, appliedConversation,
      presentationBones: { head, forearm },
      animation: { walkWeight: 0, talkWeight: .5, mixer: { time: .5 } },
      npcDemeanor: () => ({ bodyPitch: .035, hesitation: .012 }),
      conversationOffsets: () => ({ headX: .014, headY: -.019, forearmX: .08 }),
      updateAvatarAnimation: (_, __, options) => {
        if (options.frozen) { frozenFrames++; return; }
        foregroundFrames++;
        joints.forEach((joint, index) => {
          ['x', 'y', 'z'].forEach((axis, component) => assert.ok(Math.abs(joint.rotation[axis] - authored[index][component]) < 1e-12,
            `${reason}: foreground mixing sees the authored pose with the previous offset removed exactly once`));
          joint.rotation.set(...authored[index]);
        });
        assert.deepEqual(appliedSpineOffset.current, { x: 0, y: 0, z: 0 });
        assert.deepEqual(appliedConversation.current, { headX: 0, headY: 0, forearmX: 0 });
      },
    } });
    frame({}, 1 / 60);
    const displayed = joints.map(joint => joint.quaternion.toArray());
    const spineOffset = { ...appliedSpineOffset.current }, conversationOffset = { ...appliedConversation.current };
    assert.ok(spineOffset.x > .03 && conversationOffset.headX > .01 && conversationOffset.forearmX > .03,
      'exercise a real visible demeanor and conversation overlay');
    live.current.suspended = reason === 'suspended';
    input.current.windowActive = reason !== 'blurred';
    document.hidden = reason === 'hidden';
    for (let index = 0; index < 60; index++) {
      frame({}, 1 / 60);
      assert.deepEqual(joints.map(joint => joint.quaternion.toArray()), displayed, `${reason}: no frozen frame removes a displayed NPC offset`);
      assert.deepEqual(appliedSpineOffset.current, spineOffset);
      assert.deepEqual(appliedConversation.current, conversationOffset);
    }
    live.current.suspended = false; input.current.windowActive = true; document.hidden = false;
    for (let index = 0; index < 2; index++) {
      frame({}, 1 / 60);
      assert.deepEqual(joints.map(joint => joint.quaternion.toArray()), displayed, 'resumed frames reset and reapply without accumulation or a pose snap');
    }
    assert.equal(frozenFrames, 60);
    assert.equal(foregroundFrames, 3);
  }
});

const witnessBytes = readFileSync(new URL('../public/assets/theater/witness.glb', import.meta.url));
const witnessGltf = await new GLTFLoader().parseAsync(witnessBytes.buffer.slice(witnessBytes.byteOffset, witnessBytes.byteOffset + witnessBytes.length), '');
const headYaw = head => {
  const forward = new Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new Quaternion()));
  return Math.atan2(forward.x, forward.z);
};
const angleDifference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const rotationDifference = (a, b) => a.clone().normalize().angleTo(b.clone().normalize());

function attentionAvatar({ yaw = 0, focus = [2, 0, 0] } = {}) {
  const root = new Group(), model = clone(witnessGltf.scene);
  root.add(model); root.rotation.y = yaw;
  const head = model.getObjectByName('Head'), neck = model.getObjectByName('Neck');
  const live = { current: { suspended: false, paused: true, reducedMotion: false } };
  const input = { current: { windowActive: true } }, document = { hidden: false };
  const targetPosition = { current: { position: focus } };
  const animation = motion.createAvatarAnimation(new AnimationMixer(model), witnessGltf.animations);
  const conversationAttention = attention.createConversationAttention(model);
  let authoredPose, nodPose, beforeAttentionYaw, invalidations = 0;
  input.current.invalidate = () => invalidations++;
  const bindings = {
    model, live, input, document, animation, conversationAttention, rotationY: yaw,
    spine: model.getObjectByName('Spine'),
    presentationBones: { head, forearm: model.getObjectByName('ForearmR') },
    appliedSpineOffset: { current: { x: 0, y: 0, z: 0 } },
    appliedConversation: { current: { headX: 0, headY: 0, forearmX: 0 } },
    npcDemeanor: () => ({ bodyPitch: 0, hesitation: 0 }),
    conversationOffsets: () => ({ headX: .024, headY: -.012, forearmX: .04 }),
    resetConversationAttention: attention.resetConversationAttention,
    updateAvatarAnimation: (state, delta, options) => {
      if (!options.frozen && authoredPose) {
        [head, neck].forEach((bone, index) => assert.ok(rotationDifference(bone.quaternion, authoredPose[index]) < 1e-7,
          `${bone.name}: the previous gaze and conversation nod are removed before the next mixer sample`));
      }
      motion.updateAvatarAnimation(state, delta, options);
      if (!options.frozen) authoredPose = [head, neck].map(bone => bone.quaternion.clone());
    },
    updateConversationAttention: (state, delta, options) => {
      if (!options.frozen) {
        nodPose = [head, neck].map(bone => bone.quaternion.clone());
        beforeAttentionYaw = headYaw(head);
      }
      attention.updateConversationAttention(state, delta, options);
    },
  };
  return {
    root, model, head, neck, live, input, document, targetPosition, conversationAttention,
    nodPose: () => nodPose, beforeAttentionYaw: () => beforeAttentionYaw,
    invalidations: () => invalidations,
    frame: avatarFrame({ root, live, targetPosition, interacting: true, bindings }),
    idleFrame: avatarFrame({ root, live, targetPosition, bindings }),
  };
}

test('actual NPC conversation frames lead the turning torso with the head and preserve the existing nod', () => {
  const subject = attentionAvatar();
  subject.frame({}, 1 / 60);
  assert.ok(subject.root.rotation.y > 0 && subject.root.rotation.y < Math.PI / 2, 'the torso has begun its approach turn');
  assert.ok(angleDifference(headYaw(subject.head), subject.beforeAttentionYaw()) > .005,
    'the visible head starts toward the detective ahead of the still-turning torso');
  assert.ok(subject.conversationAttention.needsUpdate, 'an unsettled gaze continues demand rendering');
  assert.ok(subject.invalidations() > 0);
  for (let index = 0; index < 90; index++) subject.frame({}, 1 / 60);
  const noddedPose = subject.nodPose();
  attention.resetConversationAttention(subject.conversationAttention);
  [subject.head, subject.neck].forEach((bone, index) => assert.ok(rotationDifference(bone.quaternion, noddedPose[index]) < 1e-7,
    'attention restores the existing conversation nod exactly'));
  for (let index = 0; index < 180; index++) subject.idleFrame({}, 1 / 60);
  assert.equal(subject.conversationAttention.needsUpdate, false, 'attention relaxes completely after the conversation ends');
});

test('actual NPC attention crosses the yaw seam in the shortest direction and freezes with the whole displayed pose', () => {
  for (const reason of ['suspended', 'blurred', 'hidden']) for (const direction of [-1, 1]) {
    const startingYaw = direction * (Math.PI - .035), targetYaw = direction * (-Math.PI + .04);
    const subject = attentionAvatar({ yaw: startingYaw, focus: [Math.sin(targetYaw) * 2, 0, Math.cos(targetYaw) * 2] });
    subject.frame({}, 1 / 60);
    assert.ok(direction * angleDifference(subject.root.rotation.y, startingYaw) > 0, 'the torso crosses the seam along the short arc');
    assert.ok(direction * angleDifference(headYaw(subject.head), subject.beforeAttentionYaw()) > 0, 'head attention follows the same short arc');
    const displayed = [subject.root, subject.head, subject.neck].map(node => node.quaternion.toArray());
    const invalidations = subject.invalidations();
    subject.live.current.suspended = reason === 'suspended';
    subject.input.current.windowActive = reason !== 'blurred';
    subject.document.hidden = reason === 'hidden';
    for (let index = 0; index < 60; index++) {
      subject.frame({}, 1 / 60);
      assert.deepEqual([subject.root, subject.head, subject.neck].map(node => node.quaternion.toArray()), displayed, `${reason}: gaze stays exactly frozen`);
    }
    assert.equal(subject.invalidations(), invalidations, 'background gaze cannot keep scheduling frames');
    subject.live.current.suspended = false; subject.input.current.windowActive = true; subject.document.hidden = false;
    subject.live.current.reducedMotion = true;
    subject.frame({}, 1 / 60);
    [subject.head, subject.neck].forEach((bone, index) => assert.ok(rotationDifference(bone.quaternion, subject.nodPose()[index]) < 1e-7,
      'reduced motion removes the gaze on the first foreground frame'));
    assert.equal(subject.conversationAttention.needsUpdate, false);
  }
});

test('the detective never receives NPC attention, including conversation, background and reduced-motion frames', () => {
  const root = new Group();
  const player = { current: { position: [0, 0, 0], rotationY: 0, speed: 0, distance: 0 } };
  const live = { current: { suspended: false, paused: true, reducedMotion: false } };
  const frame = avatarFrame({ root, player, live, interacting: true, interactionTarget: { current: { position: [2, 0, 0] } }, bindings: {
    resetConversationAttention: () => assert.fail('NPC gaze reset cannot touch the detective thinking pose'),
    updateConversationAttention: () => assert.fail('NPC gaze cannot change the detective hand/chin pose'),
  } });
  frame({}, 1 / 60);
  live.current.suspended = true;
  frame({}, 1 / 60);
  live.current.suspended = false; live.current.reducedMotion = true;
  frame({}, 1 / 60);
});

test('Avatar forwards survey walk to both motion layers only for an actively surveying detective', () => {
  for (const mode of ['survey', 'ordinary', 'paused', 'sprinting', 'talking', 'interacting', 'npc']) {
    const root = new Group();
    const player = mode === 'npc' ? null : { current: {
      position: [0, 0, 0], rotationY: 0, speed: .82, distance: .82 / 60,
      surveyWalk: mode !== 'ordinary', sprinting: mode === 'sprinting', walking: true,
    } };
    const live = { current: { suspended: false, paused: mode === 'paused', reducedMotion: false } };
    let mixerSurvey, secondarySurvey;
    const frame = avatarFrame({ root, player, live, talking: mode === 'talking', interacting: mode === 'interacting', bindings: {
      updateAvatarAnimation: (_, __, options) => { mixerSurvey = options.surveyWalk; },
      updateSecondaryMotion: (_, __, options) => { secondarySurvey = options.surveyWalk; },
    } });
    frame({}, 1 / 60);
    assert.equal(mixerSurvey, mode === 'survey', `${mode}: the authored animation uses the gated player mode`);
    assert.equal(secondarySurvey, mode === 'npc' ? undefined : mode === 'survey', `${mode}: NPCs and conversation gestures remain isolated`);
  }
});
