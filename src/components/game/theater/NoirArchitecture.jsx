/* eslint-disable react/no-unknown-property -- React Three Fiber scene properties. */
import { useEffect, useMemo } from 'react';
import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { SCENE_ART } from '@/game/theaterVisuals.js';
import { cancelDeferredDispose, deferDispose } from '@/lib/deferredDispose.js';

// Thin dressing belongs on the existing walls and rack faces, outside the
// navigable floor. Batch it by finish so a row of LEDs costs one draw call.
function fixtures(room) {
  const solid = [], lamps = [];
  const dark = '#142231', steel = '#445665';
  const warm = room === 'office' || room === 'lobby';
  const strip = warm ? '#ffbd73' : room === 'laboratory' ? '#61f9d4' : '#54dffc';
  const trim = warm ? '#664634' : steel;
  const add = (x, y, z, w, h, d, color = dark) => solid.push({ x, y, z, w, h, d, color });
  const light = (x, y, z, w, h, d, color = strip) => lamps.push({ x, y, z, w, h, d, color });
  // The open doorway now leads into a short illuminated passage.
  add(0, 1.43, -7.64, 2.35, 3.1, .12, '#0a1523');
  add(0, -.06, -6.26, 2, .12, 2.55);
  for (const s of [-1, 1]) {
    add(s * .96, 1.5, -6.33, .12, 3, 2.6);
    add(s * .42, 1.25, -7.49, .8, 2.49, .08, steel);
    light(s * .053, 1.32, -7.435, .01, 2.44, .01);
    for (const z of [-5.22, -6.21, -7.2]) {
      add(s * .852, 1.34, z, .09, 2.68, .14);
      light(s * .80, 1.42, z, .02, 1.98, .05, SCENE_ART[room].rim);
    }
  }
  for (const z of [-5.22, -6.21, -7.2]) {
    add(0, 2.68, z, 1.82, .12, .14);
    light(0, 2.61, z, 1.34, .017, .08, '#c4fbff');
  }
  if (room !== 'balcony') {
    // High cornice and a recessed service channel. Side glass is drawn
    // separately, only on its inner surface, retaining cutaway camera access.
    add(0, 4.17, -4.9, 12, 1.77, .31);
    for (let i = -6; i < 6; i++) {
      add(i + .5, 3.98, -4.733, .982, .96, .035, i % 2 ? '#162333' : '#19293a');
    }
    for (const s of [-1, 1]) {
      add(s * 3.37, .13, -4.674, 5.24, .27, .08, dark);
      add(s * 3.37, .284, -4.63, 5.24, .018, .044, trim);
      add(s * 3.5, 3.235, -4.64, 4.9, .19, .16, dark);
      light(s * 3.5, 3.115, -4.59, 4.34, .018, .04);
      add(s * 5.67, .11, 0, .084, .2, 9.8);
      light(s * 5.656, .243, 0, .017, .013, 9.8);
      add(s * 5.669, 1.035, .04, .09, .04, 9.75, trim);
      for (let i = 0; i < 9; i++) {
        add(s * 5.682, .628, -4.2 + i * 1.05, .05, .677, .997, '#253843');
      }
    }
  }
  if (room === 'datacenter') {
    for (const x of [-4.8, -3.48, 2.42, 3.74, 5.06]) {
      for (const s of [-1, 1]) {
        add(x + s * .488, 1.14, -3.39, .034, 2.16, .075, steel);
      }
      for (let i = 0; i < 7; i++) {
        const y = .24 + i * .28;
        add(x, y - .085, -3.398, .90, .024, .014);
        for (let j = 0; j < 6; j++) {
          const red = x === -3.48 && i >= 2 && i <= 4;
          const lit = Math.sin(57.2 * x + i * 217 + j * 52) > -.45;
          if (lit) light(x - .35 + j * .086, y - .081, -3.38, .042, .011, .012, red ? '#ff3d4b' : j === 1 ? '#ffb852' : '#6df4ff');
        }
      }
    }
    for (const s of [-1, 1]) {
      light(s * 3, 2.992, -2, .116, .024, 4.3);
      add(s * 3, 3.08, -2.2, .32, .12, 4.4, dark);
      for (let i = 0; i < 7; i++) {
        add(s * 3, 3.06, -.34 - i * .56, .36, .16, .055, steel);
      }
      add(5.05 * s, 1.607, 1.435, .755, .072, .045);
      light(5.05 * s, 1.606, 1.464, .56, .018, .018, s === -1 ? strip : '#ff604c');
      // Vent grilles sit inside the existing equipment footprint.
      for (const y of [.53, 1.2]) for (let i = -5; i <= 5; i++) {
        add(s * 5.05, y + i * .046, 1.51, 2 * Math.sqrt(.27 ** 2 - (.046 * i) ** 2), .013, .018, '#253038');
      }
    }
  } else if (room === 'office') {
    for (const z of [-.39, 1.64]) add(-5.18, .978, z, .92, 1.96, .06, '#4d3125');
    add(-5.57, .978, .62, .045, 1.96, 2.1, '#241b19');
    light(-3.77, 1.465, -2.6, .23, .02, .17, '#ffd28d');
    for (const x of [-4.51, -3.30, -2.09]) add(x, 2.03, -4.456, .04, 1.54, .051, '#422e24');
    for (const x of [2.6, 3.5, 4.4]) {
      add(x, 2.901, -4.338, .39, .045, .087, trim);
      light(x, 2.88, -4.33, .34, .012, .064);
    }
  }
  return [solid, lamps];
}

function batchGeometry(boxes) {
  const cube = new BoxGeometry();
  const position = [], normal = [], color = [], index = [];
  const tint = new Color();
  const p = cube.attributes.position;
  for (const box of boxes) {
    const offset = position.length / 3;
    tint.set(box.color);
    for (let i = 0; i < p.count; i++) {
      position.push(box.x + p.getX(i) * box.w, box.y + p.getY(i) * box.h, box.z + p.getZ(i) * box.d);
      color.push(tint.r, tint.g, tint.b);
    }
    normal.push(...cube.attributes.normal.array);
    for (const item of cube.index.array) index.push(item + offset);
  }
  cube.dispose();
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
}

// Window glass, distant tower lights and rain tracks occupy three different
// depths. Refraction and parallax respond to the actual camera, including a
// paused orbit. No video texture, timers or continuous idle rendering.
const glassVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vWorld = (modelMatrix * vec4(position, 1.)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}`;
const glassFragment = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
uniform float bays;
uniform float office;
uniform vec3 tint;
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3,p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 skyline(vec2 uv, float layer) {
  float tower = floor(uv.x);
  float dt = hash(vec2(tower, layer));
  float roof = .29 + .64 * dt;
  float side = fract(uv.x);
  float wall = (1. - smoothstep(roof, roof + .008, uv.y)) * smoothstep(.025,.04,side);
  vec2 room = vec2(uv.x*(4. + floor(4.*dt)), uv.y*(18. + floor(12.*dt)));
  float occupied = hash(floor(room) + layer);
  float floorLight = hash(vec2(tower + 15.*layer, floor(room.y)));
  vec2 a = abs(fract(room) - .5);
  float light = (1. - smoothstep(.12, .41, a.x)) * (1. - smoothstep(.05,.31,a.y)) * step(.76 - .23*floorLight,occupied);
  vec3 lamps = mix(tint, vec3(1.,.47,.18), step(.905,occupied));
  return mix(tint * (.022 + uv.y * .055), vec3(.003,.009,.018) + light * lamps * (.04 + .42*floorLight*dt), wall);
}
void main() {
  vec3 view = normalize(cameraPosition - vWorld);
  vec2 pane = vUv * vec2(bays,1.);
  vec2 sky = pane * vec2(1.6,.95) + vec2(dot(view.xz,vec2(.38,-.65)),view.y*.2);
  vec2 rain = pane * vec2(54.,15.);
  vec2 drop = fract(rain) - .5;
  float rnd = hash(floor(rain));
  float trail = step(.69,rnd) * (1. - smoothstep(.016,.086,abs(drop.x + .043*drop.y))) * (.5 + drop.y);
  float bead = step(.57,rnd) * (1. - smoothstep(.036,.115,length(drop * vec2(1.,3.))));
  vec3 city = skyline(sky + vec2((trail + bead)*.026,0.),1.);
  city += .25 * skyline(sky * vec2(2.3, 1.1) + view.zy*.18,2.);
  city += tint * (.012 + .09 * trail + .24 * bead);
  float upright = min(fract(pane.x),1. - fract(pane.x));
  float crossbar = abs(vUv.y - .73);
  float slats = smoothstep(.73,.77,fract(vUv.y*17.)) * step(.50,vUv.y);
  float mask = smoothstep(.015,.021,upright) * smoothstep(.008,.012,crossbar) * (1.-.83*slats*office);
  vec3 result = mix(vec3(.005,.011,.019),city,mask);
  result *= .6 + .4 * smoothstep(0.,.36, vUv.y);
  gl_FragColor = vec4(result,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function RainGlass({ position, yaw, width, height, bays, room }) {
  const uniforms = useMemo(() => ({
    bays: { value: bays }, office: { value: room === 'office' ? 1 : 0 },
    tint: { value: new Color(SCENE_ART[room].rim) },
  }), [bays, room]);
  return <mesh position={position} rotation={[0, yaw, 0]} raycast={() => null}>
    <planeGeometry args={[width, height]} />
    <shaderMaterial uniforms={uniforms} vertexShader={glassVertex} fragmentShader={glassFragment} />
  </mesh>;
}

export default function NoirArchitecture({ room }) {
  const [solid, lamps] = useMemo(() => fixtures(room).map(batchGeometry), [room]);
  useEffect(() => {
    cancelDeferredDispose(solid);
    cancelDeferredDispose(lamps);
    return () => {
      deferDispose(solid, () => solid.dispose());
      deferDispose(lamps, () => lamps.dispose());
    };
  }, [solid, lamps]);
  return <>
    <mesh geometry={solid} receiveShadow raycast={() => null}>
      <meshStandardMaterial vertexColors roughness={.55} metalness={.32} />
    </mesh>
    <mesh geometry={lamps} raycast={() => null}><meshBasicMaterial vertexColors toneMapped={false} /></mesh>
    {room !== 'balcony' && <>
      {[-1, 1].map(side => <RainGlass key={side} position={[side * 5.81, 3.26, 0]} yaw={-side * Math.PI / 2} width={10} height={3.5} bays={7} room={room} />)}
      <RainGlass position={[0, 2, 5.035]} yaw={Math.PI} width={12} height={6.2} bays={8} room={room} />
    </>}
    {room === 'office' && <RainGlass position={[-3.30, 2.03, -4.468]} yaw={0} width={2.47} height={1.55} bays={2} room={room} />}
  </>;
}
