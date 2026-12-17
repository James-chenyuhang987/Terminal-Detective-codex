# Original theater asset library

Nine texture-free room/character GLBs, plus a shared investigation-prop GLB, for
the optional third-person story theater. All geometry,
materials, clothing, facial features, and animation are original procedural work,
generated locally in Blender and animated in Three.js. The v9 cast and the
v12 detective rig were verified with Blender 5.2.2. The v8 notes retain the credits for the
earlier costume study.

## Files and visual direction

| Public filename | Contents | Bytes | Triangles |
| --- | --- | ---: | ---: |
| `office.glb` | Bureau, red-thread dossier board, night blinds, forensic case | 980,604 | 16,410 |
| `datacenter.glb` | Data vault, damaged drive, cordon, worklight, transit case | 1,555,424 | 23,994 |
| `lobby.glb` | Surveillance feeds, visitor register, sealed custody cartons | 780,012 | 13,294 |
| `laboratory.glb` | Sample rack, slides, envelopes, gloves, microscope | 855,988 | 15,102 |
| `balcony.glb` | Roof garden, investigation cordon, field case, planters | 733,484 | 13,262 |
| `detective.glb` | Articulated eyes, brows, lip corners and fingers, graphite trench coat, leather satchel | 1,196,044 | 19,794 |
| `witness.glb` | Fitted wine jacket, bun, chain and locket | 891,776 | 15,852 |
| `security.glb` | Broad blue uniform, epaulettes, gloves, shield and headset | 884,984 | 15,136 |
| `scientist.glb` | Articulated lab coat, pens, layered silver hair, glasses | 945,740 | 16,818 |

The nine room and character files total **8,824,056 bytes**.
The separately generated `investigation-props.glb` adds **158,576 bytes**, making
the complete ten-GLB payload **8,982,632 bytes**. The enforced budget is
**9,000,000 bytes for the whole library and 2,000,000 bytes per file**. Each
scene is a joined architectural mesh with 15–16 material primitives. Each
character is one skinned mesh with 10–12 material primitives. The detective has
38 joints, witness and security have 24 each, and scientist has 26. Materials are matte navy/cream with amber/cyan
accents. Flat surfaces, rounded edges, organic foliage, and detailed faces keep
the style readable without texture downloads. All scenes have a case workstation
and evidence island plus scene-specific perimeter furnishings.

`public/assets/theater/manifest.json` is the authoritative generated inventory;
read its actual metrics rather than hardcoding the table. The original compressed
editable source is `art/theater/terminal-detective-library.blend` (~1.5 MB), with
`Scene_*` and `Character_*` scenes and their corresponding `*_LIBRARY` collections.
The [current Blender source](../art/theater/terminal-detective-motion-v12.blend)
has an editable scene for each role. Open `Character_detective` for the new
controls. The [v9 cast](../art/theater/terminal-detective-noir-v9.blend)
preserves the rig used through v11. The prior detective remains in
`art/theater/terminal-detective-noir-v8.blend`.
The v7 hairstyles are in `art/theater/terminal-detective-natural-v7.blend`.
The prior shoulder and boot polish is in `art/theater/terminal-detective-polish-v6.blend`. The preceding detail revision
remains in `art/theater/terminal-detective-detail-v5.blend`. The earlier full-library model
source is `art/theater/terminal-detective-model-v4.blend`. The original library,
`terminal-detective-library.blend1` backup, `terminal-detective-motion-v2.blend`,
and `terminal-detective-polish-v3.blend` remain unchanged. The v4 generator adds
continuous facial, sleeve and coat geometry, adult head proportions, distinct
role builds and investigation-specific props; it does not load an existing
source or unsaved Blender GUI data.
Objects are joined by asset to reduce node overhead; mesh material/vertex groups
and armatures remain editable. The generator is the source for editing individual
procedural furnishings. Preview scenes instance the same collections, not copies
of imported external geometry.

### V5 character detail and articulation — 2026-11-26

The character-only revision refines the existing identities with smoother cheek
and jaw contours, curved brows and eyelids, ear folds, and shaped lips. Rounded
individual finger geometry replaces the mitten-like palm silhouette while
remaining within the previous glove envelope; the fingers share the existing
hand joint. Tailored back seams, shallow coat pleats, boot quarter/toe seams and
raised sidewall tread add detail without lowering the sole contact plane. The
detective also gains a rolled felt brim and a flatter notebook with a visible
paper fore-edge. The procedural detail pass is
`scripts/blender/character_detail.py`, called before head scaling and mesh joining.

| Character | Exported joints | Newly weighted, animated joints |
| --- | ---: | --- |
| Detective | 28 | `Chest`, `Neck`, `Clavicle.L/R`, `CoatTip.L/R`, `Scarf` |
| Witness | 23 | `Chest`, `Neck`, `Clavicle.L/R` |
| Security | 23 | `Chest`, `Neck`, `Clavicle.L/R` |
| Scientist | 25 | `Chest`, `Neck`, `Clavicle.L/R`, `CoatTip.L/R` |

These joints deform the exported skin. Torso, neck, shoulder-cap and cloth
weights are redistributed over the corresponding surfaces, with at most four
normalized influences per vertex. During Walk, the chest counters the pelvis,
the clavicles lead the arm swing, and the neck, wrists, coat hems and scarf follow
with small phase delays. The head compensates for the new parent rotations to
retain the prior steady gaze. Leg targets, heel/toe contacts and the existing
support-phase pelvis rise are preserved. Chest and clavicle motion stay neutral
during Talk so the detective's head-following hand-under-chin pose keeps its
established sleeve and scarf clearance. `CoatTip` tracks share the lower-body
locomotion layer with their parent coat joints when conversation gestures fade.

The final exported GLBs were inspected and rendered with Blender 5.2.2. Retained
views in `art/theater/validation-detail-v5/` are
[`character-comparison.png`](../art/theater/validation-detail-v5/character-comparison.png),
[`detective-detail.png`](../art/theater/validation-detail-v5/detective-detail.png),
[`detective-back.png`](../art/theater/validation-detail-v5/detective-back.png), and
[`detective-walk.png`](../art/theater/validation-detail-v5/detective-walk.png).
The targeted asset, rig-detail, motion and arm-clearance checks passed **61/61**.
They verify meaningful weights and actual deformation for each added joint,
changing Walk channels and closed loop endpoints, the existing head/torso and
arm-leg coordination bounds, planted soles, and glove/sleeve clearance. The
final full application suite passed **1,355/1,355**, together with type checking,
lint, the production build and the Python asset validator. Browser review
checked the exported Walk/Talk clips, skeleton overlay, detective/scientist
models, and the real scene's walk/sprint controls without console errors.
This does not include a production playthrough or device-performance benchmark.

### V6 joint response and contour polish — 2026-11-26

The boot shaft now sits inside the trouser cuff, removing the serrated material
junction while preserving the sole and heel/toe contact geometry. Two local
sleeve-cap profile rings round the shoulder crown. These changes add 128
triangles per character and 16,392 bytes across the library. The four character
identities, rigs and clip names remain the same. Source and before/after renders
are retained in `art/theater/terminal-detective-polish-v6.blend` and
`art/theater/validation-polish-v6/`.

`src/game/theaterSecondaryMotion.js` adds input-driven motion after the mixer:
the chest and neck react to acceleration, braking and yaw rate; clavicles and
wrists follow, with slower coat-hem/scarf response. Exact damped springs and a
filtered speed residual avoid frame-rate-dependent acceleration spikes. This
replaces the player's former single-Spine turn bank. Head attitude remains
steady; the overlay leaves the root, pelvis and legs untouched and clears during
interaction/Talk blending to preserve the authored thinking pose.

Each avatar owns its offsets. They restore the authored quaternion before the
next mixer evaluation, remain frozen while suspended, and clear immediately for
reduced motion. The renderer schedules settling frames only while needed. NPC
presentation offsets now also remain intact across a suspended frame. Dedicated
regressions exercise prolonged motion/rest, regular and irregular frame rates,
frozen/resumed poses, real glove/chin surfaces, grounding and clone isolation.

The local model preview supports an automatic start/sprint/turn/stop sequence
and an inertia toggle for comparison. `validation-polish-v6/transitions.json`
records CPU measurements with the exported detective and the actual runtime
order; it is not a rendering or device frame-rate benchmark.

Final v6 checks passed: **1,365/1,365** application tests, type checking, lint,
production build, and the asset validator. Local browser review exercised the
comparison toggle, actual scene sprint/reversal, and freeze/resume. The saved
`validation-polish-v6/validation.json` includes the installed asset/source hashes.

### V7 hair, sprint and conversation — 2026-11-30

Each hairstyle has its own tapered locks. The detective’s fringe follows the
hat brim, the witness’s sweep joins the bun, security wears a close crop, and
the scientist’s silver locks follow the scalp around the glasses. During a
sprint the detective bends and pumps both arms using actual travel speed and
stride phase. In conversation the NPC’s neck and head turn toward the speaker
as the torso catches up, blending with the existing talking and listening nods.

### V8 detective costume and moving coat — 2026-11-30

The fedora has a lengthwise crown crease, two front pinches, a dipped brim
and raised side edges. Its silhouette was studied from RenderVerse’s detective.
The original hat mesh follows the existing Head joint and uses the existing felt,
ribbon and brass materials. [Detective in black suit by RenderVerse](https://sketchfab.com/3d-models/detective-in-black-suit-9023f2193af94adcbd8ef9080e229b68)

The trench coat now wraps around the nape. Notched lapels and slanted welt
pockets follow the curved chest and waist. The rear storm flap takes its shape
and skin weights from the shoulders beneath it. The artist’s notes on trouser
clearance in a low-poly trench coat informed the walking and running checks.
[Stylized Detective Optimised Version by owowowsam](https://sketchfab.com/3d-models/stylized-detective-optimised-version-4f35ef922974421ab2c5d2c181f9684e)

At runtime the left and right hem joints follow opposite phases of the actual
stride. Their swing grows with travel speed and damps as the player stops.
The front opening widens around the recovering thigh. Across 480 sampled walk
and sprint poses, penetration of the trousers at the sampled outer coat surface
stayed below the 0.1 mm detection threshold. The previous coat reached 11 mm
near the front of the thigh under the same check.
The [front and rear comparison](../art/theater/validation-noir-v8/detective-comparison.jpg)
shows the two exported detectives in the same poses, lighting and camera positions.

### V9 character rebuild and field presentation — 2026-12-14

The [cinematic study](../art/theater/concepts-20261214/A-cinematic.png)
guided the new proportions, evening palette and costume. The [cast](../art/theater/validation-noir-v9/cast.png)
and [portraits](../art/theater/validation-noir-v9/faces.png) show the exported
meshes reloaded into Blender. The real-time models use stylized facial planes,
layered hair, modeled fingers, weighted eyelids and a moving jaw. The shoulder
socket sits inside the sleeve crown and the folded edges of each long coat
follow the upper thighs. The back panel has separate weights for the moving hem.

`scripts/blender/noir_cast.py` builds these surfaces, casts 24 local occlusion
rays per vertex and adds skin and material tints. The exporter packs the paint
as normalized RGBA8 vertex colors. The shader samples surface grain in the
bind pose to keep fabric and leather detail attached during movement.
The existing generator still produces the three public clips. At runtime
the sprint adds knee lift and heel recovery only to the swinging leg.
Each foot casts a separate soft shadow that shifts from heel to toe.

The [briefing](../art/theater/validation-noir-v9/briefing.png) lights the
actual detective with a warm key and a cool rim. Entering the
[scene](../art/theater/validation-noir-v9/scene.png) cuts to the saved orbit.
The cyan bearing indicator tracks the published local goal and reports distance
in meters. The room adds a lit passage, recessed strips and rain on the glass.
Use E near a subject or tap the interaction prompt. The
[object view](../art/theater/validation-noir-v9/inspect.png) supports dragging,
zoom, keyboard buttons, reset and a text fallback. Switching to
[verification options](../art/theater/validation-noir-v9/verify.png)
requests the current quote. A separate method selection submits it. Doors
show adjacent routes and clear any earlier evidence focus.

The [12.2-second recording](../art/theater/validation-noir-v9/field.mp4)
uses the game components, the shipped GLBs and an offline public snapshot
of the first case. It shows the briefing, walking, survey pace, sprint,
the E prompt, rotation and quotes without spending AP. Chrome captured
the frames with a controlled clock and Blender encoded them at 30 fps.
Playback rate does not measure live rendering speed. See the
[verification record](../art/theater/validation-noir-v9/validation.json)
for asset hashes, browser checks and test results.

### V10 field movement — 2026-12-14

Open the [offline motion review](../art/theater/validation-motion-v10/review.html)
with both videos beside it. The [60 fps comparison](../art/theater/validation-motion-v10/comparison.mp4)
includes normal speed and marked half-speed sections. Arrow keys step through
the frames. The [field recording](../art/theater/validation-motion-v10/field.mp4)
uses the first case in a local fixture. Both silent videos use a controlled
clock. Their playback rates are independent of live rendering performance.

The [first step](../art/theater/validation-motion-v10/first-step.png) shows
the same 11.26 cm of forward travel after 150 ms. The gap between the ankles
along the line of travel changed from 62.1 cm to 17.3 cm. The two simulations
matched position and facing on all 826 output frames. In 24 sprint release
trials, the navigation root stayed still throughout recovery. The longest
interval with both soles above 1 mm was five samples at 120 Hz. The
[verification record](../art/theater/validation-motion-v10/validation.json)
includes the sampling conditions, turn measurements and asset checks.

The v9 rig and clips are unchanged. The field detective uses
[`theaterFootwork.js`](../src/game/theaterFootwork.js) to place the boots
after collision resolution. A turn can advance the feet without translating
the actor. Each swing anticipates the next contact and each stance keeps
a world-space anchor. A two-bone solve bends the knee and rolls the boot
around the heel or ball. The solver can release a contact on a sharp turn
to keep the shoes apart and the leg within reach. The existing rooms have
flat floors. Stairs and irregular terrain would require ground queries.

The head leads changes of direction. The pelvis trails slightly and the
shoulders counter-rotate. A short restart blends from the displayed balance
while sound follows actual contacts. On release the legs absorb the load
and gather under the actor. A subtle fabric highlight defines the silhouette
in [dark rooms](../art/theater/validation-motion-v10/field.png). The older
clip-based foot correction remains available to other rigs and previews.

The timing study drew on [HoYoverse's animation commentary](https://genshin.hoyoverse.com/m/en/news/detail/103849)
about carrying movement through an ending pose and [Wafflus's independent
movement study](https://github.com/Wafflus/unity-genshin-impact-movement-system)
on distinct locomotion and stop states. The detective uses an original
implementation informed by [distance matching](https://dev.epicgames.com/documentation/unreal-engine/distance-matching-in-unreal-engine?lang=en-US)
and [damped motion](https://theorangeduck.com/page/spring-roll-call).

### V11 turns and stops — 2026-12-15

The [offline player](../art/theater/validation-motion-v11/review.html) can loop
any of nine sections, including a close-up of the supporting foot during a
reversal. Keep the [V10/V11 comparison](../art/theater/validation-motion-v11/comparison.mp4)
and [first-case recording](../art/theater/validation-motion-v11/field.mp4) beside
the player. The clips use a controlled clock. Playback at 60 and 30 fps gives
no estimate of rendering performance on a particular device.

The free boot anticipates the heading available after collision resolution.
The inside foot lifts earlier on a tight turn, and the supporting boot pivots
about the heel or ball. A reach limit still allows some correction on sharp
turns. The solver limits how quickly the pelvis rises as the trailing leg
regains room to bend. A quick restart gives a raised foot time to lower.

On release, the contact phase and navigation root hold immediately. The
shoulders continue for 160–215 ms, depending on pace. The pelvis and free
foot retain a short, bounded contribution from their incoming velocity.
Speed changes use a [critically damped blend](../src/game/theaterBlend.js)
for the stride and arm poses. The original rig, clip data, movement speeds
and collision rules are unchanged.

The [measurements](../art/theater/validation-motion-v11/validation.json) cover
648 turns across 30, 60 and 144 Hz, both directions, three paces and three
angles. For each grounded shoe, the test accumulates the smaller displacement
of its heel and toe between consecutive frames in the first second. This
measure includes intentional pivots. Mean displacement fell from 26.5 to
11.1 cm on a walking right-angle turn and from 44.7 to 13.7 cm on a walking
reversal. Across 24 sprint stops at 120 Hz, the mean change in wrist velocity
on the first release frame fell from 2.41 to 0.54 m/s in actor space.
Position and heading matched on all 1,057 comparison frames. Run
`node --test tests/theaterFootwork.test.js` for the field rig regressions.

### V12 walking and expression — 2026-12-17

Open the [offline player](../art/theater/validation-motion-v12/review.html)
with the [comparison](../art/theater/validation-motion-v12/comparison.mp4)
and [first-case recording](../art/theater/validation-motion-v12/field.mp4)
in the same folder. The left half uses the local v11 model and motion code.
The right half uses v12. Chapters 2 and 6 show the face, 3 and 5 isolate the
arm swing, and 7 shows the back. The close-ups use two fixed observation
directions. The field recording uses the game camera and the actual case.

The relaxed hand at the end of each swing and steady gaze in this
[public walking demonstration](https://www.bilibili.com/video/BV1iZ421Y7aj/)
around 00:12–00:16 informed the pose. The [animation team's discussion of
character movement](https://genshin.hoyoverse.com/m/en/news/detail/103849)
informed the choice to give the detective a brief, purposeful glance.
All geometry, rigging and motion curves are original to this project.

- `theaterFootwork.js` drives the clavicle, elbow, wrist and fingers from
  the existing field stride. The elbow sleeve shares half of the forearm
  bend. On release, the chest eases into braking as the hands finish the arc.
- `theaterWalkExpression.js` moves the irises and catchlights together.
  The upper lid edge keeps its thickness and both eye corners stay attached.
  Blinks use elapsed time. The facial layer restores the mixer sample before
  the next update. Suspending holds the displayed pose and reduced motion
  clears the offsets.
- `theaterSurveyMotion.js` lets the neck and head follow the eyes. An
  ongoing glance fades while the hand rises into Talk. The exported clips
  retain their original names. To preview the full field performance, use
  the game or the player above. The walking expression and arm adjustments
  run in the game after the Blender clip is sampled.

The [measurements](../art/theater/validation-motion-v12/validation.json)
average both arms over eight full cycles at 240 simulation samples per second.
Wrist travel is the peak-to-peak distance along the actor's forward axis.
Delay measures the difference between the elbow's and wrist's forward peaks.

| Pace | V11 wrist travel | V12 wrist travel | V12 wrist delay |
| --- | ---: | ---: | ---: |
| Survey | 13.47 cm | 23.18 cm | 49 ms |
| Walk | 33.53 cm | 38.53 cm | 39 ms |

Across 24 releases per pace at 120 Hz, mean first-frame change in wrist
velocity fell by 61.0% in survey and 61.4% in ordinary walking. Position
and heading matched v11 in 216,406 simulation steps. All 54 groups of turn
trials retained the previous foot-contact measurements. Capture and
simulation rates describe the test setup and playback speed.

## Runtime coordinates and integration

Load using `import.meta.env.BASE_URL + 'assets/theater/' + asset.file`. The files
are binary glTF 2.0 with embedded buffers, no textures, no external URIs, no Draco
or Meshopt requirement, no camera, and no exported lights.

- Units: meters. Runtime Y-up, +Z forward. Character feet start at Y=0.
- Generator accepts runtime `[x,y,z]`, converts to Blender `[x,-z,y]`, then exports
  with `export_yup=True`; **do not rotate the loaded models another 90 degrees**.
- Standing heights including hair are 1.7337 m for the detective, 1.7247 m for security, 1.7284 m for the scientist and 1.7275 m for the witness.
- Rooms occupy X `[-6,6]`, Z `[-5,5]`; the top floor surface is Y=0 (foundation
  extends down 0.22 m). There is no ceiling and no foreground +Z wall.
- Side walls are cut down to 1.5 m for readable third-person camera composition.
  The balcony uses 0.78 m parapets and 1.16 m handrails. Rear interior walls reach
  3.3 m. All geometry, including the floor, stays inside the promised X/Z bounds.
- Spawn: `[0,0,3]`. Clamp avatar center to X `[-5.5,5.5]`, Z `[-4.6,4.6]`.
- Back portal: `[0,0,-4.65]`, nominal width 1.6 m, clear jamb-to-jamb width 1.52 m.
  The doorway is open; the runtime owns the scene transition.

`FieldAtmosphere.jsx` supplies scene-specific hemisphere fill, directional keys,
local point lights, a generated reflection environment and lightweight contact
shadows. Low quality omits shadow maps; auto uses 512px and high uses 1024px.
The balcony has a deterministic city backdrop. Materials use owned clones with
subtle procedural grain, preserving loader caches and avoiding texture downloads.
Cycles preview lighting remains art inspection data and is not exported.

Clone NPC models with `SkeletonUtils.clone`, not just `Object3D.clone`, so each
instance has its own skeleton. Share immutable geometry and clone materials for owned surface/color finishing;
use an independent `AnimationMixer` per character and crossfade actions. Avoid
rebuilding the loader scene or mixer on each frame. Dispose only resources owned
by an instance, not a shared loader cache. The four role names map generically to
all cases; in Neon Blood, witness → Mei Lin, security → Kenji Mori, scientist →
Dr. Voss. They are not identity-locked likenesses.

### Runtime movement and camera cost

The player approaches the authored speed with an analytically integrated
exponential acceleration (12/s). A collision probe anticipates the reachable
heading, including wall-slide tangents. Turning uses a damped angular response
bounded to 720 degrees/s and 4800 degrees/s²; large turns brake the stride until
the body faces the new direction, and cannot translate backwards relative to
that facing. Stationary pivots keep the demand canvas rendering until settled. Normal
release, cancellation, blur, pause and Home suspension stop translation immediately;
there is no coasting or held-key restart. The field rig advances its contact
phase from collision-resolved distance, stride length and actual angular travel.
The upper body follows its own short recovery on release. A blocked player
blends to Idle without walking in place. One 18/s startup envelope reveals the
Walk pose alongside physical acceleration. The Walk weight fades over 0.3 s
and Talk retains its independent 0.5 s gesture transition. Reduced motion
disables clip playback. Background and suspended frames freeze it.

The clip-only fallback retains the bounded whole-model foot correction.
After that correction a two-bone leg solve keeps the
single supporting ankle at its world X/Z plant during flat contact. It preserves
the authored ankle height and foot orientation, limits correction to 30cm and
leg extension to 99.5%, and fades the correction as the foot lifts. The solver
restores its owned bone rotations before the next mixer evaluation, so held
phases cannot accumulate deformation. Pause releases the plant while the limbs
settle; background suspension freezes the complete displayed pose. Neither this
solve nor the existing sole-grounding offset changes navigation or shared assets.

The 2026-11-26 transition check uses the actual detective GLB at 30/60/144 Hz,
including actor yaw, collision motion, mixer blending, both foot corrections and
grounding. At 60 Hz the stride reaches 95% weight in 0.167s (previously 0.300s),
and the half-turn peak falls from 2799 to 720 degrees/s. All sampled startup and
turn support-ankle X/Z drift stays below the regression's 2mm tolerance. This
measures ankle contact, not a perfectly fixed sole footprint: boots retain their
authored orientation, and unreachable anchors intentionally release rather than
stretching the knee. Release still produces zero navigation travel. Local
reset-plus-IK cost was 3.9µs median / 7.5µs p95; these CPU samples make no GPU/FPS
claim. Reproduce with `node scripts/benchmark-theater-transitions.mjs report.json`;
the baseline and current measurements are retained in
[`verification/character-motion-20261126.json`](verification/character-motion-20261126.json).
The real scene was also checked in the local browser for repeated input,
sprint reversal, frozen turn poses, stop/resume and reduced motion; this is not
a production authentication or mobile-device playthrough.

Nonlinear Idle/Walk skin blending temporarily sank soles by 21.780 mm before
correction, despite the authored full-weight Walk contacts being accurate. The
runtime caches the 64 sole vertices once, samples their deformed local height,
and applies only the necessary upward **model-only** offset. It never changes the
actor's navigation root, mesh buffers, clip phase or game state. The eight-phase
start/stop regression checks the entire deformed model remains above the floor
(with a 0.01 mm numerical tolerance), including during crossfades. This prevents
sinking, not perfect foot locking while turning or crossfading. A local 1,200-frame
v4 CPU measurement took 7.25 µs median / 22.33 µs p95 for the grounding query.

Camera collision builds a cached world-space triangle-bounds BVH once per loaded
static room; exact double-sided leaf tests preserve doorway/lintel and furniture
gaps. The center plus eight lens-perimeter rays avoid per-frame scene traversal,
raycast-result arrays and whole-room bounding boxes. The camera boom contracts
immediately at an obstruction and recovers at 5/s independently of orbit smoothing.
The lens can use the open cutaway front rather than being clamped inside the
room. Arrival, exploration, prop inspection and dialogue have separate framing;
portrait panel framing shifts the projection upward without moving collision
origins. Closing the panel restores exploration projection and input focus.

Reproduce CPU-only measurements with `node scripts/benchmark-theater-camera.mjs`.
On the final v4 meshes, 8,280 deterministic rays across all five rooms matched
the original center-ray geometry checks without misses or conservative false hits;
each portal retained 2 m clearance. The 23,994-triangle datacenter took 52.8 ms to
build once, 914.5 µs per recursive raycast, 13.9 µs per BVH center ray and 149.9 µs for
nine runtime lens rays. These are local CPU measurements; machine/load affects
timings, and they do not establish browser GPU performance or mobile FPS.
At 30/60/144 Hz, two seconds of acceleration travels 2.683333333 m, release travel
is zero, and a held datacenter furniture collision has zero subsequent jitter.

Portrait prop inspection now uses a higher, more oblique view and a 26% vertical
projection shift so the detective's head does not cover the evidence tray above
the bottom sheet. Arrival/dialogue retain their 20% shift. The room setup effect
also resets the published nearby-target cache: an early Fiber frame can otherwise
publish a target before setup clears it, leaving a stationary resumed player's
interaction button disabled. A deferred-effect regression reproduces that order.

### Animation contract

In the field, C or the Survey walk button switches the detective to a
0.82 m/s inspection pace. Ordinary walking uses 1.4 m/s. Hold R or double-tap
and hold a WASD key to sprint at 2.4 m/s. At steady speed on a straight path the three complete stride lengths
are 0.954 m, 1.27 m and 1.60 m. Changing speed preserves the active stance
and retargets the free foot. Walking can briefly draw the detective's eyes
toward a nearby object or person. Survey mode reduces arm swing and lets
the head follow the target for longer. The
[earlier survey comparison](../art/theater/validation-survey-walk/detective-gaits.webp)
shows the clip-only fallback.

Every character has exact public clip names `Idle`, `Walk`, `Talk`:

- `Idle`: exactly two seconds of breathing and head/arm movement, with relaxed
  standing legs and both soles planted.
- `Walk`: exactly one second, in place, authored for **1.4 m/s** forward travel.
- `Talk`: exactly two seconds of head motion, right-arm gesture, and a small jaw
  articulation blended through the continuous face and lips, with the same
  planted standing legs.

The current Blender actions start at frame **0**, not 1, and include the matching
terminal sample at frame 240/480 (240 fps). V4 used frame 120/240 at 120 fps.
Starting at frame zero removes the old exporter lead-in frame and
~1.042/2.042-second durations. NLA evaluation is disabled while baking actions so
Idle cannot contaminate the first Walk key. Every exported channel closes at its
true endpoint; tests do not hide discontinuities by sampling a wrapped mixer.

The exported Walk clip uses a connected two-bone leg chain with an analytically solved forward knee.
Each trouser leg is one connected ring surface with normalized blended weights
through the knee and ankle, overlapping the foot's ankle cuff. The rest pose has
soft knees to provide adequate reach. Idle/Talk solve the legs separately instead
of holding the crouched bind pose: the hip-to-ankle extension is tested between
97.5% and 99.9% of chain length, with both soles within 2 mm of the floor.
Stance occupies phase `[0, 0.56]` on the
left, with the right shifted by half a cycle. The weight-bearing heel/toe edge
travels backward at exactly 1.4 m/s, cancelled by runtime translation. Heel roll
settles to flat by phase .10, mid-stance remains flat through .40, and toe-off
completes at .56. The current swing uses connected septic bend/stride/recovery
segments with shared tangents and an 8.8 cm peak clearance target. Contact
velocity matches stance, with zero acceleration and jerk at the contact seam.
The historical v4 measurements below describe its earlier 6.8 cm recovery.

Sleeves use a connected rounded surface with blended elbow weights. The face is
one jaw/cheek/brow surface; all hair, glasses and hat geometry follows the same
head proportion transform. Detective and scientist coats use thin solidified
shells with a rear vent and front edges flared outside the moving thighs. The
standing and walking previews expose cloth/leg overlap before shipping.

The pelvis shifts laterally by 2.1 cm each side with subtle vertical transfer.
Pelvis/chest counterrotation, delayed opposing arm swing, elbow/wrist motion and
coat follow-through replace rigid synchronized movement. The head stays steadier.
Idle attention and Talk gesture amplitudes differ by role. Runtime public NPC IDs
select bounded coat colors, stature and animation phase; public emotion levels
add a small guarded/shaken/broken posture change without asserting guilt.

`characters[role].locomotion = { speed: 1.4, duration: 1 }` is optional runtime
metadata in meters/second and seconds. The runtime owns translation and heading;
for other speeds, scale playback rate by actual speed / authored speed. Rotate
both the actor and its travel direction together; there is no root-motion offset
or extra 90-degree asset correction. These contacts assume flat ground and a
fully weighted Walk clip. Crossfades, acceleration, blocked translation, abrupt
turning, stairs and uneven terrain need runtime handling, not a blanket sole
clearance. This remains compact stylized skinning, not cloth simulation, independently articulated toes, runtime terrain IK, or a
production facial blendshape rig.

### Measured v4 motion

Actual Three.js `GLTFLoader`, independent skeleton clones and `AnimationMixer`,
481 samples per loop, using all 64 sole vertices. For heel and toe rolling phases,
measure the supporting edge rather than treating intended boot roll as sliding.
All four models share the gait:

| Metric | V4 |
| --- | ---: |
| Walk duration | 1.000000000 s |
| Worst deformed floor penetration | 0.065 mm |
| Worst supporting sole height | 0.500 mm |
| Worst world-space supporting-edge drift at 1.4 m/s | 0.067 mm |
| Maximum recovery lift | 67.953 mm |
| Whole-character loop endpoint difference | < 0.01 mm (test bound) |
| Runtime corrected blended floor penetration | < 0.01 mm |
| Total GLB payload | 7,027,244 bytes |

Run `node scripts/benchmark-theater-motion.mjs` to reproduce contacts and the
1,200-sample blended start/stop grounding check. A full-stance Walk clip still has
up to 0.5 mm contact clearance, with residual interpolation error from the baked
120 fps poses. Tests allow at most 2 mm sinking, supporting contact height and
sliding; flatness applies to mid-stance, while rolling heel/toe support and the
low swing recovery are checked independently. Crossfades and rapid turning do
not claim perfectly locked feet.

### Manifest schema

```js
{
  version: 1,
  units: 'meters', upAxis: 'Y', forwardAxis: '+Z',
  coordinateConversion: { authoring, toBlender, gltf },
  spawn: [0, 0, 3],
  walkableBounds: { min: [-5.5, -4.6], max: [5.5, 4.6] },
  totalBytes,
  scenes: {
    datacenter: {
      file: 'datacenter.glb', spawn: [0, 0, 3],
      bounds: { min: [x, y, z], max: [x, y, z] },
      colliders: [{ id, min: [x, z], max: [x, z] }],
      doors: [{ id: 'exit', position: [0, 0, -4.65], width: 1.6 }],
      hotspots: [{ id, position: [x, 0, z], focusPosition: [x, y, z], radius: 1.15 }],
      npcs: [{ role, position: [x, 0, z], rotationY }],
      bytes, triangles, meshes, materials
    }
  },
  characters: {
    detective: {
      file: 'detective.glb', animations: ['Idle', 'Walk', 'Talk'],
      bounds: { min: [x, y, z], max: [x, y, z] },
      height, feetY: 0, forward: '+Z', animationNotes,
      locomotion: { speed: 1.4, duration: 1 }, // Optional, meters/second and seconds
      gait: { stance: .56, heelEnd: .10, toeStart: .40, swingLift: .068 },
      bytes, triangles, meshes, materials
    }
  }
}
```

Colliders are conservative axis-aligned **X/Z** rectangles (not Three.js XYZ
`Box3` values). Inflate them by the avatar's approximately 0.25 m radius. They
cover furniture, plinths, plants, wall details, jambs, and perimeter barriers;
floor decoration does not collide, and overhead lintels do not block the doorway.
NPC separation is a runtime concern. Do not create colliders from whole scene
bounds: doing so would block the entire floor.

Interaction and NPC positions now differ by scene. Use each room's manifest
records rather than assuming identical islands. `position` is a reachable ground
interaction point in front of the prop; `focusPosition` is the visible surface
used by inspection cameras and presentation markers. It is separately validated
inside room bounds and must not be used as the player's movement target.
All coordinates are presentation-only; the server action engine owns travel.

Confirmed clue IDs produce preservation tags; confirmed terminal actions produce
a status light. Inspecting a prop only displays clues already in `unlocked_clues`.
These effects never acquire evidence, disclose a formal answer, spend resources
or write player profiles. The actual action cinematic uses cloned rigged detective
models with owned materials/mixers instead of floating wireframe body parts.

## Reproduce, inspect, validate

From the repository root, choose a **new** source filename and an artifact
folder. A normal character-only rebuild is:

```sh
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
"$BLENDER" --background --factory-startup --python-exit-code 1 \
  --python scripts/blender/generate_theater.py -- \
  --characters-only --source-output art/theater/terminal-detective-next-motion.blend \
  --preview-dir .theater-motion-artifacts/previews
python3 scripts/blender/validate_assets.py
node --test tests/theater*.test.js tests/observationViewer.test.js tests/investigationFieldInteraction.test.js
npx --no-install eslint tests/theaterAssets.test.js --quiet
```

`--source-output` is required. The generator refuses **every existing source
path**, and always refuses the original library path, before changing assets.
It never opens or closes the interactive Blender application, never loads unsaved
GUI data, and never overwrites an existing editable source. Keep
`--characters-only` to preserve all scene GLBs and scene manifest records; only
the four characters, their manifest metadata and `totalBytes` are regenerated.
Omitting it is an explicit full-library rebuild and should not be used for gait
work. Source outputs are new-only even during a full rebuild. It suppresses
`.blend1` backups and bytecode caches and exports only the active asset scene.
Use `--skip-render` instead of `--preview-dir` for an export-only rebuild.
For an isolated candidate build, copy the current library into a local staging
directory and add `--assets-dir <directory>`. Character export then updates only
that directory's character GLBs and manifest. Validate the candidate before
copying the four characters and manifest back into the public library.

`scripts/blender/render_character_review.py` imports the actual exported GLBs
to render front, back, walking and portrait detail views. Run it in background
Blender with `--assets-dir <candidate> --before-dir <baseline> --output-dir
<review-folder>` for the same lighting and camera across the comparison.
Blender 5.2.2 is the verified v5/v6 authoring/rendering version; the earlier v4
authoring baseline used 5.2.1. Exporter-dependent byte ordering may change in
another version. Node tests use the project's existing Three.js and
Node test runner; the Python validator needs only Python's standard library.

Character-only generation writes genuine Cycles renders:

- `walk-contact-sheet.png`: four sampled detective walk poses over a reference floor.
- `walk-profile-mid-swing.png`: a close side view exposing the continuous leg joints.
- `character-cast.png`: all four preserved character identities.

The full-library option additionally supports the original
`theater-contact-sheet.png` and `neon-blood-datacenter.png` room previews. These are
Blender renders, not browser screenshots, and are not committed or part of the
browser payload. Session artifacts contain the before/after motion JSON,
source/scene hashes, an original-source read-only baseline render, the sampling
script, and the revised previews. `Idle` is enabled in the editable source;
`Walk` and `Talk` NLA tracks remain muted for preview and export separately under
their exact public names.

Validation covers GLB chunks, buffer/accessor ranges and finite values, indices,
world bounds, mesh/triangle/material budgets, skin joints and normalized weights,
non-static animation channels, exact filenames and metrics, and grid connectivity
from spawn to all doors/hotspots/NPC points with inflated obstacles. The Node suite
also loads every GLB with the project's actual `GLTFLoader`, clones skeletons,
and samples every animation for finite, stable deformed bounds. It verifies exact
clip durations, real endpoint position and loop velocity continuity, connected
leg topology with blended knee/ankle weights, normalized skin weights, visible
swing clearance, heel/flat/toe support, <2 mm supporting-edge drift after authored
translation in four headings, +Z boot direction, and independent cloned poses.
