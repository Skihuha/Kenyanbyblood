"""Makes the small repeating surface textures, the eye, and the jacket patch. The logo is the foundation's own artwork, enlarged and never redrawn."""
import os, numpy as np
from PIL import Image, ImageDraw, ImageFilter
T = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures'); rng = np.random.default_rng(3)
def normal(h, k, name): dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; n = np.stack([-dx, dy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1)[..., None]; Image.fromarray(((n * .5 + .5) * 255).round().astype('uint8')).save(f'{T}/{name}.png')
def blur(a, s): f = np.fft.fft2(a); y, x = np.meshgrid(np.fft.fftfreq(a.shape[0]), np.fft.fftfreq(a.shape[1]), indexing='ij'); return np.real(np.fft.ifft2(f * np.exp(-2 * (np.pi * s) ** 2 * (x * x + y * y))))
n = 256; y, x = np.mgrid[0:n, 0:n] / n * 2 * np.pi; grain = lambda s: (lambda b: b / b.std())(blur(rng.normal(size=(n, n)), s))
normal(.5 * np.sin(x * 32) * np.sin(y * 32) + .35 * grain(1.2) + .6 * grain(9), .55, 'jacket-normal')
normal(np.sin((x + y) * 24) * .8 + .3 * grain(1), .55, 'trousers-normal')
normal(.6 * grain(1.6) + .7 * grain(4), .16, 'skin-normal'); normal(np.sign(np.sin(x * 20) * np.sin(y * 20)) * np.abs(np.sin(x * 20)) ** .5 * .7 + .25 * grain(1), .45, 'canvas-normal'); normal(.8 * grain(1.4) + .5 * grain(5), .20, 'paper-normal')
c = np.zeros((n, n)); 
for _ in range(620):
    cx, cy, r, ph = rng.uniform(0, n), rng.uniform(0, n), rng.uniform(5, 11), rng.uniform(0, 6.28); X = (np.arange(n) - cx + n / 2) % n - n / 2; Y = (np.arange(n) - cy + n / 2) % n - n / 2; xx, yy = np.meshgrid(X, Y); d = np.hypot(xx, yy); a = np.arctan2(yy, xx); c = np.maximum(c, np.where(d < r, .55 + .45 * np.cos(d / r * 9.4 + a + ph), 0) * (1 - (d / r) ** 4))
normal(blur(c, .8), 1.9, 'hair-normal')
s = 1024; g = np.linspace(-1, 1, s); X, Y = np.meshgrid(g, g); r = np.hypot(X, Y); a = np.arctan2(Y, X); fib = np.interp((a + np.pi) / (2 * np.pi) * 180, np.arange(181), np.r_[(q := rng.uniform(0, 1, 180)), q[:1]])
IR = .52; white = np.array([236, 229, 224.]) * (1 - .20 * np.clip((-Y - .05) / .5, 0, 1))[..., None] - np.clip((r - .72) / .28, 0, 1)[..., None] * [18, 40, 44]; t = np.clip(r / IR, 0, 1); iris = np.array([38, 16, 8.]) + (np.sin(np.clip((t - .35) / .6, 0, 1) * np.pi) ** 1.3)[..., None] * np.array([84, 38, 15.]) * (.55 + .45 * fib[..., None]) * (1 + .55 * np.clip(Y, -.6, .6) / .6)[..., None]; ring = np.clip((t - .84) / .13, 0, 1)[..., None]; iris = iris * (1 - .82 * ring); pup = np.clip((.46 - t) / .04, 0, 1)[..., None]; iris = iris * (1 - pup) + np.array([6, 4, 4]) * pup; m = np.clip((IR - r) / .025, 0, 1)[..., None]; e = white * (1 - m) + iris * m
for cx, cy, rr, k in ((.13, -.18, .078, 1), (-.13, .17, .040, .35)): h = np.clip((rr - np.hypot(X - cx, Y - cy)) / .02, 0, 1)[..., None] * k; e = e * (1 - h) + 255 * h
Image.fromarray(np.clip(e, 0, 255).astype('uint8')).save(f'{T}/eye.png')
logo = Image.open(f'{T}/kbbf-logo-original.png').convert('RGBA'); bg = Image.new('RGBA', logo.size, 'white'); bg.alpha_composite(logo); L = bg.convert('RGB'); ar = np.asarray(L).astype(int); ys, xs = np.where((255 - ar).sum(-1) > 60); L = L.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)); print('logo artwork', L.size)
W, Hh, pad = 2048, 1792, 68; k = min((W - 2 * pad - 16) / L.width, (Hh - 2 * pad - 16) / L.height); art = L.resize((int(L.width * k), int(L.height * k)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(10, 110, 2)); p = Image.new('RGB', (W, Hh), 'white'); p.paste(art, ((W - art.width) // 2, (Hh - art.height) // 2))
from scipy import ndimage as nd                      # an embroidered patch: white cloth cut to follow the artwork
ink = (255 - np.asarray(p).astype(int)).sum(-1) > 90; far = nd.distance_transform_edt(~ink); solid = nd.binary_fill_holes(nd.binary_closing(np.pad(far < pad - 12, 120), iterations=80))[120:-120, 120:-120]; edge = nd.gaussian_filter(solid.astype(float), 10); p.putalpha(Image.fromarray((np.clip((edge - .4) / .2, 0, 1) * 255).astype('uint8'))); p.save(f'{T}/jacket-logo.png'); z = np.full((64, 64, 3), 22, 'uint8'); z[4:28, 16:36] = 150; z[36:60, 28:48] = 150; z[8:12, 16:36] = 205; z[40:44, 28:48] = 205; Image.fromarray(z).save(f'{T}/zip.png')
