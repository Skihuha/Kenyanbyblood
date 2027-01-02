# Mkenya, the 3D character

Mkenya is the face of Mkenya Diary: a young Kenyan woman in a red KBBF jacket, made from the reference picture KBBF supplied. She is modelled in code with Blender, so every shape, colour and movement can be changed and rebuilt.

## What is here

| File | What it is |
|---|---|
| `blender/mkenya.blend` | The Blender source, textures packed inside. about 277,000 triangles before the hair, and thousands of real coiled curls on top. Sorted into `MK_CHARACTER_...` collections, with a full skeleton, handles for hands and feet, 13 face shapes, 7 clips (as NLA tracks), the studio lights and six fixed cameras. Open it in Blender 5.2 or later |
| `web/mkenya.glb` | The finished model, about 172,000 triangles. Opens in any glTF 2.0 viewer |
| `web/mkenya-lite.glb` | The lighter one for phones, about 65,000 triangles |
| `textures/` | Every surface picture. `kbbf-logo-original.png` is the official logo as supplied; `jacket-logo.png` is that same artwork enlarged on a white patch, never redrawn |
| `blender/*.py` | How she is made: `body`, `head`, `hair`, `shoes`, `garment` and `sewing` (shapes, zip, stitches), `textures`, `rig` (bones, poses, grip), `controls` (animator's handles, collections), `assemble` (parts, materials, face shapes), `clips` (movement), `studio` (lights, cameras, pictures), `export`, `poster` |
| `renders/` | The six finished pictures, from the six cameras, as WebP. `studio.py` makes them again as 16-bit PNG |
| `docs/difference-report.md`, `docs/quality-report.md` | What was wrong before, and how the finished doll was checked |
| `tools/check.py` | Tests the grip, feet, handles and face shapes, and draws sheets of every expression and clip |
| `tools/optimise.mjs` | Makes the web files small |
| `../apps/web/src/mkenya/` | The website component (`index.tsx`), the 3D scene (`scene.tsx`) and the loader (`load.ts`) |
| `../apps/web/public/mkenya/` | What the website sends: `mkenya.bin`, `mkenya-lite.bin` (gzipped GLBs) and `poster.webp` |

See her at `/mkenya` in the Blood Management System.

## Use her on a page

```tsx
import { Mkenya } from './mkenya';

<Mkenya base="/mkenya" label="Mkenya waving hello" animation="Wave" loop={false} onEnd={() => setClip('Idle')} view="half" className="h-96 w-full" />
```

The box needs a height. Only `base` and `label` must be given.

| Setting | Choices | If left out |
|---|---|---|
| `animation` | `Idle` `Wave` `Talking` `Pointing` `Celebrating` `Thinking` `Blinking`. Changing it blends from one to the next | `Idle` |
| `loop`, `onEnd` | `loop={false}` plays once, then calls `onEnd` | loops |
| `face` | Adds an expression on top, 0 to 1: `{{ Surprised: 1 }}`. `Smile` `Neutral` `Happy` `Surprised` `Thinking` `BrowsUp` `MouthOpen` `Blink_L` `Blink_R` | none |
| `view` | `full`, `half`, `face`, or your own `{ position, target, fov }` in metres | `full` |
| `scale`, `position`, `rotation` | Size, place `[x, y, z]`, and turn in radians. She stands a little to one side, as in her picture, and her eyes follow the camera | 1, centre, -0.26 |
| `lights` | `{ ambient, key, fill, rim, colour }` | soft daylight |
| `background` | Any CSS colour or gradient | see-through |
| `shadow` | The soft shadow under her feet | on |
| `quality` | `auto`, `full`, `lite` | `auto`: lite on phones, for data savers, and when a computer is too slow for the full one |
| `note` | Words shown over her picture when 3D cannot run | none |

She faces the viewer. "Pointing" points to the viewer's right, so put what she points at on that side.

### On the Next.js website
1. `npm i three @react-three/fiber` and `npm i -D @types/three` (it already has React 19).
2. Copy `apps/web/src/mkenya` into `components/mkenya` and `apps/web/public/mkenya` into `public/mkenya`.
3. Put `'use client'` as the first line of `index.tsx`.

This has not been done yet: nothing on the foundation's website changes until KBBF says where Mkenya Diary will live. `load.ts` recognises both plain and gzipped files, so `.glb` works too.

## Kept light
- Nothing 3D is downloaded until she is about to come into view: about 0.26 MB of code, then 2.65 MB (full, on computers) or 1.22 MB (lite, on phones).
- She stops drawing when out of view or in a hidden tab. For anyone who asks for less motion she holds one pose.
- Without WebGL, or if the download fails, her picture is shown and nothing heavy is fetched.
- Draco was measured on the first version: 6% smaller, but it needs a decoder download of its own and a looser security policy. Plain gzip, unpacked by the browser, won. `npx @gltf-transform/cli draco web/mkenya.glb out.glb` makes a Draco copy if another tool wants one.

## Change her and rebuild
```bash
pip install bpy==5.2.* numpy scipy scikit-image pillow
```
```bash
cd mkenya/blender && mkdir -p /tmp/mk && python textures.py && MK_MASTER=1 python export.py /tmp/mk && python export.py /tmp/mk && MK_LITE=1 python export.py /tmp/mk && python poster.py
```
```bash
cd mkenya/tools && npm i && node optimise.mjs /tmp/mk
```
The first export writes `mkenya.blend`, the detailed one; the other two make the website files. Then test her and take the pictures:
```bash
python ../tools/check.py /tmp/mk faces && python ../tools/check.py /tmp/mk moves
```
```bash
python studio.py ../renders
```
Add `small` for quick previews, or camera numbers such as `04 05` for only those.

- **Colours:** `SKIN`, `LIP` and the jacket red near the top of `assemble.py` and in `character()`.
- **Face:** `EXPRESSIONS` in `assemble.py`; eye size and place are `EC, ER` in `head.py`.
- **Movement:** `CLIPS` in `clips.py`. A clip is a list of (second, pose). Start and end with `{}`, her standing pose, so it loops and blends.
- **Logo:** replace `kbbf-logo-original.png`, then run `textures.py`. The copy supplied is 245 by 206 dots. A larger original would look sharper up close.
- Editing by hand in Blender works too: export as GLB with "NLA Tracks", then run `optimise.mjs`. Running `export.py` afterwards would replace hand edits.

## Bones and shapes
Root, Hips, Spine, Chest, Neck, Head, Eye, Shoulder, UpperArm, LowerArm, Hand, five fingers of three bones each, UpperLeg, LowerLeg, Foot, Toe (`_L` and `_R` are her own left and right), and `Prop_R`, which holds the card. Attach anything she should hold to `Prop_R`.

Face shapes: Smile, Neutral, Happy (the wide smile), Surprised, Blink (both eyes), Blink_L, Blink_R, MouthOpen, Talk_A, Talk_E, Talk_O, BrowsUp, Thinking.

**To pose her by hand or foot in Blender:** select `Mkenya`, and in its custom properties set `IK_Hand_L` (or `_R`, `IK_Foot_L`, `IK_Foot_R`) to 1. The limb now follows `CTRL_Hand_L`, and `CTRL_Elbow_L` or `CTRL_Knee_L` aims the joint. At 0 you turn each bone yourself, which is what the clips use.

## How she was measured
Her face is not modelled by eye. `measure.py` holds about 20 points read off KBBF's picture (corners of the eyes, brows, nose, lips, chin, ear) in both views, and finds the two camera angles and the one symmetrical face that explains them, to within about 3 pixels. The outlines of both views then set how wide and deep the face is at every height (`LEVELS` in `head.py`). `paint.py` takes the soft skin and lip colours from the picture through the same two cameras into `textures/face-paint.png`. `polish.py` then keeps the lips and cleans the smudges of a small picture out of the skin. The picture itself is not in this folder; both scripts need it only if the face is measured or painted again:

    python measure.py fit.npz
    python paint.py picture.png fit.npz

## Small moving pictures (`wave`, `talk`, `point`, `cheer`, `face-still`)
The tours and the help panel use these instead of 3D: about 200 KB each, and they move on a computer without a graphics chip. They are filmed from `mkenya.bin`. After changing the model:
`node mkenya/loops/render.mjs <folder>` then `python mkenya/loops/pack.py <folder> apps/web/public/mkenya` (needs Pillow).
