import {
  $, DIMS, DIM_LABEL, METRIC_LABEL, add, empty, esc, format, groupBy, int, interactions, measure, pct, short, total,
  type Dim, type Metric, type RawPosts, type Stats,
} from './data';
import { bindTips, type Tip } from './tooltip';

const ROW = 46;
const PAGE = 10;
const BINS = 10;
const BIN = 500_000;

type SortKey = 'views' | 'likes' | 'shares' | 'comments' | 'rate';
const COLUMNS: [SortKey, string][] = [
  ['views', 'Views'],
  ['likes', 'Likes'],
  ['shares', 'Shares'],
  ['comments', 'Comments'],
  ['rate', 'Rate'],
];

const signed = (n: number) => (n >= 0 ? '+' : '−') + pct(Math.abs(n));

const statsTip = (title: string, s: Stats): Tip => ({
  title,
  rows: [
    [int(s.posts), 'posts'],
    [s.posts ? short(measure(s, 'avg')) : 'none', 'average views'],
    [short(s.views), 'total views'],
    [s.posts ? pct(measure(s, 'rate')) : 'none', 'engagement rate'],
  ],
});

export function mountExplorer(d: RawPosts): void {
  const root = $('#explore');
  const picked = Object.fromEntries(DIMS.map((dim) => [dim, new Set<number>()])) as Record<Dim, Set<number>>;
  const tips = new Map<string, Tip>();
  let metric: Metric = 'avg';
  let sort: SortKey = 'views';
  let descending = true;
  let page = 0;
  let slice: number[] = [];

  readUrl();

  const keep = (skip?: Dim) => (i: number) =>
    DIMS.every((dim) => dim === skip || !picked[dim].size || picked[dim].has(d.dims[dim].index[i]!));
  const rate = (i: number) => (d.likes[i]! + d.shares[i]! + d.comments[i]!) / d.views[i]!;
  const value = (i: number, k: SortKey) => (k === 'rate' ? rate(i) : d[k][i]!);
  const name = (dim: Dim, i: number) => d.dims[dim].names[d.dims[dim].index[i]!]!;

  for (const dim of DIMS) {
    const { names } = d.dims[dim];
    const panel = $(`[data-panel="${dim}"]`, root);
    panel.innerHTML =
      `<h3>${DIM_LABEL[dim]}</h3><p class="lead"></p><div class="bars" style="height:${names.length * ROW}px">` +
      names
        .map(
          (n, g) =>
            `<button type="button" class="bar" data-dim="${dim}" data-g="${g}" data-tip="${dim}:${g}">` +
            `<span>${esc(n)}</span><span class="lane"><i></i></span><b></b></button>`,
        )
        .join('') +
      `<div class="mean"></div></div><p class="ticks"><span></span><span></span><span></span></p>`;
  }

  function render(): void {
    const all = total(d, keep());
    slice = [];
    const inSlice = keep();
    for (let i = 0; i < d.ids.length; i++) if (inSlice(i)) slice.push(i);

    renderSummary(all);
    renderMarkers();
    renderHeat(all);
    renderHistogram();
    page = 0;
    renderTable();
    writeUrl();
  }

  function renderSummary(all: Stats): void {
    const set = (k: string, v: string) => ($(`[data-kpi="${k}"]`, root).textContent = v);
    set('posts', int(all.posts));
    set('avg', all.posts ? short(measure(all, 'avg')) : 'No posts');
    set('views', short(all.views));
    set('rate', all.posts ? pct(measure(all, 'rate')) : 'No posts');

    const chips = DIMS.flatMap((dim) =>
      [...picked[dim]].map(
        (g) => `<button type="button" class="chip" data-dim="${dim}" data-g="${g}" aria-label="Remove filter ${esc(d.dims[dim].names[g]!)}">${esc(d.dims[dim].names[g]!)} <span aria-hidden="true">×</span></button>`,
      ),
    );
    $('#chips').innerHTML = chips.length
      ? chips.join('') + '<button type="button" class="text" id="reset">Clear all</button>'
      : '<p>All posts shown. Select any row to filter every chart.</p>';
    $('#status').textContent = `${int(all.posts)} posts match.`;
    for (const b of root.querySelectorAll<HTMLElement>('[data-metric]')) {
      b.setAttribute('aria-pressed', String(b.dataset.metric === metric));
    }
  }

  /**
   * Each marker shows distance from the average, not size from zero, so small
   * differences stay visible. All five charts share one scale.
   */
  function renderMarkers(): void {
    const charts = DIMS.map((dim) => {
      // A chart ignores its own filter, so its other options stay comparable.
      const stats = groupBy(d, dim, keep(dim));
      const whole = total(d, keep(dim));
      const filled = stats.filter((s) => s.posts).length || 1;
      const mean = measure(whole, metric) / (metric === 'views' || metric === 'posts' ? filled : 1);
      const diff = stats.map((s) => (s.posts && mean ? measure(s, metric) / mean - 1 : 0));
      return { dim, stats, mean, diff };
    });
    const widest = Math.max(...charts.flatMap((c) => c.diff.map(Math.abs)));
    const scale = [0.05, 0.1, 0.2, 0.3, 0.5, 1].find((s) => widest <= s) ?? Math.ceil(widest);

    for (const { dim, stats, mean, diff } of charts) {
      const panel = $(`[data-panel="${dim}"]`, root);
      const { names } = d.dims[dim];
      const rank = names.map((_, g) => g).sort((a, b) => Number(!!stats[b]!.posts) - Number(!!stats[a]!.posts) || diff[b]! - diff[a]!);
      const leader = rank[0]!;
      const lead = $('.lead', panel);
      const gain = document.createElement('em');
      gain.textContent = signed(diff[leader]!);
      if (stats[leader]!.posts) lead.replaceChildren(`${names[leader]} `, gain);
      else lead.textContent = 'No posts';
      for (const bar of panel.querySelectorAll<HTMLElement>('.bar')) {
        const g = Number(bar.dataset.g);
        const has = stats[g]!.posts > 0;
        const label = has ? format(measure(stats[g]!, metric), metric) : 'None';
        const on = picked[dim].has(g);
        const at = diff[g]! / scale;
        bar.style.transform = `translateY(${rank.indexOf(g) * ROW}px)`;
        bar.classList.toggle('off', picked[dim].size > 0 && !on);
        bar.classList.toggle('under', at < 0);
        bar.setAttribute('aria-pressed', String(on));
        bar.setAttribute('aria-label', `${names[g]}: ${label}, ${METRIC_LABEL[metric].toLowerCase()}${has ? `, ${signed(diff[g]!)} against the average` : ''}`);
        const mark = $('i', bar);
        mark.hidden = !has;
        mark.style.left = `${50 + Math.min(0, at) * 50}%`;
        mark.style.width = `${Math.abs(at) * 50}%`;
        $('b', bar).textContent = label;
        const tip = statsTip(names[g]!, stats[g]!);
        if (has) tip.rows.unshift([signed(diff[g]!), 'against the average']);
        tips.set(`${dim}:${g}`, tip);
      }
      const ticks = panel.querySelectorAll('.ticks span');
      ticks[0]!.textContent = `−${scale * 100}%`;
      ticks[1]!.textContent = `Average ${format(mean, metric)}`;
      ticks[2]!.textContent = `+${scale * 100}%`;
    }
  }

  function renderHeat(all: Stats): void {
    const p = d.dims.platform;
    const f = d.dims.format;
    const m: Metric = metric === 'rate' ? 'rate' : 'avg';
    const cells = f.names.map(() => p.names.map(empty));
    for (const i of slice) add(cells[f.index[i]!]![p.index[i]!]!, d, i);
    const mean = measure(all, m);
    const pf = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + '%';
    $('#heat-title').textContent = m === 'rate' ? 'Engagement rate by format and platform' : 'Average views by format and platform';
    $('#heat').innerHTML =
      `<thead><tr><th scope="col">Format</th>${p.names.map((n) => `<th scope="col">${esc(n)}</th>`).join('')}</tr></thead><tbody>` +
      f.names
        .map(
          (n, r) =>
            `<tr><th scope="row">${esc(n)}</th>` +
            cells[r]!
              .map((s, c) => {
                if (!s.posts) return '<td class="none">None</td>';
                const v = measure(s, m);
                const diff = v / mean - 1;
                const strength = Math.min(1, Math.abs(diff) / 0.2);
                const key = `cell:${r}:${c}`;
                tips.set(key, statsTip(`${p.names[c]} ${n}`, s));
                const pole = diff >= 0 ? 'var(--red)' : 'var(--cool)';
                return `<td tabindex="0" data-tip="${key}" style="background:color-mix(in oklab, ${pole} ${Math.round(strength * 88)}%, #ecebea);color:${strength > 0.55 ? '#fff' : 'var(--ink)'}">${format(v, m)}<small>${pf(Math.round(diff * 100))}</small></td>`;
              })
              .join('') +
            '</tr>',
        )
        .join('') +
      '</tbody>';
  }

  function renderHistogram(): void {
    const bins = new Array<number>(BINS).fill(0);
    for (const i of slice) bins[Math.min(BINS - 1, Math.floor(d.views[i]! / BIN))]!++;
    const max = Math.max(...bins) || 1;
    $('#hist').innerHTML = bins
      .map((n, b) => {
        const label = `${(b * BIN) / 1e6}M to ${((b + 1) * BIN) / 1e6}M views`;
        tips.set(`bin:${b}`, { title: label, rows: [[int(n), 'posts'], [slice.length ? pct(n / slice.length) : '0%', 'of this selection']] });
        return `<div tabindex="0" role="img" aria-label="${label}: ${int(n)} posts" data-tip="bin:${b}"><b>${int(n)}</b><i style="height:${(n / max) * 100}%"></i><span>${(b * BIN) / 1e6}M</span></div>`;
      })
      .join('');
  }

  function renderTable(): void {
    const sorted = [...slice].sort((a, b) => (value(b, sort) - value(a, sort)) * (descending ? 1 : -1));
    const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
    page = Math.min(page, pages - 1);
    $('#posts thead').innerHTML =
      '<tr><th scope="col">Post</th><th scope="col">Platform</th><th scope="col">Format</th><th scope="col">Region</th><th scope="col">Hashtag</th>' +
      COLUMNS.map(
        ([k, label]) =>
          `<th scope="col" class="num" aria-sort="${k === sort ? (descending ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${k}">${label}<span aria-hidden="true">${k === sort ? (descending ? ' ↓' : ' ↑') : ''}</span></button></th>`,
      ).join('') +
      '</tr>';
    $('#posts tbody').innerHTML =
      sorted
        .slice(page * PAGE, (page + 1) * PAGE)
        .map(
          (i) =>
            `<tr><th scope="row">${d.ids[i]}</th>${(['platform', 'format', 'region', 'hashtag'] as Dim[]).map((dim) => `<td>${esc(name(dim, i))}</td>`).join('')}` +
            COLUMNS.map(([k]) => `<td class="num">${k === 'rate' ? pct(rate(i)) : int(value(i, k))}</td>`).join('') +
            '</tr>',
        )
        .join('') || '<tr><td colspan="10">No posts match these filters. Remove one to see results.</td></tr>';
    $('#page').textContent = `Page ${page + 1} of ${int(pages)}`;
    $<HTMLButtonElement>('#prev').disabled = page === 0;
    $<HTMLButtonElement>('#next').disabled = page >= pages - 1;
    $<HTMLButtonElement>('#export').disabled = !slice.length;
  }

  function readUrl(): void {
    const q = new URLSearchParams(location.search);
    for (const dim of DIMS) {
      for (const n of q.get(dim)?.split(',') ?? []) {
        const g = d.dims[dim].names.indexOf(n);
        if (g >= 0) picked[dim].add(g);
      }
    }
    const m = q.get('metric');
    if (m && Object.hasOwn(METRIC_LABEL, m)) metric = m as Metric;
  }

  function writeUrl(): void {
    const url = new URL(location.href);
    for (const dim of DIMS) {
      const names = [...picked[dim]].map((g) => d.dims[dim].names[g]!);
      if (names.length) url.searchParams.set(dim, names.join(','));
      else url.searchParams.delete(dim);
    }
    if (metric === 'avg') url.searchParams.delete('metric');
    else url.searchParams.set('metric', metric);
    if (url.href !== location.href) history.replaceState(null, '', url);
  }

  function exportCsv(): void {
    const lines = slice.map((i) =>
      [`Post_${d.ids[i]}`, name('platform', i), name('hashtag', i), name('format', i), name('region', i), d.views[i], d.likes[i], d.shares[i], d.comments[i], name('level', i)].join(','),
    );
    const head = 'Post_ID,Platform,Hashtag,Content_Type,Region,Views,Likes,Shares,Comments,Engagement_Level';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([[head, ...lines].join('\n')], { type: 'text/csv' }));
    a.download = `viral-posts-${slice.length}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function share(button: HTMLElement): Promise<void> {
    const url = new URL(location.href);
    url.hash = 'explore';
    const label = button.textContent;
    try {
      await navigator.clipboard.writeText(url.href);
      button.textContent = 'Link copied';
    } catch {
      button.textContent = 'Copy it from the address bar';
    }
    setTimeout(() => (button.textContent = label), 1800);
  }

  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.g) {
      const set = picked[b.dataset.dim as Dim];
      const g = Number(b.dataset.g);
      if (!set.delete(g)) set.add(g);
      render();
      if (!b.isConnected) $(`.bar[data-dim="${b.dataset.dim}"][data-g="${g}"]`, root).focus({ preventScroll: true });
    } else if (b.id === 'reset') {
      for (const dim of DIMS) picked[dim].clear();
      render();
    } else if (b.dataset.metric) {
      metric = b.dataset.metric as Metric;
      render();
    } else if (b.dataset.sort) {
      const k = b.dataset.sort as SortKey;
      descending = k === sort ? !descending : true;
      sort = k;
      page = 0;
      renderTable();
      $(`[data-sort="${k}"]`, root).focus();
    } else if (b.id === 'prev' || b.id === 'next') {
      page += b.id === 'next' ? 1 : -1;
      renderTable();
    } else if (b.id === 'export') exportCsv();
    else if (b.id === 'share') void share(b);
  });
  bindTips(root, (key) => tips.get(key));
  render();
}

export function mountFindings(d: RawPosts): void {
  const top = 5e6;
  const sorted = [...d.views].sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.floor(p * (sorted.length - 1))]!;
  const rows = (['platform', 'format', 'region', 'hashtag'] as Dim[]).map((dim) => {
    const v = groupBy(d, dim).map((s) => measure(s, 'avg'));
    return { label: `Changing ${DIM_LABEL[dim].toLowerCase()}`, low: Math.min(...v), high: Math.max(...v), all: false };
  });
  rows.push({ label: 'Middle half of single posts', low: q(0.25), high: q(0.75), all: true });
  $('#ranges').innerHTML = rows
    .map(
      (r) =>
        `<div class="range${r.all ? ' all' : ''}"><span>${r.label}</span><div class="lane"><i style="left:${(r.low / top) * 100}%;width:${((r.high - r.low) / top) * 100}%"></i></div><b>${short(r.low)} to ${short(r.high)}</b></div>`,
    )
    .join('');

  const mini = (id: string, dim: Dim, m: Metric | 'share', limit = 9, hot?: string) => {
    const stats = groupBy(d, dim);
    const all = total(d).views;
    const v = stats
      .map((s, g) => ({ n: d.dims[dim].names[g]!, v: m === 'share' ? s.views / all : measure(s, m) }))
      .sort((a, b) => b.v - a.v)
      .slice(0, limit);
    const max = v[0]!.v;
    $(id).innerHTML = v
      .map(
        (r) =>
          `<div class="mini${r.n === (hot ?? v[0]!.n) ? ' hot' : ''}"><span>${esc(r.n)}</span><div><i style="width:${(r.v / max) * 100}%"></i></div><b>${m === 'avg' ? short(r.v) : pct(r.v)}</b></div>`,
      )
      .join('');
  };
  mini('#f-rate', 'platform', 'rate');
  mini('#f-region', 'region', 'share', 4);
  mini('#f-level', 'level', 'avg', 3, 'High');
}

export function mountTotals(d: RawPosts): void {
  const s = total(d);
  const all = interactions(s);
  const parts = ['likes', 'shares', 'comments'] as const;
  $('#mix').innerHTML =
    `<div class="whole" aria-hidden="true">${parts.map((k) => `<i class="${k}" style="flex-grow:${s[k] / all}"></i>`).join('')}</div><ul>` +
    parts.map((k) => `<li><b>${short(s[k])}</b><span><i class="${k}"></i>${k}, ${pct(s[k] / all)}</span></li>`).join('') +
    '</ul>';
}
