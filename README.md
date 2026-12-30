ONLY PUSHED TO GITHUB WITH CLAUDE AND PHYSICS BUGS

# otabai v3.3

my first person arcade motorcycle game. it runs in the browser (three.js + web audio). i care about how it feels before anything else: weight, speed, sound.

![otabai v3.3](screenshots/v3.3.png)

## play it

download the zip (Code > Download ZIP), unzip it and open `otabai.html` in chrome or edge. keep the `models` folder next to it. click once so the sound starts. no install, no server, no internet.

you get a superbike with real gear ratios, counter steering, aero tuck, wheelies, speed wobble and slow mo crashes. three maps: german autobahn, tokyo shuto at night and dallas. there's traffic, near miss combos, police chases, three cameras, a working dash and a phone with a map.

## engine sound

at first you only get a quiet synth engine. for the real one press Tab, hit `load engine clips` and pick the five `h2r_` files in `engine-clips/`. the `s1k_` ones are a second engine, load one set or the other.

## controls

```
W / S          throttle / brake (stopped, hold S to reverse)
A / D          lean
Shift          tuck
Space          wheelie (hold W too)
X              rear brake
C              clutch
E / Q          gear up / down
M              auto / manual
V              camera
F              flash high beam
P              phone (arrows, Enter, Esc)
B / right click  look back
R              reset
Tab            tuning sliders
H              key list
```

a gamepad works too: RT / LT throttle and brake, left stick to lean, X tuck, A wheelie, B rear brake, RB / LB gears, Y camera, start to reset.

## unreal engine 5

i'm also building it in unreal engine 5 with c++. that code isn't up here yet.

![the unreal engine 5 version, dallas](screenshots/ue5.png)

## building it

you need node.js.

```
npm install
npm run build
npm test
```

the code is in `src/`. my notes and tuning tips are in [docs/NOTES.md](docs/NOTES.md).

## credits

the models aren't mine. what i changed on them is in [CREDITS.md](CREDITS.md).

- "Kawashaki ninja h2" (https://skfb.ly/oFUyy) by Jonrss is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).
- "First Person arms" (https://skfb.ly/6WwNn) by DJMaesen is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).
- "Mobile phone" (https://skfb.ly/ouyRM) by Alain Sorazu is licensed under Creative Commons Attribution-ShareAlike (http://creativecommons.org/licenses/by-sa/4.0/).
- "Generic passenger car pack" (https://skfb.ly/6sUFy) by Comrade1280 is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).
- "Pine trees pack (lowpoly, game ready, LODs)" (https://skfb.ly/pxNLU) by LOLIPOP is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).

road, concrete and ground textures are from [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com) (CC0). the dallas lane and guardrail layout follows a [highway model by 99.Miles](https://sketchfab.com/3d-models/fixed-new-york-highway-interstate-95-f668f36f01d44a6cae4b6bfa2f9b3021), none of its meshes or textures are used. [Three.js](https://threejs.org) is MIT.

this is an unofficial hobby project, not affiliated with or endorsed by any bike or gear maker.

the engine clips are my own. i haven't picked a license yet, so my code and those clips are all rights reserved for now. the other assets keep their own licenses.
