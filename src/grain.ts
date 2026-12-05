/**
 * The paper texture (--grain in styles.css) is drawn by SVG noise filters, and
 * Chrome runs those filters again for every tile it paints while scrolling. In
 * a test at phone size that was about 85% of all painting work; on a slow
 * phone fast scrolling would show blank patches. This draws each layer once
 * into a bitmap at the screen's pixel density, which tiles like any image and
 * looks the same. Without image-set support the SVG texture simply stays.
 */
const LAYER = /url\("(data:image\/svg\+xml,[^"]+)"\)/g;
let original = '';
let urls: string[] = [];

async function bake(svg: string, density: number): Promise<string> {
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
  urls.push(url);
  return `image-set(url("${url}") ${canvas.width / image.naturalWidth}x)`;
}

export async function bakeGrain(root: HTMLElement = document.documentElement): Promise<void> {
  if (!CSS.supports('background-image', 'image-set(url("a.png") 2x)')) return;
  original ||= getComputedStyle(root).getPropertyValue('--grain').trim();
  const layers = [...original.matchAll(LAYER)].map((match) => match[1]);
  if (!layers.length) return;
  const density = window.devicePixelRatio || 1;
  try {
    const old = urls;
    urls = [];
    const baked = await Promise.all(layers.map((svg) => bake(svg, density)));
    root.style.setProperty('--grain', baked.join(', '));
    old.forEach((url) => URL.revokeObjectURL(url));
  } catch {
    // Keep whatever texture is showing.
    return;
  }
  // Zooming or moving to another screen changes the density: draw again.
  matchMedia(`(resolution: ${density}dppx)`).addEventListener('change', () => void bakeGrain(root), { once: true });
}
