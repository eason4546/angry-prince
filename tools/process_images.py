#!/usr/bin/env python3
"""把 ChatGPT 產生的原圖（raw/gpt_0..5）切成遊戲用素材。
grid_a/b/c = 故事 a1-a4、b1-b4、c1-c4（2x2 四格）
cover = 封面；guide_sheet = 嚮導角色表；icon_sheet = 關卡圖示（白底）
"""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'raw')
IMG = os.path.join(ROOT, 'img')

def load(name):
    return Image.open(os.path.join(RAW, name + '.jpg')).convert('RGB')

def gutters(arr, axis, lo, hi):
    """在 [lo,hi) 範圍找最白的一條線（四格之間的白色間隔）"""
    white = (arr.min(axis=2) > 235)
    frac = white.mean(axis=axis)
    seg = frac[lo:hi]
    # 找最長的連續高白色區段的中心
    th = max(0.9, seg.max() - 0.05)
    idx = np.where(seg >= th)[0]
    if len(idx) == 0: return (lo + hi) // 2, 0
    runs, start = [], idx[0]
    for a, b in zip(idx, idx[1:]):
        if b != a + 1: runs.append((start, a)); start = b
    runs.append((start, idx[-1]))
    s, e = max(runs, key=lambda r: r[1] - r[0])
    return lo + (s + e) // 2, e - s + 1

def trim_white(im, pad=0):
    a = np.asarray(im)
    mask = a.min(axis=2) < 238
    rows, cols = np.where(mask.any(axis=1))[0], np.where(mask.any(axis=0))[0]
    if len(rows) == 0: return im
    return im.crop((max(0, cols[0] - pad), max(0, rows[0] - pad), min(a.shape[1], cols[-1] + 1 + pad), min(a.shape[0], rows[-1] + 1 + pad)))

def fit32(im, w=768, h=512):
    # 去掉邊緣殘留白邊 → 置中裁成 3:2
    im = trim_white(im)
    W, H = im.size
    inset = 6
    im = im.crop((inset, inset, W - inset, H - inset)); W, H = im.size
    if W / H > 1.5:
        nw = int(H * 1.5); x = (W - nw) // 2; im = im.crop((x, 0, x + nw, H))
    else:
        nh = int(W / 1.5); y = (H - nh) // 2; im = im.crop((0, y, W, y + nh))
    return im.resize((w, h), Image.LANCZOS)

def split_grid(im, names):
    a = np.asarray(im); H, W = a.shape[:2]
    x, _ = gutters(a, 0, int(W * .4), int(W * .6))
    y, _ = gutters(a, 1, int(H * .4), int(H * .6))
    boxes = [(0, 0, x, y), (x, 0, W, y), (0, y, x, H), (x, y, W, H)]
    for n, b in zip(names, boxes):
        fit32(im.crop(b)).save(os.path.join(IMG, f'{n}.jpg'), quality=86, optimize=True, progressive=True)
        print('saved', n, b)

def white_ratio(im):
    a = np.asarray(im.resize((192, 128)))
    return (a.min(axis=2) > 240).mean()

def components(im, min_area_frac=0.004):
    a = np.asarray(im)
    fg = a.min(axis=2) < 236
    fg = ndimage.binary_closing(fg, iterations=6)
    fg = ndimage.binary_fill_holes(fg)
    lab, n = ndimage.label(fg)
    objs = ndimage.find_objects(lab)
    H, W = fg.shape
    boxes = []
    for i, sl in enumerate(objs):
        area = (lab[sl] == i + 1).sum()
        if area < min_area_frac * H * W: continue
        boxes.append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop, area))
    return boxes

def cutout(im, box, pad=14):
    x0, y0, x1, y1 = box[:4]
    W, H = im.size
    c = im.crop((max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad)))
    a = np.asarray(c).astype(np.int16)
    # 從四邊 flood fill 近白色 → 透明（保留角色內部的白色）
    nearwhite = a.min(axis=2) > 232
    lab, _ = ndimage.label(nearwhite)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    # 邊緣柔化
    alpha = np.where(bg, 0, 255).astype(np.float32)
    alpha = ndimage.gaussian_filter(alpha, 0.8)
    rgba = np.dstack([a.astype(np.uint8), alpha.clip(0, 255).astype(np.uint8)])
    return Image.fromarray(rgba, 'RGBA')

def order_boxes(boxes, rows):
    boxes = sorted(boxes, key=lambda b: (b[1] + b[3]) / 2)
    per = len(boxes) // rows
    out = []
    for r in range(rows):
        out += sorted(boxes[r * per:(r + 1) * per], key=lambda b: b[0])
    return out

def main():
    os.makedirs(IMG, exist_ok=True)
    split_grid(load('grid_a'), ['a1', 'a2', 'a3', 'a4'])
    split_grid(load('grid_b'), ['b1', 'b2', 'b3', 'b4'])
    split_grid(load('grid_c'), ['c1', 'c2', 'c3', 'c4'])
    cov = load('cover')
    cov.resize((1536, 1024), Image.LANCZOS).save(os.path.join(IMG, 'cover.jpg'), quality=84, optimize=True, progressive=True)
    cov.resize((1200, 800), Image.LANCZOS).crop((0, 85, 1200, 715)).save(os.path.join(IMG, 'og.jpg'), quality=82)
    print('saved cover')
    # 嚮導 vs 圖示：以元件數量判斷（6 個 = 嚮導，8 個 = 圖示）
    gim = load('guide_sheet'); gb = components(gim)
    print('guide components', len(gb), [b[4] for b in gb])
    gb = sorted(gb, key=lambda b: -b[4])[:6]
    poses = ['wave', 'cheer', 'think', 'point', 'read', 'calm']
    for name, b in zip(poses, order_boxes(gb, 2)):
        c = cutout(gim, b); c.thumbnail((360, 360), Image.LANCZOS)
        c.save(os.path.join(IMG, f'guide-{name}.png'), optimize=True); print('guide', name, c.size)
    iim = load('icon_sheet'); W, H = iim.size
    n = 0
    for r in range(2):
        for cidx in range(4):
            n += 1
            cell = iim.crop((cidx * W // 4, r * H // 2, (cidx + 1) * W // 4, (r + 1) * H // 2))
            bx = sorted(components(cell, 0.05), key=lambda b: -b[4])[0]
            c = cutout(cell, bx, pad=6); c.thumbnail((256, 256), Image.LANCZOS)
            c.save(os.path.join(IMG, f'icon-{n}.png'), optimize=True); print('icon', n, c.size)
    ic = Image.open(os.path.join(IMG, 'icon-4.png')).convert('RGBA')
    sq = Image.new('RGBA', (max(ic.size),) * 2, (0, 0, 0, 0)); sq.paste(ic, ((sq.width - ic.width) // 2, (sq.height - ic.height) // 2))
    sq.resize((192, 192), Image.LANCZOS).save(os.path.join(IMG, 'icon-192.png'))
    bg = Image.new('RGB', sq.size, (255, 247, 232)); bg.paste(sq, (0, 0), sq)
    bg.resize((180, 180), Image.LANCZOS).save(os.path.join(IMG, 'apple-touch-icon.png'))

if __name__ == '__main__':
    main()
