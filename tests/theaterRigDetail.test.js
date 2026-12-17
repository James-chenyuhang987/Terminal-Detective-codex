import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AnimationMixer, LoopOnce, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const assetRoot = new URL('../public/assets/theater/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', assetRoot)));
const canonical = name => name.replace(/\./g, '');
const rotationDistance = (a, b) => a.clone().normalize().angleTo(b.clone().normalize());
const addedJoints = role => [
  'Chest', 'Neck', 'ClavicleL', 'ClavicleR',
  ...(['detective', 'scientist'].includes(role) ? ['CoatTipL', 'CoatTipR'] : []),
  ...(role === 'detective' ? ['Scarf'] : []),
];
const updateSkin = model => {
  model.updateMatrixWorld(true);
  model.traverse(node => { if (node.isSkinnedMesh) node.skeleton.update(); });
};
const vertexPosition = ({ mesh, index }) => mesh.getVertexPosition(index, new Vector3()).applyMatrix4(mesh.matrixWorld);
const attributesHash = geometry => {
  const hash = createHash('sha256');
  for (const [name, attribute] of Object.entries(geometry.attributes).sort()) {
    hash.update(name);
    const data = attribute.array;
    hash.update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  }
  return hash.digest('hex');
};

for (const [role, asset] of Object.entries(manifest.characters)) {
  const bytes = readFileSync(new URL(asset.file, assetRoot));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  const names = addedJoints(role);

  test(`${role} detail joints deform weighted skin within the character geometry budget`, () => {
    const model = clone(gltf.scene);
    const controls = role === 'detective'
      ? ['UpperLids', ...['L', 'R'].flatMap(side => ['Iris', 'Brow', 'LipCorner', 'Fingers'].map(name => name + side))]
      : [];
    const weighted = [...names, ...controls];
    const bones = new Map();
    const vertices = new Map(weighted.map(name => [name, []]));
    let triangles = 0;
    const geometries = new Set();
    model.traverse(node => {
      if (node.isBone) bones.set(canonical(node.name), node);
      if (!node.isSkinnedMesh) return;
      geometries.add(node.geometry);
      triangles += (node.geometry.index?.count || node.geometry.attributes.position.count) / 3;
      const { position, skinIndex, skinWeight } = node.geometry.attributes;
      assert.equal(skinIndex.itemSize, 4, 'the browser skin uses at most four influences per vertex');
      assert.equal(skinWeight.itemSize, 4);
      for (let index = 0; index < position.count; index++) {
        let total = 0;
        for (let component = 0; component < 4; component++) {
          const weight = skinWeight.getComponent(index, component);
          assert.ok(Number.isFinite(weight) && weight >= 0 && weight <= 1);
          total += weight;
          const bone = node.skeleton.bones[skinIndex.getComponent(index, component)];
          assert.ok(bone, 'every exported skin index resolves to a real bone');
          if (weight >= .05) vertices.get(canonical(bone.name))?.push({ mesh: node, index });
        }
        assert.ok(Math.abs(total - 1) < .0001, 'added influences remain normalized');
      }
    });
    assert.equal(triangles, asset.triangles);
    assert.ok(triangles < 20_000 && bytes.length < 2_000_000, 'richer characters remain small enough for the existing renderer');
    assert.ok(geometries.size <= 16, 'details remain joined into material primitives rather than separate draw objects');
    assert.ok(bones.size < 40, 'secondary motion uses a compact rig');
    updateSkin(model);
    for (const name of weighted) {
      const bone = bones.get(name);
      assert.ok(bone, `${name} exists in the actual exported skin`);
      const samples = vertices.get(name);
      assert.ok(samples.length >= 8, `${name} influences a surface, not an unweighted placeholder joint`);
      if (name.startsWith('Iris')) {
        assert.equal(bone.parent.name, 'Eyelids');
        assert.deepEqual(new Set(samples.map(s => s.mesh.material.name)), new Set(['white', 'hair-brown', 'ink']));
      }
      // Move just this joint. A vertex-weight count alone can pass even when
      // the skin's bind matrix or exported bone hierarchy is broken.
      const before = samples.map(vertexPosition);
      const rotation = bone.quaternion.clone();
      const position = bone.position.clone();
      if (controls.includes(name) && !name.startsWith('Fingers')) bone.position.y += .002;
      else {
        bone.rotateX(.10);
        bone.rotateZ(.05);
      }
      updateSkin(model);
      const movement = Math.max(...samples.map((sample, index) => vertexPosition(sample).distanceTo(before[index])));
      assert.ok(movement > .0005 && movement < .15, `${name} produces bounded visible skin deformation (${movement}m)`);
      bone.quaternion.copy(rotation);
      bone.position.copy(position);
      updateSkin(model);
    }
  });

  test(`${role} secondary walking motion is locally animated, bounded and continuous at every loop seam`, () => {
    const model = clone(gltf.scene);
    const bones = names.map(name => model.getObjectByName(name) || model.getObjectByName(name.replace(/([LR])$/, '.$1')));
    assert.ok(bones.every(Boolean), 'the richer rig is exported');
    const mixer = new AnimationMixer(model);
    for (const clip of gltf.animations) {
      mixer.stopAllAction();
      const action = mixer.clipAction(clip).reset().setLoop(LoopOnce, 1).play();
      action.clampWhenFinished = true;
      mixer.setTime(0);
      updateSkin(model);
      const first = bones.map(bone => ({ rotation: bone.quaternion.clone(), position: bone.position.clone(), scale: bone.scale.clone() }));
      const angularRanges = names.map(() => 0);
      for (let frame = 1; frame <= 120; frame++) {
        mixer.setTime(clip.duration * frame / 120);
        updateSkin(model);
        bones.forEach((bone, index) => {
          const angle = rotationDistance(bone.quaternion, first[index].rotation);
          angularRanges[index] = Math.max(angularRanges[index], angle);
          assert.ok(angle < .35, `${names[index]}/${clip.name}: secondary motion cannot overpower the main pose`);
          assert.ok(bone.position.distanceTo(first[index].position) < .025, `${names[index]} remains attached to its parent`);
          assert.ok(bone.scale.distanceTo(first[index].scale) < 1e-6, 'secondary motion does not stretch the skin');
        });
      }
      bones.forEach((bone, index) => {
        assert.ok(rotationDistance(bone.quaternion, first[index].rotation) < 1e-5, `${names[index]}/${clip.name}: exact rotation loop`);
        assert.ok(bone.position.distanceTo(first[index].position) < 1e-6, `${names[index]}/${clip.name}: exact translation loop`);
        if (clip.name === 'Walk') assert.ok(angularRanges[index] > .005,
          `${names[index]} has its own walking motion instead of only inheriting the parent transform`);
      });
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
  });

  test(`${role} detailed animated clones preserve the loader template and shared geometry`, () => {
    const originalBones = new Map();
    const originalGeometry = new Map();
    gltf.scene.traverse(node => {
      if (node.isBone) originalBones.set(node.name, { node, rotation: node.quaternion.clone(), position: node.position.clone() });
      if (node.isSkinnedMesh) originalGeometry.set(node.geometry, attributesHash(node.geometry));
    });
    const first = clone(gltf.scene), second = clone(gltf.scene);
    const mixer = new AnimationMixer(first);
    mixer.clipAction(gltf.animations.find(clip => clip.name === 'Walk')).play();
    mixer.setTime(.37);
    updateSkin(first);
    first.traverse(node => {
      if (node.isSkinnedMesh) assert.ok(originalGeometry.has(node.geometry), 'instances share immutable mesh buffers');
      if (node.isBone) assert.notEqual(node, originalBones.get(node.name).node, 'each character owns its pose');
    });
    for (const [name, original] of originalBones) {
      assert.ok(original.node.quaternion.equals(original.rotation));
      assert.ok(original.node.position.equals(original.position));
      assert.ok(second.getObjectByName(name).quaternion.equals(original.rotation), 'another actor stays in its own pose');
    }
    for (const [geometry, hash] of originalGeometry) assert.equal(attributesHash(geometry), hash, 'animation never rewrites cached mesh attributes');
    mixer.stopAllAction();
    mixer.uncacheRoot(first);
  });
}
