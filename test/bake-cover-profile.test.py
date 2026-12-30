"""Run: python3 -B test/bake-cover-profile.test.py (needs Pillow)."""
import io
import json
from pathlib import Path
import runpy
import tempfile
import unittest
import zipfile

from PIL import Image, ImageCms, UnidentifiedImageError

SOURCE = Path(__file__).parents[1] / 'src/pipeline/bake-cover.py'
cover = runpy.run_path(str(SOURCE))
drop, artwork = cover['drop_corrupt_profile'], cover['artwork']
PROFILE = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()


def picture(kind='PNG', mode='RGB', **options):
    image = Image.linear_gradient('L').resize((64, 64)).convert(mode)
    out = io.BytesIO()
    image.save(out, kind, **options)
    return out.getvalue()


def corrupt(data, kind):
    """Flip one bit in the checksum of the first chunk of this kind."""
    at = data.index(kind) - 4
    end = at + 12 + int.from_bytes(data[at:at + 4], 'big')
    return data[:end - 1] + bytes([data[end - 1] ^ 1]) + data[end:]


def read(data, name='cover.png'):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'song.zip'
        with zipfile.ZipFile(path, 'w') as z:
            z.writestr('Info.dat', json.dumps({'_coverImageFilename': name}))
            z.writestr(name, data)
        return artwork(path)


class CorruptProfile(unittest.TestCase):
    def test_bad_profile_is_dropped_and_the_picture_kept(self):
        plain = picture()
        broken = corrupt(picture(icc_profile=PROFILE), b'iCCP')
        with self.assertRaises(UnidentifiedImageError):
            Image.open(io.BytesIO(broken))
        self.assertEqual(drop(broken), plain)
        self.assertEqual(read(broken).tobytes(), read(plain).tobytes())

    def test_every_other_file_is_unchanged_byte_for_byte(self):
        good = picture(icc_profile=PROFILE)
        files = [good, picture(), picture(mode='P'), picture(mode='RGBA'), picture(mode='L'),
                 picture(mode='RGBA', icc_profile=PROFILE), picture('JPEG', icc_profile=PROFILE), picture('WEBP'),
                 corrupt(good, b'IDAT'), corrupt(good, b'IHDR'),
                 b'', b'\x89PNG\r\n\x1a\n', b'not an image iCCP']
        # Cut before the profile ends: its checksum cannot be judged, so the file is left alone.
        files += [good[:n] for n in range(good.index(b'IDAT') - 4)]
        for data in files:
            self.assertEqual(drop(data), data)

    def test_a_damaged_header_still_fails(self):
        with self.assertRaises(UnidentifiedImageError):
            read(corrupt(picture(icc_profile=PROFILE), b'IHDR'))


if __name__ == '__main__':
    unittest.main()
