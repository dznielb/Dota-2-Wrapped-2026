// Last slide: the share card (1080x1920), PNG download, copy image, X intent and copy-link.
// Hero portraits and item icons live on the Steam CDN, which only allows https://www.dota2.com in its CORS
// header, so the card shows names only. Avatars allow any origin and are exported; if even that fails the
// export is retried with initials instead of avatars.

import * as C from './config.js';
import { h, fmt, pct, avatar } from './dom.js';
import { heroName } from './stats.js';

const MODE_LABELS = { standard: 'Standard', ranked: 'Ranked', normal: 'Normal', turbo: 'Turbo', all: 'All modes' };

export function buildCard(r, { avatars = true } = {}) {
  const name = r.profile.name ?? 'Player';
  const person = (url, who) => (avatars ? avatar(url, who, false, true) : avatar(null, who));
  const t = r.totals;
  const turboShare = r.yearAll.filter((m) => m.game_mode === C.TURBO_MODE).length / r.yearAll.length;
  const best = r.bestOverall;
  const cell = (value, label) => h('div', {}, h('b', {}, value), h('span', {}, label));
  const ordered = (items) => h('ol', {}, items.map((x) => h('li', {}, x)));
  const today = new Date(r.today).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  return h('div', { class: 'share-card' },
    h('div', { class: 'sc-row' }, person(r.profile.avatar, name), h('div', {}, h('div', { class: 'sc-sub' }, `Dota Wrapped ${r.year}, ${MODE_LABELS[r.mode]}`), h('b', {}, name))),
    h('h1', {}, r.identity.title, h('br'), h('span', { class: 'sc-sub' }, r.identity.type)),
    h('div', { class: 'sc-row' },
      r.loyalty && h('span', {}, `${r.loyalty.label}, ${pct(r.loyalty.share)} on ${heroName(r.constants, r.loyalty.hero_id)}`),
      r.era && h('span', {}, `Era: ${r.era.name}`)),
    h('div', { class: 'sc-grid' },
      cell(fmt(r.played.hours, r.played.hours < 10 ? 1 : 0), 'hours'), cell(fmt(r.played.matches), 'matches'),
      cell(pct(r.view.filter((m) => (m.player_slot < 128) === m.radiant_win).length / r.view.length), 'win rate'),
      cell(fmt(t.kda, 2), 'KDA'), cell(`${fmt(t.avgGpm)}/${fmt(t.avgXpm)}`, 'GPM / XPM'),
      cell(r.sides ? pct(r.sides.radiant.share) : '–', 'Radiant'),
      r.mode === 'all' && cell(pct(turboShare), 'Turbo')), // only the All view has Turbo games in it
    r.heroes.length > 0 && h('div', {}, h('h3', {}, 'Best heroes'), ordered(r.heroes.slice(0, 5).map((x) => `${heroName(r.constants, x.hero_id)}, ${x.games} games, ${pct(x.winRate)}`))),
    best && h('div', { class: 'sc-row' }, h('b', {}, `Top ${best.rating.overall.topPct}% overall on ${heroName(r.constants, best.hero_id)}`)),
    r.teammates.length > 0 && h('div', {}, h('h3', {}, 'Top teammates'),
      h('div', { class: 'sc-avatars sc-optional' }, r.teammates.slice(0, 3).map((f) => person(f.peer.avatarfull, f.peer.personaname))),
      ordered(r.teammates.slice(0, 3).map((f) => `${f.peer.personaname ?? `Player ${f.peer.account_id}`}, ${f.games} games`))),
    (r.items.favorite || r.items.neutral) && h('div', { class: 'sc-row sc-optional' },
      r.items.favorite && h('span', {}, `Favorite item: ${r.items.favorite.name}`),
      r.items.neutral && h('span', {}, `Neutral item: ${r.items.neutral.name}`)),
    h('div', { class: 'sc-fine' }, `Based on public matches on OpenDota, up to ${today}. Matches played while Expose Public Match Data was off, or very recent ones, may be missing. Not affiliated with Valve or Spotify.`));
}

let loading = null;
function loadHtml2canvas() {
  if (window.html2canvas) return Promise.resolve(window.html2canvas);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = C.HTML2CANVAS_URL;
    s.integrity = C.HTML2CANVAS_SRI;
    s.crossOrigin = 'anonymous';
    s.onload = () => resolve(window.html2canvas);
    s.onerror = () => { loading = null; reject(new Error('Could not load the image tool.')); };
    document.head.append(s);
  });
  return loading;
}

// The card is a fixed 1920px tall. If a long name or font still overflows it, drop the optional rows
// (items, then teammate pictures) so the stats and the fine print always make it onto the image.
export function fitCard(card) {
  const optional = [...card.querySelectorAll('.sc-optional')];
  while (card.scrollHeight > card.clientHeight + 1 && optional.length) optional.pop().remove();
}

async function render(r, avatars) {
  const html2canvas = await loadHtml2canvas();
  const host = h('div', { 'aria-hidden': 'true' });
  Object.assign(host.style, { position: 'fixed', left: '-10000px', top: '0' });
  const card = buildCard(r, { avatars });
  host.append(card);
  document.body.append(host);
  fitCard(card);
  try {
    const imgs = [...card.querySelectorAll('img')];
    await Promise.race([
      Promise.all(imgs.map((i) => (i.complete ? null : new Promise((res) => { i.onload = i.onerror = res; })))),
      new Promise((res) => setTimeout(res, 5000)),
    ]);
    return await html2canvas(card, { useCORS: true, backgroundColor: '#0d0e13', scale: 1, width: C.SHARE_SIZE.width, height: C.SHARE_SIZE.height, logging: false });
  } finally {
    host.remove();
  }
}

async function makePng(r) {
  let canvas;
  try {
    canvas = await render(r, true);
    canvas.toDataURL(); // throws if a cross-origin image tainted the canvas
  } catch {
    canvas = await render(r, false); // names only
  }
  return new Promise((res) => canvas.toBlob(res, 'image/png'));
}

async function downloadPng(r) {
  const blob = await makePng(r);
  const a = h('a', { href: URL.createObjectURL(blob), download: `dota-wrapped-${r.year}.png` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const pageLink = (r, demo) => (demo ? `${location.origin}${location.pathname}?demo=1` : `${location.origin}${location.pathname}#id=${r.profile.id}`);

export function shareSlide(r, app) {
  const link = pageLink(r, app.demo);
  const text = `My Dota Wrapped ${r.year}: ${r.identity.title} — ${r.identity.type}. ${fmt(r.played.hours)} hours, ${fmt(r.played.matches)} matches.`;
  const status = h('p', { class: 'note', role: 'status' });
  const say = (msg) => { status.textContent = msg; };

  const card = buildCard(r);
  card.classList.add('scaled');
  const preview = h('div', { class: 'share-preview' }, card);
  const fit = () => { fitCard(card); card.style.transform = `scale(${preview.clientWidth / C.SHARE_SIZE.width})`; };
  if (window.ResizeObserver) new ResizeObserver(fit).observe(preview); else requestAnimationFrame(fit);

  const open = (url) => window.open(url, '_blank', 'noopener,noreferrer');
  return h('div', { class: 'slide' },
    preview,
    h('div', { class: 'share-actions' },
      h('button', { class: 'btn small', type: 'button', onclick: async (e) => {
        const btn = e.currentTarget; // currentTarget is null again after the first await
        btn.disabled = true;
        say('Making your image…');
        try { await downloadPng(r); say('Saved. Check your downloads.'); } catch { say('Could not make the image. Take a screenshot of the card instead.'); }
        btn.disabled = false;
      } }, 'Download image'),
      h('button', { class: 'btn small ghost', type: 'button', onclick: async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        say('Making your image…');
        // The PNG goes in as a promise so Safari still counts this as the click's own copy.
        try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': makePng(r) })]); say('Image copied. Paste it anywhere.'); } catch { say('Could not copy the image here. Use Download image instead.'); }
        btn.disabled = false;
      } }, 'Copy image'),
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`) }, 'Share on X'),
      h('button', { class: 'btn small ghost', type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(link); say('Link copied.'); } catch { say(`Copy this link: ${link}`); }
      } }, 'Copy link')),
    status,
    h('div', { class: 'row wrap' },
      !app.demo && h('button', { class: 'btn small ghost', type: 'button', onclick: () => app.refresh() }, 'Refresh my matches'),
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => app.back() }, 'Make your own Wrapped')));
}
