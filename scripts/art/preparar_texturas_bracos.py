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
#   luva_cor.png / luva_nor.png / luva_orm.png: couro preto (Fabric Leather 02), relevo 1,6x e mais liso
#     (0,24 a 0,62) para pegar um reflexo suave do neon.
#   borracha_nor.png / borracha_orm.png: gomos em relevo da borracha dos nós, fosca (por código).
#   palma_nor.png / palma_orm.png: fibra de camurça da palma, bem fosca (por código).
# Três rugosidades bem diferentes (couro liso, borracha e camurça foscas, tecido no meio) mostram a forma
# da luva preta sob neon forte.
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


def amplify_normal(rgb, k):
    """Relevo k vezes mais forte (inclina a normal; o azul se ajusta)."""
    n = rgb * 2 - 1
    n[..., :2] *= k
    n[..., 2] = np.maximum(n[..., 2], 0.05)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-6
    return n * 0.5 + 0.5


def blur(a, r):
    """Desfoque de caixa repetível nas bordas (r px)."""
    out = a.copy()
    for ax in (0, 1):
        acc = np.zeros_like(out)
        for k in range(-r, r + 1):
            acc += np.roll(out, k, ax)
        out = acc / (2 * r + 1)
    return out


def save_orm(r, path, size=512):
    orm = np.stack([np.ones_like(r), r, np.zeros_like(r)], -1)
    Image.fromarray((np.clip(orm, 0, 1) * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(path, optimize=True)


def luva(d):
    # Luva design 2: couro carvão (ainda preto) e mais liso, com reflexo suave do neon; relevo 1,6x.
    base = normalize(load_gray(f'{d}/fabric_leather_02_diff_2k.jpg'))
    lo = np.array([22, 22, 25], np.float32) / 255
    hi = np.array([64, 62, 68], np.float32) / 255
    save_rgb(lo + (hi - lo) * base[..., None], f'{d}/luva_cor.png')
    save_rgb(amplify_normal(load_rgb(f'{d}/fabric_leather_02_nor_gl_2k.jpg'), 1.6), f'{d}/luva_nor.png')
    rough = load_gray(f'{d}/fabric_leather_02_rough_2k.jpg', N)
    # Poros e rugas foscos, a pele lisa entre eles (0,24 a 0,62).
    r = np.clip(0.38 + 0.2 * (rough - rough.mean()) / (rough.std() * 2 + 1e-6), 0.24, 0.62)
    save_orm(r, f'{d}/luva_orm.png')


def borracha(d, size=512, cols=12, rows=14):
    """Borracha dos nós: grade de gomos (pontos em relevo, como luva tática), fosca; o topo do gomo é um
    pouco menos fosco que o vão, então o relevo aparece mesmo preto. Desenhada aqui, por código."""
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    w = size / cols
    h = size / rows
    f1 = np.full((size, size), 1e9, np.float32)
    for r in range(rows):
        for c in range(cols):
            cx, cy = (c + 0.5 * (r % 2)) * w, (r + 0.5) * h
            dx = xs - cx
            dy = ys - cy
            dx -= np.round(dx / size) * size
            dy -= np.round(dy / size) * size
            f1 = np.minimum(f1, np.sqrt(dx * dx + dy * dy))
    rad = min(w, h) * 0.36
    dome = np.sqrt(np.clip(1 - (f1 / rad) ** 2, 0, 1))  # gomo arredondado
    hgt = blur(dome, 1)
    gx, gy = height_to_normal(hgt * rad, 0.9)
    flat = np.zeros((size, size, 3), np.float32)
    flat[..., 2] = 1
    save_rgb(combine_normal(flat * 0.5 + 0.5, gx, gy), f'{d}/borracha_nor.png')
    save_orm(np.clip(0.94 - 0.26 * dome, 0, 1), f'{d}/borracha_orm.png', size)


def palma(d, size=256):
    """Camurça da palma: fibra fina em várias escalas (relevo forte, bem fosca). Procedural."""
    rng = np.random.default_rng(7)
    hgt = np.zeros((size, size), np.float32)
    for r, a in ((0, 0.4), (1, 0.8), (2, 1.0), (4, 0.7)):
        n = rng.standard_normal((size, size)).astype(np.float32)
        hgt += a * (blur(n, r) if r else n) * (1 + r) ** 0.5
    hgt = (hgt - hgt.mean()) / (hgt.std() + 1e-6)
    gx, gy = height_to_normal(hgt, 0.55)
    flat = np.zeros((size, size, 3), np.float32)
    flat[..., 2] = 1
    save_rgb(combine_normal(flat * 0.5 + 0.5, gx, gy), f'{d}/palma_nor.png')
    save_orm(np.clip(0.93 + 0.05 * hgt, 0.82, 1.0), f'{d}/palma_orm.png', size)


def main(d):
    manga(d)
    luva(d)
    borracha(d)
    palma(d)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
