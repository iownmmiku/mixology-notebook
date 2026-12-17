/**
 * The paper texture (--grain in styles.css) is drawn by SVG noise filters, and
 * Chrome runs those filters again for every tile it paints while scrolling. In
 * a test at phone size that was about 85% of all painting work; on a slow
 * phone fast scrolling would show blank patches. This draws each layer once
 * into a bitmap at the screen's pixel density, which tiles like any image and
 * looks the same. Without image-set support the SVG texture simply stays.
 */
const LAYER = /url\("(data:image\/svg\+xml,[^"]+)"\)/g;
/** Bitmaps behind the texture now showing. */
let shown: string[] = [];
/** Each call bumps this; a slower, older bake must not paint over a newer one. */
let generation = 0;
let densityWatch: { query: MediaQueryList; listener: () => void } | undefined;

async function bake(svg: string, density: number, made: string[]): Promise<string> {
  const image = new Image();
  image.src = svg;
  await image.decode();
  // The coarse fibre layer (600px) is smooth; twice the size is plenty there.
  const scale = Math.min(density, image.naturalWidth > 300 ? 2 : 4);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('could not encode the grain');
  const url = URL.createObjectURL(blob);
  made.push(url);
  return `image-set(url("${url}") ${canvas.width / image.naturalWidth}x)`;
}

/**
 * Bakes the texture of the look now showing. Call it again after switching
 * looks: each theme prints on its own paper (its own --grain).
 */
export async function bakeGrain(root: HTMLElement = document.documentElement): Promise<void> {
  if (!CSS.supports('background-image', 'image-set(url("a.png") 2x)')) return;
  const current = ++generation;
  // Read the stylesheet's texture, not the bitmaps baked for the last look;
  // until the new ones are ready the SVG texture shows, which looks the same.
  root.style.removeProperty('--grain');
  const source = getComputedStyle(root).getPropertyValue('--grain').trim();
  const layers = [...source.matchAll(LAYER)].map((match) => match[1]);
  if (!layers.length) return;
  const density = window.devicePixelRatio || 1;
  const made: string[] = [];
  let baked: string[];
  try {
    baked = await Promise.all(layers.map((svg) => bake(svg, density, made)));
  } catch {
    // Keep the SVG texture.
    made.forEach((url) => URL.revokeObjectURL(url));
    return;
  }
  if (current !== generation) {
    made.forEach((url) => URL.revokeObjectURL(url));
    return;
  }
  root.style.setProperty('--grain', baked.join(', '));
  shown.forEach((url) => URL.revokeObjectURL(url));
  shown = made;
  // Zooming or moving to another screen changes the density: draw again.
  if (densityWatch) densityWatch.query.removeEventListener('change', densityWatch.listener);
  const query = matchMedia(`(resolution: ${density}dppx)`);
  const listener = () => void bakeGrain(root);
  query.addEventListener('change', listener, { once: true });
  densityWatch = { query, listener };
}
