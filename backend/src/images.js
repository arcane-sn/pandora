import sharp from 'sharp';

sharp.cache(false);
sharp.concurrency(2);

const LIMIT = { failOn: 'error', limitInputPixels: 120e6 };
export const THUMB_WIDTH = 400;
export const THUMB_MAX_HEIGHT = 800;
export const PDF_MAX_SIDE = 1600;

/** Membuktikan gambar bisa didekode; melempar bila rusak. */
export async function probe(input) {
  const m = await sharp(input, LIMIT).metadata();
  if (!m.width || !m.height) throw new Error('ukuran gambar tidak terbaca');
  return m;
}

/** Thumbnail WebP lebar ~400 px (frame pertama untuk GIF animasi). */
export function makeThumb(input) {
  return sharp(input, LIMIT)
    .rotate()
    .resize({ width: THUMB_WIDTH, height: THUMB_MAX_HEIGHT, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}

/** Gambar untuk PDF: sisi panjang maks 1600 px, JPEG (latar putih bila transparan). */
export async function makePdfImage(input) {
  const { data, info } = await sharp(input, LIMIT)
    .rotate()
    .resize({ width: PDF_MAX_SIDE, height: PDF_MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { buf: data, width: info.width, height: info.height };
}
