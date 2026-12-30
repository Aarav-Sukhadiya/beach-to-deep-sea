# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A scroll-driven three.js scene: the camera travels from a beach, through the surface, over a reef, past a shipwreck and on to a drowned temple, pausing at viewpoints.

## Running

`./start.sh [port]` serves the folder with a small Python server that sends `Cache-Control: no-cache`, adds a script that reloads the open page when a `.js`, `.html` or asset file changes, and opens the browser (default port 8082). To serve without opening a browser: `python3 -m http.server 8082 --bind 127.0.0.1`, but that lets browsers mix cached old modules with new ones, so disable the cache when testing.

There is no build step, package manager, linter or test suite: plain ES modules, checked by looking at the page and its console. three.js 0.188.0 comes from a CDN through the import map in `index.html`, so internet is required. `file://` does not work.

## Architecture

- `world.js`: `FLOOR` profile, `floorHeight(x, z)`, the camera `route`, and seeded `random`/`between`/`noise`.
- `water.js`: shared uniforms, water GLSL, `wet()`, caustics, sea surface, backdrop, light-shaft pass.
- `life.js`: procedural geometry (palms, corals, seagrass, small fish, mantas, jellyfish, specks).
- `details.js`: extra scenery for every zone, with its own count settings. `addDetails()` places it and returns the function `frame()` calls to animate it. It returns `{ move, turtle, whales }`; the last two are things viewpoints follow.
- `beyond.js`: everything past the wreck (z < -245). `addBeyond()` must stay after `addDetails()`, so neither shifts the seeded layout.
- `props.js`: places Poly Haven models across all zones. `addProps()` runs after `addBeyond()` and is now the last thing placed; add new scenery there.
- `moments.js`: scenes that play when the camera settles at a viewpoint.
- `lod.js`: detail levels, culling and shadow casters for scattered objects.
- `tour.js`: `STOPS` (viewpoints), the scroll-to-distance mapping and navigation dots.
- `loading.js`: loading screen progress. Its markup, styles and error message are in `index.html`, so they work before any module loads.
- `main.js`: count settings at the top, asset loading, placement of everything, post-processing, and the frame loop.

**Coordinates.** Sea level is y = 0. The journey runs towards negative z, from about z = 42 on the beach to z = -505. `ROUTE` covers the beach to the wreck; `ONWARD` continues it, with heights given above the sea floor. Place things on the ground with `floorHeight(x, z)`. Keep objects out of the camera's lane near x = 0; the reef code skips `|x| < 2.3`. Changing `FLOOR` or `ROUTE` means checking the other, plus the hard-coded z ranges and positions in `main.js`.

**Scroll.** `tour.js` sets the page height from `STOPS`. The scroll fraction is smoothed into `progress`, and `tourAt(progress)` turns that into metres along `route`, plus how strongly a viewpoint holds the camera (`hold`); `faceSight()` in `main.js` uses it to turn the camera. A stop's `look` is a fixed point or the name of a moving thing that `faceSight()` knows. The look up at the surface is keyed to distance as a fraction of `upperRoute` (beach to wreck only), and jellyfish heights also use `upperRoute`, so extending `ONWARD` leaves them alone. Other effects depend on camera depth.

**Moments.** `CUES` in `moments.js` has one entry per entry in `STOPS`, in the same order; `ON` turns them all off. A moment never moves anything itself: it sets `lead` (`weight(t)`, `place(t, ...)`) on a school or creature, and the code that already moves it (`moveSchools()`, `circle()` in `details.js`, `move()` in `beyond.js`) blends towards that. Both are functions of time, so direction can be worked out from two moments in time. Moments overlap when the visitor moves on, and `start()` combines the leads. The names given to `schools` depend on the order of the `addSchool()` calls. `uPulse`/`uPulsePower` send a wave of brightness through emissive materials and jellyfish; `uRays` scales the light shafts.

**View distance.** Under water `camera.far` drops to 170, because fog hides anything further. The backdrop sphere is scaled to fit inside it.

**`uBeacon`** in `shared` is the light of the pearl in the temple (the clam in `beyond.js`); `frame()` dims the lamp near it so the pearl isn't washed out. three.js lights have almost no effect at depth, because `wet()` multiplies them by the remaining daylight; use emissive materials, the lamp or the beacon.

**`uBeaconGlow`** is how awake the pearl is, from about 0.35 when the camera is far to about 1.2 beside it. `moveBeyond()` sets it from the camera's distance, along with how far the clam is open; the aura, mist, rippling light and the glow in the temple's cracks all follow it.

**Temple size.** `K` in `addBeyond()` scales the hall, columns and steps; `DECK` is the height of its floor. The altar, clam and moon gate are not scaled. The end of `ONWARD` in `world.js`, the last two `STOPS` and the statues in `props.js` are fitted to it by hand.

**`wet(material, { sway, swim, rock, detail, extra })`** patches a standard three.js material through `onBeforeCompile` to add depth colour, caustics, lamp light and water fog. Every built-in material that can be under water needs it; custom `ShaderMaterial`s use `shared` and `waterGLSL` instead. Things to know:
- It works by replacing three.js shader chunk strings (`#include <opaque_fragment>` and so on). If a string no longer matches after a three.js upgrade, the effect disappears without an error. The sand material in `main.js` also replaces a line inside `normal_fragment_maps`.
- The program cache key uses the source text of `extra`, so values captured by its closure do not produce separate shaders. Pass them as uniforms.
- `rock` replaces UV mapping with world-space triplanar mapping (needs `map` and `normalMap`); `detail` adds triplanar grain and relief to vertex-coloured shapes. Use one of them for new solid objects, because generated shapes have no useful UVs.
- `swim` uses `gl_InstanceID` and expects a fish facing +z, roughly one unit long.

**`shared` uniforms** are the same objects in every material. `frame()` in `main.js` updates them once per frame. `uUnder` (camera under water) also switches the background, backdrop and bloom.

**Values that must stay in step:**
- `WAVES` drives both `waveHeight()` in JS (decides whether the camera is under water) and the surface shader.
- Water absorption, `vec3(0.115, 0.042, 0.034)`, and the above-water haze appear in both `throughWater` and the surface shader.
- The caustics sun projection appears in both `causticLight` and `LightShafts`.
- `makeSurface` bakes `floorHeight` into a texture covering a fixed area, used for water depth and foam.

**Seeded layout.** `random()` is one global sequence, so adding, removing or reordering calls (including in `life.js` or by changing a count) shifts the placement of everything generated afterwards.

**Models.** `unit()` takes only the first mesh of a GLB and returns a `fix` matrix that grounds it and scales its longest side to 1; `scatterModel()` applies it, modifying the matrices it is given. 

For models with several meshes use `whole()` (joins them; they must share a material) or `pieces()` (one part per mesh, for files holding several plants).

**Performance.** `instanced()` returns an `InstancedMesh` that holds every copy but is never drawn or added to the scene. `scatter()` in `lod.js` makes up to four simplified versions sharing its vertex data, and `chooseDetail()` refills them with the copies in view when the camera has moved enough. Changing the returned mesh's matrices afterwards therefore does nothing.
- Things that move are either single objects, wrapped in `fade(object, size)` so they are hidden when water hides them, or fish: `crowd()` plus `addSchool()`, one mesh per school, skipped when out of view.
- `shadowMap.autoUpdate` is off. `frame()` redraws shadows when the shadow area steps, and every third frame on the beach. A separate coarse mesh per scattered object exists only for the shadow pass.
- Load files through `load(loader, name)` from `loading.js`, inside the one `Promise.all`, so the loading screen counts them. Building blocks the page, so `main.js` calls `await stage(text, amount)` between parts to let the screen redraw; put one before any new slow part.
- Shaders are compiled before the loading screen goes away; toggling lights or `castShadow` at runtime would force recompiling.
- Light shafts are computed at half size.
- Open the page with `?stats` and read `stats.renderer.info.render` in the console: expect about 1 to 3 million triangles. A sudden jump usually means a new object bypasses `lod.js`.

**Rendering.** The composer order is render, `LightShafts` (needs the target's depth texture), bloom, output. `keepSmooth()` lowers resolution on slow machines and raises it again after a good spell, so a blurry picture may be that and not a bug. `prefers-reduced-motion` freezes time at 0.

## Assets

Models and textures are Poly Haven (CC0), shrunk for the web (2K; palm bark 1K wide); the fish is Khronos BarramundiFish (CC0) and `waternormals.jpg` is from the three.js examples (MIT). Texture pairs are named `<name>-color.webp` and `<name>-normal.webp`, as `surface()` expects. Record the source and licence of new assets in `README.md`.
