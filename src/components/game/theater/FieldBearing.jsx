import React, { useEffect, useRef } from 'react';
import { fieldBearing } from '@/game/theaterVisuals.js';

// Position and the view angle change every rendered frame. Update only the
// three tiny readouts that changed, without re-rendering the investigation.
export default function FieldBearing({ controlsRef, zh }) {
  const bar = useRef(null);
  const label = useRef(null);
  const arrow = useRef(null);
  const range = useRef(null);
  useEffect(() => {
    const controls = controlsRef.current;
    const update = (position, yaw, targets, goalId) => {
      const next = fieldBearing(position, yaw, targets, goalId);
      if (!bar.current) return;
      bar.current.hidden = !next;
      if (!next) return;
      const side = next.angle < -60 ? 'left' : next.angle > 60 ? 'right' : 'center';
      const direction = next.near ? (zh ? '已靠近' : 'IN REACH') : side === 'left' ? (zh ? '向左' : 'LEFT')
        : side === 'right' ? (zh ? '向右' : 'RIGHT') : (zh ? '目标' : 'TARGET');
      const text = direction + '  /  ' + next.number;
      if (label.current.textContent !== text) label.current.textContent = text;
      if (range.current.textContent !== next.meters) range.current.textContent = next.meters;
      const offset = next.near ? 50 : 50 + Math.min(48, Math.max(-48, next.angle * .8));
      if (arrow.current.style.left !== offset + '%') arrow.current.style.left = offset + '%';
      const state = next.near ? 'near' : side;
      if (bar.current.dataset.direction !== state) bar.current.dataset.direction = state;
    };
    controls.updateBearing = update;
    return () => { if (controls.updateBearing === update) delete controls.updateBearing; };
  }, [controlsRef, zh]);

  return <div className="td-theater-bearing" ref={bar} hidden aria-label={zh ? '当前目标方位和距离' : 'Objective bearing and distance'}>
    <div aria-hidden="true"><i ref={arrow} /></div>
    <span ref={label} /><b><span ref={range} /> m</b>
  </div>;
}
