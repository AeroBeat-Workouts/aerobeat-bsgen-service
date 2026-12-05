from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

# Derrick corrected LEFT to the mirror of RIGHT at09:36 December5.
OUT = Path(__file__).with_name('flow-swings-grid-v2.png')
img = Image.new('RGB', (1360, 720), '#f8fafc')
d = ImageDraw.Draw(img)

def font(size):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', size)

def text(x, y, value, size=22, fill='#172033'):
    d.text((x, y), value, font=font(size), fill=fill)

COLORS = {'L': '#dc2626', 'R': '#2563eb'}
text(42, 22, 'Flow swing layout — design confirmation', 34)
text(42, 73, 'Cells 1–12: left to right, top to bottom. Arrows show cut direction.', 23)
d.ellipse((45, 119, 69, 143), fill=COLORS['L'])
text(79, 115, 'LEFT hand (L)', 22)
d.ellipse((305, 119, 329, 143), fill=COLORS['R'])
text(339, 115, 'RIGHT hand (R)', 22)

def panel(x, title, notes, pairs, direction):
    y, cell = 229, 125
    text(x, 174, title, 28)
    for n in range(1, 13):
        r, c = divmod(n - 1, 4)
        left, top = x + c * cell, y + r * cell
        d.rectangle((left, top, left + cell, top + cell), fill='white', outline='#64748b', width=2)
        text(left + 9, top + 5, str(n), 21, '#475569')
    for a, b in pairs:
        ra, ca = divmod(a - 1, 4)
        rb, cb = divmod(b - 1, 4)
        d.line((x + ca * cell + 63, y + ra * cell + 65,
                x + cb * cell + 63, y + rb * cell + 65), fill='#94a3b8', width=5)
    for n, hand in notes.items():
        r, c = divmod(n - 1, 4)
        cx, cy = x + c * cell + 63, y + r * cell + 65
        d.ellipse((cx - 33, cy - 33, cx + 33, cy + 33), fill=COLORS[hand], outline='#0f172a', width=2)
        end, start = cx + direction * 22, cx - direction * 20
        d.line((start, cy, end, cy), fill='white', width=7)
        d.polygon(((end, cy), (end - direction * 13, cy - 13), (end - direction * 13, cy + 13)), fill='white')
        text(cx - 8, cy + 35, hand, 19, COLORS[hand])

panel(45, 'LEFT SWING  ←  (v2)', {5: 'L', 6: 'L', 9: 'R', 10: 'R'}, [(5, 9), (6, 10)], -1)
panel(765, 'RIGHT SWING  →  (v2)', {7: 'R', 8: 'R', 11: 'L', 12: 'L'}, [(7, 11), (8, 12)], 1)
text(45, 619, 'Pairs: 5–9 and 6–10; LEFT hand above.', 20)
text(765, 619, 'Pairs: 7–11 and 8–12; RIGHT hand above.', 20)
text(45, 665, 'v2: confirmed mirrored cells, Derrick09:36. Layout only — not timing, repetitions or gameplay evidence.', 20)
img.save(OUT)
print(OUT)
