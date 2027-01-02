"""Packs the pictures from render.mjs into apps/web/public/mkenya: one moving and one still picture for each pose. Run: python pack.py <folder from render.mjs> <out folder>"""
import sys, glob, os
from PIL import Image
src, out = sys.argv[1:3]
# how hard to press, and which picture is the clearest to hold still (as a share of the clip)
for name, hold in (('wave', .45), ('talk', .3), ('point', .5), ('cheer', .45), ('face', 0)):
    f = [Image.open(p).convert('RGBA') for p in sorted(glob.glob(f'{src}/{name}/*.png'))]
    f[int(len(f) * hold)].save(f'{out}/{name}-still.webp', quality=80, method=6)
    if name != 'face': f[0].save(f'{out}/{name}.webp', save_all=True, append_images=f[1:], duration=1000 // 12, loop=0, quality=52, alpha_quality=60, method=4)
    print(name, len(f), *(os.path.getsize(p) // 1024 for p in glob.glob(f'{out}/{name}*.webp')))
