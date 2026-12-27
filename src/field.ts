import { $, DIM_LABEL, calm, groupBy, int, measure, pct, short, total, type Dim, type RawPosts } from './data';
import { hideTip, showTip } from './tooltip';

type View = Exclude<Dim, 'level'> | 'all';
type Block = { name: string; x: number; y: number; w: number; h: number; posts: number; above: number; avg: number };

const PER_DOT = 10;
const DURATION = 1000;
const HOLD = 2000;
const REACH = 90;
const COLORS = { above: '#c8001a', ink: '#170b0a', soft: '#625654' };
const INK_RGB = [23, 11, 10];
const PALE_RGB = [223, 217, 215];

/**
 * The hero: one dot per ten posts. The dots first spell the number of posts,
 * then sort themselves into groups. Stacks share one dot size and column count,
 * so a taller stack means more posts. Red dots are posts above the overall
 * average for views.
 */
export function mountField(d: RawPosts): void {
  const canvas = $<HTMLCanvasElement>('#field');
  const ctx = canvas.getContext('2d')!;
  const caption = $('#field-caption');
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-view]')];
  const average = measure(total(d), 'avg');

  // Dots keep their colour while they move. Rounding changes how many each
  // arrangement needs, so every colour has a few spares that stay hidden.
  const pool = Math.ceil(d.ids.length / PER_DOT / 2) + 40;
  const n = pool * 2;
  const from = new Float32Array(n * 2);
  const to = new Float32Array(n * 2);
  const now = new Float32Array(n * 2);
  const shown = new Uint8Array(n);
  const delay = Float32Array.from({ length: n }, () => Math.random() * 0.3);
  let view: View = calm.matches ? 'platform' : 'all';
  let tone = 0;
  let toneFrom = 0;
  let touched = false;
  let pointer = { x: 0, y: 0, on: false };
  let push = 0;
  let blocks: Block[] = [];
  let width = 0;
  let height = 0;
  let radius = 0;
  let start = 0;
  let frame = 0;

  /** Fills the shape of the number with evenly spaced dots. */
  function layoutNumber(): void {
    const mask = document.createElement('canvas');
    mask.width = Math.round(width);
    mask.height = Math.round(height);
    const m = mask.getContext('2d', { willReadFrequently: true })!;
    const label = int(d.ids.length);
    const font = (px: number) => `700 ${px}px "Geist Variable", system-ui, sans-serif`;
    m.font = font(100);
    const size = Math.min((width / m.measureText(label).width) * 100, height * 1.22);
    m.font = font(size);
    m.fillText(label, -size * 0.04, Math.min(height * 0.88, size * 0.71 + 24));
    const pixels = m.getImageData(0, 0, mask.width, mask.height).data;
    const inside = (pitch: number) => {
      const spots: number[] = [];
      for (let y = pitch / 2; y < mask.height; y += pitch) {
        for (let x = pitch / 2; x < mask.width; x += pitch) {
          if (pixels[(Math.floor(y) * mask.width + Math.floor(x)) * 4 + 3]! > 127) spots.push(x, y);
        }
      }
      return spots;
    };
    const wanted = Math.round(d.ids.length / PER_DOT);
    let pitch = 2;
    while (inside(pitch).length / 2 > wanted) pitch += 0.1;
    const spots = inside(pitch);
    radius = pitch * 0.4;
    shown.fill(0);
    const used = [0, 0];
    for (let k = 0; k < spots.length / 2; k++) {
      // A fixed scramble mixes the two colours through the digits.
      const color = (k * 7919) % 101 < 50 ? 0 : 1;
      const i = color * pool + used[color]!++;
      if (used[color]! > pool) break;
      shown[i] = 1;
      to[i * 2] = spots[k * 2]!;
      to[i * 2 + 1] = spots[k * 2 + 1]!;
    }
    blocks = [];
    caption.textContent = 'Every dot is 10 posts. Red dots beat the average for views.';
  }

  function layoutGroups(dim: Dim): void {
    const { names } = d.dims[dim];
    const stats = groupBy(d, dim);
    const above = groupBy(d, dim, (i) => d.views[i]! >= average);
    const order = names.map((_, g) => g).sort((a, b) => stats[b]!.posts - stats[a]!.posts);
    const lines = Math.ceil(names.length / Math.max(1, Math.floor(width / 84)));
    const perLine = Math.ceil(names.length / lines);
    const gap = width < 600 ? 16 : 40;
    const w = (width - gap * (perLine - 1)) / perLine;
    const lineH = height / lines;
    const foot = w < 170 ? 58 : 92;
    const h = lineH - foot;
    const dots = (posts: number) => Math.round(posts / PER_DOT);
    const most = Math.max(...stats.map((s) => dots(s.posts)));
    let cols = 1;
    while (Math.ceil(most / cols) * (w / cols) > h) cols++;
    const pitch = w / cols;
    radius = pitch * 0.36;

    shown.fill(0);
    const used = [0, 0];
    blocks = order.map((g, p) => {
      const x = (p % perLine) * (w + gap);
      const y = (Math.floor(p / perLine) + 1) * lineH - foot;
      const all = dots(stats[g]!.posts);
      const red = dots(above[g]!.posts);
      for (let k = 0; k < all; k++) {
        const color = k < red ? 0 : 1;
        const i = color * pool + used[color]!++;
        shown[i] = 1;
        to[i * 2] = x + ((k % cols) + 0.5) * pitch;
        to[i * 2 + 1] = y - (Math.floor(k / cols) + 0.5) * pitch;
      }
      return { name: names[g]!, x, y, w, h, posts: stats[g]!.posts, above: above[g]!.posts, avg: measure(stats[g]!, 'avg') };
    });
    if (Math.max(...used) > pool) throw new Error('The dot chart cannot fit this data');

    const ranked = [...blocks].sort((a, b) => b.avg - a.avg);
    const top = ranked[0]!;
    const low = ranked.at(-1)!;
    caption.textContent = `The best ${DIM_LABEL[dim].toLowerCase()}, ${top.name}, averages just ${pct(top.avg / low.avg - 1)} more views than the worst, ${low.name}.`;
  }

  function draw(time: number): void {
    const t = Math.min(1, (time - start) / DURATION);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    tone = toneFrom + ((view === 'all' ? 0 : 1) - toneFrom) * t;
    push += ((pointer.on && !calm.matches ? 1 : 0) - push) * 0.18;
    const below = `rgb(${INK_RGB.map((c, k) => Math.round(c + (PALE_RGB[k]! - c) * tone)).join(' ')})`;
    for (const color of [1, 0]) {
      ctx.fillStyle = color ? below : COLORS.above;
      ctx.beginPath();
      for (let i = color * pool; i < (color + 1) * pool; i++) {
        if (!shown[i]) continue;
        const p = Math.min(1, Math.max(0, (t - delay[i]!) / 0.7));
        const e = 1 - (1 - p) ** 4;
        const x = (now[i * 2] = from[i * 2]! + (to[i * 2]! - from[i * 2]!) * e);
        const y = (now[i * 2 + 1] = from[i * 2 + 1]! + (to[i * 2 + 1]! - from[i * 2 + 1]!) * e);
        // Dots lean away from the pointer.
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const far = Math.hypot(dx, dy) || 1;
        const near = far < REACH ? (1 - far / REACH) ** 2 * push : 0;
        const px = x + (dx / far) * near * 22;
        const py = y + (dy / far) * near * 22;
        ctx.moveTo(px + radius, py);
        ctx.arc(px, py, radius, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = t;
    const best = Math.max(...blocks.map((b) => b.avg));
    const worst = Math.min(...blocks.map((b) => b.avg));
    for (const b of blocks) {
      const small = b.w < 170;
      const rank = b.avg === best ? 'Highest' : b.avg === worst ? 'Lowest' : '';
      ctx.textAlign = 'left';
      ctx.fillStyle = COLORS.ink;
      ctx.font = `600 ${small ? 13 : 16}px "Geist Variable", system-ui, sans-serif`;
      ctx.fillText(b.name, b.x, b.y + (small ? 22 : 28));
      ctx.font = `560 ${small ? 25 : 50}px "Newsreader Variable", Georgia, serif`;
      ctx.fillText(short(b.avg), b.x - (small ? 0 : 2), b.y + (small ? 47 : 76));
      if (!small) {
        ctx.textAlign = 'right';
        ctx.fillStyle = COLORS.soft;
        ctx.font = '400 15px "Geist Variable", system-ui, sans-serif';
        if (rank) ctx.fillText(rank, b.x + b.w, b.y + 28);
        if (b.w > 220) ctx.fillText('avg views', b.x + b.w, b.y + 76);
      }
    }
    ctx.globalAlpha = 1;
    const settling = push > 0.01 && (!pointer.on || push < 0.99);
    frame = t < 1 || settling ? requestAnimationFrame(draw) : 0;
  }

  const redraw = () => {
    if (radius && !frame) frame = requestAnimationFrame(draw);
  };

  function arrange(animate: boolean): void {
    from.set(now);
    toneFrom = tone;
    if (view === 'all') layoutNumber();
    else layoutGroups(view);
    hideTip();
    start = animate && !calm.matches ? performance.now() : -DURATION;
    $('.key').classList.toggle('dark', view === 'all');
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.view === view));
    canvas.setAttribute(
      'aria-label',
      view === 'all'
        ? `The number ${int(d.ids.length)}, drawn with one dot for every ${PER_DOT} posts`
        : `Posts by ${DIM_LABEL[view].toLowerCase()}, with average views: ${blocks.map((b) => `${b.name} ${int(b.posts)} posts, ${short(b.avg)}`).join('; ')}.`,
    );
    redraw();
  }

  function resize(): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || (w === width && h === height)) return;
    const first = !width;
    width = w;
    height = h;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (first) for (let i = 0; i < n; i++) now.set([Math.random() * w, Math.random() * h], i * 2);
    arrange(first);
  }

  function point(e: PointerEvent): void {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    pointer = { x, y, on: true };
    redraw();
    const b = blocks.find((k) => x >= k.x && x <= k.x + k.w && y >= k.y - k.h && y <= k.y + 58);
    if (!b) return hideTip();
    showTip(
      { title: b.name, rows: [[int(b.posts), 'posts'], [short(b.avg), 'average views'], [pct(b.above / b.posts, 0), 'of posts above average']] },
      e.clientX,
      e.clientY,
    );
  }

  canvas.addEventListener('pointermove', point);
  canvas.addEventListener('pointerdown', point);
  canvas.addEventListener('pointerleave', () => {
    pointer.on = false;
    hideTip();
    redraw();
  });
  for (const b of buttons) {
    b.addEventListener('click', () => {
      touched = true;
      view = b.dataset.view as View;
      arrange(true);
    });
  }
  // The number is drawn from the font's own shapes, so wait for the fonts.
  const fonts = ['700 20px "Geist Variable"', '600 20px "Geist Variable"', '560 20px "Newsreader Variable"'];
  void Promise.allSettled(fonts.map((f) => document.fonts.load(f))).then(() => {
    new ResizeObserver(resize).observe(canvas);
    if (view === 'all') {
      setTimeout(() => {
        if (touched) return;
        view = 'platform';
        arrange(true);
      }, HOLD);
    }
  });
}
