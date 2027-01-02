# Mkenya Damu film
52 seconds, in three shapes: 1920 × 1080 at 60 fps, 1080 × 1920 at 30 fps for Instagram, and 1080 × 1350 at 30 fps for LinkedIn. The shot list is in [SCRIPT.md](SCRIPT.md). `logo.svg` is the KBBF logo redrawn as clean shapes from the 245 × 206 PNG.

Everyone and every drive in `screens/` is invented. The figures (5,300+ donors, 45+ drives, 15+ locations) are the ones published on iamkenyanbyblood.org in December 2026.

## Make it again
Run `npm run build` at the top of the repository first. Then, here:
```bash
npm install && npm run assets && npm run build
```
```bash
npm run serve
```
In a second terminal, with Playwright, Python (numpy) and ffmpeg installed:
```bash
node render.cjs 0 52 60 && python3 audio.py
```
```bash
ffmpeg -framerate 60 -i fr/%05d.jpg -i score.wav -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p -c:a aac -b:a 256k -movflags +faststart mkenya-damu.mp4
```
### Instagram and LinkedIn
The same timeline and score, laid out again for tall screens. `src/stage.js` reads the shape from the address; `pick(wide, tall, feed)` holds a value for each.
```bash
OUT=fr916 W=1080 H=1920 node render.cjs 0 52 30 && OUT=fr45 W=1080 H=1350 node render.cjs 0 52 30
```
```bash
ffmpeg -framerate 30 -pattern_type glob -i 'fr916/*.jpg' -i score.wav -c:v libx264 -crf 17 -preset slow -pix_fmt yuv420p -c:a aac -b:a 256k -shortest -movflags +faststart mkenya-damu-instagram.mp4
```
For LinkedIn, use `fr45` and `mkenya-damu-linkedin.mp4`. In the 9:16 film, keep words out of the top 250 and bottom 340 pixels, where Instagram puts its own buttons.

`W=1080 H=1920 node still.cjs out.png 5.3 20 40` makes a sheet of single moments. `src/main.js` holds the timeline, `src/scenes.js` the sets and cameras, `src/models.js` the city and studio objects.

## Mkenya
The star is KBBF's own character, loaded from `../mkenya/web/`. `src/mkenya.js` poses her skeleton (walking, reaching, gripping, sitting, faces), `src/cast.js` is what she and the others do in each scene, `src/journey.js` is the blood's trip from the drive to the ward, and `src/props.js` holds the things people touch: blood bag, kiondo, cool box, donor chair, drip stand.
The staff, the queue and the patient are the light version of the same model in other clothes.
