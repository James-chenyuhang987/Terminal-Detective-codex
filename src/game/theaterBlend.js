// Integrate a critically damped blend through speed changes and interruptions.
// Position and rate are continuous when the target switches. Own one per actor.
export function createPoseBlend() {
  return { weight: 0, velocity: 0 };
}

export function advancePoseBlend(blend, target, response, dt) {
  const error = blend.weight - target;
  const slope = blend.velocity + response * error;
  const decay = Math.exp(-response * dt);
  blend.weight = target + (error + slope * dt) * decay;
  blend.velocity = (blend.velocity - response * slope * dt) * decay;
  if (Math.abs(target - blend.weight) < .0001 && Math.abs(blend.velocity) < .002) {
    blend.weight = target;
    blend.velocity = 0;
  }
  return blend.weight;
}
