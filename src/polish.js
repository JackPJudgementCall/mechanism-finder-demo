// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Ease of use: remembers your settings, keyboard shortcuts, a help window, and a first-time tour.
// Uses helpers and state from renderer.js (el, $, state, weights, CATEGORIES, pickCategory, …).

// ---------- Remember settings between launches ----------
// Saved in this computer's browser storage. If storage is unavailable, the app still works; it just forgets.

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem('prefs') || 'null');
    if (!p) return null;
    for (const [k, v] of Object.entries(p.weights || {})) {
      if (k in weights && Number.isFinite(v) && v >= 0 && v <= 5) weights[k] = v;
    }
    return p;
  } catch { return null; }
}
function savePrefs() {
  try { localStorage.setItem('prefs', JSON.stringify({ cat: state.cat, weights })); } catch { /* not saved */ }
}

// ---------- Keyboard shortcuts ----------

const SHORTCUTS = [
  ['/', 'Jump to search'],
  ['1 – 6', 'Switch category (Intakes … Climbers)'],
  ['Esc', 'Go back, or close a window'],
  ['D', 'Dark / light mode'],
  ['?', 'Show this help'],
];

function setupShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('.tourCard')) return; // the tour handles its own keys
    if (document.querySelector('.cadOverlay')) return; // the CAD explorer handles its own keys
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);

    if (e.key === 'Escape') {
      if (document.querySelector('.cadOverlay')) return; // the 3D viewer closes itself
      if (closeHelp()) return;
      if (typing) { e.target.blur(); return; }
      const onList = !$('viewIntakes').classList.contains('hidden');
      if (onList && (state.selected || $('main').querySelector('.cmpTable'))) renderList();
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === '/') {
      e.preventDefault();
      if ($('viewIntakes').classList.contains('hidden')) pickCategory(state.cat);
      $('search').focus();
    } else if (e.key === '?') {
      e.preventDefault();
      showHelp();
    } else if (/^[1-6]$/.test(e.key)) {
      pickCategory(CATEGORIES[Number(e.key) - 1].id);
    } else if (e.key === 'd' || e.key === 'D') {
      applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    }
  });
}

// ---------- Help window ----------

function showHelp() {
  closeHelp();
  const overlay = el('div', null, 'helpOverlay');
  const box = el('div', null, 'helpBox');
  const head = el('div', null, 'helpHead');
  const x = el('button', '✕', 'textBtn cadClose');
  x.addEventListener('click', closeHelp);
  head.append(el('h2', 'Help'), x);
  const list = el('div', null, 'keys');
  for (const [k, what] of SHORTCUTS) {
    list.append(el('kbd', k), el('span', what));
  }
  const tour = el('button', 'Take the tour', 'primary');
  tour.addEventListener('click', () => { closeHelp(); startTour(); });
  box.append(head, el('div', 'Keyboard shortcuts', 'helpSub'), list, el('p', 'New here? The tour shows the main parts of the app in about a minute.', 'hint'), tour);
  overlay.append(box);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeHelp(); });
  document.body.append(overlay);
}
function closeHelp() {
  const o = document.querySelector('.helpOverlay');
  if (o) { o.remove(); return true; }
  return false;
}

// ---------- First-time tour ----------

const TOUR = [
  { sel: null, title: 'Welcome to Mechanism Finder', text: 'It helps your team decide which mechanisms to build, ranked by what your team cares about. This tour takes about a minute.' },
  { sel: '#nav', title: 'The main sections', text: 'Mechanisms to browse and compare, a Robot builder to plan a whole robot, Kickoff and Mentor (AI helpers), your Team page, and Team lookup for real match results.' },
  { sel: '.catTabs', title: 'Six categories', text: 'Intakes, shooters, elevators, arms, drivebases, and climbers. Keys 1–6 switch between them.' },
  { sel: '#weights', title: 'Tell it what matters', text: 'Slide these to match your team. Cheap? Simple? Reliable? The cards re-rank instantly, and every card says why it ranked where it did.' },
  { sel: '.aiBoxSide', title: 'Or just describe it', text: 'Type what you need in plain English, like "a complex arm that works simply with a cascade elevator". The local AI sets the sliders and rules for you.' },
  { sel: '.cardGrid .icard', title: 'Open any mechanism', text: 'Each page has calculators, parts and cost, CAD you can spin in 3D, what Chief Delphi agrees on, how it fails, and how the real robots that used it did.' },
  { sel: '[data-view="builder"]', title: 'Plan the whole robot', text: 'Pick one mechanism per job. It checks weight, motors, cost, and whether everything connects, then writes a 6-week build plan.' },
  { sel: '#helpBtn', title: 'Help anytime', text: 'Click ? (or press ?) for keyboard shortcuts and to replay this tour.' },
];

let tourKeys = null;
// Removes the tour from the screen (used between steps).
function clearTour() {
  document.querySelectorAll('.tourShade, .tourSpot, .tourCard').forEach(n => n.remove());
  if (tourKeys) { document.removeEventListener('keydown', tourKeys); tourKeys = null; }
}
// The person finished or skipped it: remember, so it doesn't pop up every launch.
function endTour() {
  clearTour();
  try { localStorage.setItem('tourSeen', '1'); } catch { /* fine */ }
}

function startTour(i = 0) {
  clearTour();
  if (i === 0 && $('viewIntakes').classList.contains('hidden')) pickCategory(state.cat);
  if (i === 0 && state.selected) renderList();
  if (i >= TOUR.length) return;
  const step = TOUR[i];
  const target = step.sel ? document.querySelector(step.sel) : null;
  target?.scrollIntoView({ block: 'nearest' });

  // Clicking the dim area does nothing (so a stray click doesn't end the tour).
  const shade = el('div', null, 'tourShade' + (target ? '' : ' dim'));
  document.body.append(shade);

  const card = el('div', null, 'tourCard');
  card.append(el('div', `${i + 1} of ${TOUR.length}`, 'tourStep'), el('h3', step.title), el('p', step.text));
  const row = el('div', null, 'tourBtns');
  const skip = el('button', 'Skip tour', 'textBtn');
  skip.addEventListener('click', endTour);
  const back = el('button', 'Back', 'textBtn');
  back.disabled = i === 0;
  back.addEventListener('click', () => startTour(i - 1));
  const next = el('button', i === TOUR.length - 1 ? 'Done' : 'Next', 'primary');
  next.addEventListener('click', () => (i === TOUR.length - 1 ? endTour() : startTour(i + 1)));
  row.append(skip, back, next);
  card.append(row);
  document.body.append(card);

  if (target) {
    // Highlight the target: a box with a huge shadow dims everything else.
    const r = target.getBoundingClientRect(), pad = 6;
    const spot = el('div', null, 'tourSpot');
    Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    document.body.append(spot);
    // Put the card below the target if there's room, otherwise above; keep it on screen.
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let top = r.bottom + 14;
    if (top + ch > window.innerHeight - 10) top = Math.max(10, r.top - ch - 14);
    const left = Math.min(Math.max(10, r.left), window.innerWidth - cw - 10);
    Object.assign(card.style, { left: `${left}px`, top: `${top}px` });
  } else {
    card.classList.add('center');
  }
  next.focus();

  tourKeys = (e) => {
    if (e.key === 'Escape') endTour();
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next.click(); }
    else if (e.key === 'ArrowLeft' && i > 0) startTour(i - 1);
  };
  document.addEventListener('keydown', tourKeys);
}

function maybeStartTour() {
  let seen = false;
  try { seen = localStorage.getItem('tourSeen') === '1'; } catch { seen = true; } // no storage: don't nag every launch
  if (!seen) setTimeout(() => startTour(0), 600);
}
