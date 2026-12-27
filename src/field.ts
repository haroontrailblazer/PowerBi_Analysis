import { $, DIM_LABEL, calm, groupBy, int, measure, pct, short, total, type Dim, type RawPosts } from './data';
import { hideTip, showTip } from './tooltip';

type View = Exclude<Dim, 'level'> | 'scatter';
type Label = { text: string; x: number; y: number; align: CanvasTextAlign; weight: number; size: number };

const PAPER = '#ffffff';
const SHADE = '#4a0007';
const DURATION = 1100;

/**
 * The hero: one dot per post. Stacks share one dot size and one column count,
 * so a taller stack means more posts. Posts are ordered by views, which makes
 * the white part of each stack the share of posts above the overall average.
 */
export function mountField(d: RawPosts): void {
  const canvas = $<HTMLCanvasElement>('#field');
  const ctx = canvas.getContext('2d')!;
  const caption = $('#field-caption');
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-view]')];
  const n = d.ids.length;
  const average = measure(total(d), 'avg');
  const byViews = Array.from({ length: n }, (_, i) => i).sort((a, b) => d.views[b]! - d.views[a]!);

  const from = new Float32Array(n * 2);
  const to = new Float32Array(n * 2);
  const now = new Float32Array(n * 2);
  const delay = Float32Array.from({ length: n }, () => Math.random() * 0.35);
  let view: View = 'platform';
  let labels: Label[] = [];
  let width = 0;
  let height = 0;
  let radius = 3;
  let start = 0;
  let frame = 0;
  let hover = -1;
  let sprites: HTMLCanvasElement[] = [];

  function layoutStacks(dim: Dim): void {
    const { names, index } = d.dims[dim];
    const stats = groupBy(d, dim);
    const order = names.map((_, g) => g).sort((a, b) => stats[b]!.posts - stats[a]!.posts);
    const lines = Math.ceil(names.length / Math.max(1, Math.floor(width / 84)));
    const perLine = Math.ceil(names.length / lines);
    const gap = width < 600 ? 14 : 24;
    const labelHeight = 46;
    const blockW = (width - gap * (perLine - 1)) / perLine;
    const blockH = height / lines - labelHeight;
    const most = Math.max(...stats.map((s) => s.posts));

    let cols = 1;
    while (Math.ceil(most / cols) * (blockW / cols) > blockH) cols++;
    const pitch = blockW / cols;
    radius = pitch * 0.38;

    const slot = new Int32Array(names.length);
    const place = new Int32Array(names.length);
    order.forEach((g, p) => (place[g] = p));
    for (const i of byViews) {
      const g = index[i]!;
      const p = place[g]!;
      const k = slot[g]!++;
      const base = (Math.floor(p / perLine) + 1) * (height / lines) - labelHeight;
      to[i * 2] = (p % perLine) * (blockW + gap) + (k % cols + 0.5) * pitch;
      to[i * 2 + 1] = base - (Math.floor(k / cols) + 0.5) * pitch;
    }
    labels = order.flatMap((g, p) => {
      const x = (p % perLine) * (blockW + gap);
      const y = (Math.floor(p / perLine) + 1) * (height / lines) - labelHeight;
      return [
        { text: names[g]!, x, y: y + 20, align: 'left' as const, weight: 600, size: blockW < 90 ? 13 : 15 },
        { text: short(measure(stats[g]!, 'avg')) + (blockW < 120 ? '' : ' avg views'), x, y: y + 38, align: 'left' as const, weight: 400, size: blockW < 90 ? 13 : 14 },
      ];
    });

    const ranked = [...order].sort((a, b) => measure(stats[b]!, 'avg') - measure(stats[a]!, 'avg'));
    const top = ranked[0]!;
    const low = ranked.at(-1)!;
    const lift = measure(stats[top]!, 'avg') / measure(stats[low]!, 'avg') - 1;
    caption.textContent =
      `Best ${DIM_LABEL[dim].toLowerCase()} to worst, ${names[top]} to ${names[low]}, ` +
      `average views differ by just ${pct(lift)}. In every stack, about half the posts beat the average.`;
  }

  function layoutScatter(): void {
    const left = 6;
    const bottom = 34;
    radius = width < 600 ? 1.6 : 2.6;
    const maxViews = Math.max(...d.views);
    const maxLikes = Math.max(...d.likes);
    for (let i = 0; i < n; i++) {
      to[i * 2] = left + (d.views[i]! / maxViews) * (width - left * 2);
      to[i * 2 + 1] = height - bottom - 6 - (d.likes[i]! / maxLikes) * (height - bottom - 34);
    }
    labels = [
      { text: `↑ Likes, up to ${short(maxLikes)}`, x: 0, y: 14, align: 'left', weight: 600, size: 14 },
      { text: `Views, up to ${short(maxViews)} →`, x: width, y: height - 8, align: 'right', weight: 600, size: 14 },
    ];
    caption.textContent =
      `If views earned likes, the dots would climb to the right. They fill the whole chart instead: ` +
      `the correlation is ${correlation(d.views, d.likes).toFixed(2).replace('-0.00', '0.00')}.`;
  }

  function makeSprites(): void {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    sprites = [PAPER, SHADE].map((color) => {
      const c = document.createElement('canvas');
      c.width = c.height = Math.ceil(radius * 2 * dpr) + 2;
      const g = c.getContext('2d')!;
      g.fillStyle = color;
      g.beginPath();
      g.arc(c.width / 2, c.height / 2, radius * dpr, 0, Math.PI * 2);
      g.fill();
      return c;
    });
  }

  function draw(time: number): void {
    const t = Math.min(1, (time - start) / DURATION);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const size = sprites[0]!.width / dpr;
    for (let i = 0; i < n; i++) {
      const p = Math.min(1, Math.max(0, (t - delay[i]!) / 0.65));
      const e = p === 1 ? 1 : 1 - (1 - p) ** 4;
      const x = (now[i * 2] = from[i * 2]! + (to[i * 2]! - from[i * 2]!) * e);
      const y = (now[i * 2 + 1] = from[i * 2 + 1]! + (to[i * 2 + 1]! - from[i * 2 + 1]!) * e);
      ctx.drawImage(sprites[d.views[i]! >= average ? 0 : 1]!, x - size / 2, y - size / 2, size, size);
    }
    ctx.globalAlpha = t;
    ctx.fillStyle = PAPER;
    for (const l of labels) {
      ctx.font = `${l.weight} ${l.size}px "Geist Variable", system-ui, sans-serif`;
      ctx.textAlign = l.align;
      ctx.fillText(l.text, l.x, l.y);
    }
    ctx.globalAlpha = 1;
    if (hover >= 0) {
      ctx.beginPath();
      ctx.arc(now[hover * 2]!, now[hover * 2 + 1]!, Math.max(7, radius + 3), 0, Math.PI * 2);
      ctx.fillStyle = '#0c0403';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = PAPER;
      ctx.stroke();
    }
    frame = t < 1 ? requestAnimationFrame(draw) : 0;
  }

  const redraw = () => {
    if (sprites.length && !frame) frame = requestAnimationFrame(draw);
  };

  function arrange(animate: boolean): void {
    from.set(now);
    if (view === 'scatter') layoutScatter();
    else layoutStacks(view);
    makeSprites();
    hover = -1;
    hideTip();
    start = animate && !calm.matches ? performance.now() : -DURATION;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.view === view));
    canvas.setAttribute('aria-label', `One dot for each of ${int(n)} posts. ${caption.textContent}`);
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
    if (first) {
      for (let i = 0; i < n; i++) {
        now[i * 2] = Math.random() * w;
        now[i * 2 + 1] = Math.random() * h;
      }
    }
    arrange(first);
  }

  function point(e: PointerEvent): void {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    let best = -1;
    let near = 16 ** 2;
    for (let i = 0; i < n; i++) {
      const dist = (now[i * 2]! - x) ** 2 + (now[i * 2 + 1]! - y) ** 2;
      if (dist < near) {
        near = dist;
        best = i;
      }
    }
    hover = best;
    redraw();
    if (best < 0) return hideTip();
    const name = (dim: Dim) => d.dims[dim].names[d.dims[dim].index[best]!]!;
    showTip(
      {
        title: `Post ${d.ids[best]}: ${name('platform')} ${name('format')}, ${name('region')}, ${name('hashtag')}`,
        rows: [
          [int(d.views[best]!), 'views'],
          [int(d.likes[best]!), 'likes'],
          [int(d.shares[best]!), 'shares'],
          [int(d.comments[best]!), 'comments'],
        ],
      },
      e.clientX,
      e.clientY,
    );
  }

  canvas.addEventListener('pointermove', point);
  canvas.addEventListener('pointerdown', point);
  canvas.addEventListener('pointerleave', () => {
    hover = -1;
    hideTip();
    redraw();
  });
  for (const b of buttons) {
    b.addEventListener('click', () => {
      view = b.dataset.view as View;
      arrange(true);
    });
  }
  new ResizeObserver(resize).observe(canvas);
  void document.fonts.ready.then(redraw);
}

function correlation(a: number[], b: number[]): number {
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]! - ma;
    const y = b[i]! - mb;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return ab / Math.sqrt(aa * bb);
}
