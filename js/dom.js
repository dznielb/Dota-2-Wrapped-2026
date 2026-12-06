// Small DOM and formatting helpers shared by slides.js and share.js.
// Rule: API text (names, chat words) only ever reaches the page as text nodes, never as HTML.

import * as C from './config.js';

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((k) => k != null && k !== false)
    .map((k) => (k instanceof Node ? k : document.createTextNode(String(k)))));
  return el;
}

export const fmt = (n, digits = 0) => Number(n).toLocaleString(undefined, { maximumFractionDigits: digits });
export const pct = (x, digits = 0) => `${(x * 100).toFixed(digits)}%`;
export const shortDate = (ts) => new Date(ts * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const dayLabel = (key) => { // 'YYYY-MM-DD' in local time
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
};
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export const hoursText = (hrs) => `${fmt(hrs, hrs < 10 ? 1 : 0)} h`;
export const kda = (m) => `${m.kills}/${m.deaths}/${m.assists}`;
export const hourLabel = (hr) => `${String(hr).padStart(2, '0')}:00`;

// Only https URLs on Steam hosts are used as image sources.
export function steamImage(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)(steamstatic\.com|steamcommunity\.com|akamaihd\.net)$/.test(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

export function avatar(url, name, big = false, crossOrigin = false) {
  const cls = `avatar${big ? ' big' : ''}`;
  const src = steamImage(url);
  const fallback = () => h('div', { class: cls, 'aria-hidden': 'true' }, [...String(name || '?')][0]?.toUpperCase() ?? '?');
  if (!src) return fallback();
  const img = h('img', { class: cls, src, alt: '', loading: 'lazy', crossorigin: crossOrigin ? 'anonymous' : null });
  img.addEventListener('error', () => img.replaceWith(fallback()));
  return img;
}

// Hero portrait from the constants path; if it fails to load it simply disappears (the name stays).
export function portrait(constants, heroId, big = false) {
  const path = constants?.heroes?.[heroId]?.img;
  if (typeof path !== 'string' || !path.startsWith('/')) return null;
  const img = h('img', { class: `portrait${big ? ' big' : ''}`, src: C.CDN + path, alt: '', loading: big ? 'eager' : 'lazy' });
  img.addEventListener('error', () => img.remove());
  return img;
}

export function rankIcon(tier) {
  const medal = Math.floor((tier ?? 0) / 10);
  if (medal < 1 || medal > 8) return null;
  const img = h('img', { src: `${C.RANK_ICON_URL}${medal}.png`, alt: '', width: 48, height: 48 });
  img.addEventListener('error', () => img.remove());
  return img;
}

// Item icon from the item constants path; disappears if it fails to load (the name is shown next to it).
export function itemIcon(item) {
  if (typeof item?.img !== 'string' || !item.img.startsWith('/')) return null;
  const img = h('img', { class: 'portrait', src: C.CDN + item.img, alt: '', loading: 'lazy' });
  img.addEventListener('error', () => img.remove());
  return img;
}
