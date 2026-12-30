(README AND PUSHED TO GITHUB WITH CLAUDE)

# Otabai v3.3

A first-person arcade motorcycle game in the browser, built with Three.js and Web Audio. Feel comes first: weight, speed, sound and split-second focus.

![Otabai v3.3](screenshots/v3.3.png)

## Play

1. Download the repository (Code, then Download ZIP) and unzip it.
2. Open `otabai.html` in Chrome or Edge. Keep the `models` folder next to it.
3. Click once so sound can start.

No install, no server and no internet connection are needed.

## What is in it

- One superbike with real-ratio gearing, lean and counter-steer, aero tuck, wheelies, a recoverable speed wobble and slow-motion crashes
- Three maps: German Autobahn (default), Tokyo Shuto Expressway at night and a Dallas interstate
- Traffic, close calls with a combo score, slipstream, high beam and police chases
- Visor, chest and low cameras, a live dash and a phone with map and radar
- A tuning drawer (Tab) where every feel value can be changed while riding, and saved as JSON

## Unreal Engine 5 version

A C++ version is in progress in Unreal Engine 5. Its code is not in this repository yet.

![Unreal Engine 5 prototype: overcast Dallas with traffic](screenshots/ue5.png)

## Controls

| key | does | pad |
|---|---|---|
| W / S | throttle / brake (stopped, hold S to reverse) | RT / LT |
| A / D | lean | left stick |
| Shift | aero tuck | X |
| Space | clutch-up wheelie, with W held | A |
| X | rear brake | B |
| C | manual clutch | left stick click |
| E / Q | gear up / down | RB / LB |
| M | auto / manual | |
| V | camera | Y |
| F | flash the headlight | D-pad up |
| P | phone (arrows, Enter, Esc) | |
| B or right mouse | look back | right stick click |
| R | reset | Start |
| Tab | tuning drawer | |
| H | key list | |

## Engine sound

Until you load the recordings, the game plays a quieter built-in synth engine. To hear the real one, open the drawer (Tab), choose `load engine clips` and pick the five `h2r_` files in `engine-clips/`. The browser normally remembers them. The `s1k_` files are a second engine: load one set or the other.

## Build from source

Needs Node.js.

```
npm install
npm run build
npm test
```

`src/` is the game, `test/` the checks, and `build.mjs` bundles everything into `otabai.html`.

## Repository

| folder | what |
|---|---|
| `src/`, `test/` | source and tests |
| `models/` | the models the game loads |
| `engine-clips/` | the two engine sound sets |
| `screenshots/` | one per version from v2.2 |
| `docs/NOTES.md` | development notes, version history and a feel-tuning playbook |

Also left out of this public copy: third-party reference footage and photos, and older builds.

## Credits and licences

These models are used under the licences shown. What was changed is listed in [CREDITS.md](Otobai-UE5-port/CREDITS.md).

- "Kawashaki ninja h2" (https://skfb.ly/oFUyy) by Jonrss is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).
- "First Person arms" (https://skfb.ly/6WwNn) by DJMaesen is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).
- "Mobile phone" (https://skfb.ly/ouyRM) by Alain Sorazu is licensed under Creative Commons Attribution-ShareAlike (http://creativecommons.org/licenses/by-sa/4.0/).
- "Generic passenger car pack" (https://skfb.ly/6sUFy) by Comrade1280 is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).
- "Pine trees pack (lowpoly, game ready, LODs)" (https://skfb.ly/pxNLU) by LOLIPOP is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).

Road, concrete and ground textures are from [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com) (CC0). The layout of the Dallas map took its lane, median and guardrail arrangement from a [highway model by 99.Miles](https://sketchfab.com/3d-models/fixed-new-york-highway-interstate-95-f668f36f01d44a6cae4b6bfa2f9b3021); none of its meshes or textures are used. [Three.js](https://threejs.org) is MIT licensed.

This is an unofficial hobby project. It is not affiliated with or endorsed by any vehicle or equipment maker.

The engine clips are the author's own. No licence has been chosen yet for the game's own code or the clips, so all rights in them are reserved. The third-party assets keep their own licences.
