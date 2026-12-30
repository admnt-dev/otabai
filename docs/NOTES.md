# otabai v3.3

Open `otabai.html` in Chrome or Edge. It is one self-contained file: no install, no server, no internet.

| key | does | pad |
|---|---|---|
| W / S | throttle / brakes. Stopped, hold S for reverse | RT / LT |
| A / D | lean | left stick |
| Shift | aero tuck | X |
| Space | clutch-up wheelie, with W held. Tap for a little lift, hold for up to 0.3 s for more | A |
| X | rear brake (drops the nose, calms a wobble) | B |
| C | manual clutch | left stick click |
| E / Q | gear up / down | RB / LB |
| M | auto / manual | |
| V | visor, chest, low camera | Y |
| F | flash the headlight | D-pad up |
| P | phone focus: arrows move, Enter opens, Esc or Backspace goes back. A D W S keep riding | |
| B or right mouse | look back | right stick click |
| R | instant reset | Start |
| Tab or ~ | tuning drawer | |
| H | key legend | |

Arrow keys also ride. Double-click a slider's row to put that one back to default.

## The road

Four districts. Each ends in a fork, and the side you are on when the island begins is where you go. Ahead of it: map board at 700 m, then signs at 500, 300 and 200 m.

| district | length | left exit | right exit |
|---|---|---|---|
| shibuya (3) | 4.2 km | shinjuku | bayshore |
| shinjuku (4) | 4.2 km | kasumigaseki | bayshore |
| bayshore (B) | 4.0 km | kasumigaseki | shibuya |
| kasumigaseki (C1) | 4.2 km | shinjuku | shibuya |

The full tour is left, right, left, right from shibuya. The end of an island is a barrier like any other. R puts you back on the road you were on.

### Down to the street (v2.3)

Shibuya, Shinjuku and Kasumigaseki each have an exit on the left, 3 km in: a fourth lane opens, marked 出口 EXIT, and an 800 m ramp drops to a 2.4 km street loop. The loop goes round for as long as you like. Its own exit, also on the left, climbs back to the expressway you came from, a little further on.

| from | street | what is there |
|---|---|---|
| shibuya | shibuya | the scramble crossing, wrapped screens, a rail bridge |
| shinjuku | shinjuku | the station front with its canopies, sign ribbons, twin towers |
| kasumigaseki | ginza | glass shop fronts, lit trees, wide crossings |

## Reverse (v2.3, softer in v2.4)

Come to a stop, keep S held (or let go and hold it again): after a short pause the dash shows R and the bike walks back, 20 km/h at most. Let go to stop, W to ride off. It lives in `src/reverse.js` and moves the bike only while it stands still; `sim.js` does not know about it. The sway is 0.4 of what it was: 20 km/h now feels as 8 km/h did (`CALM`).

## Rider arms (v2.4, hands redone in v2.5)

The rigged arms by DJMaesen load by themselves, the same way the bike does: `models/arms.glb.js` for a double-clicked page, `models/arms.glb` on a server. The built-in arms only show if neither is found. The gloves are turned into full black leather in the shader; the file itself is only packed smaller (your original is `models/first_person_arms.glb`, `npm run build` does not touch it).

Palms are set on the measured centre of each rubber grip, tight against the switches, all four fingers and the thumb around the rubber. `fit arms to grips` under visuals has `armOffsetX / Y / Z`, `armPitch` and `armSpread`. These replace the hand offset sliders of v2.3, whose saved values are not carried over because the hands now start from a different place. `reset arms` puts them back. `load rider arms (.glb)` takes another rig, `remove` goes to the built-in pair.

They move with the ride. The right hand and the rubber turn together about the grip's own axis, 46 degrees at full throttle, 90% of the way in about 90 ms; the elbow only drops 2 to 3 cm. On the brake, index and middle finger go out over the lever and pull it in with the pressure, the rest keep their grip. On a shift the left two fingers dab the clutch lever for about 90 ms while the right wrist eases off. Elbows go with the steering and tuck in low beside the tank; a tremor grows with speed. All of it is drawing only (`LOOK` in `src/arms.js`, `dab` and `wrist` in `src/cockpit.js`): nothing goes back into throttle, clutch or shift timing.

## After Rain and surfaces (v2.3)

`After Rain` under visuals: darker road, puddles that mirror the signs and lamps, damp haze. It draws the scene a second time for the mirror, so it costs frames. The street dries unevenly: islands and wheel tracks go dull while the low spots stay wet.

Asphalt, concrete and wall panels are 2048 x 2048, made on the graphics card at start from the 1K ambientCG photos Asphalt033 and Concrete034 plus drawn stains, joints and grit. Tiles and road paint are worked out per pixel and have no resolution. `load surface maps` takes Poly Haven or ambientCG files (select colour, normal, roughness and displacement together, names with asphalt or concrete in them), for that visit.

`rain drops` (off to start with) adds a few small beads along the edges of the visor and the windscreen. It only shows while `After Rain` is on.

## Night light (v2.5)

All of it is in `src/world.js` and `src/post.js`. Every lamp has a soft shaft and a halo, two quads each, faded with distance and as you ride through them (`shaftKit`). Walls, rails, kerbs, columns, shop fronts and whatever stands on the pavement darken the ground at their feet. Air comes in three depths (`air`): sharp up close, cooler and softer in the middle, then the glow on the horizon. Lamps keep their colour as they get bright and only the hottest middle goes white (`roll`).

## New in v3.3

- **German Autobahn**, the map it now starts on: a 14.6 km loop, four wide lanes a side, near-black wet asphalt, a storm-grey sky, double guardrails, reflector posts, blue signs for the A3 and A8, six bridges, noise walls, one stretch of roadworks with yellow lines. Pines, autumn trees and bare trees close in on both sides. What stands where is in `src/autobahn.js`, the look is `LOOK` at the top of `src/bahn.js` plus `storm` in `src/day.js`.
- **Traffic there** keeps right, with trucks at about 86 km/h and the left lane at about 186. Silver and blue patrol cars, two-tone horn. Its best score is kept apart.
- **Sharp road ahead** on the Autobahn and in Dallas: the lane in front of the wheel stays out of the blur, the edges get a little more. `centreSharp`, 0 for the old look. Tokyo is as it was.
- **Dallas** is darker: road and overcast sky both.
- **Sleeves, cuffs and glove edges** flap harder and faster. The sound of the fabric is gone, and so is a click on upshifts.

## New in v3.2

- **Dallas interstate** replaces the New York one: 14.4 km, four lanes a side of pale grooved concrete with worn wheel tracks, sealed joints you feel, tan median barrier, W-beam rails, high-mast lights, green gantries, flyovers at two interchanges, a small hazy skyline. No buildings beside the road. Overcast by default; golden and blue hour under `traffic & close calls`. It keeps its own best score. `src/interstate.js` is the plan, `src/build-dallas.js` the solid pieces, `src/open.js` the surfaces
- **Speed**: 90 km/h now looks and shakes the way 226 km/h did in v3.1, and it keeps building to 410. `speedAnchor` sets the 90, `sideStreak` the lines on barriers. Looks only: the ride is the same. Saved settings from before get the new speed values
- **Cops** on both maps (`cops` on or off). A patrol that sees you above `copLimit`, or splitting recklessly, comes after you: `PURSUIT`, then `ESCAPING` once nobody has seen you for two seconds, then `ESCAPED` and a bonus after `escapeTime`. Close calls count x `copBonus` while hunted. They are only cars (`copTop`), so help joins from at least 500 m ahead. Lorries and walled bends hide you. Stopping gets you boxed in, which ends the run. The radar shows patrols before they see you. `src/police.js`
- **Phone and dash** are painted by a worker and only the changed rows go to the graphics card. That upload was the stutter: 5 to 12 ms, thirty times a second
- **Light on the bike** from tail lamps close by and from light bars. Car wheels turn, some paint is metallic, rails shine
- **Sleeves** flutter with speed, quiet in a tuck, shaken by whoever you pass. `fabric`
- Tokyo's nearest walls are darker, with deeper windows

## New in v3.1

- **NY Interstate** replaces the open highway: a 14.4 km loop, four lanes a side. Bronx canyon with brick blocks and overpasses, a steel arch over the river, sound walls, pine hills, back into the city. Replaced in v3.2, still in `versions/v3.1`
- **Interstate light** under `traffic & close calls`: golden hour, overcast, blue hour. It moves over in a few seconds
- **Models on the road**, each with a slot under visuals and a drawn stand-in: ten passenger cars, pines in three levels of detail, Poly Haven surfaces. Found in `models/` or picked by hand, remembered in this browser. Trucks and lorries stay drawn
- **Tokyo keeps left**: slow on the left, fast on the right
- **Lamps**: tail lights are only as big as they are, with a thin sheen right behind the car on damp road. Every vehicle has a contact shadow
- **Brakes** bite at once and build with the lever. `brakeBite`, `brakeRamp`, `brakeDive`
- **Scrapes**: brushing a car or the barrier throws sparks, shoves you off and ends the combo. A steep or straight hit is still a crash. `scrapeAngle`, `sideCrash`, `scrapeShake`
- **Score**: best for this map, proximity x speed x combo, points and the time left on the combo
- **Phone radar**: P, arrow to Radar, Enter. Traffic by lane, density, next exit or bridge. Enter again looks further ahead
- **Slipstream** behind anything big, most of all tucked. `slipstream`
- **High beam**: cars ahead in your lane sometimes blink and move over. `yieldChance`
- The chase camera and the rider body are gone

Surfaces, all Poly Haven, CC0: asphalt_pit_lane, asphalt_02, concrete_floor_worn_001, concrete_wall_008, sparse_grass, leafy_grass, forest_ground_04, grass_medium_01.

## New in v3.0

- **Traffic** on both maps: saloons, kei cars, vans, SUVs, box trucks, lorries. Slow on the right, fast on the left (`MAPS.*.slowSide` in `tuning.js` flips a map). They keep their distance, brake, and blink for 1.5 s before changing lanes. `trafficDensity`: off, light, rush, insane
- **Hitting one** starts the slow-mo crash: over the roof of a car, off the back of a lorry, or thrown aside by a clip
- **Close calls**: pass within 1.1 m, faster than 80 km/h relative or 120 km/h yourself. Each one within 4 s adds a step to the multiplier. Splitting two, tuck and wheelie score extra. A crash ends the run; best score, combo and top speed are kept per map
- **Passing sound**: air and tyre rush that crosses from ear to ear and drops in pitch, and a quiet chime. `whooshVolume`, `chimeVolume`
- **Open highway**: 14.4 km of forest and meadow at golden hour, joined end to end. Tree shadows are worked out per pixel and fall on road, vehicles and bike alike. Switch under `traffic & close calls` in the drawer
- 6th gear 1.25: 410 km/h tucked. `tuckTipInMult`, `tuckSteerMult`, `tuckGripMult` sharpen the bike while tucked, and fade with the tuck
- Settings saved by v2.7 get the new 6th gear. Everything else you set is kept

## New in v2.7

- **Engine**: 190 Nm, less drag (0.215, tucked x 0.64). Gearing, mass and limiter as before, so 6th still runs out at about 381 km/h
- **Speed feel**: blur, smear, view width, vignette and buffeting now read double the speed, so 60 km/h looks like 120 did. Soft ceiling at the top, razor sharp up to 12 km/h
- **Sound**: the engine is no longer muffled at speed, and there is a supercharger whine (`scWhine`) that follows revs and load. A soft limiter at the end keeps it from clipping
- **Road**: matte dry patches and puddles on ordinary nights too. Only things that are light sources glow
- **Phone** (`phone.js`): clamped to the left fork tube and turning with the bars. Load your own under visuals; `line up the phone` moves it and the arm stretches to follow. Maps draws the real roads around you; Enter in Maps shows the whole network. A hard crash cracks it, R fixes it
- Settings saved by v2.6 get the v2.7 values for the thirteen numbers that changed. Everything else you set is kept

## Speed feel (v2.6)

Sliders, under camera and audio:

- `gShift` head pull on the gas, `gSnap` (more) the nod forward on an upshift
- `accelFov` how much the view widens while the engine is really shoving
- `edgeBlur` harder blur at the edges from 50 km/h, all of it at 110 (doubled in v2.7). The middle of the road stays clear
- `torqueShake` fine shiver above 10,000 rpm on a full throttle
- `screamBoost` the top of the engine and the blower whine, only when pinned at high revs, mostly in 1st to 4th, handing over to the wind from 240 km/h

## Crashes (v2.6)

Freeze (`hitStop`), slow motion (`slowMo`, `slowMoTime`), then real time again. You leave the bike and look back at it. The wreck is a rigid body with fifteen corners, so it cartwheels off whatever corner lands. A gentle pull keeps it a few metres from you. `debrisCount`, `crashFov`, `crashGrade` (colour and red edge), `earRing` and `tumble` are in the drawer. The deep heartbeat follows the heartbeat slider. `R` works at any moment.

## Bike model and visuals

The bike in `models/` loads by itself. Keep the `models` folder next to `otabai.html`: a double-clicked page reads `models/h2.glb.js` (browsers block it from reading `h2.glb` directly), a page on a server reads `models/h2.glb`. `npm run build` makes the `.js` copy from `h2.glb`.

To use another file: Tab, `visuals`, `load bike model (.glb)`. It is remembered in this browser and wins over the one in `models/`. `remove` goes back to the built-in cockpit and stays there until you load a model again. The text above the button always says which file is loaded, its mesh count and size, or the exact error. The browser console lists every mesh by name.

`fit model to rider` has scale, left/right, down/up, ahead/back and turn. They move the bike around your eyes, never the camera or the physics. `reset fit` puts it back.

Looks: `gopro night` (default), `raw clean`, `tokyo dusk`. They change only the visual settings; the feel presets never touch those. Everything visual is saved in the browser and in `tuning_preset.json`. The expansion joint thump moves the camera and forks only, never the physics.

"Kawashaki ninja h2" (https://skfb.ly/oFUyy) by Jonrss is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/). Shown re-coloured, with the mirrors replaced by wings. Keep this credit in anything that shows the model.

"First Person arms" (https://skfb.ly/6WwNn) by DJMaesen is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/). Shown with the skin and gloves turned to black leather, textures packed smaller, posed to the bike. Keep this credit too.

"Mobile phone" (https://skfb.ly/ouyRM) by Alain Sorazu is licensed under Creative Commons Attribution-ShareAlike (http://creativecommons.org/licenses/by-sa/4.0/). Shown scaled to the bike with a live screen; the file itself is unchanged. Keep this credit. A changed copy of the model has to stay under the same licence.

"Generic passenger car pack" (https://skfb.ly/6sUFy) by Comrade1280 is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/). Split into single cars, repainted, textures packed smaller.

"Pine trees pack (lowpoly, game ready, LODs)" (https://skfb.ly/pxNLU) by LOLIPOP is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/). Unused trees left out, textures packed smaller.

Grass / Road PBR textures via Poly Haven (CC0).

NY Interstate visual reference (the lane, median and guardrail layout carried over to Dallas): [FIXED] New York, Highway Interstate 95 by 99.Miles (https://sketchfab.com/3d-models/fixed-new-york-highway-interstate-95-f668f36f01d44a6cae4b6bfa2f9b3021). Looked at for proportions and mood; none of its meshes or textures are in the game.

The previous versions are kept, playable, in `versions/`.

## Feel tuning playbook

Press `balanced autobahn` before each one (these were written around it), then change only what is listed.

1. **Longer fight, softer edge (wobble).** trigger threshold 0.6, buildup rate 0.6, recovery rate 0.5, crash threshold 1.3. Provoke it at 200+ with fast full left-right-left-right steering, then lift and centre.
2. **Knee-down commitment (lean).** tip-in speed 7.5, counter-steer kick 1.6, gyro self-righting 1.4, hands-off line assist 0.1. Faster to fall in, harder to hold. If it feels nervous, bring tip-in down first.
3. **Tunnel vision (speed).** base fov 68, max speed fov kick 48, peripheral blur 0.9, vignette 0.7, road motion smear 1.4. The gap between 100 and 300 gets huge. If it makes you queasy, lower fov kick before blur.
4. **Head up or strapped in (camera).** horizon lock 0.15, shake 1.3, then the same bend at horizon lock 0.75, shake 0.7. This one slider decides whether the world tilts or the bike does.
5. **Headphones and switch off (sound).** engine volume 0.6, wind volume 0.9, heartbeat 0.5, aero tuck multiplier 0.62. Tuck in and out at 280: the wind should drop away and the bike should pull.

## Wheelies

v2.6: between about 38 and 48 degrees the bike calms down: gas lifts it slowly, a closed throttle lowers it slowly, so you can sit there. `wheelieZone` is how wide that is, `wheelieSurf` how calm (0 is v2.5). Past about 53 it tips back as hard as before: rear brake or it loops.

Full throttle floats the front by itself in gears 1 to 3. For a real one, hold W, press Space, then feather W to keep the bar at the bottom right near its mark (the balance point). Off the gas lets it sink, X drops it quickly. Pinned throttle past the mark loops out.

## Wobble

Only four things start one, above the minimum speed: landing a wheelie hard and crooked, slamming across the shoulder strip or into a barrier at an angle, repeated full-lock snaps, or chopping the throttle right on a hard bump. The bar at the bottom right reads `unsettled` while strain builds and `wobble` once it breaks loose. Ease off and centre the bars.

## The bike (v1.3, Ninja H2R)

All in real units, all in `src/tuning.js`.

- 190 Nm at 12,500 rpm, 362 hp at 14,000 (v2.6: 165 and 315). Limiter 14,600, auto upshift 13,900
- `mass` is bike + rider: 216 + 77 = 293 kg
- primary 1.551, final 2.333, gears 3.188 / 2.526 / 2.045 / 1.727 / 1.524 / 1.348, rear tyre 0.679 m
- limiter in each gear: 162 / 204 / 253 / 299 / 339 / 383 km/h
- flat road: 0 to 100 in 2.7 s, 200 in 5.8 s, 300 in 9.5 s, 375 in 15.3 s tucked; top speed 410 tucked
- drag force is `drag` x v² (N, m/s), times `tuckDrag` when tucked. "launch grip g" caps the launch

`twitchy no-hesi` is the base; the other two presets change the feel, not the bike. Settings from before v1.3 are kept in the browser: press "pre-v1.3 settings" in the drawer to load them.

Speed sense: view width, blur, smear, vignette and buffeting follow (km/h / 320) ^ 0.62, "speed sense curve" under camera.

## Engine clips

Tab, then "load engine clips" at the top of the drawer. Pick a whole set at once; copies are in `engine-clips/`. Files are matched by name, so `anything_h2r_low.mp3` works. Loading the other set replaces the current one.

| h2r | clean at | takes over |
|---|---|---|
| idle | 1,400 rpm | |
| low | 3,400 rpm | 2,215 to 2,445 rpm |
| mid | 6,800 rpm | 4,450 to 5,550 rpm |
| high | 11,500 rpm | 8,000 to 9,700 rpm |

- h2r clips play between 0.65 and 1.75 speed. s1k (1,320 / 2,100 / 8,800 rpm) keeps 0.55 to 2.2
- the decel clip plays once when you chop the throttle above 7,800 rpm, full level from 12,800. The h2r one is pitched rpm / 10,000, between 0.48 and 1.15
- any loaded loop silences the synth; until then it plays quietly, and "synth fallback" mutes it
- on load, loop ends are overlapped so they do not click, and h2r low, mid and high and s1k high are levelled to a steady pitch at the rpm above
- the browser remembers the clips where storage is allowed; "remove clips" forgets them
- every number here is under audio, "more"

## New in v1.2

- wind takes over from 135 km/h and is fully up at 250: "wind gain at speed", "engine duck at speed", "engine tone at speed hz"
- tucking: "wind cut when tucked"
- upshifts: "shift nod", "shift fov snap", "upshift cut ms"
- limiter (hold it in manual): "limiter bounces /s", "limiter rev drop", "redline sputter"
- landings: "landing fork dip", "landing jolt", "crooked landing"
- past 30 degrees of lean: "deep-lean texture", "texture from lean"

## Presets

When a setup feels right, press `copy json` and keep the text, or `save file` for `tuning_preset.json`. `paste json` brings it back.

## Working on it

Source is in `src/`. `npm run build` rebuilds `otabai.html`, `npm test` runs the physics checks.

- `tuning.js` every feel constant, in one flat object that also generates the drawer
- `vehicles.js` the bodies · `traffic.js` how they drive, no rendering · `traffic-view.js` drawing them · `closecalls.js` the score · `open.js` the highway · `day.js` its sun, sky and shadows
- `road.js` the four expressways, ramps and streets, and which one you are on · `junction.js` hitting the end of an island · `sim.js` the bike at a fixed 120 Hz, no rendering code
- `engine-clips.js` clip loading, clean-up and the rpm crossfade
- `reverse.js` walking the bike back
- `phone.js` the phone, its mount and its screen · `packs.js` cars, pines and surfaces from .glb files
- `gloves.js` `arms.js` the rider · `mirrors.js` what the bike reflects in each zone · `materials.js` `textures.js` `surface-files.js` surfaces
- `kinds.js` `scenery.js` what stands where along each road · `signs.js` road signs, plaques and stencils, `adverts.js` posters, shop boards and tenant plates (all names invented), drawn in code
- `build.js` walls, gantries, bridge, tunnel · `city.js` buildings, lot by lot: shapes, shops, signs, and what stands on roofs and pavements
- `world.js` `cockpit.js` `camera.js` `crash.js` `audio.js` `input.js` `ui.js` `main.js`
