export type Dim = 'platform' | 'format' | 'region' | 'hashtag' | 'level';

export interface RawPosts {
  ids: number[];
  dims: Record<Dim, { names: string[]; index: number[] }>;
  views: number[];
  likes: number[];
  shares: number[];
  comments: number[];
}

export interface Stats {
  posts: number;
  views: number;
  likes: number;
  shares: number;
  comments: number;
}

export type Metric = 'avg' | 'views' | 'rate' | 'posts';

export const DIMS: Dim[] = ['platform', 'format', 'region', 'hashtag', 'level'];
export const DIM_LABEL: Record<Dim, string> = {
  platform: 'Platform',
  format: 'Format',
  region: 'Region',
  hashtag: 'Hashtag',
  level: 'Engagement label',
};
export const METRIC_LABEL: Record<Metric, string> = {
  avg: 'Average views per post',
  views: 'Total views',
  rate: 'Engagement rate',
  posts: 'Number of posts',
};

export const empty = (): Stats => ({ posts: 0, views: 0, likes: 0, shares: 0, comments: 0 });

export function add(s: Stats, d: RawPosts, i: number): void {
  s.posts++;
  s.views += d.views[i]!;
  s.likes += d.likes[i]!;
  s.shares += d.shares[i]!;
  s.comments += d.comments[i]!;
}

export const interactions = (s: Stats) => s.likes + s.shares + s.comments;

/** Engagement rate is total interactions over total views, as in the report. */
export function measure(s: Stats, m: Metric): number {
  if (!s.posts) return 0;
  if (m === 'posts') return s.posts;
  if (m === 'views') return s.views;
  if (m === 'avg') return s.views / s.posts;
  return s.views ? interactions(s) / s.views : 0;
}

export function groupBy(d: RawPosts, dim: Dim, keep?: (i: number) => boolean): Stats[] {
  const { names, index } = d.dims[dim];
  const out = names.map(empty);
  index.forEach((g, i) => {
    if (!keep || keep(i)) add(out[g]!, d, i);
  });
  return out;
}

export function total(d: RawPosts, keep?: (i: number) => boolean): Stats {
  const s = empty();
  for (let i = 0; i < d.ids.length; i++) if (!keep || keep(i)) add(s, d, i);
  return s;
}

export const int = (n: number) => Math.round(n).toLocaleString('en-US');
export const pct = (n: number, digits = 1) => (n * 100).toFixed(digits) + '%';
export function short(n: number): string {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e8) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e4) return Math.round(n / 1e3) + 'K';
  return int(n);
}
export const format = (n: number, m: Metric) =>
  m === 'rate' ? pct(n) : m === 'posts' ? int(n) : short(n);

/** Escapes text before it joins an HTML or SVG string. */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const $ = <T extends Element = HTMLElement>(sel: string, from: ParentNode = document): T => {
  const el = from.querySelector<T>(sel);
  if (!el) throw new Error(`Missing element ${sel}`);
  return el;
};

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
