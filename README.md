# LangCat

A cozy 3D web game for phones: you are a cat in a small Japanese town, and you
learn Japanese by listening to the people around you: a café owner taking
orders, someone asking for directions, a shopkeeper naming the things you knock
off the counter.

Players design their own cat in the **Cat Studio**, pick it on the
"choose your cat" screen, and spawn in **ひだまり ちょう (Hidamari Town)**: a
café, a convenience store and a park full of people speaking beginner Japanese.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173 (also on your LAN for phone testing)
npm run build        # production build in dist/
npm run build:single # one self-contained dist-single/index.html (used for the hosted demo)
```

`preview.html` is a bare render harness used for checking the model from fixed
camera angles (`/preview.html?cat=tora&view=face&pose=sit`).

## What the studio does

| Tab | What you can do |
| --- | --- |
| **Shape** | Drag body parts directly on the cat: pull the belly down to make it chubbier, stretch the legs, the tail, the ears, the neck, puff the cheeks. Or rub with Inflate / Deflate / Smooth sculpt brushes. Every part also has a slider. |
| **Paint** | Brush, airbrush, blend and fill straight onto the fur, with left/right mirroring. Eight real coat patterns (tuxedo, bicolour, calico, tortie, colourpoint…), tabby stripes you can paint on or off, four tabby styles. |
| **Fur** | Fluff, trim and comb brushes plus global length, density, softness, clumping, frosted tips, droop and ink outline. |
| **Eyes** | Iris colour per eye (odd eyes work), size, spacing, shape, openness, pupil shape and size, sparkle, and quick looks. |
| **Face** | Nose colour and size, inner ears, toe beans, whisker count, length, curve and colour. |
| **Pose** | Stand, walk, sit, loaf (香箱座り), stretch, happy; meow, purr and shake; personality sliders (energy, tail mood, curiosity, blinking). Tap the cat to pet it. |

Designs are saved with a Japanese name (the name list doubles as vocabulary)
and can be marked **In game** so they show up on the player's "choose your cat"
screen (menu → Player preview).

## The town

| Place | What happens there |
| --- | --- |
| **カフェ ひだまり** (café) | Customers order coffee or tea and cake at the counter, the owner makes it and serves it, they sit down, then say ごちそうさま でした on the way out. The cat can jump on the counter (and gets told off), sit in the window, and swat cups off. |
| **まねきマート** (konbini) | The door chimes and the clerk calls いらっしゃいませー. Customers buy onigiri and bento (「あたためますか？」). Shelves, a cooler and a magazine rack to climb and knock things off. |
| **ひだまり こうえん** (park) | A traveller asks grandpa on the bench for directions (えき は どこ です か？), a kid plays with a ball, pigeons scatter when you run at them. |

- **Controls (phone):** drag on the left half to walk (a gentle stick: small pushes are a slow stroll), drag on the right half to look around, pinch to zoom. はしる toggles running. ジャンプ leaps to the paw mark shown on the surface ahead (counters, benches, crates, shelves) or hops if there is none. パンチ swats whatever the small arrow points at, away from the cat. ポーズ: sit, loaf (香箱座り), lie down, stretch, roll; the cat holds the pose until you move. Tap anything (objects, furniture, signs, people, the cat, the sky) to hear its name.
- **Controls (keyboard):** WASD / arrows, hold Shift to run, Space jump, F swat, M meow, 1–5 poses, click to name things, mouse drag to look, wheel to zoom.
- **Camera:** calm follow with low sensitivity; it never spins on its own except to swing away from walls, to look into a shop as you enter, and to turn toward people talking nearby.
- **Time of day:** the sun button (or the menu) switches between day, evening and night: low warm sun, then street lamps, lit windows, a glowing café and konbini, stars and the moon. Greetings follow the time (こんにちは / こんばんは).
- **Calm dialogue:** one speech bubble at a time; conversations wait their turn, passing remarks are rate-limited, and notifications queue one by one.
- **People:** sculpted, skinned high-poly characters (`human.ts`) built like the cat: blended soft shapes meshed once, outfits painted per vertex, plus high-poly hair, faces, skirts, glasses and backpacks.
- **Learning:** every line appears in a bubble with kana, romaji and English (romaji and English can be turned off in the menu) and is spoken aloud in Japanese where the browser has a Japanese voice. Words you hear, signs you walk past and objects you touch or knock over go into the **ことばノート** word book. **やること** lists beginner goals.
- People react to the cat: they notice it, answer its meows, pet it if it sits still next to them, and name whatever it knocks over (あっ、コップ！).
- **Physics:** Rapier (WebAssembly). If WebAssembly is unavailable the town falls back to a small built-in JavaScript physics engine (force it with `?lite`).
- **More towns later:** everything the town says lives in a language pack (`src/lang/ja.ts`, typed by `src/lang/types.ts`), so another town or language is another pack.

Town code lives in `src/town/`: `layout.ts` (the map, colliders, props, tappable names, night lights), `npcs.ts` (routines and reactions), `human.ts` + `npcModel.ts` (the people), `town.ts` (cat controller, jump/swat assist, camera, tap-to-name, world events), `timeOfDay.ts`, `speech.ts`, `wordbook.ts`, `townUI.ts`, `input.ts`, `physics.ts` / `physicsLite.ts`.

## How the cat is built

There are no model files. The cat is generated in the browser:

1. **Anatomy** (`src/cat/anatomy.ts`): a 28-bone skeleton and ~60 soft
   primitives (ellipsoids, tapered capsules, cupped ears, toe beans, eye
   sockets) blended with smooth signed-distance unions.
2. **Mesher** (`src/cat/mesher.ts`): surface nets over the distance field,
   then relaxation and projection back onto the surface. About 33k vertices /
   67k triangles. Only IEEE-exact arithmetic is used, so the mesh is
   bit-identical on every device and per-vertex paint saved on a phone loads on
   a laptop. The result is cached in IndexedDB.
3. **Rig** (`src/cat/catRig.ts`): skin weights and body-part regions come from
   the same primitives. Proportions are bone transforms (leg length, head size,
   ear shape…) plus procedural morphs (belly, cheeks, chest, eye sockets…),
   baked into the bind pose on the CPU so animation stays on the GPU.
4. **Layers**: colour, tabby mask, fur length, comb direction and sculpt
   offset are stored per vertex; they are what the brushes edit and what a save
   file contains (9 bytes per vertex, delta-coded and deflated).
5. **Look** (`src/cat/materials.ts`): soft two-tone toon shading with rim
   light, an ink outline, 6–20 shell layers of fur, procedural tabby stripes,
   and a single-shader eye with slit pupils, glints and eyelids.
6. **Motion** (`src/cat/animator.ts`): procedural poses and life layers
   (breathing, blinking, ear twitches, tail sway, head tracking).

## Saving

`src/app/storage.ts` picks a backend at start-up:

- **Hosted as a claude.ai artifact**: designs go to the artifact's database
  (collections `cats` and `catLayers`), so they are the same on every device
  and can be read back to bake the chosen cats into the game as starter cats.
- **Anywhere else**: `localStorage` in that browser.

## Milestones

1. ~~Cat studio~~
2. ~~Town: café, konbini, park~~
3. ~~People and dialogue in beginner Japanese~~
4. ~~Interactive objects that teach their names~~
5. Next: more places and lessons, choosing between towns and languages
