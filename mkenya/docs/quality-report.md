# Quality report: Mkenya, 1 January 2027

How each stage of the brief was checked, what was found, and what is still not perfect. The numbers come from `tools/check.py` and from laying her outline over KBBF's picture.

## The nine stages

| Stage | How it was checked | Result |
|---|---|---|
| 1. Silhouette | Widths at six heights, front view (below) | Pass. The elbow is wider on purpose |
| 2. Face | Side by side with the picture at the same size, several rounds of corrections, the last at three times normal size | Pass |
| 3. Hair | Same | Pass. Separate coils, in round puffs |
| 4. Clothing | Close-up picture | Pass |
| 5. Branding | Close-up picture | Pass, limited by the small logo supplied |
| 6. Hand and card | Every point of the hand, and every triangle of the jacket, tested against the card | Pass. Nothing goes through it. Palm, thumb and fingers rest against it |
| 7. Full character | Six fixed cameras | Pass |
| 8. Movement | 13 face shapes and 7 clips drawn and looked at. Handles moved 6 cm: the limb follows with 0.0 mm of error | Pass |
| 9. Website version | Checked against the glTF standard (no errors), then opened with Three.js in a real browser at 320, 390 and 1440 wide. On a computer with no graphics card the full version was too slow, so slow computers now change to the light one by themselves | Pass after that fix |

## Proportions, as a share of her height

| Where | Picture | Model | Difference |
|---|---|---|---|
| Hair | .181 | .185 | +.004 |
| Shoulders | .217 | .222 | +.005 |
| Elbows | .290 | .316 | +.026 |
| Hips | .269 | .253 | -.016 |
| Knees | .216 | .222 | +.006 |
| Ankles | .256 | .248 | -.008 |

**Why the elbow is wider.** With the elbow as close as in the flat picture, her forearm passes through the card. A drawing can hide that; a model that turns cannot. Her elbow was moved out about 5 cm. From the three-quarter view this makes that side clearly wider than in the picture (.282 against .195).

## Colour (light, red, yellow)

| Patch | Picture | Model |
|---|---|---|
| Back of the hand | 51, 35, 40 | 48, 34, 39 |
| Chin | 47, 36, 40 | 52, 39, 42 |
| Cheek | 55, 46, 45 | 49, 40, 40 |

Measured while choosing the colours, just before the last small change.

## Where she follows the picture instead of the written ratios
- **Logo** is about 10 cm wide, as in the picture. The brief's ratio would make it 16 to 21 cm.
- **Card** keeps the height it has in the picture.
- **Logo backing.** The brief asks for no white rectangle unless the artwork needs one. It does need something: its red fingers vanish on a red jacket and the brown words cannot be read. She has a white patch cut closely to the logo's own outline, like an embroidered badge.

## What is not perfect
1. **The files in `/mnt/data` could not be opened**, because that folder is not on the machine she was built on. The smaller copies sent earlier were used. The second WhatsApp picture was never seen.
2. **The logo supplied is only 245 by 206 dots.** It was enlarged, never redrawn. It is clean at normal size; a large original would be sharper up close.
3. **White, iris and pupil are one textured material** (`MK_Eye_Iris_Sclera`), with a separate clear layer on top, not three materials. It looks the same and keeps the website file smaller.
4. **The waistband** is under the jacket and is not modelled. Opening or lifting the jacket would show nothing finished underneath.
5. **The website version is simpler.** Computers get fewer, thicker coils. Phones get the round puffs without separate coils, and seams without stitches. The full hair would be far too heavy to send.
6. **In big arm movements** the cuff and card were checked by eye only. The measured check is for her standing pose.
7. **The trouser hem on her right foot** ends in a small square step where the shoe comes through it. It shows in the shoe close-up only. The side seam of the trousers is also slightly wavy.
