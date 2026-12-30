"""CPU worker encoder matching the menu backfill (Pillow and KTX 4.4.2)."""
import io
import json
from pathlib import Path, PurePosixPath
import struct
import subprocess
import sys
import zipfile
import zlib

from PIL import Image, ImageCms, ImageOps


def drop_corrupt_profile(data):
    """Remove a PNG colour profile whose checksum is wrong; Pillow refuses the whole file over it."""
    if not data.startswith(b'\x89PNG\r\n\x1a\n'):
        return data
    at = 8
    while at + 12 <= len(data):
        end = at + 12 + int.from_bytes(data[at:at + 4], 'big')
        kind = data[at + 4:at + 8]
        if kind == b'IDAT' or end > len(data):
            break
        if kind == b'iCCP' and zlib.crc32(data[at + 4:end - 4]) != int.from_bytes(data[end - 4:end], 'big'):
            return data[:at] + data[end:]
        at = end
    return data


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
        with Image.open(io.BytesIO(drop_corrupt_profile(z.read(name)))) as src:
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


def validate_texture(path, size):
    with path.open('rb') as stream:
        header = stream.read(80)
    if (len(header) != 80 or header[:12] != b'\xabKTX 20\xbb\r\n\x1a\n'
            or struct.unpack_from('<5I', header, 20) != (size, size, 0, 0, 1)):
        raise ValueError(f'Invalid cover texture or dimensions: {path.name}')
    subprocess.run(['ktx', 'validate', str(path)], check=True)


def bake(archive, out):
    fallback = out / '256.png'
    if fallback.exists():
        with Image.open(fallback) as png:
            if png.format != 'PNG' or png.size != (256, 256):
                raise ValueError('Invalid cover PNG or dimensions')
            png.load()
    missing = []
    for size in (128, 256, 512):
        target = out / f'{size}.ktx2'
        if target.exists():
            validate_texture(target, size)
        else:
            missing.append(size)
    if not missing and fallback.exists():
        return
    source = artwork(archive)
    rgb = source.convert('RGB') if source.mode == 'RGBA' else source
    sidecar = out / '512.content.json'
    rect = None
    for size in (128, 256, 512):
        png = out / f'{size}.png'
        target = png.with_suffix('.ktx2')
        if size not in missing and (size != 256 or fallback.exists()):
            continue
        if size == 256 and fallback.exists():
            png = out / 'encode-256.png'  # Preserve the stored fallback verbatim.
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
        if size not in missing:
            continue
        pixel_format = 'R8G8B8A8_SRGB' if rect else 'R8G8B8_SRGB'
        codec = ['basis-lz', '--qlevel', '200'] if size <= 256 else ['uastc', '--uastc-quality', '2', '--zstd', '9']
        subprocess.run(['ktx', 'create', '--format', pixel_format, '--assign-tf', 'srgb', '--generate-mipmap',
                        '--threads', '1', '--encode', *codec, str(png), str(target)], check=True)
        validate_texture(target, size)
    if rect:
        sidecar.write_text(json.dumps(rect), encoding='utf-8')
    elif 512 in missing:
        sidecar.unlink(missing_ok=True)


if __name__ == '__main__':
    bake(sys.argv[1], Path(sys.argv[2]))
