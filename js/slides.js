// The 20 slides and the Instagram-Stories style player. A slide with no data is skipped, never blank.
// SLIDES entries: { id, title, why, available(report), render(report, app) -> element }
//   `why` is what a skipped slide is missing; the All-slides view shows it.

import * as C from './config.js';
import * as S from './stats.js';
import { h, fmt, pct, shortDate, dayLabel, clock, hoursText, kda, hourLabel, avatar, portrait, rankIcon, itemIcon } from './dom.js';
import { shareSlide } from './share.js';
import { TIERS } from '../data/achievements.js';

// ---------------------------------------------------------------- shared bits
const heroName = (r, id) => S.heroName(r.constants, id);
const when = (ts) => h('time', {}, shortDate(ts)); // dates never count up
const winText = (win) => h('span', { class: win ? 'win' : 'loss' }, win ? 'Win' : 'Loss');
const wrClass = (wr) => (wr >= 0.5 ? 'win' : 'loss');
// Explanations stay folded behind a small "i" so a slide shows numbers first, words only on request.
const note = (...t) => h('details', { class: 'how' }, h('summary', { 'aria-label': 'How is this counted?' }, 'i'), h('p', {}, ...t));
const card = (...kids) => h('div', { class: 'card' }, ...kids);
const stat = (value, label) => h('div', { class: 'stat' }, h('b', {}, value), h('span', {}, label));
// A slide opens with its headline; the small label only stands in when there is no headline.
const slide = (kicker, title, ...body) => h('div', { class: 'slide' }, title ? h('h2', {}, title) : h('div', { class: 'kicker' }, kicker), ...body);
const matchLink = (id, label = 'Match') => h('a', { href: S.matchUrl(id), target: '_blank', rel: 'noopener noreferrer' }, label);
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;
const MODE_LABELS = { standard: 'Standard', ranked: 'Ranked', normal: 'Normal', turbo: 'Turbo', all: 'All' };
const MODE_NOTES = {
  standard: 'Standard: every game except Turbo, bot and event games.',
  ranked: 'Ranked: ranked lobbies only.',
  normal: 'Normal: unranked lobbies, no Turbo.',
  turbo: 'Turbo: Turbo games only. Percentile badges are hidden because the benchmarks are for normal-length games.',
  all: 'All: every game together, Turbo, bot and event games included. Percentile badges are hidden because the benchmarks are for normal-length games.',
};
const allModes = () => h('span', { class: 'pill' }, 'all modes');

function matchList(rows) {
  if (!rows.length) return h('p', { class: 'sub' }, 'No matches.');
  return h('div', {}, rows.map((m) => h('div', { class: 'match' },
    winText(S.isWin(m)),
    h('span', { class: 'grow' }, `${shortDate(m.start_time)}, ${kda(m)}, ${clock(m.duration)}`),
    matchLink(m.match_id))));
}

function bar(share, cls = '') {
  const i = h('i');
  i.style.width = `${Math.max(0, Math.min(100, share * 100))}%`;
  return h('div', { class: `bar ${cls}` }, i);
}

// Columns of win rate. Buckets with fewer than MIN_GAMES games are drawn dim: too few to trust.
function columns(buckets, label, describe) {
  const cols = h('div', { class: 'cols', role: 'img', 'aria-label': describe });
  for (const b of buckets) {
    const i = h('i', { class: b.games >= C.MIN_GAMES ? '' : 'dim', title: `${label(b.key, true)}: ${b.games ? pct(b.winRate) : 'no games'} (${b.games} games)` });
    i.style.height = b.games ? `${Math.max(4, b.winRate * 100)}%` : '2px';
    cols.append(h('div', {}, i));
  }
  return h('div', {}, cols, h('div', { class: 'cols-labels', 'aria-hidden': 'true' }, buckets.map((b) => h('span', {}, label(b.key)))));
}

function sparkline(values) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 300 56');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Average lobby rank by month');
  const ys = values.map((v) => v.y);
  const lo = Math.min(...ys);
  const span = Math.max(1, Math.max(...ys) - lo);
  const pts = values.map((v) => `${6 + (v.x / 11) * 288},${50 - ((v.y - lo) / span) * 44}`).join(' ');
  const line = document.createElementNS(ns, 'polyline');
  line.setAttribute('points', pts);
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', 'currentColor');
  line.setAttribute('stroke-width', '3');
  line.setAttribute('stroke-linejoin', 'round');
  line.setAttribute('stroke-linecap', 'round');
  svg.append(line);
  svg.style.color = 'var(--accent)';
  svg.style.width = '100%';
  return svg;
}

function infoToggle(text) {
  const box = h('div', { class: 'info-text', hidden: true }, text);
  const btn = h('button', { class: 'info', type: 'button', 'aria-label': 'How is this calculated?', 'aria-expanded': 'false' }, 'i');
  btn.addEventListener('click', () => {
    box.hidden = !box.hidden;
    btn.setAttribute('aria-expanded', String(!box.hidden));
  });
  return [btn, box];
}

const RATING_INFO = 'Estimated from your GPM, XPM, damage, kills and healing compared with OpenDota benchmarks for this hero. '
  + 'A stat the typical player of that hero never produces (like a carry\'s healing) is left out. Not an official ranking.';

// ---------------------------------------------------------------- slide 5: top heroes
function heroRow(r, hero, app) {
  const name = heroName(r, hero.hero_id);
  const [infoBtn, infoBox] = infoToggle(RATING_INFO);
  const rating = hero.rating;
  const main = h('button', { class: 'row row-main', type: 'button',
    'aria-label': `${name}: ${hero.games} games, ${pct(hero.winRate)} win rate. Show the matches.`,
    onclick: () => app.popup(`${name}: ${hero.games} matches`, matchList(S.heroMatches(r.view, hero.hero_id))) },
  portrait(r.constants, hero.hero_id),
  h('div', { class: 'grow' }, h('div', { class: 'name' }, name), h('div', { class: 'sub' }, `${hero.games} games, ${pct(hero.share)} of your matches`)),
  stat(h('span', { class: wrClass(hero.winRate) }, pct(hero.winRate)), 'win rate'));
  return h('div', { class: 'hero-row' }, main,
    h('div', { class: 'note' }, `K/D/A ${fmt(hero.avg.kills, 1)} / ${fmt(hero.avg.deaths, 1)} / ${fmt(hero.avg.assists, 1)}`),
    rating && h('div', { class: 'row wrap' },
      h('span', { class: 'badge' }, `Top ${rating.best.topPct}% ${rating.best.label}`),
      h('span', { class: 'badge purple' }, `Top ${rating.overall.topPct}% overall`),
      infoBtn),
    rating && infoBox);
}

function heroesSlide(r, app) {
  const shown = r.heroes.slice(0, app.expanded ? C.TOP_HEROES_EXPANDED : C.TOP_HEROES);
  const waiting = r.ratingsOn && shown.some((x) => !x.rating && x.games >= C.MIN_GAMES) && app.loadingBenchmarks;
  return slide('Your heroes', `Your best ${shown.length} heroes`,
    ...shown.map((x) => heroRow(r, x, app)),
    r.heroes.length > C.TOP_HEROES && h('button', { class: 'round-btn', type: 'button', 'aria-label': app.expanded ? 'Show best 5' : 'Show best 10',
      onclick: () => app.toggleExpanded() }, app.expanded ? '−' : '+'),
    waiting && h('p', { class: 'note' }, 'Loading percentiles…'),
    !r.ratingsOn && note(MODE_NOTES[r.mode]),
    note('Heroes need 5+ games and are ranked by win rate adjusted for sample size: (wins + 2.5) ÷ (games + 5). The win rate shown is your real one. Percentiles use non-Turbo games only.'));
}

// ---------------------------------------------------------------- slide 6: cursed, nemesis, ally
function cursedSlide(r, app) {
  const { nemesis, ally } = r.nemesisAlly;
  const heroLine = (title, x, text, onTap) => h('button', { class: 'hero-row', type: 'button', onclick: onTap, 'aria-label': `${title}: ${heroName(r, x.hero_id)}. Show details.` },
    title && h('div', { class: 'kicker' }, title),
    h('div', { class: 'row' }, portrait(r.constants, x.hero_id), h('div', { class: 'grow' }, h('div', { class: 'name' }, heroName(r, x.hero_id)), h('div', { class: 'sub' }, text)),
      stat(h('span', { class: wrClass(x.winRate) }, pct(x.winRate)), 'win rate')));
  const pair = (x, verb) => () => app.popup(`${heroName(r, x.hero_id)}`, h('div', {},
    h('p', {}, `${verb} ${heroName(r, x.hero_id)}: ${x.wins} wins and ${x.games - x.wins} losses in ${x.games} games (${pct(x.winRate)}).`),
    note('This comes from OpenDota hero totals for all modes, so there is no match list to show.')));
  return slide('The other side', 'Cursed heroes, nemesis and best ally',
    r.cursed.length > 0 && h('div', { class: 'cursed' }, h('div', { class: 'kicker' }, 'Cursed heroes'),
      ...r.cursed.map((x) => heroLine(null, x, `${x.games} games`, () => app.popup(`${heroName(r, x.hero_id)}: ${x.games} matches`, matchList(S.heroMatches(r.view, x.hero_id)))))),
    nemesis && heroLine('Nemesis', nemesis, `${nemesis.wins} wins in ${nemesis.games} games against it`, pair(nemesis, 'Against')),
    ally && heroLine('Best ally', ally, `${ally.wins} wins in ${ally.games} games with it on your team`, pair(ally, 'With')),
    h('div', { class: 'row wrap' }, allModes(), note('Nemesis and best ally come from OpenDota hero totals, which are not split by mode. Needs 5+ games.')));
}

// ---------------------------------------------------------------- slide 9: modes + ranked
function modesSlide(r) {
  const rk = r.ranked;
  const list = (rows) => rows.slice(0, 6).map((x) => h('div', {}, h('div', { class: 'row spread' }, h('span', {}, x.label), h('span', { class: wrClass(x.winRate) }, `${pct(x.winRate)}, ${fmt(x.games)} games`)), bar(x.share)));
  const tierY = (t) => S.tierOrd(t);
  return slide('How you play', 'Game modes and your ranked year',
    rk.current && card(h('div', { class: 'row' }, rankIcon(rk.current.tier), h('div', {}, h('div', { class: 'sub' }, 'Now'), h('b', { class: 'big-b' }, rk.current.name)))),
    rk.journey && card(h('div', { class: 'kicker' }, 'Lobby journey'),
      h('div', {}, `${rk.journey.from.month}: ${rk.journey.from.name} lobbies → ${rk.journey.to.month}: ${rk.journey.to.name} lobbies`),
      sparkline(rk.months.map((m) => ({ x: m.month, y: tierY(m.tier) }))),
      note('The median average medal of your ranked lobbies each month. It follows the real climb, including Double Downs and calibration.')),
    rk.mmr && card(h('div', { class: 'sub' }, 'Estimated MMR change'), h('b', { class: `big-b ${rk.mmr.change >= 0 ? 'win' : 'loss'}` }, signed(rk.mmr.change)),
      note("Estimated. Based on ranked wins minus losses, about 25 each. Doesn't include Double Downs, calibration, or games played while public data was off. Valve doesn't share real MMR history.")),
    h('div', { class: 'kicker' }, 'Game modes'), ...list(r.modes.modes),
    h('div', { class: 'kicker' }, 'Lobby types'), ...list(r.modes.lobbies));
}

// ---------------------------------------------------------------- slide 10: habits
function habitsSlide(r) {
  const hb = r.habits;
  const line = (label, b) => b && h('div', { class: 'row spread' }, h('span', {}, label), h('span', {}, h('span', { class: wrClass(b.winRate) }, pct(b.winRate)), `, ${b.games} games`));
  const hourLabelFn = (k, full) => (full ? hourLabel(k) : k % 6 === 0 ? String(k) : '');
  const dayShort = C.WEEKDAYS.map((d) => d[0]);
  const monthShort = C.MONTHS.map((m) => m[0]);
  const both = hb.solo.games >= C.MIN_GAMES || hb.party.games >= C.MIN_GAMES;
  return slide('Your habits', 'When and how you win',
    card(h('div', { class: 'kicker' }, 'By hour of day (your local time)'),
      columns(hb.hour.buckets, hourLabelFn, `Win rate by hour. Best ${hb.hour.best ? hourLabel(hb.hour.best.key) : 'none'}.`),
      hb.hour.best && h('div', { class: 'row spread' }, h('span', {}, 'Best hour'), h('span', {}, hourLabel(hb.hour.best.key), ', ', h('span', { class: wrClass(hb.hour.best.winRate) }, pct(hb.hour.best.winRate)))),
      hb.hour.worst && h('div', { class: 'row spread' }, h('span', {}, 'Worst hour'), h('span', {}, hourLabel(hb.hour.worst.key), ', ', h('span', { class: wrClass(hb.hour.worst.winRate) }, pct(hb.hour.worst.winRate))))),
    card(h('div', { class: 'kicker' }, 'By weekday'),
      columns(hb.weekday.buckets, (k, full) => (full ? C.WEEKDAYS[k] : dayShort[k]), 'Win rate by weekday.'),
      hb.weekday.best && h('div', {}, `Best: ${C.WEEKDAYS[hb.weekday.best.key]} (${pct(hb.weekday.best.winRate)})`),
      hb.weekday.worst && h('div', {}, `Worst: ${C.WEEKDAYS[hb.weekday.worst.key]} (${pct(hb.weekday.worst.winRate)})`)),
    card(h('div', { class: 'kicker' }, 'By month'),
      columns(hb.month.buckets, (k, full) => (full ? C.MONTHS[k] : monthShort[k]), 'Win rate by month.'),
      hb.month.best && h('div', {}, `Best: ${C.MONTHS[hb.month.best.key]} (${pct(hb.month.best.winRate)})`),
      hb.month.worst && h('div', {}, `Worst: ${C.MONTHS[hb.month.worst.key]} (${pct(hb.month.worst.winRate)})`)),
    both && card(h('div', { class: 'kicker' }, 'Solo or party'), line('Solo', hb.solo), line('Party', hb.party),
      note(`From ${fmt(hb.partyKnown)} of your ${fmt(r.count)} matches: OpenDota doesn't record the party size for the rest.`)),
    hb.server && card(h('div', { class: 'sub' }, 'Main server'), h('b', {}, hb.server.name), note(`${fmt(hb.server.games)} games`)),
    note('Dim bars have fewer than 5 games and are not ranked.'));
}

// ---------------------------------------------------------------- the slide list
export const SLIDES = [
  {
    id: 'intro', title: 'Intro', why: '', available: () => true,
    render(r, app) {
      const name = r.profile.name ?? 'Player';
      const today = new Date(r.today).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
      return h('div', { class: 'slide' },
        h('div', { class: 'row' }, avatar(r.profile.avatar, name, true), h('div', {}, h('div', { class: 'kicker' }, `Dota Wrapped ${r.year}`), h('h2', {}, name))),
        h('div', { class: 'row wrap' },
          app.autoTurbo && r.mode === 'turbo' && h('span', { class: 'pill accent' }, 'Turbo mode'),
          r.count > 0 && h('span', { class: 'pill' }, `${fmt(r.count)} matches`),
          r.habits?.server && h('span', { class: 'pill' }, `Main server: ${r.habits.server.name}`)),
        r.count === 0 && h('p', { class: 'sub' }, 'No matches in this mode. Pick another mode above.'),
        h('p', { class: 'note' }, 'Based on your public matches on OpenDota, up to ', h('time', {}, today), '. Matches played while Expose Public Match Data was off, or very recent ones, may be missing.'),
        app.demo && h('p', { class: 'note' }, 'Sample data, not a real player.'),
        h('p', { class: 'note' }, 'Tap to continue'));
    },
  },
  {
    id: 'first', title: 'First match', why: 'no matches', available: (r) => !!r.first,
    render(r) {
      const { match: m, win } = r.first;
      return slide('Where it started', `Your first match of ${r.year}`,
        portrait(r.constants, m.hero_id, true),
        h('div', { class: 'hero-name' }, heroName(r, m.hero_id)),
        h('p', { class: 'sub' }, winText(win), ' on ', when(m.start_time)),
        h('div', { class: 'grid2' }, stat(kda(m), 'kills / deaths / assists'), stat(fmt(m.gold_per_min), 'gold per minute')),
        matchLink(m.match_id, 'View match'));
    },
  },
  {
    id: 'time', title: 'Time played', why: 'no matches', available: (r) => !!r.played,
    render(r) {
      const t = r.played;
      const c = r.comparison;
      return slide('This year you spent', null,
        h('div', { class: 'hero-num' }, fmt(t.hours, t.hours < 10 ? 1 : 0)),
        h('p', { class: 'sub' }, `hours in ${fmt(t.matches)} matches${t.days >= 1 ? `, ${fmt(t.days, 1)} full days` : ''}`),
        c && h('p', {}, `You could have ${c.verb} ${c.name} ${c.count > 1 ? `${fmt(c.count)} times` : 'once'} instead.`),
        r.busiest && card(h('div', { class: 'kicker' }, 'Busiest day'), h('b', {}, h('time', {}, dayLabel(r.busiest.date))),
          h('div', { class: 'sub' }, `${r.busiest.matches} matches, ${hoursText(r.busiest.seconds / 3600)}, ${pct(r.busiest.winRate)} wins`)),
        card(h('div', { class: 'kicker' }, 'Spent dead, estimated'), h('b', {}, `about ${fmt(r.dead.hours, r.dead.hours < 10 ? 1 : 0)} hours`),
          note(`Estimated: your deaths × about ${C.RESPAWN_SECONDS.normal} s of respawn (${C.RESPAWN_SECONDS.turbo} s in Turbo). OpenDota has no total for this.`)));
    },
  },
  {
    id: 'totals', title: 'Totals', why: 'no matches', available: (r) => !!r.totals,
    render(r) {
      const t = r.totals;
      return slide('The numbers', 'Your year in totals',
        h('div', { class: 'grid2' },
          stat(fmt(t.kills), `kills, ${fmt(t.perMatch.kills, 1)} per match`),
          stat(fmt(t.deaths), `deaths, ${fmt(t.perMatch.deaths, 1)} per match`),
          stat(fmt(t.assists), `assists, ${fmt(t.perMatch.assists, 1)} per match`),
          stat(fmt(t.kda, 2), 'KDA'),
          stat(fmt(t.heroDamage), `hero damage, ${fmt(t.heroDamagePerMin)} per minute`),
          stat(fmt(t.towerDamage), `tower damage, ${fmt(t.towerDamagePerMin)} per minute`),
          stat(fmt(t.healing), `healing, ${fmt(t.healingPerMin)} per minute`),
          stat(`${fmt(t.avgGpm)} / ${fmt(t.avgXpm)}`, 'average GPM / XPM'),
          stat(fmt(t.totalGold), 'gold earned'),
          stat(fmt(t.totalXp), 'XP earned'),
          stat(fmt(t.lastHits), `last hits, ${fmt(t.lastHitsPerMatch)} per match`),
          stat(fmt(t.denies), `denies, ${fmt(t.deniesPerMatch, 1)} per match`)),
        (r.items.favorite || r.items.neutral) && card(h('div', { class: 'kicker' }, 'Favorite items'),
          ...[['Item', r.items.favorite], ['Neutral item', r.items.neutral]].filter(([, x]) => x).map(([label, x]) => h('div', { class: 'row' }, itemIcon(x), h('div', {}, h('b', {}, x.name), h('div', { class: 'note' }, `${label}: in your final inventory ${fmt(x.count)} times`))))),
        note('KDA = (kills + assists) ÷ max(deaths, 1). Gold and XP are your per-minute averages × minutes played. Per-minute values divide by total minutes played.'));
    },
  },
  { id: 'heroes', title: 'Best heroes', why: 'no hero with 5+ games', available: (r) => r.heroes?.length > 0, render: heroesSlide },
  {
    id: 'cursed', title: 'Cursed, nemesis, ally', why: 'no hero with 5+ games',
    available: (r) => r.cursed?.length > 0 || r.nemesisAlly?.nemesis || r.nemesisAlly?.ally, render: cursedSlide,
  },
  {
    id: 'roles', title: 'Roles and lanes', why: `needs ${C.MIN_PARSED}+ parsed matches`, available: (r) => !!r.roles,
    render(r) {
      const ro = r.roles;
      return slide('Your lanes', `You mostly play ${ro.favorite.label.toLowerCase()}`,
        ...ro.rows.map((x) => card(h('div', { class: 'row spread' }, h('b', {}, x.label), h('span', { class: wrClass(x.winRate) }, `${pct(x.winRate)}, ${x.games} games`)), bar(x.share),
          h('div', { class: 'row wrap' }, x.heroes.map((hh) => h('span', { class: 'row' }, portrait(r.constants, hh.hero_id), h('span', { class: 'sub' }, `${heroName(r, hh.hero_id)} (${hh.games})`)))))),
        note(`From ${ro.parsedGames} parsed games. OpenDota only knows the lane for matches it parsed (replay analysed).`));
    },
  },
  {
    id: 'journey', title: 'Main hero journey', why: 'no hero with 5+ games', available: (r) => !!r.journey,
    render(r) {
      const j = r.journey;
      const max = Math.max(1, ...j.months.map((m) => m.games));
      const cols = h('div', { class: 'cols', role: 'img', 'aria-label': `Games on ${heroName(r, j.hero_id)} per month` });
      for (const m of j.months) {
        const i = h('i', { class: m.games >= C.MIN_GAMES ? '' : 'dim', title: `${m.label}: ${m.games} games${m.games ? `, ${pct(m.winRate)} wins` : ''}` });
        i.style.height = m.games ? `${Math.max(6, (m.games / max) * 100)}%` : '2px';
        cols.append(h('div', {}, i));
      }
      const best = j.months.filter((m) => m.games >= C.MIN_GAMES).sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0];
      return slide('Your main', `${heroName(r, j.hero_id)}, month by month`,
        h('div', { class: 'row' }, portrait(r.constants, j.hero_id, true), h('div', {}, h('b', {}, `${j.main.games} games`), h('div', { class: wrClass(j.main.winRate) }, `${pct(j.main.winRate)} win rate`))),
        card(cols, h('div', { class: 'cols-labels', 'aria-hidden': 'true' }, j.months.map((m) => h('span', {}, m.label[0])))),
        best && h('p', {}, `Best month: ${best.label}, ${pct(best.winRate)} over ${best.games} games.`),
        note('Bar height is games played that month. Dim bars have fewer than 5 games.'));
    },
  },
  { id: 'modes', title: 'Game modes and ranked', why: 'no matches', available: (r) => r.modes?.modes.length > 0, render: modesSlide },
  { id: 'habits', title: 'Habits', why: 'no matches', available: (r) => !!r.habits, render: habitsSlide },
  {
    id: 'sides', title: 'Radiant vs Dire', why: 'needs games on both sides', available: (r) => r.sides?.radiant.games > 0 && r.sides?.dire.games > 0,
    render(r) {
      const s = r.sides;
      const side = (label, x) => card(h('div', { class: 'row spread' }, h('b', {}, label), h('span', { class: wrClass(x.winRate) }, `${pct(x.winRate, 1)} wins`)), bar(x.share), h('div', { class: 'sub' }, `${fmt(x.games)} matches, ${pct(x.share)} of your games`));
      const even = Math.abs(s.gap) < 0.0005; // rounds to 0.0 points
      return slide('Which side', even ? 'Same win rate on both sides' : s.gap > 0 ? 'You win more as Radiant' : 'You win more as Dire',
        side('Radiant', s.radiant), side('Dire', s.dire),
        h('p', {}, even ? 'No gap between Radiant and Dire.' : s.gap > 0
          ? `Radiant: +${(s.gap * 100).toFixed(1)} points compared to Dire`
          : `Dire: +${(-s.gap * 100).toFixed(1)} points compared to Radiant`),
        note('The gap is the difference in win rate, in percentage points.'));
    },
  },
  {
    id: 'streaks', title: 'Streaks and tilt', why: 'no streaks', available: (r) => !!(r.streaks?.win || r.streaks?.loss),
    render(r) {
      const st = r.streaks;
      const dates = (x) => (x.from === x.to ? when(x.from) : [when(x.from), ' to ', when(x.to)]);
      const t = r.tilt;
      return slide('Streaks', 'Hot streaks and tilt',
        st.win && card(h('div', { class: 'kicker' }, 'Longest win streak'), h('div', { class: 'hero-num win' }, st.win.length), h('div', { class: 'sub' }, dates(st.win))),
        st.loss && card(h('div', { class: 'kicker' }, 'Longest loss streak'), h('div', { class: 'hero-num loss' }, st.loss.length), h('div', { class: 'sub' }, dates(st.loss))),
        t && card(h('div', { class: 'kicker' }, 'Tilt tax'),
          h('div', {}, `Right after a loss: ${pct(t.winRate)} wins. Overall: ${pct(t.overall)}.`),
          Math.abs(t.diff) < 0.02 ? h('b', {}, 'No real tilt: about the same either way') // under 2 points is noise
            : h('b', { class: t.diff > 0 ? 'win' : 'loss' }, t.diff > 0 ? `No tilt: +${(t.diff * 100).toFixed(1)} points` : `Tilt tax: ${(t.diff * 100).toFixed(1)} points`),
          note('A game counts when it starts within 60 minutes after your previous (lost) game ended. Needs 5+ games.')));
    },
  },
  {
    id: 'bests', title: 'Personal bests', why: 'no records', available: (r) => r.bests && [...r.bests.standard, ...r.bests.turbo].some((x) => x.value != null),
    render(r) {
      const cell = (x) => (x.value == null ? h('td', {}, '–') : h('td', {},
        h('b', {}, x.field === 'duration' ? clock(x.value) : fmt(x.value)), h('div', { class: 'note' }, `${heroName(r, x.match.hero_id)}, ${kda(x.match)}, `, winText(x.win)),
        h('div', { class: 'note' }, when(x.match.start_time), ', ', matchLink(x.match.match_id, 'open'))));
      return slide('Records', 'Personal bests',
        h('table', { class: 'table' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Non-Turbo'), h('th', {}, 'Turbo'))),
          h('tbody', {}, r.bests.standard.map((x, i) => h('tr', {}, h('th', { scope: 'row' }, x.label), cell(x), cell(r.bests.turbo[i]))))),
        note('Non-Turbo follows the Ranked/Normal filter. Turbo numbers are much higher because gold and XP flow faster.'));
    },
  },
  {
    id: 'achievements', title: 'Achievements', why: 'none earned yet', available: (r) => r.achievements?.length > 0,
    render(r, app) {
      const list = r.achievements;
      const tally = TIERS.map((t, i) => [t, i, list.filter((a) => a.tier === i).length]).filter(([, , n]) => n).reverse();
      // Tapping a badge shows its whole ladder, with the tier you reached marked.
      const ladder = (a) => h('div', {},
        h('p', {}, a.what),
        h('div', { class: 'ladder' }, TIERS.map((t, i) => a.tiers[i] != null && h('div', { class: `rung t${i}${i === a.tier ? ' reached' : ''}` },
          h('span', { class: 'tier-name' }, t), h('span', {}, `${a.lower ? 'under ' : ''}${fmt(a.tiers[i])} ${a.unit}`)))),
        h('p', {}, `You: ${fmt(a.value)} ${a.unit}`),
        a.match && matchLink(a.match.match_id, 'See the game'));
      return slide('Badges', `${list.length} badges earned`,
        h('div', { class: 'row wrap' }, tally.map(([t, i, n]) => h('span', { class: `tier-pill t${i}` }, `${n} ${t}`))),
        h('div', { class: 'ach-grid' }, list.map((a) => h('button', { class: `ach t${a.tier}`, type: 'button', 'aria-label': `${a.name}: ${a.tierName}, ${fmt(a.value)} ${a.unit}. Show all tiers.`, onclick: () => app.popup(a.name, ladder(a)) },
          h('span', { class: 'tier-name' }, a.tierName),
          h('b', { class: 'ach-name' }, a.name),
          h('span', { class: 'ach-value' }, `${fmt(a.value)} ${a.unit}`),
          h('span', { class: 'ach-next' }, a.next != null ? `next: ${fmt(a.next)}` : 'top tier')))),
        note('Six tiers per badge: Common, Uncommon, Rare, Epic, Legendary and One of One. You get the highest one you reached. Gold, XP and farm badges only count normal (non-Turbo) games. Tap a badge to see every tier.'));
    },
  },
  {
    id: 'boast', title: 'Boast and roast', why: 'not enough data', available: (r) => !!(r.boastRoast?.boast || r.boastRoast?.roast),
    render(r) {
      const { boast, roast } = r.boastRoast;
      const box = (kicker, x, cls) => x && card(h('div', { class: `kicker ${cls}` }, kicker), h('h2', {}, x.text), h('div', { class: 'sub' }, x.sub), x.match && matchLink(x.match.match_id));
      return slide('Be honest', 'Boast and roast', box('Boast', boast, 'win'), box('Roast', roast, 'loss'));
    },
  },
  {
    id: 'parsed', title: 'Parsed extras', why: `needs ${C.MIN_PARSED}+ parsed matches`, available: (r) => !!r.parsed,
    render(r) {
      const p = r.parsed;
      return slide('Extra detail', 'What the replays say',
        card(h('div', {}, `From ${p.parsed} parsed matches (${pct(p.share)})`), note('Only matches OpenDota has analysed have this detail. Counts every mode.')),
        p.words.length > 0 && card(h('div', { class: 'kicker' }, 'Your most-typed words'), h('div', { class: 'row wrap' }, p.words.map((w) => h('span', { class: 'pill' }, `${w.word} ×${w.count}`)))),
        h('div', { class: 'grid2' },
          stat(`${fmt(p.stunSeconds / 60, 1)} min`, 'enemy stun time'), stat(fmt(p.towers), 'towers destroyed'),
          stat(fmt(p.neutrals), 'neutral creeps killed'), stat(fmt(p.couriers), 'couriers killed'),
          stat(fmt(p.observers), 'observer wards bought'), stat(fmt(p.sentries), 'sentry wards bought'),
          stat(fmt(p.pings), 'map pings')),
        note('Chat words skip very short and filler words. Totals cover parsed matches only.'));
    },
  },
  {
    id: 'party', title: 'Wrapped Party', why: 'no regular teammates', available: (r) => !!r.party,
    render(r) {
      const p = r.party;
      const duo = (f) => h('div', { class: 'duo' }, avatar(r.profile.avatar, r.profile.name), '+', avatar(f.peer.avatarfull, f.peer.personaname));
      const cardFor = (title, f, text, extra) => f && card(h('div', { class: 'kicker' }, title), duo(f), h('b', {}, f.peer.personaname ?? `Player ${f.peer.account_id}`), h('div', { class: 'sub' }, text), extra);
      return h('div', { class: 'slide' }, h('h2', {}, 'The people you queue with'),
        h('div', { class: 'cards-party' },
          cardFor('Ride or Die', p.rideOrDie, `${p.rideOrDie.games} games together`),
          cardFor('Lucky Charm', p.luckyCharm, p.luckyCharm && `${pct(p.luckyCharm.winRate)} win rate together over ${p.luckyCharm.games} games`),
          cardFor('Stop Queuing With', p.stopQueuing, p.stopQueuing && `Only ${pct(p.stopQueuing.winRate)} win rate together over ${p.stopQueuing.games} games`),
          cardFor('Marathon', p.marathon, p.marathon && `${clock(p.marathon.longest.duration)} longest game together`, p.marathon && matchLink(p.marathon.longest.match_id)),
          cardFor('Tilt Enabler', p.tiltEnabler, p.tiltEnabler && [`${p.tiltEnabler.lossStreak.length} losses in a row together, from `, when(p.tiltEnabler.lossStreak.from)])),
        h('div', { class: 'row wrap' }, allModes(), note('Counts games where the friend was on your team. Win-rate cards need 5+ games together.')));
    },
  },
  {
    id: 'twin', title: 'Dota Twin', why: 'no friend hero data', available: (r) => !!r.twin,
    render(r) {
      const t = r.twin;
      return slide('Dota Twin', `${t.peer.personaname ?? 'Your friend'} plays like you`,
        h('div', { class: 'duo' }, avatar(r.profile.avatar, r.profile.name, true), h('div', { class: 'hero-num' }, `${t.percent}%`), avatar(t.peer.avatarfull, t.peer.personaname, true)),
        h('p', { class: 'sub' }, 'hero pool match'),
        t.shared.length > 0 && card(h('div', { class: 'kicker' }, 'Heroes you both play'), ...t.shared.map((x) => h('div', { class: 'row' }, portrait(r.constants, x.hero_id), h('span', { class: 'grow' }, heroName(r, x.hero_id)), h('span', { class: 'sub' }, `${x.mine} vs ${x.theirs} games`)))),
        h('div', { class: 'row wrap' }, allModes(), note('Cosine similarity of how many games each of you played on each hero, among your top friends. 100% would be an identical hero pool.')));
    },
  },
  {
    id: 'machine', title: 'Time Machine', why: `needs ${C.MIN_GAMES}+ matches in the same period last year`, available: (r) => !!r.timeMachine,
    render(r) {
      const tm = r.timeMachine;
      const { current: c, previous: p } = tm;
      const end = new Date(tm.year, tm.range.month, tm.range.day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
      const arrow = (a, b) => (typeof a !== 'number' || typeof b !== 'number' || a === b ? h('span', {}, '–') : a > b ? h('span', { class: 'up' }, '▲') : h('span', { class: 'down' }, '▼'));
      const rows = [
        ['Hours', (x) => fmt(x.hours, x.hours < 10 ? 1 : 0), 'hours'], ['Matches', (x) => fmt(x.matches), 'matches'], ['Win rate', (x) => pct(x.winRate, 1), 'winRate'],
        ['KDA', (x) => fmt(x.kda, 2), 'kda'], ['GPM', (x) => fmt(x.gpm), 'gpm'], ['Main hero', (x) => (x.mainHero == null ? '–' : heroName(r, x.mainHero)), null],
        ['Est. MMR change', (x) => (x.mmr == null ? '–' : signed(x.mmr)), 'mmr'],
      ];
      return slide('Time Machine', `${tm.year} vs ${tm.year - 1}`,
        h('table', { class: 'table' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, String(tm.year - 1)), h('th', {}, String(tm.year)), h('th', {}, ''))),
          h('tbody', {}, rows.map(([label, f, key]) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, f(p)), h('td', {}, h('b', {}, f(c))), h('td', {}, key ? arrow(c[key], p[key]) : ''))))),
        h('p', { class: 'sub' }, tm.range.ended ? 'Full year, both years' : h('time', {}, `Jan 1 to ${end}, both years`)),
        note(`Uses the ${MODE_LABELS[r.mode]} filter for both years. The MMR figure is the same wins-minus-losses estimate as on the ranked slide.`));
    },
  },
  {
    id: 'identity', title: 'Your year in one line', why: 'no matches', available: (r) => r.count > 0 && !!r.identity,
    render(r) {
      return h('div', { class: 'slide identity' },
        h('div', { class: 'identity-title' }, r.identity.title),
        h('div', { class: 'identity-type' }, r.identity.type),
        r.identity.quote && h('p', { class: 'identity-quote' }, `“${r.identity.quote}”`),
        h('div', { class: 'row wrap' },
          r.loyalty && h('span', { class: 'pill' }, `${r.loyalty.label}, ${pct(r.loyalty.share)} on ${heroName(r, r.loyalty.hero_id)}`),
          r.era && h('span', { class: 'pill' }, r.era.name),
          h('span', { class: 'pill' }, `${fmt(r.played.hours, r.played.hours < 10 ? 1 : 0)} hours`)),
        note('Picked from your standout stats this year: the title (and its quote) from one, the player type from another.'));
    },
  },
  { id: 'share', title: 'Your Wrapped card', why: '', available: (r) => r.count > 0, render: shareSlide },
];

// ---------------------------------------------------------------- count-up
// Numbers as they appear on screen: digit runs joined by locale separators (1,234 / 1.234,5 / 2.7).
const NUMBER = /\d+(?:[.,\u00a0\u202f]\d+)*/g;

// Writes n into the digit slots of tok, keeping its separators and decimals: ('1,234', 87) -> '87', ('2.7', 13) -> '1.3'.
export function fillNumber(tok, n) {
  const slots = tok.replace(/\D/g, '').length;
  const digits = String(Math.min(n, 10 ** slots - 1)).padStart(slots, '0');
  let i = 0;
  const filled = tok.replace(/\d/g, () => digits[i++]);
  const dec = filled.search(/\D(?=\d{1,2}$)/); // a decimal mark has 1-2 digits after it; a group mark has 3
  const whole = dec === -1 ? filled : filled.slice(0, dec);
  return whole.replace(/^[0\D]+(?=\d)/, '') + (dec === -1 ? '' : filled.slice(dec));
}

// Every number in the slide's text counts up from 0, except dates (<time>), badges, links, clock times and years. Hero rows are buttons, so buttons are not skipped.
function countUp(root) {
  const skip = 'time, a, details, .share-preview, .badge'; // "Top 9%" badges read better standing still
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (t) => (t.parentElement.closest(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const jobs = [];
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const text = t.nodeValue;
    const parts = [...text.matchAll(NUMBER)].filter((m) => {
      const near = (text[m.index - 1] ?? '') + (text[m.index + m[0].length] ?? ''); // a number can start or end the text
      return !near.includes(':') && !/^(19|20)\d\d$/.test(m[0]) && Number(m[0].replace(/\D/g, '')) >= 2;
    });
    if (parts.length) jobs.push({ t, text, parts });
  }
  if (!jobs.length) return;
  const start = performance.now();
  let done = false;
  const write = (p) => {
    const eased = 1 - (1 - p) ** 3;
    for (const { t, text, parts } of jobs) {
      let out = '';
      let last = 0;
      for (const m of parts) {
        const target = Number(m[0].replace(/\D/g, ''));
        out += text.slice(last, m.index) + (p < 1 ? fillNumber(m[0], Math.round(target * eased)) : m[0]);
        last = m.index + m[0].length;
      }
      t.nodeValue = out + text.slice(last);
    }
  };
  const tick = (now) => {
    if (done) return;
    const p = Math.min(1, (now - start) / 650);
    write(p);
    if (p < 1) requestAnimationFrame(tick); else done = true;
  };
  write(0); // start from 0 straight away, no flash of the final numbers
  requestAnimationFrame(tick);
  // frames pause in background tabs: make sure the real numbers are always what is left on screen
  setTimeout(() => { if (!done) { done = true; write(1); } }, 900);
}

// ---------------------------------------------------------------- the player
// Each slide's glow colour: sky = overview, violet = heroes, coral = curses, emerald = ranked and summary, amber = friends.
const MOOD = { identity: 'emerald', heroes: 'violet', roles: 'violet', journey: 'violet', bests: 'violet', achievements: 'violet', cursed: 'coral', streaks: 'coral', boast: 'coral', modes: 'emerald', share: 'emerald', party: 'amber', twin: 'amber' };
// els: { story, bars, modes, who, count, slide, pauseBtn, prevBtn, nextBtn, dialog, dialogTitle, dialogBody, dialogClose }
// app: { mode, expanded, autoTurbo, demo, loadingBenchmarks, setMode, toggleExpanded, refresh, back }
export function createStory(els, app) {
  let report = null;
  let slides = [];
  let index = 0;
  let userPaused = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let holding = false;
  const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  let reading = false; // the visitor scrolled this slide: let them read before it moves on
  const isPaused = () => userPaused || holding || reading || els.dialog.open || document.hidden;
  const syncPause = () => {
    els.story.classList.toggle('paused', isPaused());
    els.pauseBtn.setAttribute('aria-pressed', String(userPaused));
    els.pauseBtn.textContent = userPaused ? 'Play' : 'Pause';
    els.pauseBtn.setAttribute('aria-label', userPaused ? 'Resume slideshow' : 'Pause slideshow');
  };

  function build() {
    slides = SLIDES.filter((s) => { try { return s.available(report); } catch { return false; } });
  }

  function paintModes() {
    els.modes.replaceChildren(...C.MODES.map((m) => h('button', { type: 'button', 'aria-pressed': String(m === app.mode), onclick: () => app.setMode(m) }, MODE_LABELS[m])));
  }

  // Redrawing the same slide (mode switch, percentiles arriving, top-10 toggle) must not restart its bar,
  // so bars are only rebuilt when the slide count changes and only re-classed when the slide changes.
  let barsAt = -1;
  function paintBars() {
    if (els.bars.children.length !== slides.length) {
      els.bars.replaceChildren(...slides.map(() => h('i')));
      barsAt = -1;
    }
    if (barsAt === index) return;
    barsAt = index;
    [...els.bars.children].forEach((b, i) => { b.className = i < index ? 'done' : i === index ? 'current' : ''; });
  }
  els.bars.addEventListener('animationend', (e) => { if (e.target === els.bars.children[index]) next(); });

  function paint() {
    const s = slides[index];
    const ctx = { ...app, popup };
    let node;
    try { node = s.render(report, ctx); } catch (e) { console.error(`Slide ${s.id} failed`, e); node = h('div', { class: 'slide' }, h('h2', {}, s.title), h('p', { class: 'sub' }, 'This slide could not be drawn.')); }
    if (s.id !== 'intro') node.prepend(h('span', { class: 'slide-badge' }, s.title));
    els.slide.replaceChildren(node);
    els.slide.setAttribute('aria-label', `${s.title}, slide ${index + 1} of ${slides.length}`);
    els.slide.scrollTop = 0;
    els.story.dataset.mood = MOOD[s.id] ?? 'sky';
    els.count.textContent = `${index + 1} / ${slides.length}`;
    els.prevBtn.disabled = index === 0;
    const last = index === slides.length - 1;
    els.nextBtn.textContent = last ? 'Watch again' : 'Next';
    els.status.textContent = `Slide ${index + 1} of ${slides.length}: ${s.title}`; // read out on Next/Back
    reading = false;
    requestAnimationFrame(markScroll);
    paintBars();
    syncPause();
    if (!calm()) celebrate(node);
  }

  // Entrance: the slide fades up once, and every number on it counts up fast.
  function celebrate(node) {
    node.classList.add('enter'); // one quick fade-up for the whole slide
    countUp(node);
  }

  function go(i, focus = true) {
    const target = Math.max(0, Math.min(slides.length - 1, i));
    if (target === index) return;
    index = target;
    paint();
    if (focus) els.slide.focus({ preventScroll: true });
  }
  function next() { if (index < slides.length - 1) go(index + 1, false); }
  const prev = () => go(index - 1);

  function popup(title, node) {
    els.dialogTitle.textContent = title;
    els.dialogBody.replaceChildren(node);
    els.dialog.showModal();
    syncPause();
  }

  // --- input: tap zones, hold to pause, keys
  const interactive = (t) => t.closest('button, a, input, summary, select, label, dialog');
  let holdTimer = 0;
  let tracking = false;
  els.slide.addEventListener('pointerdown', (e) => {
    if (interactive(e.target)) return;
    tracking = true;
    holdTimer = setTimeout(() => { holding = true; syncPause(); }, 300);
  });
  const cancelHold = () => { clearTimeout(holdTimer); tracking = false; if (holding) { holding = false; syncPause(); } };
  els.slide.addEventListener('pointercancel', cancelHold);
  els.slide.addEventListener('pointerleave', cancelHold);
  els.slide.addEventListener('pointerup', (e) => {
    clearTimeout(holdTimer);
    if (!tracking) return;
    tracking = false;
    if (holding) { holding = false; syncPause(); return; }
    if (interactive(e.target) || window.getSelection()?.toString()) return;
    const box = els.slide.getBoundingClientRect();
    if (e.clientX - box.left < box.width * 0.3) prev(); else next();
  });
  document.addEventListener('keydown', (e) => {
    if (els.story.hidden || els.dialog.open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') prev();
  });
  document.addEventListener('visibilitychange', syncPause);
  els.pauseBtn.addEventListener('click', () => { userPaused = !userPaused; syncPause(); });
  els.prevBtn.addEventListener('click', () => prev());
  els.nextBtn.addEventListener('click', () => (index === slides.length - 1 ? go(0, false) : next()));
  const markScroll = () => els.slide.classList.toggle('more', els.slide.scrollTop + els.slide.clientHeight < els.slide.scrollHeight - 8);
  els.slide.addEventListener('scroll', () => {
    markScroll();
    if (els.slide.scrollTop > 8 && !reading) { reading = true; syncPause(); }
  }, { passive: true });
  els.dialogClose.addEventListener('click', () => els.dialog.close());
  els.dialog.addEventListener('close', syncPause);
  els.dialog.addEventListener('click', (e) => { if (e.target === els.dialog) els.dialog.close(); }); // backdrop tap

  return {
    // Show the story for a report, optionally keeping the current slide (mode change, benchmarks arriving).
    show(r, { keep = false } = {}) {
      const id = keep ? slides[index]?.id : null;
      report = r;
      els.who.textContent = `${r.profile.name ?? 'Player'}'s Wrapped`;
      build();
      paintModes();
      index = Math.max(0, slides.findIndex((s) => s.id === id));
      paint();
      if (!keep) els.slide.focus({ preventScroll: true });
    },
    get skipped() { return SLIDES.filter((s) => !slides.includes(s)).map((s) => `${s.title}: ${s.why}`); },
    get shown() { return slides.map((s) => s.id); },
  };
}
