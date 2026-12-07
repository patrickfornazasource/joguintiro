# Prepara as texturas CC0 dos braços (Poly Haven, 2K) antes de rodar build_bracos.py.
#
#   python scripts/art/preparar_texturas_bracos.py <pasta>
#
# A pasta precisa ter, baixados de https://polyhaven.com (CC0):
#   bi_stretch_diff_2k.jpg, bi_stretch_nor_gl_2k.jpg, bi_stretch_rough_2k.jpg
#   fabric_leather_02_diff_2k.jpg, fabric_leather_02_nor_gl_2k.jpg, fabric_leather_02_rough_2k.jpg
# Gera manga_cor.jpg e luva_cor.jpg (cor escurecida para o neon, só o relevo do tecido/couro)
# e manga_orm.jpg / luva_orm.jpg (rugosidade no verde, metal 0 no azul, como o glTF espera).
import sys
import numpy as np
from PIL import Image


def tint(src, out, lo, hi):
    im = np.asarray(Image.open(src).convert('L')).astype(np.float32) / 255
    im = np.clip((im - im.mean()) / (im.std() * 3 + 1e-6) + 0.5, 0, 1)
    lo = np.array(lo, np.float32)
    hi = np.array(hi, np.float32)
    rgb = lo + (hi - lo) * im[..., None]
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).resize((2048, 2048), Image.LANCZOS).save(out, quality=88)


def orm(src, out, scale, off):
    r = np.clip(np.asarray(Image.open(src).convert('L')).astype(np.float32) / 255 * scale + off, 0.05, 1)
    rgb = np.stack([np.ones_like(r), r, np.zeros_like(r)], -1)
    Image.fromarray((rgb * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(out, quality=90)


def main(d):
    tint(f'{d}/bi_stretch_diff_2k.jpg', f'{d}/manga_cor.jpg', (20, 22, 28), (54, 57, 68))
    tint(f'{d}/fabric_leather_02_diff_2k.jpg', f'{d}/luva_cor.jpg', (12, 12, 13), (40, 38, 40))
    orm(f'{d}/bi_stretch_rough_2k.jpg', f'{d}/manga_orm.jpg', 0.9, 0.12)
    orm(f'{d}/fabric_leather_02_rough_2k.jpg', f'{d}/luva_orm.jpg', 0.7, 0.32)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
