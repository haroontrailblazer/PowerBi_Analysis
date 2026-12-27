import { cpSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const root = import.meta.dirname;
const CSV = resolve(root, 'source/Viral_Social_Media_Trends.csv');

/**
 * Packs the CSV into columns at build time, so the browser downloads integers
 * and small indexes instead of 5,000 rows of repeated strings. The CSV stays
 * the source for every chart. The sentences in index.html are written by hand.
 */
function posts(): Plugin {
  const id = 'virtual:posts';
  return {
    name: 'posts',
    resolveId: (source) => (source === id ? '\0' + id : undefined),
    load(resolved) {
      if (resolved !== '\0' + id) return;
      this.addWatchFile(CSV);
      const [head, ...rows] = readFileSync(CSV, 'utf8').trim().split(/\r?\n/).map((l) => l.split(','));
      const col = (name: string) => {
        const i = head!.indexOf(name);
        if (i < 0) throw new Error(`Column ${name} is missing from the CSV`);
        return rows.map((r) => r[i]!);
      };
      const category = (name: string) => {
        const values = col(name);
        const names = [...new Set(values)].sort();
        return { names, index: values.map((v) => names.indexOf(v)) };
      };
      const number = (name: string) =>
        col(name).map((v) => {
          const n = Number(v);
          if (!v || !Number.isFinite(n)) throw new Error(`Bad number "${v}" in ${name}`);
          return n;
        });
      const data = {
        ids: col('Post_ID').map((v) => Number(v.replace('Post_', ''))),
        dims: {
          platform: category('Platform'),
          format: category('Content_Type'),
          region: category('Region'),
          hashtag: category('Hashtag'),
          level: category('Engagement_Level'),
        },
        views: number('Views'),
        likes: number('Likes'),
        shares: number('Shares'),
        comments: number('Comments'),
      };
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(data))})`;
    },
  };
}

/** Keeps /source and /images at their existing public URLs. */
function publicFolders(): Plugin {
  return {
    name: 'public-folders',
    apply: 'build',
    closeBundle() {
      for (const dir of ['source', 'images']) {
        cpSync(resolve(root, dir), resolve(root, 'dist', dir), { recursive: true });
      }
    },
  };
}

export default defineConfig({ plugins: [posts(), publicFolders()] });
