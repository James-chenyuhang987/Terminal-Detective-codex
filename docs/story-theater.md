# Detective story theater / 侦探剧情现场

## Experience and scope

Terminal Detective offers two presentations of **one investigation engine**:

- **3D 侦探剧情模式 / 3D detective story mode** — a compact third-person cyber-noir scene, animated interview contacts, camera framing, field subtitles, and a deliberate investigation HUD.
- **终端文字剧情模式 / Terminal text story mode** — the existing terminal, paginated investigation transcript, NPC questions, map, evidence tools and report.

This is an original, room-scale story theater, not an open world or an AAA character-action game. Story delivery uses subtitles and Idle/Walk/Talk gestures, not recorded voiceover. There is no imported commercial-game art or external asset CDN.

## Playable flow

1. **Landing → mode chooser.** Start Investigation first opens a bilingual, keyboard-accessible choice. Select a presentation and confirm, or go back. The choice itself neither registers a profile nor starts/charges a case.
2. **Identity → home.** Existing account/profile loading and identity registration remain authoritative. The chosen presentation is stored locally, independently of the cloud profile. Home and Settings expose the same two-mode control.
3. **Home Start → world prologue → case / team → case briefing.** In theater mode only, Home's explicit **开始调查 / Start Investigation** opens a generic, original world-setting passage before any case is selected. Continue or Skip opens the existing saved-team case selector; without a saved team, the existing investigator configuration still comes first. Direct case cards, team/navigation links and Home Resume do not trigger the prologue. Selecting a case (including deployment from its team planner) opens a bilingual briefing built from the public `caseNarrativeLibrary` and `localizeCase` scene description. **Back home**, including Escape, cancels either entry passage without starting a run or charging energy. On the case briefing, **Continue / Skip confirms entry and its normal energy cost** through the single-flight `start_case` profile command. Once that transaction has begun, entry/cancel controls are disabled; failures retain a retryable briefing and safe error message. Text mode keeps its original entry flow.
4. **Scene arrival.** A run that received the new case briefing suppresses the older duplicate arrival panel using the existing presentation spatial ref. The briefing includes movement/contact controls, resource costs and the distinction between claims and proof. Text-started runs that later switch to theater retain the original arrival explanation. Text mode keeps its existing mission preparation page; narration does not append duplicate bootstrap lines to its transcript. A mode change is not a new scene visit for game-rule purposes.
5. **Explore and interview.** Walk around a room, orbit the camera, approach a marked contact or prop and interact. Contacts open the existing NPC initial statement and dynamically validated, investigator-specific question choices. A labelled Contacts list is an equivalent non-spatial interaction path. Statements are claims, not verified facts. After an effective answer and dialogue closure, theater can show one reflective interlude per public story stage (see the trigger contract below).
6. **Investigate and choose.** A workstation opens the investigation explanation; Investigate / Recover invokes the existing observation → thought → decision → settlement cycle. The decision desk chooses the actual investigator, action and optional commands. Recovery remains the existing depleted-team recovery choice, not a new free-rest rule. Each investigation turn restores 4% stamina before participants spend 10%; an interview question spends 10% without recovery. Recovery advances the same round/deadline clock.
7. **Move between rooms.** A door shows connected zones and their action entry requirements. It is **not** a free teleport. Choose an action through the decision desk and existing route-priority tool. Only the existing legal action and settlement can update `current_zone`; the renderer follows that value.
8. **Evidence and reconstruction.** Open the evidence locker, link board, visual board, case-flow map and decision log from the toolkit. Only discovered evidence is available. Validating links and writing the structured report call the same handlers in both modes. Public outcomes appear as field subtitles; the full transcript remains in the notebook.
9. **Ending and rewards.** A server-accepted report or acknowledged `abandon` opens GameOver. Settlement sends only `run_id`; the server derives rewards from the stored paid run. XP and leaving controls wait for a confirmed cloud profile and XP breakdown, never a local summary or pending-success response. Presentation controls remain accessible but do not dismiss or recreate settlement.
10. **Home and resume.** The fixed Home / suspend control keeps the run owner mounted and retains presentation drafts and camera state. D1 separately persists the paid investigation: after reload or a newly claimed device session, Home resumes the current server `active_run`, without another charge or briefing. Camera position, unsent report/decision drafts and narrative reveal are still memory-only; they are not durable gameplay saves. Historical local runs cannot be imported or resumed as free authoritative cases.

## Common-state invariants

`src/pages/TerminalDetective.jsx` owns routing and the selected paid run. `InvestigationTerminal.jsx` owns its presentation and consequential command callbacks; only `setGameState(run.state)` from a verified server response commits gameplay state. D1 and the server reducer own authoritative investigation transitions. The page does not key or remount that owner by screen or story mode. It supplies `presentationActive` while a run is hidden. The renderer and HUD are presentation children only.

Changing `storyMode` only updates the validated local setting (`terminal` or `theater`). It does not send a `start_case` or other gameplay command, execute an action, invoke an abort callback, resolve a decision or settle rewards. The same `run_id`, AP, investigator stamina, turns, HP, confusion, discovered/destroyed clues, links, NPC dialogue/question state, command points, pending decision and report draft remain owned by the same component.

- `resolveTheaterInteraction` translates contact intents into existing NPC callbacks, and prop/door intents into UI panels. It has no engine state or reward API.
- Spatial location and camera are stored separately in a ref on the run owner. They are not a case zone, action or resource.
- Doors do not override adjacency or entry requirements. Props do not disclose undiscovered clue IDs/names or award evidence for proximity.
- NPC opening text comes from `initial_statement`; branch questions/results come from the existing interrogation handlers. No scene-specific dialogue reveals protected truth or identifies a culprit.
- Movement pauses for actions, questions, tools, report, settings, onboarding, command console, decisions, crises, cinematics, hidden route and loss of browser focus/visibility.
- A submitted action may finish while the run is suspended. Suspension is not transaction cancellation. Its result still commits through the original operation-generation checks, round commit, crisis claim and settlement flow.
- DecisionCards remains mounted while hidden. Its current agent/card/command selection and remaining time are retained. The countdown pauses at Home, in Settings and when the document is hidden or unfocused; hiding it does not resolve the pending promise.
- Existing irreversible evidence destruction, inclusive deadlines, recovery behavior and one-time crisis scheduling are not reimplemented by theater.
- The fixed controls render in a body portal above action overlays. They switch presentation or suspend the run; they never invoke the existing abort or ending callbacks. GameOver stays mounted during Home/Settings/mode changes, including a pending reward write.

The older **ActionCinematic** setting remains separate: it enables an optional short action-result replay. It is not the permanent story presentation mode and does not select it implicitly.

### Narrative queue and trigger contract

`theaterNarrative.js` owns only public copy and a pure queue/dedupe reducer. `InvestigationTerminal` initializes that reducer once with the existing `run_id`; it remains beside, not inside, authoritative `gameState`.

- A question is eligible if submitted in theater mode. The returned current-operation result must have a nonempty response, positive `cooperationChange`, no repeated-question flag, no error and no confusion penalty. The UI's estimated alignment, merely opening a contact, weak/repeated answers, rejected requests and aborted/stale responses cannot enqueue chapters.
- The event is dispatched **after the original question effects commit and before refreshing options**. Consequently an option-refresh failure cannot lose a successful chapter. Home or mode changes during either request do not cancel the operation, repeat spending, forget the answer, or change eligibility after submission. Terminal-origin questions do not acquire chapters retroactively by switching to theater.
- The stage is captured from the committed public progress: `opening` for turns 0–1 or no clues, otherwise `convergence` at ≥55% discovered clues, and `pursuit` in between. These are the existing observation chapter boundaries. Each stage is marked seen on enqueue, not every question; subsequent questions, language/settings changes, Home Resume and mode switches cannot enqueue it again. A fresh run has a fresh queue.
- A queued entry waits for the matching dialogue to close. Explicitly replacing that dialogue with another contact or a text report also closes/releases it, but selected dialogue/report still prevents presentation. Entries are ordered, and only completion/Skip removes the head. Switching presentation or suspending leaves both queue and typewriter progress intact.
- Presentation waits for an active theater route with no question/action/link transaction, selected dialogue, report, decision, crisis (including its delayed claim), action/link cinematic, crash, settlement/ending, Settings, onboarding, command console or tools. Finishing an investigation never waits on narration, and ending/settlement remains authoritative.
- Interludes use original, stage-specific reflection on recorded answers and the need for verification. They do not quote protected answers, claim an unobserved case event, identify a suspect as guilty, reveal a clue or report solution, call rules, alter ask history, spend stamina/AP or grant evidence. Existing question effects remain the only source of their usual consequences.

### Narrative frame and accessibility

`NarrativeOverlay.jsx` and isolated `narrative.css` render a native modal archive-style frame in the upper half of the viewport; the scene remains visible below the lightly shaded input-blocking backdrop. A deep-blue paper-like background, fine gold borders/corner details and a highlighted primary button distinguish narration from ordinary tool panels. Titles and passage text prefer **Times New Roman**, with local Songti/Noto Serif CJK/SimSun and generic serif fallbacks for Chinese or devices without that font; no remote font is downloaded. The full passage reserves its wrapping from the first frame. `NarrativeText.jsx` reveals whole words with a short opacity fade, while chapter titles lift through a mask with staggered word fades. Tokens remain inline to preserve natural punctuation, paragraphs and long-word wrapping. `Intl.Segmenter` handles Chinese/English words and Unicode; browsers without it use intact whitespace-delimited runs. The scrollable passage and fixed-in-frame button rows keep **Show all / Continue / Skip** reachable on 375×812, 768×1024 and 1440×900 layouts.

The native dialog contains keyboard focus and blocks underlying scene/HUD actions. Static accessible titles/passages are separate from the visual animation; no word-by-word live announcement occurs. The passage can be keyboard-scrolled. Reduced motion reveals immediately, including when enabled mid-animation. Show all finishes both the reveal and pending fades immediately; Skip/Escape never wait for an exit animation. The reveal timer is cleared when inactive, busy, hidden, unfocused or unmounted, retaining its progress through language changes and Home/Settings return. The browser's native Web Animations API retains paused animation instances even while a closed dialog or suspended Home route uses `display: none`, avoiding CSS animation restarts. Animations and motion listeners are cleaned up on replacement/unmount; unsupported animation APIs fall back to readable text. No GSAP dependency, external script or remote font is required. Connected visible focus is restored on close; stale dialogue focus falls back to the active run's presentation controls rather than focusing a hidden run.

Theater NPC answers use the same inline word renderer with staggered fades bounded to 880 ms total. Only new confirmed NPC answers animate: initial statements, restored history, and history remounted after a mode/panel switch remain immediately readable. Existing answer DOM/animation instances are retained when new answers append. Home/Settings and browser blur/visibility pause the presentation, and an independent Show all control finishes current answers without affecting subsequent ones. Questions, close, stamina, authority requests and settlement never wait for text animation. Terminal-mode dialogue remains unchanged.

During interludes, equivalent Home / Settings / text-mode controls are provided **inside** the dialog because the underlying portal toolbar is intentionally inert under a native modal. Settings or Home hides/closes the presentation modal without consuming the chapter. Escape skips an interlude; Escape cancels an unconfirmed entry passage. Continue remains disabled until full reveal; Skip advances directly.

### Shared noir presentation

Home, registration, investigation tools and results use deep ink-blue surfaces, aged brass hierarchy and restrained teal accents. Success, warning and danger retain distinct colors and meaningful text labels. Original line SVG icons share vector geometry with canvas effects. Explicit presentation adapters recognize legacy saved avatar/icon/color strings without rewriting profiles, case definitions, protocol values, player names or narrative Unicode; no external icon font, remote font or image is required.

Landing, deployment briefing and result headings have a finite clipped character reveal using only transform and opacity, with intact accessible text and natural Chinese wrapping. Investigation prose does not use this effect. System reduced motion and the **Reduce motion / 减少动态效果** setting both expose static final content; hidden/unfocused windows stop decorative painting. Result counters finish at confirmed values without replaying level-up notifications. Timers, animation frames, audio and focus listeners are cleaned up on unmount. Keyboard focus, non-hover touch targets and narrow-screen wrapping remain available independently of animation.

The existing Node runner checks these adapters, SVG accessibility, canvas paths, motion lifecycle and result final-state behavior in `tests/noirPresentation.test.js`; visual browser checks are still needed for artwork, layout and contrast.

## Scene and asset architecture

`TheaterPresentation.jsx` is a DOM HUD with an error boundary and a lazy import of `TheaterScene.jsx`. The renderer loads local Blender room/character GLBs plus `assets/theater/manifest.json`. All asset URLs are derived from `${import.meta.env.BASE_URL}assets/theater/…`, including subpath deployments. Terminal-only play never requests theater GLBs or its renderer chunk. Existing optional action cinematics can still load their own separate assets.

The asset contract contains five reusable room sets (`office`, `datacenter`, `lobby`, `laboratory`, `balcony`) and four rigged characters (`detective`, `witness`, `security`, `scientist`). The manifest supplies room bounds, XZ collider rectangles, spawn, door/hotspot anchors and interview staging positions. Y is up; the characters face +Z, stand at logical y=0 and are approximately 1.75m high. Skinned instances are cloned using Three's skeleton-aware clone, with independent animation mixers; cached GLTF materials are not disposed by individual instances.

Room bounds/collider helpers use a finite-radius actor and small collision substeps. Pointer camera movement does not require pointer lock. The camera follows the actor in exploration and frames the selected interview contact during dialogue. World geometry is decorative; the public case graph and action engine retain travel authority.

### First authored case versus the remaining catalog

**Lvl_01 / 霓虹血迹** has a deliberate semantic sequence across data center, lobby, private lab and balcony. The first-case stage is compact and uses the authored room kit, not a continuous exterior city. Even here, door access uses the existing case's action conditions (`check_cctv`, `hack_terminal`, `search_area`), not visual proximity.

The other seven cases retain their own public briefings, contacts, clues, graphs, investigation branches and endings. Recognized zone semantics reuse the appropriate room kit; unmatched zones use the generic office. This is **generic staging of playable case data, not seven additional bespoke 3D worlds**. Existing case data does not define physical NPC room residence, so contacts are interview representations staged in rooms rather than simulated schedules or claims about their canonical location. Role-based cast models represent different named contacts; there are not unique portrait models for every NPC.

See `docs/theater-assets.md` in the asset contribution for Blender sources, export reproduction, budgets and exact manifest layout.

## Input, accessibility and layout

- To sprint, hold **R** while moving or tap the same **W**, **A**, **S** or **D** key twice within 300 ms and hold the second press. Release the sprint key to return to the selected pace. **C** toggles survey walk.
- Use **WASD or arrow keys** to move and **E** to interact with a nearby labelled target. When the scene is ready, and after dialogue/panel closure or Home/mode return, exploration automatically regains keyboard focus; no extra scene click is needed. Focus handoff waits one frame for closing-panel cleanup and never overrides active text editing, a visible modal, an unavailable/hidden scene or an unfocused document. If readiness arrives while the document is in the background, the one-time handoff waits for foreground return; later window-focus changes do not steal focus back from manually selected controls.
- **Pointer/touch drag** orbits the camera without mandatory pointer lock.
- A labelled **Interact** button and four-direction **touch pad** provide explicit controls. After returning from an unfocused tab/window, a fresh direction press (touch or Space/Enter on a focused direction button) reactivates movement without another scene tap. Returning window focus alone never resumes a previously held direction. Contacts and route/tool panels are alternatives to finding targets spatially.
- Movement input ignores typing in inputs, textareas, selects and content-editable controls. Keyboard listeners stay on the viewport, not the window. A fresh scene key can recover after browser blur even if DOM focus never changed; repeated held-key events cannot restart movement. Releasing capture, pointer cancellation, blur, hidden tabs and modal suspension clear held movement.
- Ordinary field panels focus their heading region when opened, offer a labelled close button/Escape action and restore still-connected prior focus. Existing report/dialogue panels retain their own close controls.
- The 3D viewport is not the only route to gameplay: the always-available text switch works even when loading or WebGL fails.
- Navigation/tool buttons use 44px minimum hit targets, visible focus outlines, wrapped layouts and mobile safe-area insets. Field/tool/transcript panels scroll independently of the viewport. Responsive rules cover phone/tablet/desktop, with 375×812, 768×1024 and 1440×900 as integration targets.
- New labels/instructions are bilingual Chinese/English. Story facts remain supplied by the existing localized case and engine paths.

## Performance and failure behavior

Theater is opt-in and lazy. Device-pixel ratio is bounded; the renderer uses the existing quality setting, simple lighting and no particle-heavy postprocessing. Reduced-motion preferences suppress decorative motion/animation where supported. Browser blur, hidden state and modal state pause exploration rather than leaving held keys active.

Loading shows an explanatory status/progress view. A failed manifest/GLB request, unsupported WebGL, renderer exception or lost graphics context produces a clear fallback with one-click **Continue in text mode**. The error boundary encloses the scene, not the authoritative run owner. Failure never restarts a case or retries a charge. There is no required external CDN, Draco decoder, texture service or new environment variable.

## Verification and limits

The existing Node runner covers mode validation/routing contracts, scene semantics across the eight cases, manifest/collision/input helpers, contact intent mapping, no-cost/no-clue prop interactions, mounted-run integration, decision suspension and the unchanged state/round/settlement rules. Source-contract tests protect the React ownership and callback wiring; they do not claim to simulate browser reconciliation. Behavioral helper tests exercise the actual intent, collision and game-state functions.

Run the combined narrative, motion, asset, renderer and authority regressions with:

```sh
node --test tests/theater*.test.js tests/storyMode.test.js tests/caseRuntime.test.js \
  tests/terminalEntry.test.js tests/decisionLayer.test.js tests/gameState.test.js \
  tests/roundCrisis.test.js tests/agentStamina.test.js tests/settlementResult.test.js
npm run typecheck
npm run lint
npm run security:check
python3 scripts/blender/validate_assets.py
VITE_API_SERVER_URL=same-origin VITE_BASE_PATH=/ npm run build
```

The combined narrative/motion revision passes **133 targeted tests** and every check above. The production build retains the existing non-blocking lazy Three/GLTF chunk-size warning. The earlier pre-narrative integration passed its then-current 99-test selection and, before that, the then-current complete 350-test suite; those historical counts are not a claim of a new full-suite run.

### Narrative styling and keyboard return verification

The styling/input revision passes **52 targeted tests** (`theaterInput`, `theaterNarrative`, `theaterWorld`, `theaterRenderer`, `theaterPresentation`), typecheck, full lint, production build and diff checks. Three added input regressions evaluate the real focus/input hooks with DOM adapters: deferred focus handoff and cancellation, editing/modal/visibility guards, and fresh-key recovery when blur leaves DOM focus unchanged. Adapter boundary labels are not a substitute for complete component reconciliation. A follow-up regression reproduced and fixed scene readiness while backgrounded: the deferred one-time handoff now completes on foreground return without overriding later manual navigation. Its 37-test input/renderer/narrative/presentation selection, typecheck and lint pass. A subsequent isolated real-Chrome scene fixture also verified a room becoming ready while another browser window held focus: `document.hasFocus()` remained false and a non-scene button retained DOM focus until returning, then the viewport automatically received focus and fresh W moved the actor. Focus emulation and manual viewport focusing were not used. The background window remained visible (`document.hidden === false`); fully hidden readiness remains hook-adapter coverage.

Separate isolated Chrome checks used real pointer clicks and keyboard events, without clicking or programmatically focusing the viewport before movement. Initial entry, actual E-contact dialogue close, notebook/tools/contacts/report/command/guide/settings close, Home resume and text-to-3D return accepted fresh movement. Password typing did not move the actor; simulated blur cleared input, bare focus/repeat did not resume it, and a fresh W did. Exploration/panel checks left authoritative investigation and in-memory profile state unchanged. The final implementation was reloaded and rechecked for first entry, settings/form isolation, E dialogue, report, command, guide and blur recovery.

The same scene-only follow-up verified first-entry movement, actual tab-switch input clearing, held-repeat rejection, fresh-key recovery and editable-control focus protection. All six Chinese/English and viewport combinations below were rechecked for visible layout, the Times New Roman font stack and native-modal close returning keyboard focus to exploration. Actual spatial coordinates changed after fresh movement and remained unchanged during input typing/repeated held keys. This fixture blocks all API routes and makes no claim of testing authoritative gameplay or cloud persistence.

Chinese and English prologue layouts passed native-modal, upper-half, no-horizontal-overflow, Times New Roman font-stack and 44px button checks at 375×812, 768×1024 and 1440×900. The actual interlude component was also rendered in a separate layout-only fixture at those six language/size combinations: both button rows remained inside the frame, scrolling remained available, reduced-motion reveal preserved wrapping, and keyboard focus remained visible and contained. This latter check validates presentation, not a newly executed in-run chapter trigger. Authentication/profile fixtures remained memory-only and unrelated API routes were blocked; there were no production writes. Screenshots/assertions are local artifacts, and the historical integration results below retain their original scope.

### Narrative enhancement verification — 2026-09-06

The 17 narrative tests evaluate actual entry/question/close handlers and overlay timer/focus effects with adapters, plus public-copy, queue, stage and source-ownership contracts. They cover cancellation before charge, duplicate confirmation, retry, asynchronous switches and stale results, preserved stamina/ask history/clue effects, option-refresh failure, stage dedupe, safe deferral and lifecycle cleanup. These Node tests do not simulate browser reconciliation, native focus containment or real viewport layout; the separate browser checks below cover those integration boundaries.

### Combined narrative and motion browser integration — 2026-09-06

Verified the integrated changes with real React routes, the final bundled GLBs and existing local detective rules in isolated Chrome 152 using SwiftShader. Authentication/profile storage were in-memory fixtures; unrelated API routes were blocked. Test agents used legal 20-point specializations, and evidence/stamina came from actual UI decisions and question results, not injected run state. No production Firebase/D1 writes were made.

- **Entry:** Home Start opened the world prologue, followed by case selection and the public briefing. Cancelling either passage left profile resources unchanged and created no run. Two synchronous briefing confirmations created one run and charged exactly 20 energy once. There was no duplicate arrival panel, and Home Resume did not replay either entry passage.
- **Layout and focus:** prologue and interlude were native `:modal` dialogs at 375×812, 768×1024 and 1440×900, contained focus, stayed within the upper half, and had no horizontal document overflow. Interlude passage scrolling left all controls inside the frame with at least 44px height.
- **Question timing and dedupe:** a weak answer did not enqueue. A real evidence-backed effective answer queued a `pursuit` chapter without opening it while dialogue remained visible; explicit dialogue close released it. After Continue removed that head, another effective answer in the same stage applied its normal one-time stamina charge without replaying the chapter.
- **Suspension and language:** dispatched window blur/focus events paused/resumed revealing without a reset. Home, Settings and text-mode suspension retained the same queue and reveal position. Switching to English preserved the chapter; emulated `prefers-reduced-motion: reduce` revealed the full passage. Native-dialog W/Space input and presentation changes left authoritative run/profile state unchanged. This is simulated focus/media coverage, not an OS-background or assistive-technology test.
- **Final motion/input:** repeated forward/release, pointer orbit plus forward, blur/bare focus and Home Resume with the final gait. Spatial movement occurred; bare focus did not restart a held direction, and investigation/profile state was unchanged. At 375×812, real CDP touch events and fresh Space on a direction button resumed after blur/focus without an extra scene tap. Touch targets remained at least 44×44px.
- **Physical/CPU checks:** the reproducible GLTFLoader motion benchmark measured 0.229mm full-weight floor penetration, 0.232mm planted-stance drift and zero loop discontinuity. All 1,200 blended start/stop samples stayed above the floor within numerical error after model-only grounding. Across 8,304 camera rays, center-ray results matched original geometry and all five portals retained 2m clearance. See `docs/theater-assets.md` for commands, measurement scope and limitations.

JSON assertions and screenshots are retained as local validation artifacts. The software renderer's frame timings are diagnostic only: these checks do not establish hardware FPS improvements. The earlier report/ending, production-path and failure-recovery browser checks below remain explicitly baseline evidence rather than newly repeated full playthroughs.

### Local browser integration — 2026-09-06 (baseline before narrative chapters)

Verified with actual bundled GLBs, real React routes and the existing local detective rules in isolated Chrome 152 with software WebGL. Authentication and profile storage were **in-memory fixtures**, with other API routes blocked; no production identity, profile or database writes were made. Existing UI labels mentioning Firebase/Cloudflare are not proof of a production connection in this fixture.

- **Entry and layout:** initial terminal-only entry requested no theater assets. Captured 375×812, 768×1024 and 1440×900 screenshots and checked document width and tool-button hit targets; no horizontal overflow was observed. Chinese/English switching updated the live theater HUD without a reload.
- **Input and interactions:** real keyboard movement and camera pointer-drag changed only spatial state. Actual 375px touch events and Space on a direction button resumed movement after blur/focus without an extra scene tap. Walking close to a contact and pressing E opened the existing dialogue without charging resources. Physical door interaction showed the original prerequisites, not free travel. A subsequent legal `check_cctv` action changed the authoritative zone and loaded the lobby GLB.
- **Shared investigation:** an NPC question completed across presentation changes with one stamina charge. A pending decision retained its selected action/agent across Home/resume. Report fields and selected evidence, including a rejected report, remained available across presentation changes. Dragging two discovered clues invoked the original link validator and retained its invalid-link result after switching; an incomplete report remained disabled.
- **Ending and persistence:** submitted a real evidence-backed report to the local rules and reached an A-grade ending. A deliberately delayed in-memory reward write survived Settings, both presentations and Home/resume. Repeated switching did not repeat settlement or awards (one settlement per run). Voluntary failed-run ending was checked separately. These are UI/state-lifecycle checks, not backend idempotency or cloud-delivery tests.
- **Failure recovery:** actual `WEBGL_lose_context`, a blocked manifest request and simulated unavailable WebGL creation each showed the fallback. Returning to text preserved the exact run state; restoring resources allowed 3D to load again. Native Canvas fallback content must remain inert: Fiber 8 mounts it even on working WebGL devices. Lifecycle tests separately cover input release/cancellation, visibility, suspension, cleanup and context-loss reporting.
- **Deployment paths:** same-origin root production build passes. A separate Pages-subpath build checks the HTML/renderer base URLs. Serving that build locally returned HTTP 200 for the page, manifest and all nine GLBs, with GLB bytes matching the originals; this does not exercise production sign-in or cloud APIs.

Screenshots and temporary test fixtures are local validation artifacts, not runtime authentication shortcuts shipped with the game. No production profile, D1 or Firebase mutation is required for isolated UI verification.

### Authoritative runtime integration check

The integrated local SQLite-backed browser fixture additionally verified switching the same paid run from terminal to theater, scene-ready focus, and fresh keyboard movement after closing both a tool panel and an E-opened proximity NPC dialogue without clicking the scene. Home suspension/resume preserved the server round without another paid start. The English prologue retained Times New Roman, contained 44px-or-larger buttons and had no horizontal overflow at 375×812, 768×1024 and 1440×900. These checks used real profile/run handlers with fixture authentication; they do not extend the earlier visual checks into a live Firebase or production test.

### Remaining limits

Software-rendered desktop Chrome and viewport emulation do **not** establish real mobile GPU performance, Safari behavior, screen-reader usability or a complete visual art review. The first and eighth cases were exercised in-browser; all eight have automated scene/interaction mapping coverage, not complete bespoke browser playthroughs. The successful report/ending test does not claim every story branch or every valid evidence link was manually traversed. Home suspension preserves presentation details in memory; paid gameplay state is now durably resumed from D1, as described above. Production Firebase/D1 write success requires a separately authorized environment test.


## 3D visual polish v3

Five rooms now have distinct key/fill lighting and furnishing positions, public
scene dressing, material grain, inexpensive contact shadows and a balcony skyline.
The detective has a noir coat, hat, gold scarf and lens; NPC role silhouettes are
preserved with deterministic wardrobe/phase variation and bounded visible-emotion
postures. One-second Walk loops use heel-to-toe support, 6.8cm recovery, lateral
weight transfer, chest counterrotation and delayed opposing arm/coat motion.

Exploration lenses can use the open cutaway front, preserving furniture/wall
collision. Arrival, prop and dialogue framing are distinct. Portrait panels lift
the view above bottom sheets without moving actors or authoritative zone state.
The toolbelt keeps five primary controls; Contacts, Link, Command (with CP), Guide
and End remain under More. Escape and outside press dismiss More. Confirmed clues
leave preservation tags; inspection names only already-unlocked clues.

Final isolated Chrome/SwiftShader checks use real GLBs, the actual presentation
and NPC dialogue component, with local public-data fixtures. They cover five
rooms at 1440×900, Chinese/English at 375×812, low/auto/high quality, arrival,
dialogue, prop inspection, menu dismissal, keyboard movement and panel closure.
Fixtures do not authenticate or write production profiles; this is layout and
interaction validation, not production-network or real-mobile-GPU testing.
See the asset document for reproducible physical and camera measurements.


Review artifacts are in `art/theater/validation-polish-v3`: a desktop field
screenshot, the corrected portrait evidence inspection, a short recorded walking
video, and `checks.json` with physical/camera/browser measurements. Final checks:
616 Node tests, typecheck, lint and build pass. The additional security scan is
blocked by a pre-existing token-format match in an unreachable local Git object;
this revision does not alter Git history or credentials.

## Human and environment models v4

All four humans now use smaller adult head proportions, a continuous face/jaw
surface, connected sleeves with blended elbow weights, and distinct role builds.
The detective has a pinched fedora, storm collar, vented coat, gloves and leather
notebook; security has uniform epaulettes, the witness a slimmer jacket, and the
scientist a vented lab coat with aligned glasses. The coat fronts flare clear of
the moving thighs. Idle and Talk solve a relaxed planted stance instead of holding
the crouched walking bind pose. Existing heel-to-toe Walk contact and delayed
arm/coat movement remain intact.

The five rooms now carry investigation props: anonymous threaded dossiers and
night blinds in the bureau, a damaged drive and portable worklight in the data
vault, a visitor register and custody cartons in the lobby, slides and sealed
samples in the lab, and a cordon/field case on the balcony. Evidence stations use
metric scales and numbered markers instead of the same decorative orb. Floor
props have navigation colliders; all authored interaction points remain reachable.
These public decorative props do not disclose case solutions or grant evidence.

Portrait inspection now looks down and past the actor onto the evidence surface,
keeping it visible above the bottom panel. Browser inspection also exposed an
initialization race: a frame could publish a nearby target before passive room
setup cleared it. Resetting the target cache during setup restores the interaction
without requiring the player to move. A regression first failed against the old
ordering and passes with the fix.

Final v4 verification (2026-10-09): **617 Node tests**, typecheck, lint, production
build and the nine-asset validator pass. The build retains its existing lazy
Three.js chunk-size warning. There are **29 isolated Chrome/SwiftShader checks**:
five room views, evidence/console inspection in every room at 1440×900 and 375×812,
movement/stop at 320/375px with low/auto/high quality and reduced motion, and
desktop walking, turning, stopping and movement after panel closure. The three
NPC dialogue views were also reviewed. They use the real components/GLBs with
local public-state fixtures; navigation and inspection leave game resources
unchanged. No production network writes or real mobile GPU performance are
claimed. Foot contact, standing pose, connected elbows, crossfade grounding and
8,280 camera-ray checks use the actual final GLBs.

Review images, a walking video and measurements are in
`art/theater/validation-model-v4/`. The new editable source is
`art/theater/terminal-detective-model-v4.blend`; SHA-256 verification confirms all
four earlier Blender sources/backups remain unchanged. Temporary local browser
fixtures and intermediate model studies are removed after validation.
