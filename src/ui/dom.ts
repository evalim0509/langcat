type Attrs = Record<string, any> | null;
type Child = Node | string | number | null | undefined | false | Child[];

/** Tiny hyperscript helper. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

export function clear(el: Element) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

const PATHS: Record<string, string> = {
  menu: 'M4 7h16M4 12h16M4 17h10',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12 4.5 4.5L19 7',
  more: 'M12 5.5h.01M12 12h.01M12 18.5h.01',
  plus: 'M12 5v14M5 12h14',
  play: 'M8 5v14l11-7z',
  // tabs
  shape: 'M12 3c4 0 7 3.2 7 7.5 0 5.2-3.5 10.5-7 10.5S5 15.7 5 10.5C5 6.2 8 3 12 3zM9 9.5c1.5-1.4 4.5-1.4 6 0',
  paint: 'M14.5 4.5 19.5 9.5 11 18l-5 1 1-5zM13 6l5 5M5 21h4',
  fur: 'M5 20c1-6 1-10 0-15M9 20c1.2-5 1.2-9 .2-14M13 20c1-4.5 1.5-8 3-11M17 20c.5-3 1.6-5.5 3-7',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.2v5.6',
  face: 'M5 9 4 3.5 9 6.5c2-.7 4-.7 6 0l5-3-1 5.5c1.4 1.5 2 3.3 2 5.2C21 18.5 17 21 12 21s-9-2.5-9-6.8C3 12.3 3.7 10.5 5 9zM9.5 13.5h.01M14.5 13.5h.01M11 16.5l1 .8 1-.8',
  pose: 'M4 18c2-1 3-4 3-7 0-3 2-5 5-5s4 2 4 4c0 1 .5 2 2 2.5M7 18h3l1-4M14 18h3l-1-5M18 12.5c1.5.5 2 2 1.5 3.5',
  // tools
  hand: 'M8 11V5.5a1.5 1.5 0 0 1 3 0V10m0-.5V4.5a1.5 1.5 0 0 1 3 0V10m0-.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.6-2.2L3.3 15a1.6 1.6 0 0 1 2.3-2.2L8 15',
  inflate: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9v6M9 12h6',
  deflate: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 12h6',
  smooth: 'M3 14c3-4 5-4 8 0s5 4 10 0M3 9c3-3 5-3 8 0s5 3 10 0',
  reset: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4',
  brush: 'M14.5 4.5 19.5 9.5 11 18l-5 1 1-5zM13 6l5 5',
  air: 'M12 3v4M7 6l1.5 2M17 6l-1.5 2M6 13a6 6 0 0 0 12 0c0-3-6-6-6-6s-6 3-6 6z',
  smudge: 'M8 20c-3 0-4-2-4-4 0-3 4-5 4-9 2 2 4 5 4 8M14 9c2 0 3 1 4 3s3 3 3 3-3 2-6 2',
  fill: 'M5 12 12 5l7 7-7 7zM19 15s2 2.5 2 4a2 2 0 1 1-4 0c0-1.5 2-4 2-4z',
  stripes: 'M4 6c4 1 12 1 16 0M4 12c4 1 12 1 16 0M4 18c4 1 12 1 16 0',
  unstripe: 'M4 6c4 1 12 1 16 0M4 12c4 1 12 1 16 0M4 4l16 16',
  fluff: 'M12 20V10M12 10c0-3-2-5-4-6M12 10c0-3 2-5 4-6M8 20v-6c0-2-1.5-3-3-4M16 20v-6c0-2 1.5-3 3-4',
  trim: 'M6 6a2.5 2.5 0 1 0 0 .01M6 18a2.5 2.5 0 1 0 0 .01M8 7.5 20 17M8 16.5 20 7',
  comb: 'M3 8h18v3H3zM5 11v8M8 11v8M11 11v8M14 11v8M17 11v8M20 11v6',
  sym: 'M12 3v18M8 7 4 12l4 5M16 7l4 5-4 5',
  cat: 'M5 10 4 3.5 9 6.5c2-.7 4-.7 6 0l5-3-1 6.5c1.3 1.5 2 3.2 2 5C21 18.5 17 21 12 21s-9-2.5-9-6c0-1.8.7-3.5 2-5z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  town: 'M3 21V10l5-4 5 4v11M13 21v-7h8v7M6 21v-5h4v5M17 10V6M2 21h20',
  speaker: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12',
  spin: 'M21 12a9 9 0 1 1-3-6.7M21 4v5h-5',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
};

export function icon(name: string, cls = 'icon') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', PATHS[name] ?? PATHS.cat);
  svg.appendChild(p);
  return svg;
}

export function pawIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.innerHTML =
    '<ellipse cx="12" cy="16" rx="5" ry="4.2"/><ellipse cx="5.5" cy="10.5" rx="2.2" ry="2.8"/><ellipse cx="9.5" cy="6.5" rx="2.2" ry="2.9"/><ellipse cx="14.5" cy="6.5" rx="2.2" ry="2.9"/><ellipse cx="18.5" cy="10.5" rx="2.2" ry="2.8"/>';
  return svg;
}

export function toast(root: HTMLElement, msg: string, ms = 2200) {
  root.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  root.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
