/**
 * Board art uses explicit base/tint PNGs in assets/tiles-v2 and the unchanged paired legacy art. The
 * parts in the owner's color (grey when unowned) come from one of two places:
 * - a tint layer, `<name>-tint.png`: the same size as the image, holding only the parts to color,
 *   painted in grey. Each grey is colorized (its lightness kept) and drawn over the image;
 * - otherwise the image's own blue parts (windows, doors, awnings, signs) are recolored.
 * Call `loadProps()` once before drawing; until then callers fall back to the vector art.
 */
import type { SceneryStamp } from './scenery';
import type { ParkModule } from './park-scenes';
import type { DecorationKey } from './town-terrain';

export type ArcadeSprite =
  | 'seven'
  | 'coin'
  | 'star'
  | 'diamond'
  | 'clover'
  | 'wild'
  | 'card-back'
  | 'card-front'
  | 'chest-closed'
  | 'chest-open'
  | 'wheel-frame'
  | 'pointer'
  | 'finish'
  | 'chip'
  | 'coin-pile';
/** Use previous to restore the original SVG/CSS arcade art or vector choice pins. */
export const ARCADE_ART_SET: string = 'painted';
export const PIN_ART_SET: string = 'painted';
const arcadeArt = import.meta.glob<string>('./assets/arcade-v19/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});

export type PropKey =
  | `arcade-${ArcadeSprite}`
  | 'location-pin'
  | `shop${0 | 1 | 2 | 3 | 4}`
  | `star${0 | 1 | 2}`
  | `circus${0 | 1 | 2 | 3}`
  | 'checkpoint'
  | 'balloon'
  | 'balloon-ride'
  | 'tax'
  | 'home'
  | 'motel'
  | 'agency'
  | 'bank'
  | 'jackpot'
  | 'gain'
  | 'loss'
  | 'venture'
  | 'spade'
  | 'heart'
  | 'diamond'
  | 'club'
  | 'change-ring'
  | 'random-suit'
  | 'roll'
  | 'break'
  | 'boon'
  | 'boom'
  | 'broker'
  | 'arcade'
  | 'cannon'
  | 'warp'
  | 'portal'
  | 'vacant'
  | 'tree'
  | 'pond'
  | 'flowers'
  | 'closed'
  | 'road'
  | 'grass'
  | 'meadow'
  | 'park-water'
  | SceneryStamp['key']
  | DecorationKey
  | ParkModule
  | 'fountain'
  | 'flag'
  | 'hike'
  | 'taxi'
  | 'swap'
  | 'portal-side'
  | 'portal-swirl'
  | 'portal-swirl-inner'
  | 'portal-vortex'
  | 'portal-vortex-inner'
  | `${'square' | 'hex'}-${'tile' | 'shadow' | 'border' | 'selection'}`;

const balloonRideArt = import.meta.glob<string>('./assets/balloon-v18/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** Change to classic to restore the original PNGs and canvas artwork. */
export const ART_SET: string = 'layered';
/** Restore the previous property sprites without changing the rest of the board art. */
export const PROPERTY_SET: string = 'painted';
/** `whole` = the Boom burst redrawn so no spike is cut off at the image edge; `previous` = the original. */
export const BOOM_SET: string = 'whole';
const boomArt = import.meta.glob<string>('./assets/boom-v17/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** Restore the previous standalone Boon coin without changing the Boom sprite. */
export const BOON_SET: string = 'burst';
const boonArt = import.meta.glob<string>('./assets/boon-v16/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** Restore the previous warp and portal artwork independently of other board sprites. */
export const TRANSPORT_SET: string = 'crystal';
/**
 * How closed shops look: `gate` is the drawn rolling gate over the whole tile with a red CLOSED
 * sign; `sprite` uses the painted `closed` PNG instead (kept for a possible return).
 */
export const CLOSED_SET: string = 'gate';
/** Restore the previous upright crystal while retaining the new portal rings. */
export const WARP_SET: string = 'ground';
export const GROUND_WARP_ART = ART_SET === 'layered' && TRANSPORT_SET === 'crystal' && WARP_SET === 'ground';
const groundWarp = import.meta.glob<string>('./assets/warp-v14/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const transportArt = import.meta.glob<string>('./assets/transport-v13/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** Restore the previous grass and scenery density independently of the building set. */
export const LANDSCAPE_SET: string = 'painted';
export const PAINTED_LANDSCAPE = ART_SET === 'layered' && LANDSCAPE_SET === 'painted';
/**
 * solid = plain grass color under the board (fast: one fill per frame, nothing to build while
 * zooming); textured = the painted meadow plus the scenery set below (much slower to draw).
 */
export const GROUND_SET: string = 'solid';
/** terrain = varied cartoon surfaces; puzzle/connected/park/previous preserve earlier scenery. */
export const SCENERY_SET: string = 'terrain';
export const PARK_LANDSCAPE = PAINTED_LANDSCAPE && SCENERY_SET === 'park';
export const PUZZLE_LANDSCAPE = PAINTED_LANDSCAPE && SCENERY_SET === 'puzzle';
export const TOWN_LANDSCAPE = PAINTED_LANDSCAPE && ['terrain', 'connected', 'puzzle'].includes(SCENERY_SET);
const sharpTerrain = import.meta.glob<string>('./assets/terrain-v12/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const modules = import.meta.glob<string>('./assets/park-modules-v10/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const details = import.meta.glob<string>('./assets/terrain-details-v9/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const connected = import.meta.glob<string>('./assets/terrain-v8/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const landscape = import.meta.glob<string>('./assets/landscape-v4/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const scenery = import.meta.glob<string>('./assets/scenery-v5/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const park = import.meta.glob<string>('./assets/park-v6/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const properties = import.meta.glob<string>('./assets/properties-v3/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const moneyArt = import.meta.glob<string>('./assets/money-v23/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const jackpotArt = import.meta.glob<string>('./assets/jackpot-v21/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const randomSuitArt = import.meta.glob<string>('./assets/random-suit-v20/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const layered = import.meta.glob<string>('./assets/tiles-v2/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const legacy = import.meta.glob<string>('./assets/props/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** Restore the earlier board and HUD symbols without deleting any artwork. */
export const SYMBOL_ART_SET: string = 'painted';
const symbolArt = import.meta.glob<string>('./assets/symbols-v22/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});

const urls = Object.fromEntries([
  ...Object.entries(moneyArt).map(([path, url]) => [
    path.replace(/^.*\//, '').replace('-base.png', '.png'),
    { url, explicit: true },
  ]),
  ...Object.entries(jackpotArt).map(([path, url]) => [
    path.replace(/^.*\//, '').replace('-base.png', '.png'),
    { url, explicit: true },
  ]),
  ...Object.entries(randomSuitArt).map(([path, url]) => [
    path.replace(/^.*\//, '').replace('-base.png', '.png'),
    { url, explicit: true },
  ]),
  ...Object.entries(arcadeArt).map(([path, url]) => [
    path.replace(/^.*\//, '').replace('-base.png', '.png'),
    { url, explicit: true },
  ]),
  ...Object.entries(balloonRideArt).map(([path, url]) => [
    path.replace(/^.*\//, '').replace('-base.png', '.png'),
    { url, explicit: true },
  ]),
  ...Object.entries(legacy).map(([path, url]) => [path.replace(/^.*\//, ''), { url, explicit: false }]),
  ...(ART_SET === 'layered'
    ? Object.entries(layered).map(([path, url]) => [
        path.replace(/^.*\//, '').replace('-base.png', '.png'),
        { url, explicit: true },
      ])
    : []),
  ...(ART_SET === 'layered' && PROPERTY_SET === 'painted'
    ? Object.entries(properties).map(([path, url]) => [
        path.replace(/^.*\//, '').replace('-base.png', '.png'),
        { url, explicit: true },
      ])
    : []),
  ...(PAINTED_LANDSCAPE
    ? Object.entries({ ...landscape, ...scenery }).map(([path, url]) => [
        path.replace(/^.*\//, '').replace('-base.png', '.png'),
        { url, explicit: true },
      ])
    : []),
  ...(PARK_LANDSCAPE
    ? Object.entries(park).map(([path, url]) => [
        path.replace(/^.*\//, '').replace('-base.png', '.png'),
        { url, explicit: true },
      ])
    : []),
  ...(TOWN_LANDSCAPE
    ? Object.entries({
        ...connected,
        ...details,
        ...modules,
        ...(SCENERY_SET === 'terrain'
          ? Object.fromEntries(
              Object.entries(sharpTerrain).filter(([path]) => !path.includes('terrain-water')),
            )
          : {}),
      }).map(([path, url]) => [
        path.replace(/^.*\//, '').replace('-base.png', '.png'),
        { url, explicit: true },
      ])
    : []),
  ...(ART_SET === 'layered' && TRANSPORT_SET === 'crystal'
    ? Object.entries(transportArt).map(([path, url]) => [
        path.replace(/^.*\//, '').replace('-base.png', '.png'),
        { url, explicit: true },
      ])
    : []),
  ...(GROUND_WARP_ART
    ? Object.entries(groundWarp).map(([path, url]) => [
        path.replace(/^.*\//, '').replace('-base.png', '.png'),
        { url, explicit: true },
      ])
    : []),
  ...(ART_SET === 'layered' && BOON_SET === 'burst'
    ? Object.entries(boonArt).map(([path, url]) => [
        path.replace(/^.*\//, '').replace('-base.png', '.png'),
        { url, explicit: true },
      ])
    : []),
  ...(ART_SET === 'layered' && BOOM_SET === 'whole'
    ? Object.entries(boomArt).map(([path, url]) => [
        path.replace(/^.*\//, '').replace('-base.png', '.png'),
        { url, explicit: true },
      ])
    : []),
  ...(ART_SET === 'layered' && SYMBOL_ART_SET === 'painted'
    ? Object.entries(symbolArt)
        .filter(
          ([path]) =>
            (!path.includes('/warp-') || GROUND_WARP_ART) &&
            (!path.includes('/boom-') || BOOM_SET === 'whole'),
        )
        .map(([path, url]) => [
          path.replace(/^.*\//, '').replace('-base.png', '.png'),
          { url, explicit: true },
        ])
    : []),
]) as Record<string, { url: string; explicit: boolean }>;

interface Source {
  data: ImageData;
  /** Which pixels are the blue accent color (null: none, the image has an explicit tint layer or no accent). */
  blue: Uint8Array | null;
}
/** Resolved file mapping, also used by the Lab to inspect base and tint layers. */
export const ART_SOURCES = Object.fromEntries(
  Object.entries(urls)
    .filter(([name]) => !name.endsWith('-tint.png'))
    .map(([name, base]) => [
      name.replace('.png', ''),
      { base: base.url, tint: urls[name.replace('.png', '-tint.png')]?.url },
    ]),
);

/** The pieces of the painted-ground sets that plain grass still draws (foliage.ts: trees, ponds, flowers). */
const SOLID_GROUND_ART = new Set([
  'pond-lilies',
  'pond-rocks',
  'pond-reeds',
  'park-tree',
  'orchard-apple',
  'scenery-shrubs',
  'park-flowers',
  'scenery-rocks',
  'scenery-sapling',
  'scenery-mushrooms',
]);

/**
 * Art the default look never draws: the painted ground and its scenery (`GROUND_SET` 'solid'
 * fills plain grass instead). It is not downloaded at start-up; anything that does ask for one of
 * these (a Lab gallery, a look switched back on) loads it then (see `lateLoad`).
 */
const LAZY_FILES: Set<string> = new Set([
  // The painted gate, while closed shops use the drawn one.
  ...(CLOSED_SET === 'sprite' ? [] : ['closed.png']),
  ...(GROUND_SET === 'solid'
    ? [landscape, sharpTerrain, connected, details, modules, scenery, park]
        .flatMap((set) => Object.keys(set))
        .map((path) => path.replace(/^.*\//, '').replace('-base.png', '.png'))
        .filter((file) => !SOLID_GROUND_ART.has(file.replace(/(-tint)?\.png$/, '')))
    : []),
]);

/** Decoded image files by key ("shop", "shop-tint"...). */
const images = new Map<string, HTMLImageElement>();
/** Pixels of the images that have been drawn recolored (made the first time each is needed). */
const sources = new Map<string, Source>();
/** Tint layers' pixels by image name (see the top of the file), made on first use. */
const tintLayers = new Map<string, ImageData>();
const pending = new Map<string, Promise<void>>();
let loading: Promise<void> | null = null;

const keyOf = (file: string) => file.replace(/^.*\//, '').replace('.png', '');

/** Download and decode one image file (once). */
function loadFile(file: string): Promise<void> {
  let job = pending.get(file);
  if (!job) {
    const img = new Image();
    img.src = urls[file].url;
    job = img.decode().then(() => void images.set(keyOf(file), img));
    pending.set(file, job);
  }
  return job;
}

/**
 * Load the images the game draws (safe to call more than once). Only downloading and decoding
 * happen here: an image's pixels are read the first time it is drawn recolored.
 */
export function loadProps(): Promise<void> {
  loading ??= Promise.all(
    Object.keys(urls)
      .filter((file) => !LAZY_FILES.has(file))
      .map(loadFile),
  ).then(() => undefined);
  return loading;
}

/** Just the shops, which are all the main menu's street draws, so the menu can open first. */
export function loadMenuProps(): Promise<void> {
  const files = Object.keys(urls).filter((file) => /^shop\d(-tint)?\.png$/.test(file));
  return Promise.all(files.map(loadFile)).then(() => undefined);
}

/** Load every image, the ones the default look never draws too (the Lab's galleries show them all). */
export function loadAllProps(): Promise<void> {
  return Promise.all(Object.keys(urls).map(loadFile)).then(() => undefined);
}

const lateListeners = new Set<() => void>();
/** Hear when an image that was not loaded at start-up arrives, to draw again with it. */
export function onLateProp(f: () => void): () => void {
  lateListeners.add(f);
  return () => lateListeners.delete(f);
}

/** An image that was left out at start-up was asked for: fetch it (and its tint) and say so. */
function lateLoad(key: string) {
  const files = [`${key}.png`, `${key}-tint.png`].filter((f) => urls[f] && !pending.has(f));
  if (!files.length) return;
  void Promise.all(files.map(loadFile))
    .then(() => lateListeners.forEach((f) => f()))
    .catch(() => undefined);
}

function pixels(img: HTMLImageElement): ImageData {
  const cv = document.createElement('canvas');
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, cv.width, cv.height);
}

/** An image's pixels (and which are accent blue), read from the decoded file the first time. */
function sourceOf(key: string): Source | undefined {
  const hit = sources.get(key);
  if (hit) return hit;
  const img = images.get(key);
  if (!img) {
    if (urls[`${key}.png`]) lateLoad(key);
    return undefined;
  }
  const data = pixels(img);
  let blue: Uint8Array | null = null;
  // Only the oldest art marks its recolorable parts by being blue; the rest uses tint layers.
  if (!urls[`${key}.png`].explicit) {
    const px = data.data;
    blue = new Uint8Array(data.width * data.height);
    let any = false;
    for (let i = 0; i < blue.length; i++) {
      const r = px[i * 4];
      const g = px[i * 4 + 1];
      const bl = px[i * 4 + 2];
      if (bl > r + 40 && bl > g + 12) {
        blue[i] = 1;
        any = true;
      }
    }
    if (!any) blue = null;
  }
  const src = { data, blue };
  sources.set(key, src);
  return src;
}

function tintOf(key: string): ImageData | undefined {
  const hit = tintLayers.get(key);
  if (hit) return hit;
  const img = images.get(`${key}-tint`);
  if (!img) return undefined;
  const data = pixels(img);
  tintLayers.set(key, data);
  return data;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** The lightness of the art's own blue, so recolored parts keep their shading. */
const BLUE_L = 0.55;
/** The middle grey of a tint layer: it becomes exactly the player's color. */
const TINT_L = 0.5;
const tinted = new Map<string, HTMLCanvasElement>();

/** Composite a base PNG with its explicit tint mask (cached per color). */
export function propCanvas(key: PropKey, color: string): HTMLCanvasElement | null {
  const ck = `${key}|${color}`;
  const hit = tinted.get(ck);
  if (hit) return hit;
  const img = images.get(key);
  if (!img) {
    if (urls[`${key}.png`]) lateLoad(key);
    return null;
  }
  // Nothing to recolor (no tint layer, newer art): the image as it is, with no pixel work.
  if (!images.has(`${key}-tint`) && urls[`${key}.png`].explicit) {
    const plain = document.createElement('canvas');
    plain.width = img.naturalWidth;
    plain.height = img.naturalHeight;
    plain.getContext('2d')!.drawImage(img, 0, 0);
    tinted.set(ck, plain);
    return plain;
  }
  const src = sourceOf(key);
  if (!src) return null;
  const n = parseInt(color.slice(1), 16);
  const [th, ts, tl] = rgbToHsl((n >> 16) & 255, (n >> 8) & 255, n & 255);
  const out = new ImageData(new Uint8ClampedArray(src.data.data), src.data.width, src.data.height);
  const px = out.data;
  const layer = tintOf(key);
  if (layer) {
    // Colorize the grey layer and draw it over the image.
    const tp = layer.data;
    for (let i = 0; i < tp.length; i += 4) {
      const a = tp[i + 3] / 255;
      if (!a) continue;
      const [, , l] = rgbToHsl(tp[i], tp[i + 1], tp[i + 2]);
      const c = hslToRgb(th, ts, Math.max(0, Math.min(1, l - TINT_L + tl)));
      // Near-white details (stars, highlights) stay white.
      const keep = Math.max(0, Math.min(1, (l - 0.8) / 0.15));
      for (let k = 0; k < 3; k++) c[k] += (tp[i + k] - c[k]) * keep;
      const under = px[i + 3] / 255;
      const outA = a + under * (1 - a);
      for (let k = 0; k < 3; k++) px[i + k] = (c[k] * a + px[i + k] * under * (1 - a)) / outA;
      px[i + 3] = outA * 255;
    }
  } else if (src.blue) {
    for (let i = 0; i < src.blue.length; i++) {
      if (!src.blue[i]) continue;
      const [, , l] = rgbToHsl(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
      const [r, g, b] = hslToRgb(th, ts, Math.max(0, Math.min(1, l - BLUE_L + tl)));
      px[i * 4] = r;
      px[i * 4 + 1] = g;
      px[i * 4 + 2] = b;
    }
  }
  const cv = document.createElement('canvas');
  cv.width = out.width;
  cv.height = out.height;
  cv.getContext('2d')!.putImageData(out, 0, 0);
  tinted.set(ck, cv);
  return cv;
}

const iconURLs = new Map<string, string>();

/** A property image as a data URL for buttons (recolored like on the board). */
export function propIconURL(key: PropKey, color: string): string {
  const ck = `${key}|${color}`;
  let url = iconURLs.get(ck);
  if (!url) {
    // Nothing to recolor: the image file itself. Writing a new one takes long enough to be felt
    // when a pop-up opens with a dozen of them.
    const plain = !images.has(`${key}-tint`) && urls[`${key}.png`]?.explicit ? images.get(key) : null;
    url = plain?.src ?? propCanvas(key, color)?.toDataURL() ?? '';
    if (url) iconURLs.set(ck, url);
  }
  return url;
}

/** Property images fill this much of their box (bottom-aligned), leaving a little room. */
const PROP_SCALE = 0.9;

/** Each image's visible part (pixels that aren't almost see-through), by image name. */
const contentBoxes = new Map<string, { x: number; y: number; w: number; h: number }>();

/**
 * The visible part of the base and tint together. Sprite frames carry different amounts of empty space around the
 * drawing, so fitting the frame would leave some drawings small or floating and push others into
 * the tile's border; fitting this box lines them all up.
 */
function contentBox(key: PropKey, cv: HTMLCanvasElement) {
  const hit = contentBoxes.get(key);
  if (hit) return hit;
  const src = sourceOf(key);
  let box = { x: 0, y: 0, w: cv.width, h: cv.height };
  if (src) {
    const { data, width, height } = src.data;
    const tint = tintOf(key)?.data;
    let x0 = width;
    let y0 = height;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const alphaIndex = (y * width + x) * 4 + 3;
        if (Math.max(data[alphaIndex], tint?.[alphaIndex] ?? 0) <= 24) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    if (x1 >= x0) box = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  contentBoxes.set(key, box);
  return box;
}

/**
 * Draw a property image's visible part fitted into a `w` x `h` box centered on (x, y), its
 * bottom on the box's bottom edge. Returns false if the images are not loaded yet.
 */
/**
 * Like `drawProp`, but the picture's visible part is centered on (x, y) instead of standing on a
 * base line: for symbols (special tiles), which have no ground to stand on.
 */
export function drawPropCentered(
  ctx: CanvasRenderingContext2D,
  key: PropKey,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
): boolean {
  const cv = propCanvas(key, color);
  if (!cv) return false;
  const box = contentBox(key, cv);
  const k = Math.min(w / box.w, h / box.h) * PROP_SCALE;
  const dw = box.w * k;
  const dh = box.h * k;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cv, box.x, box.y, box.w, box.h, x - dw / 2, y - dh / 2, dw, dh);
  ctx.restore();
  return true;
}
export function drawProp(
  ctx: CanvasRenderingContext2D,
  key: PropKey,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
): boolean {
  const cv = propCanvas(key, color);
  if (!cv) return false;
  const box = contentBox(key, cv);
  const k = Math.min(w / box.w, h / box.h) * PROP_SCALE;
  const dw = box.w * k;
  const dh = box.h * k;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cv, box.x, box.y, box.w, box.h, x - dw / 2, y + h / 2 - dh, dw, dh);
  ctx.restore();
  return true;
}

/** Draw the complete sprite frame (tile shells, overlays, roads and scenery). */
export function drawStamp(
  ctx: CanvasRenderingContext2D,
  key: PropKey,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
): boolean {
  const sprite = propCanvas(key, color);
  if (!sprite) return false;
  ctx.drawImage(sprite, x - w / 2, y - h / 2, w, h);
  return true;
}
