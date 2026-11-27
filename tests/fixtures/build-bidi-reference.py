"""Build the visual oracle with Pillow's RAQM (FriBidi/HarfBuzz) renderer."""

from gzip import compress
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

fixtures = Path(__file__).resolve().parent
font_path = fixtures.parents[1] / 'node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf'
font = ImageFont.truetype(font_path, 56, layout_engine=ImageFont.Layout.RAQM)

rows = [
    ('A שָׁלוֹם 123', 'ltr', 20, 'ls'),
    ('אב(((גד))) 42 A', 'rtl', 20, 'ls'),
    ('A אב سلام 42 B', 'ltr', 20, 'ls'),
    ('A \u2067שלום 42\u2069 B', 'ltr', 20, 'ls'),
    ('A (OK) \u202eXYZ\u202c B', 'ltr', 20, 'ls'),
    ('ABCDEFGH', 'ltr', 112, 'ls'),
    ('שָׁלוֹם 123 X', 'ltr', 112, 'ls'),
    ('plain', 'ltr', 112, 'ls'),
    ('A שָׁלוֹם 123', 'ltr', 100, 'ms'),
]
image = Image.new('L', (800, 96 * len(rows)), 255)
draw = ImageDraw.Draw(image)
for index, (text, direction, x, anchor) in enumerate(rows):
    draw.text((x * 4, 96 * index + 72), text, 0, font=font, direction=direction, anchor=anchor)

buffer = BytesIO()
image.save(buffer, format='PPM')
(fixtures / 'bidi-reference.pgm.gz').write_bytes(compress(buffer.getvalue(), mtime=0))
