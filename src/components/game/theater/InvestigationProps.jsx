/* eslint-disable react/no-unknown-property -- React Three Fiber scene primitives. */
import { useMemo } from 'react';
import { Html, useGLTF } from '@react-three/drei';
import { Mesh } from 'three';
import { investigationPropKind, targetKey } from '@/game/theaterWorld.js';
import { observationPresentation } from '@/game/observationPresentation.js';
import ObservationPropDetails from './ObservationPropDetails.jsx';

export const INVESTIGATION_PROP_FILE = 'investigation-props.glb';
const ASSET_URL = `${import.meta.env.BASE_URL}assets/theater/${INVESTIGATION_PROP_FILE}`;
const NODES = { document: 'DocumentProp', terminal: 'TerminalProp', sample: 'SampleProp', device: 'DeviceProp' };

/** Public observation viewer and room dressing share the same cached asset. */
function CachedInvestigationProp({ kind, shadows }) {
  const gltf = useGLTF(ASSET_URL, false, false);
  const propKind = investigationPropKind(kind);
  const model = useMemo(() => {
    const original = gltf.scene.getObjectByName(NODES[propKind]);
    if (!original) throw new Error('The investigation prop library is incomplete.');
    const clone = original.clone(true);
    clone.traverse(node => { if (node instanceof Mesh) { node.castShadow = shadows; node.receiveShadow = true; } });
    return clone;
  }, [gltf.scene, propKind, shadows]);
  return <primitive object={model} dispose={null} />;
}

export function InvestigationPropModel({ kind, targetId = '', completed = false, shadows = true, closeup = false }) {
  const presentation = observationPresentation(targetId);
  return <group>
    {presentation ? <group scale={closeup ? 1 : .78}><ObservationPropDetails variant={presentation.variant} /></group>
      : <CachedInvestigationProp kind={kind} shadows={shadows} />}
    {completed && <mesh position={[.13, .017, .105]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}><circleGeometry args={[.028, 12]} /><meshBasicMaterial color="#9bd1ad" /></mesh>}
  </group>;
}

export default function InvestigationProps({ targets, nearbyKey = '', focusedId = null, lang = 'zh', shadows = true }) {
  return <>{targets.map((target, index) => {
    const highlighted = targetKey(target) === nearbyKey || target.id === focusedId;
    return <group key={target.id} position={target.position}>
      <mesh position={[0, .43, 0]} castShadow={shadows} receiveShadow>
        <boxGeometry args={[.25, .84, .24]} /><meshStandardMaterial color="#1a2b34" roughness={.48} metalness={.5} />
      </mesh>
      <mesh position={[0, .045, 0]} receiveShadow>
        <boxGeometry args={[.42, .09, .39]} /><meshStandardMaterial color="#16252e" roughness={.58} metalness={.57} />
      </mesh>
      <mesh position={[0, .871, 0]} castShadow={shadows} receiveShadow>
        <boxGeometry args={[.43, .105, .386]} /><meshStandardMaterial color="#303f47" metalness={.45} roughness={.38} />
      </mesh>
      <mesh position={[0, .843, .195]}>
        <boxGeometry args={[highlighted ? .38 : .12, .012, .005]} />
        <meshBasicMaterial color={target.completed ? '#83efb1' : highlighted ? '#6affff' : '#71acbc'} toneMapped={false} />
      </mesh>
      <group position={[0, .928, 0]}><InvestigationPropModel kind={target.propKind} targetId={target.id} completed={target.completed} shadows={shadows} /></group>
      {(!focusedId || highlighted) && <Html position={[0, 1.39, 0]} center zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
        <span aria-hidden="true" className="td-field-marker" data-active={highlighted} data-complete={target.completed}>
          <b>{target.completed ? '✓' : String(index + 1).padStart(2, '0')}</b>
          {highlighted && <span>{lang === 'zh' ? target.label : target.labelEn}</span>}
        </span>
      </Html>}
    </group>;
  })}</>;
}
