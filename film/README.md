# Mkenya Damu film
48 seconds, 1920 × 1080, 60 fps. The shot list is in [SCRIPT.md](SCRIPT.md). `logo.svg` is the KBBF logo redrawn as clean shapes from the 245 × 206 PNG.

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
node render.cjs 0 48 60 && python3 audio.py
```
```bash
ffmpeg -framerate 60 -i fr/%05d.jpg -i score.wav -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p -c:a aac -b:a 256k -movflags +faststart mkenya-damu.mp4
```
`node still.cjs out.png 5.3 20 40` makes a sheet of single moments. `src/main.js` holds the timeline, `src/scenes.js` the sets and cameras, `src/models.js` the objects.
