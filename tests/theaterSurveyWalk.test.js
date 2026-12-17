import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { AnimationMixer, Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createSurveyWalkClip, SURVEY_WALK_DURATION, SURVEY_WALK_STRIDE } from '../src/game/theaterSurveyWalk.js';
import { createAvatarAnimation, createFootLock, createSoleGrounding, soleGroundOffset, stepLocomotion, updateAvatarAnimation, updateFootLock } from '../src/game/theaterMotion.js';
import { createFootPlant, resetFootPlant, updateFootPlant } from '../src/game/theaterFootPlant.js';
import { SURVEY_WALK_SPEED, WALK_SPEED } from '../src/game/theaterWorld.js';

const bytes = readFileSync(new URL('../public/assets/theater/detective.glb', import.meta.url));
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
const walk = gltf.animations.find(clip => clip.name === 'Walk');
const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);
const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const room = { bounds: { min: [-20, 0, -20], max: [20, 4, 20] }, spawn: [0, 0, 0], colliders: [] };

function shoeVertices(model, side) {
  const vertices = [];
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let index = 0; index < position.count; index++) {
      if (skinWeight.getX(index) > .99 && mesh.skeleton.bones[skinIndex.getX(index)].name === `Foot${side}`) vertices.push({ mesh, index });
    }
  });
  return vertices;
}

function updateSkin(model) {
  model.updateWorldMatrix(true, false);
  model.updateMatrixWorld(true);
  model.traverse(node => { if (node.isSkinnedMesh) node.skeleton.update(); });
}

function soleHeight(vertices) {
  const point = new Vector3();
  return Math.min(...vertices.map(({ mesh, index }) => mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld).y));
}

test('survey clip uses actual shorter steps and low swing with the exported boots planted through contact', () => {
  const model = clone(gltf.scene);
  const clip = createSurveyWalkClip(model, walk);
  assert.equal(clip.name, 'SurveyWalk');
  close(clip.duration, SURVEY_WALK_DURATION);
  assert.ok(SURVEY_WALK_STRIDE < WALK_SPEED * walk.duration * .72);
  const mixer = new AnimationMixer(model);
  mixer.clipAction(clip).play();
  const legs = ['L', 'R'].map(side => ({ side, vertices: shoeVertices(model, side), anchor: null, peak: 0, contacts: 0 }));
  let minimumPelvis = Infinity, maximumPelvis = -Infinity;
  for (let frame = 0; frame < 120; frame++) {
    const phase = frame / 120;
    mixer.setTime(phase * clip.duration);
    model.position.z = phase * SURVEY_WALK_STRIDE;
    updateSkin(model);
    const pelvis = model.getObjectByName('Hips').getWorldPosition(new Vector3());
    minimumPelvis = Math.min(minimumPelvis, pelvis.y);
    maximumPelvis = Math.max(maximumPelvis, pelvis.y);
    for (const leg of legs) {
      const cycle = (phase + (leg.side === 'R' ? .5 : 0)) % 1;
      const height = soleHeight(leg.vertices);
      assert.ok(height >= -.0002, `phase ${phase}: ${leg.side} boot penetrates ${height}m`);
      if (cycle < .56) close(height, 0, .0002);
      leg.peak = Math.max(leg.peak, height);
      if (cycle > .11 && cycle < .39) {
        const ankle = model.getObjectByName(`Foot${leg.side}`).getWorldPosition(new Vector3());
        leg.anchor ||= ankle.clone();
        assert.ok(ankle.distanceTo(leg.anchor) < .0002, 'the actual supporting ankle remains fixed as the actor advances');
        leg.contacts++;
      } else leg.anchor = null;
    }
  }
  assert.ok(maximumPelvis - minimumPelvis < .027, 'survey pelvis excursion stays below the normal 4cm support lift');
  for (const leg of legs) {
    assert.ok(leg.contacts > 25);
    assert.ok(leg.peak > .041 && leg.peak < .047, 'the shoe clears the floor by about 4.4cm, half the normal swing');
  }
});

test('survey generation is cached without changing loaded clips, bones or geometry, and rejects incompatible rigs/gaits', async () => {
  const tracks = walk.tracks.map(track => track.values.slice());
  const bones = [];
  gltf.scene.traverse(node => { if (node.isBone) bones.push([node, node.position.clone(), node.quaternion.clone()]); });
  const first = createSurveyWalkClip(clone(gltf.scene), walk);
  assert.equal(createSurveyWalkClip(clone(gltf.scene), walk), first);
  assert.equal(createSurveyWalkClip(clone(gltf.scene), walk, { stance: .65 }), null, 'cache does not override gait compatibility');
  const incomplete = clone(gltf.scene);
  incomplete.getObjectByName('Neck').name = 'OldRigNeck';
  assert.equal(createSurveyWalkClip(incomplete, walk), null);
  for (const [index, track] of walk.tracks.entries()) assert.deepEqual(track.values, tracks[index]);
  for (const [bone, position, quaternion] of bones) {
    assert.deepEqual(bone.position.toArray(), position.toArray());
    assert.deepEqual(bone.quaternion.toArray(), quaternion.toArray());
  }
  for (const role of ['witness', 'security', 'scientist']) {
    const data = readFileSync(new URL(`../public/assets/theater/${role}.glb`, import.meta.url));
    const npc = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '');
    const animation = createAvatarAnimation(new AnimationMixer(clone(npc.scene)), npc.animations);
    assert.equal(animation.surveyAction, null);
    updateAvatarAnimation(animation, 1 / 60, { speed: SURVEY_WALK_SPEED, surveyWalk: true });
    assert.equal(animation.surveyWeight, 0, 'generic NPCs retain their original walk');
  }
});

test('normal/survey switching shares phase and real support contact at 30/60/144 Hz, including rapid reversal and stop', () => {
  for (const hz of [30, 60, 144]) {
    const root = new Group(), model = clone(gltf.scene);
    root.add(model);
    const animation = createAvatarAnimation(new AnimationMixer(model), gltf.animations);
    const lock = createFootLock(model), plant = createFootPlant(model), grounding = createSoleGrounding(model);
    const state = { position: [0, 0, 0], rotationY: 0, speed: 0, distance: 0 };
    const shoes = ['L', 'R'].flatMap(side => shoeVertices(model, side));
    let side = null, anchor = null, contacts = 0;
    for (let frame = 0; frame < hz * 4; frame++) {
      const time = frame / hz;
      const surveyWalk = time >= .7 && (time < 2 || time >= 2.12 && time < 2.35);
      const moving = time < 3.4;
      stepLocomotion(state, moving ? [0, 1] : [0, 0], 1 / hz, room, { speed: surveyWalk ? SURVEY_WALK_SPEED : WALK_SPEED });
      const { speed, distance } = state;
      resetFootPlant(plant);
      const previousPhase = animation.walkPhase;
      updateAvatarAnimation(animation, 1 / hz, { speed, distance, surveyWalk });
      const stride = WALK_SPEED + (SURVEY_WALK_STRIDE - WALK_SPEED) * animation.surveyWeight;
      close(animation.walkPhase, (previousPhase + distance / stride) % 1, 1e-6);
      close(animation.surveyAction.time / SURVEY_WALK_DURATION, animation.actions.Walk.time / animation.walkDuration);
      close(animation.locomotionActions.Walk.getEffectiveWeight() + animation.surveyAction.getEffectiveWeight(), animation.walkWeight);
      root.position.fromArray(state.position);
      updateFootLock(lock, animation, model, { delta: 1 / hz, stationary: !moving });
      updateFootPlant(plant, animation, { delta: 1 / hz, stationary: !moving });
      model.position.y = animation.walkWeight > .0001 ? soleGroundOffset(grounding, model) : 0;
      updateSkin(model);
      const leg = plant.legs.find(item => item.active);
      if (leg) {
        const ankle = leg.foot.getWorldPosition(new Vector3());
        if (side === leg.side) {
          assert.ok(horizontalDistance(ankle, anchor) < .002, `${hz}Hz: changing stride cannot slide the supporting ankle`);
          contacts++;
        } else anchor = ankle;
      }
      side = leg?.side;
      if (frame % 4 === 0) {
        const floor = soleHeight(shoes);
        assert.ok(floor >= -.0002, `${hz}Hz frame ${frame} phase ${animation.walkPhase} survey ${animation.surveyWeight}: blended boots reach ${floor}m`);
      }
      assert.ok(Number.isFinite(animation.surveyWeight) && animation.surveyWeight >= 0 && animation.surveyWeight <= 1);
    }
    assert.ok(contacts > hz / 2);
    assert.equal(animation.walkWeight, 0);
    assert.equal(animation.locomotionState, 'idle');
    const phase = animation.walkPhase;
    const weight = animation.surveyWeight;
    updateAvatarAnimation(animation, 1 / hz, { speed: SURVEY_WALK_SPEED, surveyWalk: true, frozen: true });
    assert.equal(animation.walkPhase, phase);
    assert.equal(animation.surveyWeight, weight);
    updateAvatarAnimation(animation, 1 / hz, { speed: SURVEY_WALK_SPEED, surveyWalk: true, reducedMotion: true });
    assert.equal(animation.surveyWeight, 0);
    assert.equal(animation.walkWeight, 0);
  }
});
