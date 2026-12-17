/**
 * Shade in rest space. A weave sampled in screen or world space would slide
 * over the moving sleeves. All shader state belongs to the cloned material.
 */
const SURFACE_NOISE = /* glsl */ `
  varying vec3 vFieldCoord;
  uniform float fieldGrain;
  float tdHash(vec3 p) {
    p = fract(p * vec3(.1031, .1030, .0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float tdStone(vec2 uv) {
    vec2 i = floor(uv);
    vec2 t = fract(uv);
    t = t * t * (3.0 - 2.0 * t);
    return mix(mix(tdHash(vec3(i, 1.)), tdHash(vec3(i + vec2(1., 0.), 1.)), t.x),
               mix(tdHash(vec3(i + vec2(0., 1.), 1.)), tdHash(vec3(i + 1., 1.)), t.x), t.y);
  }
`;

const FINISH = /* glsl */ `
  // Suppress subpixel noise at long range to keep movement and zoom stable.
  float footprint = length(fwidth(vFieldCoord));
  float detail = 1.0 - smoothstep(.002, .019, footprint);
  float fine = (tdHash(floor(vFieldCoord * 275.0)) - .5) * detail;
  roughnessFactor = clamp(roughnessFactor + fine * fieldGrain, .04, 1.);
  diffuseColor.rgb *= 1. + fine * fieldGrain * .9;
  #ifdef TD_CLOTH
    float bias = dot(vFieldCoord, vec3(1., .55, 1.));
    float yarn = sin(bias * 910.) * sin((vFieldCoord.y - bias * .4) * 1210.);
    diffuseColor.rgb *= 1. + .075 * detail * yarn;
    roughnessFactor = clamp(roughnessFactor - .055 * detail * yarn, .3, 1.);
  #endif
  #ifdef TD_SKIN
    vec3 cheek = vec3(abs(vFieldCoord.x) - .047, vFieldCoord.y - 1.566, vFieldCoord.z - .085);
    float blush = exp(-dot(cheek, cheek) * 1500.);
    float brow = exp(-pow(abs(vFieldCoord.y - 1.6) * 72., 2.)) * smoothstep(.05, .09, vFieldCoord.z);
    diffuseColor.rgb *= vec3(1. + .085 * blush, 1. - .105 * blush, 1. - .075 * blush) * (1. - .19 * brow);
  #endif
  #ifdef TD_LEATHER
    float mottling = tdStone((vFieldCoord.xy + vFieldCoord.z * .27) * 43.);
    diffuseColor.rgb *= .78 + .42 * mottling;
    roughnessFactor = clamp(roughnessFactor - .09 * mottling, .17, .9);
  #endif
  #ifdef TD_FLOOR
    vec2 p = vFieldCoord.xz;
    vec2 tile = vec2(p.x + 1., p.y) * .5;
    vec2 cell = abs(fract(tile) - .5);
    float edge = max(cell.x, cell.y);
    float brushed = tdStone(p * vec2(1.6, 17.));
    float mottling = tdStone(p * 2.7 + brushed * .07);
    float wear = smoothstep(.395, .49, edge) * (.3 + .65 * brushed);
    diffuseColor.rgb *= (.78 + .30 * tdHash(vec3(floor(tile), 2.)) + .18 * mottling + .24 * wear);
    roughnessFactor = clamp(.47 + .125 * mottling + .052 * brushed + .12 * wear, .33, .86);
    // Indirect bounce from the lit threshold and occlusion near the walls.
    diffuseColor.rgb *= .61 + .39 * smoothstep(0., 1.2, min(5.84 - abs(p.x), p.y + 4.9));
  #endif
`;

const ROOM_COLORS = Object.freeze({
  floor: '#263141', seam: '#111a23', navy: '#142333', blue: '#293e4d', cream: '#887e6a',
  paper: '#c9bda2', brass: '#916138', wood: '#5a3523', plant: '#305048', white: '#adb9bd',
  ink: '#0f1820', wear: '#55565a', wine: '#65282b',
});

// A broad, grazing cloth sheen separates bent knees and overlapping sleeves
// against dark floors. Use the skinned view-space normal, so the highlight
// follows the moving fabric without lighting the room or adding a draw call.
const DETECTIVE_SHEEN = /* glsl */ `
  float edge = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
  float sideLight = smoothstep(-.42, .94, dot(normal, vec3(-.86, .46, .22)));
  outgoingLight += vec3(.025, .055, .076) * (.075 + edge * edge) * (.26 + .74 * sideLight);
`;

export function fieldMaterial(source, room = '', detective = false) {
  const material = source.clone();
  const name = source.name;
  const finish = room
    ? name === 'floor' ? 'FLOOR' : 'ROOM'
    : /^skin-/.test(name) ? 'SKIN' : /^(wood|ink)$/.test(name) ? 'LEATHER'
      : /^(coat-noir|wear|navy|blue|wine|paper|amber)$/.test(name) ? 'CLOTH' : 'OTHER';
  const grain = { SKIN: .06, LEATHER: .19, CLOTH: .21, FLOOR: .15, ROOM: .085, OTHER: .06 }[finish];
  const sheen = detective && !room && /^(coat-noir|navy|ink|wear|hair-dark)$/.test(name);
  if (room && Object.hasOwn(ROOM_COLORS, name)) {
    material.color.set(ROOM_COLORS[name]);
    if (room === 'office' && name === 'floor') material.color.set('#473931');
    if (room === 'laboratory' && name === 'cream') material.color.set('#879d9c');
    if (room === 'datacenter' && name === 'cream') material.color.set('#425363');
    if (name === 'floor') material.metalness = .22;
    if (/^(navy|blue)$/.test(name)) {
      material.roughness = .54;
      material.metalness = room === 'datacenter' ? .35 : .16;
    }
  }
  if (room && /^(cyan|light|screen|amber)$/.test(name)) {
    material.emissive.set(name === 'amber' ? '#ff8734' : name === 'screen' ? '#08667c' : '#48d9ff');
    material.emissiveIntensity = name === 'screen' ? .58 : name === 'light' ? 2.1 : .87;
  }
  material.defines = { ...material.defines, [`TD_${finish}`]: 1 };
  material.onBeforeCompile = shader => {
    shader.uniforms.fieldGrain = { value: grain };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFieldCoord;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFieldCoord = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SURFACE_NOISE)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FINISH);
    if (sheen) shader.fragmentShader = shader.fragmentShader
      .replace('#include <opaque_fragment>', DETECTIVE_SHEEN + '\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => `terminal-detective-surface-v3-${finish}-${sheen}`;
  return material;
}
