/* eslint-disable react/no-unknown-property -- React Three Fiber scene primitives. */
import NoirArchitecture from './NoirArchitecture.jsx';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { DataTexture, LinearFilter, PMREMGenerator, RGBAFormat } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createContactShadows, updateContactShadows } from '@/game/theaterContactShadows.js';
import { sceneInteractionProfile } from '@/game/theaterWorld.js';
import { SCENE_ART, sceneEvidenceCount } from '@/game/theaterVisuals.js';
import { cancelDeferredDispose, deferDispose } from '@/lib/deferredDispose.js';

export function FieldLighting({ sceneName, room, quality }) {
  const art = SCENE_ART[sceneName];
  const { gl, scene } = useThree();
  useEffect(() => {
    const environment = new RoomEnvironment();
    const generator = new PMREMGenerator(gl);
    // At the generator's 256px resolution, .04 stays within its 20-tap
    // blur kernel; .06 is truncated and warns every time a room mounts.
    const target = generator.fromScene(environment, .04);
    const previous = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    scene.environment = target.texture;
    scene.environmentIntensity = .14;
    environment.dispose(); generator.dispose();
    return () => { scene.environment = previous; scene.environmentIntensity = previousIntensity; target.dispose(); };
  }, [gl, scene]);
  const console = room.hotspots.find(spot => spot.id === 'workstation')?.focusPosition || [-3.6, 1.2, -2.7];
  return <>
    <NoirArchitecture room={sceneName} />
    <color attach="background" args={[art.background]} />
    <fog attach="fog" args={[art.background, 7.5, art.fog]} />
    <hemisphereLight args={[art.fill, '#39232a', .52]} />
    <directionalLight position={[-4.3, 6.4, 3.2]} intensity={art.intensity} color={art.key}
      castShadow={quality.shadows} shadow-mapSize-width={quality.shadowSize} shadow-mapSize-height={quality.shadowSize}
      shadow-camera-left={-7.6} shadow-camera-right={7.6} shadow-camera-top={6.8} shadow-camera-bottom={-6.8}
      shadow-camera-near={.1} shadow-camera-far={22} shadow-normalBias={.011} shadow-bias={-.00012} shadow-radius={3} />
    <directionalLight position={[3.8, 2.6, -5.5]} intensity={art.rimStrength} color={art.rim} />
    <pointLight position={[console[0] - (sceneName === 'office' ? .67 : 0), sceneName === 'office' ? 1.43 : 1.86, console[2] + .22]}
      color={art.accent} intensity={sceneName === 'office' ? 4.2 : 6} distance={4.8} decay={2} />
    <pointLight position={[.1, 1.55, -5.05]} color={art.rim} intensity={11} distance={6.6} decay={2} />
    {quality.antialias && <pointLight position={[3.6, 2.6, -.1]} color={art.practical} intensity={15} distance={6.7} decay={2} />}
    {sceneName === 'balcony' && <CityBackdrop reduced={quality.dpr === 1} />}
  </>;
}

function CityBackdrop({ reduced }) {
  return <group position={[0, 0, -21]}>
    {Array.from({ length: reduced ? 9 : 17 }, (_, index) => {
      const height = 5 + (index * 7 % 13);
      const x = (index - (reduced ? 4 : 8)) * 3.2;
      return <group key={index} position={[x, height / 2 - 4, -(index % 3) * 2]}>
        <mesh><boxGeometry args={[2.1, height, 2.1]} /><meshStandardMaterial color="#141e32" roughness={.9} /></mesh>
        {[.2, .45, .7].map((fraction, row) => <mesh key={row} position={[0, height * (fraction - .5), 1.06]}><boxGeometry args={[1.3, .045, .012]} /><meshBasicMaterial color={index % 3 ? '#71869f' : '#c3a276'} transparent opacity={.45} /></mesh>)}
      </group>;
    })}
  </group>;
}

function contactTexture() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const distance = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
    data[(y * size + x) * 4 + 3] = Math.round(Math.max(0, 1 - distance) ** 1.55 * 243);
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.magFilter = LinearFilter; texture.needsUpdate = true;
  return texture;
}

export function FootShadow({ model }) {
  const group = useRef(null);
  const texture = useMemo(contactTexture, []);
  const contacts = useMemo(() => createContactShadows(model), [model]);
  useEffect(() => {
    cancelDeferredDispose(texture);
    return () => deferDispose(texture, () => texture.dispose());
  }, [texture]);
  useFrame(() => {
    if (!contacts || !group.current) return;
    // These meshes are children of the same avatar root as the armature.
    group.current.updateWorldMatrix(true, false);
    for (const foot of contacts.feet) foot.bone.updateWorldMatrix(true, false);
    const feet = updateContactShadows(contacts, group.current.matrixWorld);
    feet.forEach((foot, index) => {
      const patch = group.current.children[index];
      patch.position.set(foot.x, .016, foot.z);
      patch.rotation.y = foot.yaw;
      patch.scale.set(foot.spread, 1, foot.spread);
      patch.children[0].material.opacity = foot.opacity;
    });
  }, -.1);
  return <group ref={group}>
    {['left', 'right'].map(side => <group key={side}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[.37, .63]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
    </group>)}
  </group>;
}

export function FieldFeedback({ room, progress, focusedId, focusedType = '', sceneName = 'office', caseData = null, zoneId = null }) {
  const evidence = room.hotspots.find(spot => spot.id === 'evidence')?.focusPosition || [3.75, 1.07, -2.85];
  const console = room.hotspots.find(spot => spot.id === 'workstation')?.focusPosition || [-3.65, 1.3, -2.75];
  const evidenceProfile = sceneInteractionProfile(sceneName, 'evidence');
  const visibleEvidence = caseData && zoneId ? sceneEvidenceCount(caseData, zoneId, progress) : Math.min(progress.evidenceCount, evidenceProfile.markerOffsets.length);
  const markerOffsets = evidenceProfile.markerOffsets || [[-.24, .08], [0, 0], [.24, -.06]];
  return <>
    {Array.from({ length: Math.min(visibleEvidence, markerOffsets.length) }, (_, index) => <group key={index} position={[evidence[0] + markerOffsets[index][0], evidence[1] + .10, evidence[2] + .28 + markerOffsets[index][1]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[.16, .11]} /><meshBasicMaterial color="#d8bd85" side={2} /></mesh>
      <mesh position={[0, .012, .005]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[.10, .015]} /><meshBasicMaterial color="#4c3820" side={2} /></mesh>
    </group>)}
    {(progress.terminalActive || focusedType === 'terminal' || focusedId === 'workstation') && <mesh position={[console[0], console[1] + .04, console[2] + .12]}><boxGeometry args={[.32, .017, .018]} /><meshBasicMaterial color={sceneInteractionProfile(sceneName, 'workstation').accent} /></mesh>}
  </>;
}
