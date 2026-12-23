"""Reproduce the one historical 262f object offline. Never modify the family."""
import hashlib
import io
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageOps

KEY = 'playlist-covers/262f-7a64bfaf71060de2dbbaa3770a0ede4871f32917.128.ktx2'
PNG = '41fdcac712399aa7f04782ce1e693a7d7cc15463185f41b477d57a91d89cd4b9'
HISTORICAL = '299d86ae6acd35e4c5d3a5544b0f41bdd67eddec445dc752037f9fddf0362c6d'


def bake(key, source):
    if key != KEY or hashlib.sha256(source).hexdigest() != PNG:
        raise ValueError('Unexpected cover key or PNG')
    with tempfile.TemporaryDirectory(prefix='xki2r-') as tmp:
        png = Path(tmp) / '128.png'
        texture = png.with_suffix('.ktx2')
        with Image.open(io.BytesIO(source)) as image:
            ImageOps.fit(image.convert('RGB'), (128, 128), Image.Resampling.LANCZOS).save(png)
        subprocess.run(['ktx', 'create', '--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb',
                        '--generate-mipmap', '--threads', '1', '--encode', 'basis-lz',
                        '--qlevel', '200', png, texture], check=True)
        subprocess.run(['ktx', 'validate', texture], check=True)
        data = texture.read_bytes()
        if len(data) != 5978 or hashlib.sha256(data).hexdigest() != HISTORICAL:
            raise ValueError('Historical 128 cover was not reproduced')
        return data


if __name__ == '__main__':
    result = bake(sys.argv[1], Path(sys.argv[2]).read_bytes())
    print(len(result), hashlib.sha256(result).hexdigest())
