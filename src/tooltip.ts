import { $ } from './data';

export type Tip = { title: string; rows: [value: string, label: string][] };

const box = () => $('#tip');

export function showTip(tip: Tip, x: number, y: number): void {
  const el = box();
  const title = document.createElement('p');
  title.textContent = tip.title;
  const list = document.createElement('dl');
  for (const [value, label] of tip.rows) {
    const dd = document.createElement('dd');
    const dt = document.createElement('dt');
    dd.textContent = value;
    dt.textContent = label;
    list.append(dt, dd);
  }
  el.replaceChildren(title, list);
  el.hidden = false;
  const { width, height } = el.getBoundingClientRect();
  const left = Math.min(Math.max(8, x + 14), innerWidth - width - 8);
  const top = y - height - 14 > 8 ? y - height - 14 : y + 18;
  el.style.transform = `translate(${left}px, ${top}px)`;
}

export const hideTip = () => {
  box().hidden = true;
};

/** Shows a tooltip for every [data-tip] child on hover and keyboard focus. */
export function bindTips(root: HTMLElement, get: (key: string) => Tip | undefined): void {
  const target = (e: Event) => (e.target as Element).closest<HTMLElement>('[data-tip]');
  root.addEventListener('pointermove', (e) => {
    const el = target(e);
    const tip = el && get(el.dataset.tip!);
    if (tip) showTip(tip, e.clientX, e.clientY);
    else hideTip();
  });
  root.addEventListener('pointerleave', hideTip);
  root.addEventListener('focusin', (e) => {
    const el = target(e);
    const tip = el && el.matches(':focus-visible') && get(el.dataset.tip!);
    if (!tip) return;
    const r = el.getBoundingClientRect();
    showTip(tip, r.left + r.width / 2, r.top);
  });
  root.addEventListener('focusout', hideTip);
}
