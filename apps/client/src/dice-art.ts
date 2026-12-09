import dieFaceURL from './assets/die-face.png';

export { dieFaceURL };

/** Pip coordinates shared by the board dice, Teams tray and small counters. */
export const DIE_PIPS: Partial<Record<number, [number, number][]>> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
  // Six with an extra pip in the middle.
  7: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};

let dieFace: HTMLImageElement | undefined;

/** Decode the blank face before play. Canvas and SVG both have a plain face as a fallback. */
export async function loadDieArt() {
  const img = new Image();
  img.src = dieFaceURL;
  try {
    await img.decode();
    dieFace = img;
  } catch {
    // The pips still work if the painted face cannot be loaded.
  }
}

/** Paint just the die body. The caller combines it with the current face's pips. */
export function drawDieFace(ctx: CanvasRenderingContext2D, size: number) {
  if (!dieFace) return false;
  ctx.drawImage(dieFace, -size / 2, -size / 2, size, size);
  return true;
}
