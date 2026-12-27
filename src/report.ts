import { $, esc, groupBy, measure, short, type Dim, type RawPosts, type Stats } from './data';

/*
 * A preview of the three report pages, redrawn at the positions, titles and
 * colours stored in Users_Analysis_redesign.pbix (1280 × 720 canvas).
 */
const W = 1280;
const H = 720;
const THEME = ['#70B0E0', '#FCB714', '#2878BD', '#0EB194', '#108372', '#AF916D', '#C4B07B', '#F15628'];

type Series = { color: string; values: number[] };
const box = (x: number, y: number, w: number, h: number) =>
  `left:${(x / W) * 100}%;top:${(y / H) * 100}%;width:${(w / W) * 100}%;height:${(h / H) * 100}%`;
const text = (x: number, y: number, s: string, anchor = 'middle', fill = '#7C88A6', size = 11) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-size="${size}">${esc(s)}</text>`;

function card(x: number, y: number, w: number, h: number, title: string, body: string): string {
  return `<div class="card" style="${box(x, y, w, h)}"><svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${text(12, 21, title, 'start', '#16224A', 13).replace('<text', '<text font-weight="700"')}${body}</svg></div>`;
}

function columns(w: number, h: number, names: string[], series: Series[], stacked = false, label = true): string {
  const base = h - 26;
  const room = base - 52;
  const step = (w - 24) / names.length;
  const peak = Math.max(...names.map((_, i) => (stacked ? series.reduce((a, s) => a + s.values[i]!, 0) : Math.max(...series.map((s) => s.values[i]!)))));
  return names
    .map((n, i) => {
      const x = 12 + step * i;
      const group = step * 0.62;
      let y = base;
      const marks = series
        .map((s, k) => {
          const height = (s.values[i]! / peak) * room;
          if (stacked) {
            y -= height;
            return `<rect x="${x + step * 0.19}" y="${y}" width="${group}" height="${height}" fill="${s.color}"/>`;
          }
          const bw = group / series.length;
          return `<rect x="${x + step * 0.19 + bw * k}" y="${base - height}" width="${bw - 1}" height="${height}" fill="${s.color}"/>`;
        })
        .join('');
      const sum = stacked ? series.reduce((a, s) => a + s.values[i]!, 0) : series[0]!.values[i]!;
      return marks + text(x + step / 2, h - 10, n) + (label ? text(x + step / 2, base - (sum / peak) * room - 6, short(sum), 'middle', '#33405E') : '');
    })
    .join('');
}

function bars(w: number, h: number, names: string[], values: number[], color: string): string {
  const order = names.map((_, i) => i).sort((a, b) => values[b]! - values[a]!);
  const step = (h - 40) / names.length;
  const max = Math.max(...values);
  return order
    .map((i, r) => {
      const y = 32 + step * r;
      const width = (values[i]! / max) * (w - 160);
      return `${text(88, y + step * 0.65, names[i]!, 'end')}<rect x="96" y="${y + step * 0.14}" width="${width}" height="${step * 0.72}" fill="${color}"/>${text(102 + width, y + step * 0.65, short(values[i]!), 'start', '#33405E')}`;
    })
    .join('');
}

function donut(w: number, h: number, names: string[], values: number[]): string {
  const sum = values.reduce((a, b) => a + b, 0);
  const cx = w * 0.36;
  const cy = h / 2 + 12;
  const r = h * 0.29;
  const around = 2 * Math.PI * r;
  let at = 0;
  return names
    .map((n, i) => {
      const part = values[i]! / sum;
      const ring = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${THEME[i]}" stroke-width="${r * 0.55}" stroke-dasharray="${part * around - 1.5} ${around}" transform="rotate(${at * 360 - 90} ${cx} ${cy})"/>`;
      at += part;
      const y = cy + (i - (names.length - 1) / 2) * 19;
      return `${ring}<rect x="${w * 0.66}" y="${y - 8}" width="9" height="9" fill="${THEME[i]}"/>${text(w * 0.66 + 15, y, `${n} ${(part * 100).toFixed(1)}%`, 'start', '#33405E')}`;
    })
    .join('');
}

const header = (small: string, title: string, sub: string, h = 78) =>
  `<div class="head" style="${box(0, 0, W, h)}"><small>${small}</small><strong>${title}</strong><span>${sub}</span></div>`;
const note = (y: number, h: number, html: string) => `<div class="note" style="${box(24, y, 1232, h)}"><p>${html}</p></div>`;

export function mountReport(d: RawPosts): void {
  const by = (dim: Dim) => ({ names: d.dims[dim].names, stats: groupBy(d, dim) });
  const p = by('platform');
  const f = by('format');
  const r = by('region');
  const t = by('hashtag');
  const l = by('level');
  const avg = (s: Stats) => measure(s, 'avg');
  const kpis: [string, string, string][] = [
    ['12.47B', 'TOTAL VIEWS', '#3D5AFE'],
    ['1.26B', 'TOTAL LIKES', '#00B8D9'],
    ['252.6M', 'TOTAL SHARES', '#7C4DFF'],
    ['124.4M', 'TOTAL COMMENTS', '#FFAB00'],
    ['5,000', 'TOTAL POSTS', '#00BFA5'],
    ['13.1%', 'ENGAGEMENT RATE', '#FF5C8A'],
  ];
  const mix = (stats: Stats[], per: boolean): Series[] =>
    ([['likes', '#3D5AFE'], ['shares', '#00B8D9'], ['comments', '#FFAB00']] as const).map(([k, color]) => ({
      color,
      values: stats.map((s) => s[k] / (per ? s.posts : 1)),
    }));
  const cross = p.names.map((_, g) => ({
    color: THEME[g]!,
    values: groupBy(d, 'format', (i) => d.dims.platform.index[i] === g).map(avg),
  }));

  const pages = [
    header('SOCIAL MEDIA INTELLIGENCE  ·  5,000 VIRAL POSTS', 'Executive Overview — Cross-Platform Engagement', 'Corrected metric totals across 4 platforms, 8 regions, 6 formats &amp; 10 hashtags') +
      note(86, 40, '<b>Reach is volume-driven, not virality-driven.</b> Average views per post stay flat at ~2.4–2.55M across every platform, format and hashtag — totals scale with how much each channel posts, not with per-post performance.') +
      kpis.map(([v, k, c], i) => `<div class="kpi" style="${box(24 + 208 * i, 134, 192, 92)}"><strong style="color:${c}">${v}</strong><small>${k}</small></div>`).join('') +
      card(24, 238, 400, 222, 'Total Views by Platform  (Sum)', columns(400, 222, p.names, [{ color: '#3D5AFE', values: p.stats.map((s) => s.views) }])) +
      card(440, 238, 400, 222, 'Engagement Mix by Platform  (Sum)', columns(400, 222, p.names, mix(p.stats, false), true)) +
      card(856, 238, 400, 222, 'Share of Posts by Engagement Level  (Count)', donut(400, 222, l.names, l.stats.map((s) => s.posts))) +
      card(24, 472, 620, 224, 'Total Views by Region  (Sum)', bars(620, 224, r.names, r.stats.map((s) => s.views), '#7C4DFF')) +
      card(660, 472, 596, 224, 'Avg Views per Post by Content Format  (Average)', columns(596, 224, f.names, [{ color: '#00BFA5', values: f.stats.map(avg) }])),
    header('DIAGNOSTIC VIEW', 'Platform &amp; Content Deep-Dive — Per-Post Performance', 'Normalising by post volume reveals how flat per-post performance really is') +
      note(92, 60, '<b>Key finding:</b> per-post reach is statistically flat across every platform (2.40–2.55M views/post). Platform totals are driven by how much each channel posts, not by virality. Instagram earns the highest engagement rate (13.8%) despite the second-fewest posts.') +
      card(24, 168, 400, 258, 'Avg Views per Post by Platform', columns(400, 258, p.names, [{ color: '#3D5AFE', values: p.stats.map(avg) }])) +
      card(440, 168, 400, 258, 'Avg Likes per Post by Platform', columns(400, 258, p.names, [{ color: '#00B8D9', values: p.stats.map((s) => s.likes / s.posts) }])) +
      card(856, 168, 400, 258, 'Post Volume Mix by Platform', donut(400, 258, p.names, p.stats.map((s) => s.posts))) +
      card(24, 442, 756, 254, 'Avg Views per Post — Platform × Content Format', columns(756, 254, f.names, cross, false, false)) +
      card(796, 442, 460, 254, 'Avg Engagement per Post by Format', columns(460, 254, f.names, mix(f.stats, true), true)),
    header('AUDIENCE &amp; DISCOVERY', 'Regions, Hashtags &amp; Analyst Findings', 'Real view share by market, hashtag reach, and the engagement-label paradox') +
      note(86, 40, '<b>USA leads true view share at 14.1%</b> — by summing views, not counting posts. Per-post reach stays flat across markets, and the ‘Engagement Level’ label does not track actual views.') +
      card(24, 134, 400, 252, 'Region Share of Total Views  (Sum)', donut(400, 252, r.names, r.stats.map((s) => s.views))) +
      card(440, 134, 400, 252, 'Top Hashtags by Total Reach  (Sum of Views)', bars(400, 252, t.names, t.stats.map((s) => s.views), '#7C4DFF')) +
      card(856, 134, 400, 252, 'Avg Views by Engagement Level', columns(400, 252, l.names, [{ color: '#FF5C8A', values: l.stats.map(avg) }])) +
      `<div class="note long" style="${box(16, 400, 1248, 304)}"><h4>Analyst’s note: methodology &amp; findings</h4>
      <p><b>Corrected aggregation.</b> The prior report charted the count of posts as if it were shares, likes and views. Re-aggregated to true sums: 12.47B views, 1.26B likes, 252.6M shares, 124.4M comments.</p>
      <p><b>Volume, not virality.</b> Platform, region and format totals track post volume almost 1:1. Per-post reach is flat everywhere.</p>
      <p><b>The engagement-label paradox.</b> Posts tagged ‘High’ average fewer views (2.45M) than ‘Medium’ (2.53M) or ‘Low’ (2.51M).</p>
      <p><b>Recommendation.</b> Treat reach as volume-led. Scale posting cadence rather than chasing a ‘best’ format or market.</p></div>`,
  ];

  const sheet = $('#sheet');
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const select = (n: number, focus = false) => {
    sheet.innerHTML = pages[n]!;
    sheet.setAttribute('aria-labelledby', tabs[n]!.id);
    tabs.forEach((b, i) => {
      b.setAttribute('aria-selected', String(i === n));
      b.tabIndex = i === n ? 0 : -1;
    });
    if (focus) tabs[n]!.focus();
  };
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => select(i));
    b.addEventListener('keydown', (e) => {
      const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!move) return;
      e.preventDefault();
      select((i + move + tabs.length) % tabs.length, true);
    });
  });
  select(0);
}
