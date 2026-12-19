"""CPU worker encoder matching the menu backfill (Pillow and KTX 4.4.2)."""
import io
import json
from pathlib import Path, PurePosixPath
import subprocess
import sys
import zipfile

from PIL import Image, ImageCms, ImageOps


def artwork(archive):
    with zipfile.ZipFile(archive) as z:
        names = {n.lower(): n for n in z.namelist()}
        # Autosaves may precede the actual map metadata in archive order.
        info = min((n for n in names if PurePosixPath(n).name == 'info.dat'), key=lambda n: n.count('/'))
        if z.getinfo(names[info]).file_size > 2_000_000:
            raise ValueError('Oversized map metadata')
        meta = json.loads(z.read(names[info]).decode('utf-8-sig'))
        image = meta.get('_coverImageFilename') or meta['coverImageFilename']
        name = names[str(PurePosixPath(info).parent / image).lower()]
        if z.getinfo(name).file_size > 50_000_000:
            raise ValueError('Oversized cover')
        with Image.open(io.BytesIO(z.read(name))) as src:
            rgb = ImageOps.exif_transpose(src).convert('RGB')
            profile = rgb.info.get('icc_profile')
            if profile:
                try:
                    rgb = ImageCms.profileToProfile(rgb, io.BytesIO(profile), ImageCms.createProfile('sRGB'))
                except ImageCms.PyCMSError:
                    pass  # Keep decoded RGB for incompatible embedded profiles.
            rgb.info.clear()
            return rgb


def bake(archive, out):
    source = artwork(archive)
    for size in (128, 256, 512):
        png = out / f'{size}.png'
        target = png.with_suffix('.ktx2')
        ImageOps.fit(source, (size, size), Image.Resampling.LANCZOS).save(png)
        codec = ['basis-lz', '--qlevel', '200'] if size <= 256 else ['uastc', '--uastc-quality', '2', '--zstd', '9']
        subprocess.run(['ktx', 'create', '--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb', '--generate-mipmap',
                        '--threads', '1', '--encode', *codec, str(png), str(target)], check=True)
        subprocess.run(['ktx', 'validate', str(target)], check=True)


if __name__ == '__main__':
    bake(sys.argv[1], Path(sys.argv[2]))
