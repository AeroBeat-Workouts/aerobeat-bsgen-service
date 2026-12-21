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
            oriented = ImageOps.exif_transpose(src)
            rgb = oriented.convert('RGB')
            profile = rgb.info.get('icc_profile')
            if profile:
                try:
                    rgb = ImageCms.profileToProfile(rgb, io.BytesIO(profile), ImageCms.createProfile('sRGB'))
                except ImageCms.PyCMSError:
                    pass  # Keep decoded RGB for incompatible embedded profiles.
            rgb.info.clear()
            if rgb.width != rgb.height and ('A' in oriented.getbands() or 'transparency' in oriented.info):
                rgb.putalpha(oriented.convert('RGBA').getchannel('A'))
            return rgb


def bake(archive, out):
    source = artwork(archive)
    rgb = source.convert('RGB') if source.mode == 'RGBA' else source
    sidecar = out / '512.content.json'
    rect = None
    for size in (128, 256, 512):
        png = out / f'{size}.png'
        target = png.with_suffix('.ktx2')
        if size == 512 and source.width != source.height:
            scale = size / max(source.size)
            width, height = (max(1, round(dim * scale)) for dim in source.size)
            x, y = (size - width) // 2, (size - height) // 2
            rect = dict(x=x, y=y, width=width, height=height)
            canvas = Image.new('RGBA', (size, size))
            canvas.paste(source.resize((width, height), Image.Resampling.LANCZOS), (x, y))
            canvas.save(png)
        else:
            ImageOps.fit(rgb, (size, size), Image.Resampling.LANCZOS).save(png)
        pixel_format = 'R8G8B8A8_SRGB' if rect else 'R8G8B8_SRGB'
        codec = ['basis-lz', '--qlevel', '200'] if size <= 256 else ['uastc', '--uastc-quality', '2', '--zstd', '9']
        subprocess.run(['ktx', 'create', '--format', pixel_format, '--assign-tf', 'srgb', '--generate-mipmap',
                        '--threads', '1', '--encode', *codec, str(png), str(target)], check=True)
        subprocess.run(['ktx', 'validate', str(target)], check=True)
    if rect:
        sidecar.write_text(json.dumps(rect), encoding='utf-8')
    else:
        sidecar.unlink(missing_ok=True)


if __name__ == '__main__':
    bake(sys.argv[1], Path(sys.argv[2]))
