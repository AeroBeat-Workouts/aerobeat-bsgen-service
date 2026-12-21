import io
import json
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from PIL import Image, ImageDraw, ImageOps


bake = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'src/pipeline/bake-cover.py'))['bake']


def fixture(path, size, mode='RGBA'):
    image = Image.new(mode, size, (100, 120, 140, 128) if mode == 'RGBA' else 'gray')
    w, h = size
    draw = ImageDraw.Draw(image)
    for box, color in [((0, 0, w-1, 15), 'red'), ((0, h-16, w-1, h-1), 'blue'),
                       ((0, 0, 15, h-1), 'green'), ((w-16, 0, w-1, h-1), 'yellow')]:
        draw.rectangle(box, fill=color)
    buf = io.BytesIO()
    image.save(buf, 'PNG')
    with zipfile.ZipFile(path, 'w') as archive:
        archive.writestr('Info.dat', '{"_coverImageFilename":"cover.png"}')
        archive.writestr('cover.png', buf.getvalue())
    return image


class CoverTest(unittest.TestCase):
    def check_cover(self, size, mode, expected):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            archive = out / 'map.zip'
            original = fixture(archive, size, mode)
            sidecar = out / '512.content.json'
            if not expected:
                sidecar.write_text('stale')
            # The JS integration test exercises the real encoder and validation.
            with patch('subprocess.run') as run, patch.dict(bake.__globals__, validate_texture=lambda *_: None):
                bake(archive, out)
            for i, edge in enumerate((128, 256, 512)):
                cmd = run.call_args_list[i].args[0]
                padded = edge == 512 and expected is not None
                self.assertEqual(cmd[cmd.index('--format')+1], 'R8G8B8A8_SRGB' if padded else 'R8G8B8_SRGB')
                self.assertEqual(cmd[cmd.index('--encode')+1], 'uastc' if edge == 512 else 'basis-lz')
                with Image.open(out / f'{edge}.png') as png:
                    self.assertEqual(png.size, (edge, edge))
                    if not padded:
                        self.assertEqual(png.mode, 'RGB')
                        old = ImageOps.fit(original.convert('RGB'), png.size, Image.Resampling.LANCZOS)
                        self.assertEqual(png.tobytes(), old.tobytes())
                        self.assertFalse((out / f'{edge}.content.json').exists())
                        continue
                    rect = json.loads(sidecar.read_text())
                    self.assertEqual(rect, expected)
                    self.assertTrue(all(type(v) is int for v in rect.values()))
                    x, y, w, h = (rect[k] for k in ('x', 'y', 'width', 'height'))
                    self.assertEqual(png.getchannel('A').getbbox(), (x, y, x+w, y+h))
                    self.assertEqual(png.getpixel((256, 256))[3], 128 if mode == 'RGBA' else 255)
                    for pos, color in [((256, y), 'red'), ((256, y+h-1), 'blue'),
                                       ((x, 256), 'green'), ((x+w-1, 256), 'yellow')]:
                        self.assertEqual(png.getpixel(pos), Image.new('RGBA', (1, 1), color).getpixel((0, 0)))

    def test_portrait(self):
        self.check_cover((514, 1024), 'RGBA', dict(x=127, y=0, width=257, height=512))

    def test_landscape(self):
        self.check_cover((320, 180), 'RGB', dict(x=0, y=112, width=512, height=288))

    def test_square(self):
        self.check_cover((320, 320), 'RGBA', None)
