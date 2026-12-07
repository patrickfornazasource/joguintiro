# Prepara as texturas dos braços (bracos design 1) antes de rodar build_bracos.py.
#
#   python scripts/art/preparar_texturas_bracos.py <pasta>
#
# A pasta precisa ter, baixados de https://polyhaven.com (CC0):
#   bi_stretch_diff_2k.jpg, bi_stretch_nor_gl_2k.jpg, bi_stretch_rough_2k.jpg
#   fabric_leather_02_diff_2k.jpg, fabric_leather_02_nor_gl_2k.jpg, fabric_leather_02_rough_2k.jpg
# Gera, em 1K (a mão ocupa pouco da tela; 2K não aparece e pesa o dobro):
#   manga_cor.png / manga_nor.png / manga_orm.png: tecido técnico preto (trama do Bi Stretch) com uma
#     grade hexagonal discreta (desenhada aqui, por código): o hexágono é um pouco mais liso que o vão,
#     então a manga mostra forma pelo brilho mesmo sendo preta.
#   luva_cor.png / luva_nor.png / luva_orm.png: couro preto (Fabric Leather 02) com rugosidade de couro
#     usado: mais liso onde gasta, fosco no resto.
# O glTF lê a rugosidade no verde e o metal no azul (ORM).
import sys
import numpy as np
from PIL import Image

N = 1024


def load_gray(path, size=N):
    im = Image.open(path).convert('L').resize((size, size), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255


def load_rgb(path, size=N):
    im = Image.open(path).convert('RGB').resize((size, size), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255


def normalize(a):
    return np.clip((a - a.mean()) / (a.std() * 3 + 1e-6) + 0.5, 0, 1)


def save_rgb(arr, path):
    Image.fromarray(np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8)).save(path, optimize=True)


def hex_field(size, cells_x=8, rows=10):
    """Distância de cada pixel à borda da célula hexagonal mais próxima (em px), repetível nas bordas."""
    w = size / cells_x
    h = size / rows
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    centers = []
    for r in range(rows):
        for c in range(cells_x):
            centers.append(((c + 0.5 * (r % 2)) * w, (r + 0.5) * h))
    centers = np.array(centers, np.float32)
    f1 = np.full((size, size), 1e9, np.float32)
    f2 = np.full((size, size), 1e9, np.float32)
    for cx, cy in centers:
        dx = xs - cx
        dy = ys - cy
        dx -= np.round(dx / size) * size
        dy -= np.round(dy / size) * size
        d = np.sqrt(dx * dx + dy * dy)
        nf1 = np.minimum(f1, d)
        f2 = np.where(d < f1, f1, np.minimum(f2, d))
        f1 = nf1
    return (f2 - f1) * 0.5


def height_to_normal(hgt, strength):
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5 * strength
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5 * strength
    return gx, gy


def combine_normal(base_rgb, gx, gy):
    n = base_rgb * 2 - 1
    n[..., 0] -= gx
    n[..., 1] += gy  # OpenGL (verde para cima)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-6
    return n * 0.5 + 0.5


def manga(d):
    base = normalize(load_gray(f'{d}/bi_stretch_diff_2k.jpg'))
    edge = hex_field(N)
    groove = np.exp(-(edge / 2.2) ** 2)  # vão entre os hexágonos (1 no vão)
    cell = np.clip(edge / 14.0, 0, 1)  # 0 na borda, 1 no meio da célula
    hgt = -groove * 1.0 + 0.35 * cell
    lo = np.array([30, 32, 38], np.float32) / 255
    hi = np.array([74, 78, 90], np.float32) / 255
    t = base * (1 - 0.35 * groove)
    save_rgb(lo + (hi - lo) * t[..., None], f'{d}/manga_cor.png')
    gx, gy = height_to_normal(hgt, 2.2)
    save_rgb(combine_normal(load_rgb(f'{d}/bi_stretch_nor_gl_2k.jpg'), gx, gy), f'{d}/manga_nor.png')
    rough = load_gray(f'{d}/bi_stretch_rough_2k.jpg', N)
    r = np.clip(0.55 + 0.25 * (rough - rough.mean()) / (rough.std() * 3 + 1e-6) + 0.28 * groove - 0.06 * cell, 0.3, 1)
    orm = np.stack([np.ones_like(r), r, np.zeros_like(r)], -1)
    Image.fromarray((orm * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(f'{d}/manga_orm.png', optimize=True)


def luva(d):
    base = normalize(load_gray(f'{d}/fabric_leather_02_diff_2k.jpg'))
    lo = np.array([20, 20, 22], np.float32) / 255
    hi = np.array([58, 56, 60], np.float32) / 255
    save_rgb(lo + (hi - lo) * base[..., None], f'{d}/luva_cor.png')
    save_rgb(load_rgb(f'{d}/fabric_leather_02_nor_gl_2k.jpg'), f'{d}/luva_nor.png')
    rough = load_gray(f'{d}/fabric_leather_02_rough_2k.jpg', N)
    r = np.clip(0.5 + 0.22 * (rough - rough.mean()) / (rough.std() * 2 + 1e-6), 0.3, 0.8)
    orm = np.stack([np.ones_like(r), r, np.zeros_like(r)], -1)
    Image.fromarray((orm * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(f'{d}/luva_orm.png', optimize=True)


def main(d):
    manga(d)
    luva(d)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
