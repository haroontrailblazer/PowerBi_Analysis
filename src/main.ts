import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import './style.css';
import { $ } from './data';

async function start(): Promise<void> {
  const [{ default: posts }, field, explorer, report] = await Promise.all([
    import('virtual:posts'),
    import('./field'),
    import('./explorer'),
    import('./report'),
  ]);
  field.mountField(posts);
  explorer.mountTotals(posts);
  explorer.mountExplorer(posts);
  explorer.mountFindings(posts);
  report.mountReport(posts);
}

start().catch((error: unknown) => {
  console.error(error);
  $('#field-caption').textContent = 'The charts could not load. Reload the page to try again.';
});
