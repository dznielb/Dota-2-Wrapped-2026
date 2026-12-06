// Wires the screens together: landing -> loading -> story (or a problem screen with a retry).

import * as C from './config.js';
import { parseId, idFromHash, hashForId } from './ids.js';
import { createApi, ApiError } from './api.js';
import * as S from './stats.js';
import { createStory } from './slides.js';

const $ = (id) => document.getElementById(id);
const api = createApi();
const state = { raw: null, mode: C.DEFAULT_MODE, autoTurbo: false, expanded: false, demo: false, loadingBenchmarks: false, runId: 0 };

const ID_ERRORS = {
  empty: 'Enter your Dota Friend ID first.',
  vanity: "Steam custom links (steamcommunity.com/id/name) can't be used. Use your Dota Friend ID, or a profile link that has a number in it.",
  invalid: "That doesn't look like a Dota Friend ID. It is a number of up to 10 digits (a 17-digit Steam ID or an OpenDota, Dotabuff or Stratz profile link also works).",
};

function show(name) {
  for (const s of ['landing', 'loading', 'problem', 'story']) $(s).hidden = s !== name;
  document.title = name === 'story' ? `Dota Wrapped ${state.raw?.year ?? C.YEAR}` : 'Dota Wrapped';
}

function problem({ title = 'Something went wrong', message, help = false, retry, retryLabel = 'Try again' }) {
  $('problem-title').textContent = title;
  $('problem-msg').textContent = message;
  $('problem-help').hidden = !help;
  $('problem-retry').textContent = retryLabel;
  $('problem-retry').hidden = !retry;
  $('problem-retry').onclick = retry ?? null;
  show('problem');
}

const goHome = () => { location.href = location.pathname; };
$('problem-back').addEventListener('click', goHome);

// The loader shows a step title and a bar that only moves forward. The number of calls is only known once the
// friends list arrives, so a running "3/7 -> 8/18" count would jump; the bar takes the larger of old and new.
let meterAt = 0;
function progress(fraction, title, label = '') {
  meterAt = fraction === 0 ? 0 : Math.max(meterAt, Math.min(1, fraction));
  $('loading-title').textContent = title;
  $('loading-label').textContent = label;
  $('loading-meter').setAttribute('aria-valuenow', String(Math.round(meterAt * 100)));
  $('loading-meter').firstElementChild.style.width = `${meterAt * 100}%`;
}
const CORE_CALLS = 7; // constants, profile, matches, heroes, peers, totals, chat

const errorMessage = (e) => (e instanceof ApiError ? e.message : 'Something unexpected went wrong. Please try again.');

// ---- the story
const story = createStory({
  story: $('story'), bars: $('bars'), modes: $('modes'), who: $('story-who'), count: $('story-count'), slide: $('slide'), status: $('slide-status'), pauseBtn: $('pause-btn'), prevBtn: $('prev-btn'), nextBtn: $('next-btn'),
  dialog: $('receipts'), dialogTitle: $('receipts-title'), dialogBody: $('receipts-body'), dialogClose: $('receipts-close'),
}, {
  get mode() { return state.mode; },
  get expanded() { return state.expanded; },
  get autoTurbo() { return state.autoTurbo; },
  get demo() { return state.demo; },
  get loadingBenchmarks() { return state.loadingBenchmarks; },
  setMode(m) { state.mode = m; draw(true); fetchBenchmarks(); },
  toggleExpanded() { state.expanded = !state.expanded; draw(true); fetchBenchmarks(); },
  refresh: refreshMatches,
  back: goHome,
});

const draw = (keep = false) => story.show(S.buildReport(state.raw, state.mode), { keep });

// Benchmarks for the heroes on screen. Slides draw without them and fill in when they arrive.
async function loadBenchmarks(count, { strict }) {
  const report = S.buildReport(state.raw, state.mode);
  if (!report.ratingsOn) return;
  const ids = S.missingBenchmarks(report, state.raw, count);
  for (const [i, id] of ids.entries()) {
    if (strict) progress(0.9 + (0.1 * i) / ids.length, 'Step 2 of 2: friends and heroes', 'Hero benchmarks');
    try {
      state.raw.benchmarks[id] = await api.benchmark(id);
    } catch (e) {
      if (strict) throw e; // during the first load a rate limit is shown with a retry button
      return; // later: quietly stop, the badges just stay hidden
    }
  }
}

async function fetchBenchmarks() {
  if (state.demo) return;
  const run = ++state.runId;
  state.loadingBenchmarks = true;
  draw(true);
  await loadBenchmarks(state.expanded ? C.TOP_HEROES_EXPANDED : C.TOP_HEROES, { strict: false });
  if (run !== state.runId) return; // the user changed mode meanwhile
  state.loadingBenchmarks = false;
  draw(true);
}

async function refreshMatches() {
  const id = state.raw.id;
  try {
    progress(0, 'Asking OpenDota to refresh…');
    show('loading');
    await api.refresh(id);
    problem({ title: 'Refresh requested', message: 'OpenDota is re-reading your match history. Come back in a few minutes, then reload your Wrapped.', retry: () => load(id), retryLabel: 'Reload my Wrapped' });
  } catch (e) {
    problem({ message: errorMessage(e), retry: () => load(id) });
  }
}

// ---- loading flows
async function load(id) {
  state.demo = false;
  show('loading');
  progress(0, 'Step 1 of 2: your matches');
  try {
    state.raw = await api.loadPlayer(id, {
      onProgress: (p) => progress(Math.max(0.001, (0.9 * p.done) / p.total), p.done < CORE_CALLS ? 'Step 1 of 2: your matches' : 'Step 2 of 2: friends and heroes', p.label),
    });
    await begin(() => loadBenchmarks(C.TOP_HEROES, { strict: true }), () => load(id));
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    problem({ message: errorMessage(e), retry: () => load(id) });
  }
}

async function loadDemo() {
  state.demo = true;
  show('loading');
  try {
    state.raw = await (await fetch('fixtures/sample-player.json')).json();
    await begin(async () => {}, loadDemo);
  } catch (e) {
    console.error(e);
    problem({ message: 'The demo data could not be loaded. Serve this folder with a local web server (see the README).', retry: loadDemo });
  }
}

async function begin(prepare, retry) {
  const yearAll = S.yearMatches(state.raw);
  if (!yearAll.length) {
    const any = state.raw.matches.length > 0;
    problem({
      title: any ? `No ${state.raw.year} matches` : 'No public matches found',
      message: any ? `OpenDota has no public matches for you in ${state.raw.year}.` : 'OpenDota could not find any public matches for this ID. The profile may be private, or the ID may be wrong.',
      help: true, retry, retryLabel: 'Check again',
    });
    return;
  }
  state.mode = S.autoMode(yearAll);
  state.autoTurbo = state.mode === 'turbo';
  state.expanded = false;
  await prepare();
  show('story');
  draw();
}

// ---- routing
function route() {
  const params = new URLSearchParams(location.search);
  const id = idFromHash(location.hash);
  if (params.get('demo') === '1') loadDemo();
  else if (id) load(id);
  else show('landing');
}

$('landing-year').textContent = C.YEAR;
$('landing-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const parsed = parseId($('player-input').value);
  const err = $('landing-error');
  err.hidden = !parsed.error;
  err.textContent = parsed.error ? ID_ERRORS[parsed.error] : '';
  if (parsed.id) {
    if (location.hash === hashForId(parsed.id)) route(); else location.hash = hashForId(parsed.id);
  }
});
window.addEventListener('hashchange', route);
route();
