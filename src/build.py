"""Builds public/index.html from src/page.html, inlining the font and pixel pets.
Run from the repo root:  python3 src/build.py"""
import base64, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
assets = root / 'src' / 'assets'
s = (root / 'src' / 'page.html').read_text()
for k, f in {'NUNITO': 'nunito-latin-wght-normal.woff2', 'FOX': 'fox-1.png', 'FOXHAPPY': 'fox-1-happy.png', 'CAT': 'cat.png',
             'CAPYBARA': 'capybara.png', 'PANDA': 'panda.png', 'AXOLOTL': 'axolotl.png', 'DRAGON': 'dragon.png', 'GROUND': 'ground.png'}.items():
    s = s.replace('%%' + k + '%%', base64.b64encode((assets / f).read_bytes()).decode())
assert '%%' not in s, 'unfilled placeholder'
(root / 'public' / 'index.html').write_text(s)
print('built public/index.html', len(s), 'bytes')
