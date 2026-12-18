// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.

const CRITERIA = [
  ['cost', 'Cost'], ['buildTime', 'Build time'], ['complexity', 'Complexity'],
  ['effectiveness', 'Effectiveness'], ['weight', 'Weight'],
  ['manufacturing', 'Manufacturing'], ['reliability', 'Reliability'],
  // Advanced criteria: off (weight 0) unless you turn them up or the AI search does.
  ['packaging', 'Packaging'], ['robustness', 'Robustness'], ['programming', 'Programming'], ['serviceability', 'Serviceability'],
];
const ADVANCED = new Set(['packaging', 'robustness', 'programming', 'serviceability']);
// What a 5 means for each criterion. Shown as tooltips and sent to the AI so it reads ratings the right way.
const MEANING = {
  cost: '5 = cheapest', buildTime: '5 = fastest to build', complexity: '5 = SIMPLEST, 1 = most complex',
  effectiveness: '5 = performs or scores best', weight: '5 = lightest', manufacturing: '5 = easiest to make with basic tools',
  reliability: '5 = rarely breaks', packaging: '5 = most compact, easiest to fit in the robot',
  robustness: '5 = survives hits and defense best', programming: '5 = easiest to program and control',
  serviceability: '5 = quickest to repair at competition',
};
const LABEL = Object.fromEntries(CRITERIA);

// The mechanism categories, in nav order. `noun` is used in sentences ("which shooter…").
const CATEGORIES = [
  { id: 'intake', name: 'Intakes', title: 'Ground intakes', noun: 'intake' },
  { id: 'shooter', name: 'Shooters', title: 'Shooters', noun: 'shooter' },
  { id: 'elevator', name: 'Elevators', title: 'Elevators', noun: 'elevator' },
  { id: 'arm', name: 'Arms & pivots', title: 'Arms and pivots', noun: 'arm' },
  { id: 'drivebase', name: 'Drivebases', title: 'Drivebases', noun: 'drivebase' },
  { id: 'climber', name: 'Climbers', title: 'Climbers', noun: 'climber' },
];
const catOf = (id) => CATEGORIES.find(c => c.id === id) || CATEGORIES[0];

// Fallback drawings per category, for mechanisms whose type has no drawing of its own.
const CAT_ART = {
  shooter: '<svg viewBox="0 0 120 70"><circle cx="42" cy="40" r="16"/><circle cx="42" cy="40" r="4"/><path d="M58 34 Q80 14 104 18"/><circle cx="108" cy="18" r="5"/></svg>',
  elevator: '<svg viewBox="0 0 120 70"><path d="M40 64 L40 8"/><path d="M80 64 L80 8"/><path d="M48 60 L48 18"/><path d="M72 60 L72 18"/><rect x="50" y="26" width="20" height="12" rx="2"/></svg>',
  arm: '<svg viewBox="0 0 120 70"><path d="M20 60 L60 60"/><circle cx="40" cy="52" r="5"/><path d="M40 52 L86 18"/><path d="M86 18 L100 26"/></svg>',
  drivebase: '<svg viewBox="0 0 120 70"><rect x="24" y="18" width="72" height="34" rx="5"/><circle cx="34" cy="52" r="8"/><circle cx="86" cy="52" r="8"/><circle cx="34" cy="18" r="8"/><circle cx="86" cy="18" r="8"/></svg>',
  climber: '<svg viewBox="0 0 120 70"><path d="M14 10 L106 10"/><path d="M60 64 L60 24"/><path d="M60 24 Q60 12 70 12 Q78 12 78 20"/><rect x="44" y="50" width="32" height="14" rx="3"/></svg>',
};

// Simple line drawings for cards that have no real photo. Constant strings, never user data.
const TYPE_ART = {
  'Over-the-bumper': '<svg viewBox="0 0 120 70"><rect x="10" y="40" width="70" height="18" rx="4"/><path d="M80 44 L100 26"/><circle cx="104" cy="22" r="9"/><circle cx="104" cy="22" r="3"/></svg>',
  'Under-the-bumper': '<svg viewBox="0 0 120 70"><rect x="10" y="22" width="70" height="18" rx="4"/><circle cx="92" cy="52" r="9"/><circle cx="92" cy="52" r="3"/><path d="M60 52 L83 52"/></svg>',
  'Wrist / end effector': '<svg viewBox="0 0 120 70"><path d="M20 60 L55 25 L90 35"/><circle cx="55" cy="25" r="4"/><circle cx="98" cy="38" r="9"/><circle cx="98" cy="38" r="3"/></svg>',
  'Claw / pinch': '<svg viewBox="0 0 120 70"><path d="M20 35 L60 35"/><path d="M60 35 L90 18 L104 26"/><path d="M60 35 L90 52 L104 44"/><circle cx="60" cy="35" r="4"/></svg>',
};

const state = { cat: 'intake', selected: null, type: '', minRel: 0, cadOnly: false, heroImg: {}, heroSrc: {}, heroTried: new Set(), ai: null, sliders: {}, compare: new Set() };

// Card pictures for mechanisms with no FRCDesign render: the most-liked on-topic photo from their
// Chief Delphi threads. Fetched one at a time, only for the category being looked at.
async function loadCdHeroes(cat) {
  for (const m of mechanisms.filter(x => x.category === cat && !x.fdExamples && !state.heroTried.has(x.id))) {
    state.heroTried.add(m.id);
    const r = await window.api.cdMedia(m.cdQuery, m.category);
    const img = r.images?.[0]?.img;
    if (img && !state.heroImg[m.id]) {
      state.heroImg[m.id] = img;
      state.heroSrc[m.id] = 'cd';
      updateCardImage(m.id);
    }
  }
}
let mechanisms = [];
const defaultWeight = (k) => (ADVANCED.has(k) ? 0 : 3);
const weights = Object.fromEntries(CRITERIA.map(([k]) => [k, defaultWeight(k)]));
const $ = (id) => document.getElementById(id);

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
const open = (url) => window.api.openExternal(url);

// ---------- Scoring and filtering ----------

// Weighted average of ratings, 0–5.
function score(m) {
  return scoring.weightedScore(m.ratings, weights); // math lives in scoring.js (tested)
}

function matches(m, q) {
  if (!q) return true;
  const hay = [m.name, m.type, m.summary, ...m.tags].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every(word => hay.includes(word));
}

// AI search hard rules, e.g. "complexity between 1 and 2".
function meetsLimits(m) {
  return scoring.meetsLimits(m.ratings, state.ai?.parsed.limits);
}

// Final score: your weighted average, blended with the AI's "works simply with…" rating when there is one.
function finalScore(m) {
  const s = score(m);
  return scoring.blend(s, state.ai?.fits?.[m.id]?.fit);
}

function ranked() {
  const q = $('search').value.trim();
  return mechanisms
    .filter(m => m.category === state.cat && matches(m, q) && (!state.type || m.type === state.type) && m.ratings.reliability >= state.minRel && (!state.cadOnly || hasCad(m)) && meetsLimits(m))
    .map(m => ({ m, s: finalScore(m) }))
    .sort((a, b) => b.s - a.s);
}

// ---------- Small building blocks ----------

function bar(value, max = 5) {
  const b = el('div', null, 'bar');
  const f = el('div', null, 'fill');
  f.style.width = `${(value / max) * 100}%`;
  b.append(f);
  return b;
}

function art(m) {
  const box = el('div', null, 'art');
  // Intakes have drawings per type; other categories use one drawing per category. Constant markup only.
  box.innerHTML = (m.category === 'intake' && TYPE_ART[m.type]) || CAT_ART[m.category] || TYPE_ART['Over-the-bumper'];
  return box;
}

function section(title, sub) {
  const s = el('section', null, 'panel');
  const h = el('div', null, 'panelHead');
  h.append(el('h3', title));
  if (sub) h.append(el('span', sub, 'hint'));
  s.append(h);
  return s;
}

function loading(text) { return el('p', text, 'hint loading'); }

// The big "title slide" header used at the top of each page.
function pageHeader(title, lede) {
  const h = el('div', null, 'listHead');
  h.append(el('h1', title, 'pageTitle'), el('p', lede, 'lede'));
  return h;
}

// A picture, shown large inside the app. Its source (like the Chief Delphi post) opens only if asked.
function showPicture(img, caption, sourceUrl) {
  document.querySelector('.lightbox')?.remove();
  const overlay = el('div', null, 'lightbox');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', `Picture: ${caption}`);
  const box = el('div', null, 'lightboxBox');
  const pic = document.createElement('img');
  pic.src = img;
  pic.alt = caption;
  const bar = el('div', null, 'lightboxBar');
  const where = /chiefdelphi/.test(sourceUrl) ? 'the Chief Delphi post' : /imgur/.test(sourceUrl) ? 'the full photo' : 'its source';
  const src = el('button', `Open ${where} ↗`, 'textBtn');
  src.addEventListener('click', () => open(sourceUrl));
  const closeBtn = el('button', 'Close (Esc)', 'primary');
  const done = () => { overlay.remove(); document.removeEventListener('keydown', onEsc, true); };
  const onEsc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(); } };
  closeBtn.addEventListener('click', done);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) done(); });
  document.addEventListener('keydown', onEsc, true);
  bar.append(el('span', caption, 'lightboxCap'), src, closeBtn);
  box.append(pic, bar);
  overlay.append(box);
  document.body.append(overlay);
  closeBtn.focus();
}

// A picture card: image on top, caption under it. Click: CAD → explorer, picture → large view, else browser.
function mediaCard(img, caption, url, buttonText, sub) {
  const card = el('button', null, 'mcard');
  if (img) {
    const pic = document.createElement('img');
    pic.src = img;
    pic.alt = caption;
    pic.loading = 'lazy';
    pic.addEventListener('error', () => card.remove()); // broken image: drop the whole card
    card.append(pic);
  }
  const body = el('div', null, 'mbody');
  body.append(el('span', caption, 'mcap'));
  if (sub) body.append(el('span', sub, 'msub'));
  if (buttonText) body.append(el('span', buttonText, 'mbtn'));
  card.append(body);
  // Onshape CAD opens in the built-in CAD Explorer (src/viewer.js); pictures open large, inside the app
  // (with a button to their source); only videos and other links go to the browser.
  card.addEventListener('click', () => {
    if (window.cadViewer && /cad\.onshape\.com\/documents\//.test(url)) window.cadViewer.show(url, caption);
    else if (img && !/youtu/.test(url)) showPicture(img, caption, url);
    else open(url);
  });
  return card;
}

// ---------- List view ----------

// keepScroll: true when only the order changed (sliders, pictures arriving), so the page doesn't jump to the top.
function renderList(keepScroll = false) {
  state.selected = null;
  const main = $('main');
  const scroll = main.scrollTop;
  main.replaceChildren();
  main.scrollTop = 0;
  if (keepScroll === true) requestAnimationFrame(() => { main.scrollTop = scroll; });

  main.append(categoryTabs());
  const list = ranked();
  const head = el('div', null, 'listHead');
  head.append(el('h1', catOf(state.cat).title, 'pageTitle'));
  head.append(el('p', `${list.length} design${list.length === 1 ? '' : 's'}, ranked for your priorities. Change the sliders on the left and the order updates.`, 'lede'));
  main.append(head);
  if (state.ai) main.append(aiSearchPanel());

  if (!list.length) { main.append(el('p', 'Nothing matches. Loosen the search or filters, or clear the AI search.', 'hint')); return; }

  const grid = el('div', null, 'cardGrid');
  list.forEach(({ m, s }, i) => {
    const card = el('button', null, 'icard');
    card.dataset.id = m.id;
    card.dataset.rank = String(i + 1);
    const media = cardMedia(m, i + 1);

    const body = el('div', null, 'ibody');
    body.append(el('span', m.type, 'pill'), el('h3', m.name));
    const sc = el('div', null, 'iscore');
    sc.append(el('span', s.toFixed(1), 'num'), el('span', '/ 5 match', 'hint'));
    body.append(sc, bar(s));
    const f = state.ai?.fits?.[m.id];
    if (f) {
      const fit = el('div', null, 'fitLine');
      fit.append(el('span', `Works with ${pairNames()}: ${f.fit}/5`, 'fitNum'), el('span', f.reason, 'hint'));
      body.append(fit);
    }
    body.append(whyLine(m), proofBadge(m));
    card.append(media, body);
    card.addEventListener('click', () => renderDetail(m));
    grid.append(card);
  });
  main.append(grid);
  if (state.compare.size) main.append(compareBar());
}

// The picture area at the top of a card: image (or drawing), rank, credit, and the Compare toggle.
function cardMedia(m, rank) {
  const media = el('div', null, 'imedia');
  if (state.heroImg[m.id]) {
    const pic = document.createElement('img');
    pic.src = state.heroImg[m.id];
    pic.alt = m.name;
    pic.addEventListener('error', () => { pic.remove(); media.prepend(art(m)); });
    media.append(pic, el('span', state.heroSrc[m.id] === 'cd' ? 'photo: Chief Delphi' : 'render: FRCDesign.org', 'credit'));
  } else {
    media.append(art(m));
  }
  media.append(el('span', `#${rank}`, 'rank'));
  // Compare toggle (a span, because a button can't contain another button).
  const on = state.compare.has(m.id);
  const cmp = el('span', on ? '✓ Comparing' : '+ Compare', 'cmpToggle' + (on ? ' on' : ''));
  cmp.title = 'Add to a side-by-side comparison (up to 4)';
  cmp.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.compare.has(m.id)) state.compare.delete(m.id);
    else if (state.compare.size < 4) state.compare.add(m.id);
    renderList(true);
  });
  media.append(cmp);
  return media;
}

// A picture arrived: swap it into that one card instead of redrawing the whole list.
function updateCardImage(id) {
  const card = document.querySelector(`.icard[data-id="${id}"]`);
  const m = mechanisms.find(x => x.id === id);
  if (!card || !m || state.selected) return;
  card.querySelector('.imedia').replaceWith(cardMedia(m, Number(card.dataset.rank)));
}

// ---------- Why it ranked here ----------

// Which of the criteria you care about helped or hurt this mechanism the most.
function explain(m) {
  const rows = CRITERIA.filter(([k]) => weights[k] > 0).map(([k, label]) => ({ k, label, r: m.ratings[k], w: weights[k] }));
  const strong = rows.filter(x => x.r >= 4).sort((a, b) => b.r * b.w - a.r * a.w).slice(0, 2);
  const weak = rows.filter(x => x.r <= 2).sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 2); // what you care about most, lowest first
  return { strong, weak };
}

function whyLine(m) {
  const { strong, weak } = explain(m);
  const line = el('div', null, 'why');
  if (strong.length) line.append(el('span', `▲ ${strong.map(x => `${x.label} ${x.r}`).join(' · ')}`, 'up'));
  if (weak.length) line.append(el('span', `▼ ${weak.map(x => `${x.label} ${x.r}`).join(' · ')}`, 'down'));
  if (!strong.length && !weak.length) line.append(el('span', 'Middle of the road on everything you care about', 'hint'));
  return line;
}

// ---------- Real results for FRCDesign examples ----------

// FRCDesign names examples like "1678's Crescendo Slapdown Intake". The game name gives the season.
const GAME_YEAR = [
  ['reefscape', 2025], ['crescendo', 2024], ['charged up', 2023], ['rapid react', 2022],
  // 'IR @ Home' (2021) is left out on purpose: that season was played remotely, with no match records.
  ['infinite recharge', 2020], ['deep space', 2019], ['power up', 2018],
];
function teamAndYear(name) {
  const m = name.match(/^(\d{2,5})(?:'s)?\s/);
  if (!m) return null; // e.g. "WCP's GreyT Cascade Elevator" is a product, not a team
  const lower = name.toLowerCase();
  const year = GAME_YEAR.find(([game]) => lower.includes(game))?.[1];
  return year ? { team: Number(m[1]), year } : null;
}

async function buildResults(box, fdP) {
  box.append(loading('Looking up each team\'s season…'));
  const fd = await fdP;
  const robots = (fd?.examples || []).map(x => ({ x, ty: teamAndYear(x.name) })).filter(r => r.ty).slice(0, 6);
  box.querySelector('.loading')?.remove();
  if (!robots.length) { box.append(el('p', 'FRCDesign\'s examples here don\'t name a team and season, so there are no results to look up.', 'hint')); return; }

  const table = el('table', null, 'evTable');
  const hr = el('tr');
  ['Robot', 'Season', 'Points added / match', 'World rank', 'Qual record', 'Win rate', 'Events won'].forEach(h => hr.append(el('th', h)));
  table.append(hr);
  box.append(table);

  for (const { x, ty } of robots) {
    const tr = el('tr');
    const name = el('td');
    const b = el('button', x.name, 'textBtn');
    b.addEventListener('click', () => open(`https://www.thebluealliance.com/team/${ty.team}/${ty.year}`));
    name.append(b);
    tr.append(name, el('td', String(ty.year)), el('td', '…'), el('td', ''), el('td', ''), el('td', ''), el('td', ''));
    table.append(tr);

    // Statbotics: points added per match (EPA) and world rank.
    const sb = await window.api.statbotics(ty.team, ty.year);
    if (!sb.error && sb.epa != null) {
      tr.children[2].textContent = sb.epa.toFixed(1);
      tr.children[3].textContent = sb.rank ? `#${sb.rank} of ${sb.teams} (${topPct(sb.percentile)})` : '—';
    } else { tr.children[2].textContent = '—'; tr.children[3].textContent = '—'; }

    // The Blue Alliance: match record and event wins.
    const r = await window.api.teamSeason(ty.team, ty.year);
    if (r.error) { tr.children[4].textContent = 'couldn\'t load'; continue; }
    let w = 0, l = 0, t = 0, won = 0;
    for (const ev of r.events) {
      const rk = ev.status?.qual?.ranking;
      if (rk?.record) { w += rk.record.wins; l += rk.record.losses; t += rk.record.ties; }
      if (ev.status?.playoff?.status === 'won') won++;
    }
    const games = w + l + t;
    tr.children[4].textContent = games ? `${w}-${l}-${t}` : '—';
    tr.children[5].textContent = games ? `${Math.round((w / games) * 100)}%` : '—';
    tr.children[6].textContent = String(won);
  }
  box.append(el('p', 'Real data: points added per match and world rank from Statbotics; records from The Blue Alliance. These are top teams, and they win with many designs, so strong numbers show the design can work at a high level, not that it\'s the best choice for your team.', 'hint small'));
}

// ---------- Side-by-side comparison ----------

function compareBar() {
  const bar = el('div', null, 'compareBar');
  const names = [...state.compare].map(id => mechanisms.find(m => m.id === id)?.name).join(', ');
  bar.append(el('span', `Comparing ${state.compare.size}: ${names}`));
  const go = el('button', 'Compare side by side', 'primary');
  go.disabled = state.compare.size < 2;
  go.title = go.disabled ? 'Pick at least 2' : '';
  go.addEventListener('click', renderCompare);
  const clear = el('button', 'Clear', 'textBtn');
  clear.addEventListener('click', () => { state.compare.clear(); renderList(); });
  bar.append(go, clear);
  return bar;
}

function renderCompare() {
  state.selected = null;
  const main = $('main');
  main.replaceChildren();
  main.scrollTop = 0;
  const ms = [...state.compare].map(id => mechanisms.find(m => m.id === id)).filter(Boolean);

  const back = el('button', '← Back to the list', 'textBtn back');
  back.addEventListener('click', renderList);
  main.append(back, el('h1', 'Side-by-side comparison', 'pageTitle'),
    el('p', 'Best value in each row is highlighted. Ratings: 5 is always best for your team.', 'lede'));

  const table = el('table', null, 'cmpTable');
  const head = el('tr');
  head.append(el('th', ''));
  ms.forEach(m => {
    const th = el('th');
    const b = el('button', m.name, 'textBtn');
    b.addEventListener('click', () => renderDetail(m));
    th.append(b, el('div', catOf(m.category).name, 'hint small'));
    head.append(th);
  });
  table.append(head);

  // A row of numbers; the highest is highlighted (unless they all tie).
  const numRow = (label, vals, fmt = v => String(v), sub) => {
    const tr = el('tr');
    const td0 = el('td', label, 'rowLabel');
    if (sub) td0.title = sub;
    tr.append(td0);
    const best = Math.max(...vals), allSame = vals.every(v => v === vals[0]);
    vals.forEach(v => tr.append(el('td', fmt(v), !allSame && v === best ? 'best' : '')));
    table.append(tr);
  };
  const textRow = (label, vals) => {
    const tr = el('tr');
    tr.append(el('td', label, 'rowLabel'));
    vals.forEach(v => tr.append(el('td', v)));
    table.append(tr);
  };
  const section = (label) => { const tr = el('tr', null, 'cmpSection'); const td = el('td', label); td.colSpan = ms.length + 1; tr.append(td); table.append(tr); };

  numRow('Match for your priorities', ms.map(score), v => v.toFixed(2));
  section('Ratings');
  for (const [k, label] of CRITERIA) numRow(label + (weights[k] ? '' : ' (not weighted)'), ms.map(m => m.ratings[k]), String, MEANING[k]);
  section('How it connects');
  const I = (m) => m.interface || {};
  textRow('Mounts on', ms.map(m => (I(m).mountsOn || []).join(', ') || '—'));
  textRow('Provides a mount', ms.map(m => (I(m).provides || []).join(', ') || '—'));
  textRow('Game piece in → out', ms.map(m => I(m).pieceIn === 'none' ? '—' : `${I(m).pieceIn} → ${I(m).pieceOut}`));
  numRow('Motors (fewer is simpler)', ms.map(m => -(I(m).motors ?? 0)), v => String(-v));
  textRow('Pneumatics', ms.map(m => (I(m).pneumatics ? 'Yes' : 'No')));
  textRow('Control', ms.map(m => I(m).control || '—'));
  main.append(table);

  // If they're from different categories, how well do they work together?
  const pairs = [];
  for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) if (ms[i].category !== ms[j].category) pairs.push([ms[i], ms[j]]);
  if (pairs.length) {
    const sec = el('section', null, 'panel');
    sec.append(el('h3', 'How well they work together'));
    for (const [a, b] of pairs) {
      const c = compat(a, b);
      const row = el('div', null, 'pairRow');
      row.append(el('span', `${c.fit}/5`, 'fitNum'), el('strong', `${a.name} + ${b.name}`), el('span', c.reasons.join(' '), 'hint'));
      sec.append(row);
    }
    main.append(sec);
  }
}

// ---------- AI advanced search ----------

const pairNames = () => (state.ai?.parsed.pairWith || []).map(id => mechanisms.find(m => m.id === id)?.name || id).join(' + ');

// Shows what the AI understood, so you can check it read your request correctly.
function aiSearchPanel() {
  const a = state.ai, p = a.parsed;
  const box = el('div', null, 'aiSearch');
  const head = el('div', null, 'aiHead');
  head.append(el('span', 'AI search', 'aiLabel'), el('span', `“${a.text}”`, 'hint'));
  const clear = el('button', 'Clear', 'textBtn');
  clear.addEventListener('click', clearAiSearch);
  head.append(clear);
  box.append(head, el('p', p.summary, 'aiVerdict'));

  const chips = el('div', null, 'chips');
  for (const l of p.limits) {
    const word = l.criterion === 'complexity' ? (l.max <= 2 ? 'complex' : l.min >= 4 ? 'simple' : `complexity ${l.min}–${l.max}`) : `${LABEL[l.criterion]} ${l.min}–${l.max}`;
    chips.append(el('span', `Must be: ${word}`, 'chip rule'));
  }
  if (p.pairWith.length) chips.append(el('span', `Works simply with: ${pairNames()}`, 'chip rule'));
  Object.entries(p.weights).filter(([, w]) => w > 0).sort((x, y) => y[1] - x[1])
    .forEach(([k, w]) => chips.append(el('span', `${LABEL[k]} ×${w}`, 'chip static')));
  box.append(chips);
  box.append(el('p', `Understood by ${a.model}${a.cached ? ' (saved copy)' : ` in ${a.seconds}s`}${a.fixes?.length ? `; the keyword backup corrected ${a.fixes.length} thing${a.fixes.length === 1 ? '' : 's'} it missed` : ''}. The sliders were set from your request; adjust them freely.${p.pairWith.length ? ' Rank = 60% your priorities + 40% how simply it works with the named mechanism (calculated from interface data, not guessed).' : ''}`, 'hint small'));
  return box;
}

function clearAiSearch() {
  state.ai = null;
  $('aiQuery').value = '';
  $('aiStatus').textContent = '';
  renderList();
}

async function runAiSearch() {
  const text = $('aiQuery').value.trim();
  if (!text) return;
  const btn = $('aiGo'), status = $('aiStatus');
  btn.disabled = true;
  status.replaceChildren(loading('Thinking. This takes 30 seconds to a few minutes on this computer.'));
  const catalog = mechanisms.map(m => ({ id: m.id, name: m.name, category: m.category, type: m.type, summary: m.summary }));
  const criteria = CRITERIA.map(([key, label]) => ({ key, label, meaning: MEANING[key] }));
  const r = await window.api.aiAdvanced(text, catalog, criteria, state.cat);
  btn.disabled = false;
  status.replaceChildren();
  if (r.error) {
    status.textContent = r.error === 'ollama-off' ? 'Ollama isn\'t running. Open it from the Start menu.' : r.error;
    return;
  }
  // Move the sliders to match the request.
  for (const [k] of CRITERIA) {
    const w = r.parsed.weights[k] ?? 0;
    weights[k] = w;
    const [slider, val] = state.sliders[k];
    slider.value = w;
    val.textContent = String(w);
  }
  if (CRITERIA.some(([k]) => ADVANCED.has(k) && r.parsed.weights[k] > 0)) $('advanced').open = true;
  // Compatibility with the named mechanism(s), calculated from interface data (src/compat.js).
  const cat = r.parsed.category === 'any' ? state.cat : r.parsed.category;
  const targets = mechanisms.filter(m => r.parsed.pairWith.includes(m.id));
  const fits = {};
  if (targets.length) {
    for (const m of mechanisms.filter(x => x.category === cat && !r.parsed.pairWith.includes(x.id))) {
      // With several partners, the weakest pairing decides.
      const each = targets.map(t => compat(m, t));
      const worst = each.reduce((a, b) => (b.fit < a.fit ? b : a));
      fits[m.id] = { fit: worst.fit, reason: worst.reasons[0], reasons: each.flatMap(e => e.reasons) };
    }
  }
  state.ai = { ...r, fits, text };
  if (r.parsed.category !== 'any' && r.parsed.category !== state.cat) state.pickCategory(r.parsed.category, true);
  else renderList();
}

// ---------- Detail view ----------

function renderDetail(m) {
  state.selected = m;
  const main = $('main');
  main.replaceChildren();
  main.scrollTop = 0;

  const back = el('button', `← All ${catOf(m.category).name.toLowerCase()}`, 'textBtn back');
  back.addEventListener('click', renderList);
  main.append(back);

  // Start the slow downloads right away; the tabs use them when they arrive.
  const fdP = m.fdExamples ? window.api.frcdesignExamples(m.fdExamples) : Promise.resolve(null);
  const mediaP = window.api.cdMedia(m.cdQuery, m.category);

  // Hero
  const hero = el('div', null, 'hero');
  const left = el('div', null, 'heroText');
  left.append(el('span', m.type, 'pill'), el('h1', m.name, 'pageTitle'), el('p', m.summary, 'lede'));
  const tags = el('div', null, 'chips');
  m.tags.forEach(t => {
    const c = el('button', t, 'chip');
    c.addEventListener('click', () => { $('search').value = t; renderList(); });
    tags.append(c);
  });
  left.append(tags, proofBadge(m));
  const s = score(m);
  const ring = el('div', null, 'scoreCard');
  const num = el('span', s.toFixed(1), 'bigNum');
  const scoreBar = bar(s);
  ring.append(num, el('span', 'match for your priorities', 'hint'), scoreBar);
  state.detailScore = { num, fill: scoreBar.firstChild };
  hero.append(left, ring);
  main.append(hero);

  // Tabs
  const tabs = el('div', null, 'tabs');
  const panes = el('div');
  const tabDefs = [['overview', 'Overview'], ['calc', 'Calculators'], ['parts', 'Parts & cost'], ['cad', 'CAD models'], ['community', 'Community'], ['failures', 'Failures'], ['media', 'Pictures & videos'], ['check', 'Check my prototype']];
  const tabBtns = {}, paneEls = {};
  // Failures and the prototype check use the AI, so they only start when their tab is opened.
  const lazy = { failures: () => buildFailures(paneEls.failures, m), check: () => buildCheck(paneEls.check, m) };
  const started = new Set();
  for (const [key, label] of tabDefs) {
    const b = el('button', label, 'tab');
    b.addEventListener('click', () => showTab(key));
    tabBtns[key] = b;
    tabs.append(b);
    paneEls[key] = el('div', null, 'pane');
    panes.append(paneEls[key]);
  }
  function showTab(key) {
    for (const [k] of tabDefs) {
      tabBtns[k].classList.toggle('active', k === key);
      paneEls[k].hidden = k !== key;
    }
    if (lazy[key] && !started.has(key)) { started.add(key); lazy[key](); }
  }
  main.append(tabs, panes);
  showTab('overview');

  buildOverview(paneEls.overview, m, fdP);
  paneEls.overview.prepend(teamPanel(m));
  buildCalc(paneEls.calc, m);
  buildParts(paneEls.parts, m);
  buildCad(paneEls.cad, m, fdP, mediaP, tabBtns.cad);
  buildCommunity(paneEls.community, m);
  buildMedia(paneEls.media, mediaP, tabBtns.media);
}

// Mechanisms with real top-team CAD examples on FRCDesign.org.
const hasCad = (m) => !!m.fdExamples;

// The rubric's steps for one rating: start, each change and why, then the rounded result.
function ratingSteps(m, k) {
  const w = m.ratingWhy?.[k];
  const box = el('div', null, 'stepsBox');
  if (!w) return box;
  const sign = (d) => d === 0 ? '±0' : (d > 0 ? '+' : '−') + String(Math.abs(d)).replace('0.5', '½').replace('.5', '½').replace('0.25', '¼').replace('0.75', '¾');
  box.append(el('div', `Start at ${w.start}`, 'step'));
  w.steps.forEach(([why, d]) => { const r = el('div', null, 'step'); r.append(el('span', sign(d), 'stepD'), document.createTextNode(' ' + why)); box.append(r); });
  if (w.missing?.length) box.append(el('div', `Doesn't have: ${w.missing.join('; ')}`, 'step muted'));
  box.append(el('div', `= ${+w.raw.toFixed(2)} → rounded and kept between 1 and 5 → ${w.value}`, 'step total'));
  return box;
}

// The design facts the ratings are calculated from.
function factsBox(m) {
  const f = rubric.factsOf(m), M = rubric.FACT_MEANING;
  const d = document.createElement('details');
  d.className = 'quiz';
  d.append(el('summary', 'The design facts these ratings come from'));
  const t = el('table', null, 'evTable');
  for (const k of ['motors', 'pneumatics', 'control', 'joints', 'stages', 'outsideFrame', 'build', 'size', 'steering', 'codeExtras']) {
    const tr = el('tr'); const v = f[k];
    tr.append(el('td', M[k]), el('td', typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v)));
    t.append(tr);
  }
  d.append(t);
  return d;
}

function buildOverview(pane, m, fdP) {
  const grid = el('div', null, 'twoCol');

  const ratings = section('Ratings', 'calculated from design facts · click one to see how');
  for (const [k, label] of CRITERIA) {
    const d = document.createElement('details');
    d.className = 'ratingWhy';
    const row = el('summary', null, 'ratingRow');
    row.title = MEANING[k];
    row.append(el('span', label), bar(m.ratings[k]), el('span', String(m.ratings[k]), 'rnum'));
    d.append(row, ratingSteps(m, k));
    ratings.append(d);
  }

  const side = el('div', null, 'stack');
  const pairs = section('Works well with');
  const chips = el('div', null, 'chips');
  m.pairsWith.forEach(p => chips.append(el('span', p, 'chip static')));
  pairs.append(chips);
  side.append(pairs);

  grid.append(ratings, side);
  pane.append(grid);
  ratings.append(el('p', m.ratingNote || '', 'hint small'), factsBox(m));

  // Why this score: every weighted criterion's contribution, so the math can be checked.
  const why = section('Why this score', 'your priorities × its ratings');
  const t = el('table', null, 'evTable');
  const hr = el('tr');
  ['Criterion', 'Rating', 'Your weight', 'Adds'].forEach(h => hr.append(el('th', h)));
  t.append(hr);
  let sum = 0, wsum = 0;
  for (const [k, label] of CRITERIA) {
    if (!weights[k]) continue;
    const add = m.ratings[k] * weights[k];
    sum += add; wsum += weights[k];
    const tr = el('tr');
    tr.append(el('td', label), el('td', String(m.ratings[k]), m.ratings[k] >= 4 ? 'up' : m.ratings[k] <= 2 ? 'down' : ''), el('td', `×${weights[k]}`), el('td', String(add)));
    t.append(tr);
  }
  why.append(t, el('p', wsum ? `Total ${sum} ÷ total weight ${wsum} = ${(sum / wsum).toFixed(2)} out of 5.` : 'Every priority is at 0, so there is nothing to score.', 'hint'));
  if (state.ai?.fits?.[m.id]) {
    const f = state.ai.fits[m.id];
    why.append(el('p', `AI search: works with ${pairNames()} ${f.fit}/5, so the ranking uses 0.6 × ${(sum / wsum).toFixed(2)} + 0.4 × ${f.fit} = ${finalScore(m).toFixed(2)}.`, 'hint'));
  }

  // Best partner in each other category, from the compatibility rules.
  const partners = section('Works best with', 'calculated from how each mechanism connects');
  for (const c of CATEGORIES.filter(c => c.id !== m.category)) {
    const ranked2 = mechanisms.filter(x => x.category === c.id).map(x => ({ x, r: compat(m, x) })).sort((a, b) => b.r.fit - a.r.fit);
    if (!ranked2.length) continue;
    const top = ranked2[0];
    const row = el('button', null, 'pairRow link');
    row.append(el('span', `${top.r.fit}/5`, 'fitNum'), el('strong', `${c.name}: ${top.x.name}`), el('span', top.r.reasons[0], 'hint'));
    row.addEventListener('click', () => { state.pickCategory(top.x.category); renderDetail(top.x); });
    partners.append(row);
  }

  // How it connects (the interface data the compatibility rules use).
  const I = m.interface || {};
  const conn = section('How it connects');
  const facts = [
    ['Mounts on', (I.mountsOn || []).join(' or ') || '—'], ['Provides a mount', (I.provides || []).join(', ') || '—'],
    ['Game piece', I.pieceIn && I.pieceIn !== 'none' ? `in from ${I.pieceIn}, out ${I.pieceOut}` : 'doesn\'t handle it'],
    ['Motors', String(I.motors ?? '—')], ['Pneumatics', I.pneumatics ? 'Yes' : 'No'], ['Control', I.control || '—'],
  ];
  const dl = el('div', null, 'facts');
  facts.forEach(([k, v]) => { dl.append(el('span', k, 'hint'), el('span', v)); });
  conn.append(dl);

  const grid2 = el('div', null, 'twoCol');
  const right = el('div', null, 'stack');
  right.append(partners, conn);
  grid2.append(why, right);
  pane.append(grid2);

  // Real results: how the robots in FRCDesign's examples actually did that season.
  if (m.fdExamples) {
    const res = section('How the teams that built one did', 'real results: Statbotics and The Blue Alliance');
    pane.append(res);
    buildResults(res, fdP);
  }

  // Expert guides: the specific FRCDesign pages that cover this design.
  const guides = section('Expert guides by FRCDesign.org', 'each link opens that exact page');
  pane.append(guides);
  if (!m.guides?.length) {
    guides.append(el('p', 'No FRCDesign guide covers this design.', 'hint'));
    return;
  }
  const list = el('div', null, 'guideList');
  guides.append(list, el('p', 'Short excerpts from FRCDesign.org, credited to its authors. Click a guide to read the whole page.', 'hint small'));
  for (const g of m.guides) {
    const card = el('button', null, 'guide');
    card.append(loading('Loading…'));
    card.addEventListener('click', () => open(`https://www.frcdesign.org${g.page}`));
    list.append(card);
    window.api.frcdesignGuide(g.page).then(r => {
      card.replaceChildren();
      card.append(el('span', r.title || g.page, 'guideTitle'), el('span', g.why, 'guideWhy'));
      if (r.excerpt) card.append(el('span', `“${r.excerpt}”`, 'guideQuote'));
      card.append(el('span', 'Read on FRCDesign.org →', 'mbtn'));
    });
  }
}

// Every card here opens a real CAD model: hand-picked links, FRCDesign examples, or
// Onshape/GrabCAD links people posted on Chief Delphi.
async function buildCad(pane, m, fdP, mediaP, tabBtn) {
  pane.append(loading('Looking for CAD models…'));
  const models = (m.cad || []).map(c => ({ img: null, name: c.name, url: c.url, label: 'Open CAD' }));
  const fd = await fdP;
  (fd?.examples || []).forEach(x => models.push({ img: x.img, name: x.name, sub: x.desc, url: x.cad, label: 'Expert example by FRCDesign.org · Open CAD' }));
  // The full robots those examples came from, if their teams posted CAD on The Blue Alliance.
  const seen = new Set(models.map(x => x.url));
  for (const ty of (fd?.examples || []).map(x => teamAndYear(x.name)).filter(Boolean)) {
    const key = `${ty.team}-${ty.year}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const season = await window.api.teamSeason(ty.team, ty.year);
    for (const c of season.cad || []) {
      if (seen.has(c.url)) continue;
      seen.add(c.url);
      models.push({ img: c.img, name: `Full robot: team ${ty.team}, ${ty.year}`, sub: c.name, url: c.url, label: 'Robot CAD posted on The Blue Alliance · Open CAD' });
    }
  }
  const media = await mediaP;
  (media.links || []).filter(l => l.kind !== 'Video')
    .forEach(l => models.push({ img: null, name: `${l.kind} posted in “${l.thread}”`, url: l.url, label: 'Posted on Chief Delphi · Open CAD' }));

  pane.replaceChildren();
  tabBtn.textContent = `CAD models (${models.length})`;
  if (!models.length) {
    const empty = el('div', null, 'empty');
    empty.append(el('h3', 'No public CAD found for this design'), el('p', 'FRCDesign has no examples for it, and nobody posted a CAD link in the top Chief Delphi threads. Hand-picked CAD links can be added to it in mechanisms.json.', 'hint'));
    pane.append(empty);
    return;
  }
  const grid = el('div', null, 'mgrid');
  models.forEach(x => grid.append(mediaCard(x.img, x.name, x.url, x.label, x.sub)));
  pane.append(grid, el('p', 'Models open in Onshape in your browser (no account needed for public models). Images and descriptions © their authors.', 'hint small'));
}

// Download everything (except AI summaries) so the app works without Wi-Fi, e.g. at competition.
// Saved copies are used automatically whenever the internet is down.
async function downloadOffline() {
  const btn = $('offlineGo'), status = $('offlineStatus');
  btn.disabled = true;
  let done = 0, problems = 0;
  for (const m of mechanisms) {
    status.textContent = `${done} of ${mechanisms.length} downloaded. Now: ${m.name}…`;
    // Chief Delphi first, by itself: the other two reuse the threads it just saved.
    const first = await window.api.cdMedia(m.cdQuery, m.category);
    const jobs = [Promise.resolve(first), window.api.searchChiefDelphi(m.cdQuery), window.api.cdHighlights(m.cdQuery)];
    for (const g of m.guides || []) jobs.push(window.api.frcdesignGuide(g.page));
    if (m.fdExamples) {
      const fd = await window.api.frcdesignExamples(m.fdExamples);
      for (const x of fd.examples || []) {
        const ty = teamAndYear(x.name);
        if (ty) jobs.push(window.api.teamSeason(ty.team, ty.year));
      }
    }
    const results = await Promise.all(jobs);
    if (results.some(r => r?.error)) problems++;
    done++;
  }
  status.textContent = `All ${done} downloaded${problems ? ` (${problems} had something that couldn't load)` : ''}. The app now works offline, except new AI summaries.`;
  btn.disabled = false;
}

const summaryQuestion = (m) => `What does the FRC community recommend about ${m.name.toLowerCase()} designs (a type of ${catOf(m.category).noun}): design tips, common failures, and what works best?`;

// Write every summary ahead of time (one at a time), so opening a page later is instant.
async function preloadSummaries() {
  const btn = $('preloadGo'), status = $('preloadStatus');
  btn.disabled = true;
  let done = 0, failed = 0;
  for (const m of mechanisms) {
    status.textContent = `${done} of ${mechanisms.length} ready${failed ? `, ${failed} failed` : ''}. Working on: ${m.name}…`;
    const r = await window.api.aiSummarize(m.cdQuery, summaryQuestion(m));
    if (r.error === 'ollama-off') { status.textContent = 'Ollama isn\'t running. Open it from the Start menu and try again.'; btn.disabled = false; return; }
    if (r.error) failed++; else done++;
  }
  status.textContent = `${done} of ${mechanisms.length} summaries ready${failed ? `, ${failed} failed` : ''}. Pages now open instantly (saved for 30 days).`;
  btn.disabled = false;
}

function buildCommunity(pane, m) {
  const noun = catOf(m.category).noun;
  pane.append(aiBox(m.cdQuery, summaryQuestion(m)));

  // Head-to-head: compare with any other mechanism in the same category.
  const vsSec = section('Head-to-head', `compare with another ${noun}`);
  const vs = document.createElement('select');
  vs.append(el('option', `${m.name} vs…`));
  const others = mechanisms.filter(x => x.category === m.category && x.id !== m.id);
  others.forEach(o => { const opt = el('option', o.name); opt.value = o.id; vs.append(opt); });
  const vsOut = el('div');
  vs.addEventListener('change', () => {
    if (vs.selectedIndex === 0) { vsOut.replaceChildren(); return; }
    const o = others.find(x => x.id === vs.value);
    const q = `${m.vsTerm} vs ${o.vsTerm}`;
    vsOut.replaceChildren(aiBox(q, `For an FRC ${noun}, which is better: ${m.name} or ${o.name}, and when? Where does the community agree and disagree?`));
    const vsHl = el('div');
    vsOut.append(vsHl);
    loadHighlights(vsHl, q);
  });
  vsSec.append(vs, vsOut);

  const hl = section('Most-liked replies', 'more likes = more people backing it');
  const hlBody = el('div');
  hl.append(hlBody);
  loadHighlights(hlBody, m.cdQuery);

  const threads = section('Chief Delphi threads');
  const tBody = el('div');
  threads.append(tBody);
  tBody.append(loading('Searching…'));
  window.api.searchChiefDelphi(m.cdQuery).then(r => {
    tBody.replaceChildren();
    if (r.error) { tBody.append(el('p', r.error, 'hint')); return; }
    r.topics.forEach(t => {
      const a = el('button', t.title, 'threadLink');
      a.addEventListener('click', () => open(t.url));
      tBody.append(a);
    });
  });

  pane.append(hl, vsSec, threads);
}

async function buildMedia(pane, mediaP, tabBtn) {
  pane.append(loading('Looking for pictures…'));
  const r = await mediaP;
  pane.replaceChildren();
  if (r.error) { pane.append(el('p', r.error, 'hint')); return; }
  const videos = r.links.filter(l => l.kind === 'Video');
  tabBtn.textContent = `Pictures & videos (${r.images.length + videos.length})`;
  if (!r.images.length && !videos.length) {
    const empty = el('div', null, 'empty');
    empty.append(el('h3', 'No pictures found'), el('p', 'The top Chief Delphi threads for this design have no on-topic photos.', 'hint'));
    pane.append(empty);
    return;
  }
  if (r.images.length) {
    const sec = section('Photos and screenshots', 'from Chief Delphi posts, most-liked first');
    const grid = el('div', null, 'mgrid');
    r.images.forEach(x => grid.append(mediaCard(x.img, x.thread, x.url, x.likes ? `▲ ${x.likes} · open post` : 'open post')));
    sec.append(grid);
    pane.append(sec);
  }
  if (videos.length) {
    const sec = section('Videos', 'linked in the threads');
    videos.forEach(v => {
      const b = el('button', `▶ Video from “${v.thread}”`, 'threadLink');
      b.addEventListener('click', () => open(v.url));
      sec.append(b);
    });
    pane.append(sec);
  }
}

// AI summary card: starts automatically, then shows the summary with clickable sources.
function aiBox(query, question) {
  const box = el('div', null, 'ai');
  const head = el('div', null, 'aiHead');
  head.append(el('span', 'AI summary', 'aiLabel'), el('span', 'what Chief Delphi agrees on · runs on this computer', 'hint'));
  const body = el('div');
  box.append(head, body);

  (async () => {
    body.append(loading('Reading the Chief Delphi threads. On this computer that takes 30 seconds to a few minutes.'));
    const r = await window.api.aiSummarize(query, question);
    body.replaceChildren();

    if (r.error === 'ollama-off') { body.append(el('p', 'Ollama isn\'t running. Open the Ollama app from the Start menu, then reopen this page.', 'hint')); return; }
    if (r.error) { body.append(el('p', r.error, 'hint')); return; }

    const s = r.summary;
    const verdict = el('p', null, 'aiVerdict');
    verdict.append(el('span', `${s.agreement} agreement`, `badge ${s.agreement}`), document.createTextNode(' ' + s.verdict));
    body.append(verdict);

    const list = el('ul', null, 'aiPoints');
    for (const p of s.points) {
      const li = el('li');
      li.append(el('span', p.support, `support ${p.support.replace(' ', '-')}`), document.createTextNode(' ' + p.claim + ' '));
      for (const n of p.sources) {
        const src = r.sources[n - 1];
        if (!src) continue;
        const a = el('button', `[${n}]`, 'cite');
        a.title = `${src.user} · ${src.likes} likes`;
        a.addEventListener('click', () => open(src.url));
        li.append(a);
      }
      list.append(li);
    }
    body.append(list);

    if (s.disagreements.length) {
      body.append(el('div', 'Where people disagree', 'aiSub'));
      const ul = el('ul', null, 'aiPoints');
      s.disagreements.forEach(t => ul.append(el('li', t)));
      body.append(ul);
    }
    body.append(el('p', `${s.caveat} Written by ${r.model} from ${r.postCount} posts in ${r.threads.length} threads${r.cached ? ' (saved copy)' : `, took ${r.seconds}s`}. Small local models make mistakes, so click the [numbers] to check.`, 'hint small'));
  })();
  return box;
}

async function loadHighlights(box, query) {
  box.replaceChildren(loading('Reading Chief Delphi…'));
  const r = await window.api.cdHighlights(query);
  box.replaceChildren();
  if (r.error) { box.append(el('p', r.error, 'hint')); return; }
  if (!r.posts.length) { box.append(el('p', 'No liked replies found for that search.', 'hint')); return; }
  for (const p of r.posts) {
    const card = el('button', null, 'quote');
    const head = el('div', null, 'quoteHead');
    head.append(el('span', `▲ ${p.likes}`, 'likes'), el('span', `${p.user} · ${p.thread}`, 'hint'));
    card.append(head, el('div', p.text));
    card.addEventListener('click', () => open(p.url));
    box.append(card);
  }
}

// ---------- Team lookup ----------

async function lookupTeam() {
  const out = $('teamOut');
  out.replaceChildren(loading('Loading from The Blue Alliance…'));
  const r = await window.api.teamSeason($('teamNum').value, $('teamYear').value);
  out.replaceChildren();
  if (r.error) { out.append(el('p', r.error, 'hint')); return; }

  let w = 0, l = 0, t = 0, won = 0;
  for (const ev of r.events) {
    const rec = ev.status?.qual?.ranking?.record;
    if (rec) { w += rec.wins; l += rec.losses; t += rec.ties; }
    if (ev.status?.playoff?.status === 'won') won++;
  }

  const head = el('div', null, 'teamHead');
  const name = el('div');
  name.append(el('h2', `${r.team.team_number} · ${r.team.nickname}`), el('p', `${r.team.city}, ${r.team.state_prov}`, 'hint'));
  const stats = el('div', null, 'stats');
  for (const [num, label] of [[`${w}-${l}-${t}`, 'qual record'], [String(r.events.length), 'events'], [String(won), 'event wins']]) {
    const s = el('div', null, 'stat');
    s.append(el('span', num, 'bigNum'), el('span', label, 'hint'));
    stats.append(s);
  }
  head.append(name, stats);
  out.append(head);

  const media = el('div', null, 'mgrid');
  if (r.photos[0]) media.append(mediaCard(r.photos[0].img, 'Robot photo', r.photos[0].url));
  r.cad.forEach(c => media.append(mediaCard(c.img, c.name, c.url, 'Open CAD in Onshape')));
  r.videos.slice(0, 3).forEach(v => media.append(mediaCard(v.img, 'Video', v.url, 'Watch on YouTube')));
  if (media.children.length) {
    const sec = section('Robot', r.cad.length ? '' : 'no public CAD posted on TBA this season');
    sec.append(media);
    out.append(sec);
  }

  const evSec = section('Events');
  const table = el('table', null, 'evTable');
  const hr = el('tr');
  ['Event', 'Qual rank', 'Record', 'Result'].forEach(h => hr.append(el('th', h)));
  table.append(hr);
  for (const ev of r.events) {
    const st = ev.status, rank = st?.qual?.ranking;
    const tr = el('tr');
    tr.append(
      el('td', ev.name),
      el('td', rank ? `${rank.rank} / ${st.qual.num_teams}` : '—'),
      el('td', rank?.record ? `${rank.record.wins}-${rank.record.losses}-${rank.record.ties}` : '—'),
      el('td', st?.playoff?.status === 'won' ? 'Won' : st?.playoff ? 'Playoffs' : '—'));
    table.append(tr);
  }
  evSec.append(table);
  out.append(evSec);

  if (r.threads.length) {
    const th = section('Build threads', 'Chief Delphi');
    r.threads.forEach((x, i) => {
      const b = el('button', `Build thread ${i + 1} →`, 'threadLink');
      b.addEventListener('click', () => open(x.url));
      th.append(b);
    });
    out.append(th);
  }
}

// ---------- Setup ----------

function segmented(box, options, onPick) {
  options.forEach(([value, label], i) => {
    const b = el('button', label, 'segBtn' + (i === 0 ? ' active' : ''));
    b.addEventListener('click', () => {
      box.querySelectorAll('.segBtn').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      onPick(value);
    });
    box.append(b);
  });
}

// Slider moved: on the list, re-rank; on a detail page, just update its score (don't reload the page).
let rerenderQueued = false;
function rerender() {
  savePrefs();
  if (!state.selected) {
    // Redraw at most once per screen frame while a slider is dragged, and keep the scroll position.
    if (rerenderQueued) return;
    rerenderQueued = true;
    requestAnimationFrame(() => {
      rerenderQueued = false;
      if (!state.selected && !$('main').querySelector('.cmpTable') && !$('viewIntakes').classList.contains('hidden')) renderList(true);
    });
    return;
  }
  const s = score(state.selected);
  state.detailScore.num.textContent = s.toFixed(1);
  state.detailScore.fill.style.width = `${(s / 5) * 100}%`;
}

// ---------- Sections and navigation ----------

const NAV = [['mechanisms', 'Mechanisms'], ['builder', 'Robot builder'], ['kickoff', 'Kickoff'], ['mentor', 'Mentor'], ['team', 'Team'], ['teams', 'Team lookup'], ['learn', 'How it works']];
const VIEW_EL = { mechanisms: 'viewIntakes', builder: 'viewBuilder', kickoff: 'viewKickoff', mentor: 'viewMentor', team: 'viewTeam', teams: 'viewTeams', learn: 'viewLearn' };

// Light / dark mode, remembered on this computer (falls back to light if storage is unavailable).
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('themeBtn').textContent = theme === 'dark' ? '☀' : '☾';
  try { localStorage.setItem('theme', theme); } catch { /* not saved; fine */ }
}
function initTheme() {
  let saved = 'light';
  try { saved = localStorage.getItem('theme') || 'light'; } catch { /* use light */ }
  applyTheme(saved);
  $('themeBtn').addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
}

function showView(id) {
  for (const [v, elId] of Object.entries(VIEW_EL)) $(elId).classList.toggle('hidden', v !== id);
  document.querySelectorAll('.navBtn').forEach(b => b.classList.toggle('active', b.dataset.view === id));
  $('searchWrap').classList.toggle('hidden', id !== 'mechanisms');
  if (id === 'builder') renderBuilder();
  if (id === 'kickoff' && !$('kickoffMain').children.length) renderKickoff();
  if (id === 'mentor') renderMentor();
  if (id === 'team') renderTeamView();
  if (id === 'learn' && !$('learnMain').children.length) renderLearn();
}

// keepAi: true when the AI search itself switched the category.
function pickCategory(id, keepAi = false) {
  if (!keepAi && state.ai) { state.ai = null; $('aiQuery').value = ''; $('aiStatus').textContent = ''; }
  state.cat = id;
  state.type = '';
  $('search').value = '';
  // Type filter chips depend on the category.
  const chips = $('typeChips');
  chips.replaceChildren();
  const types = [...new Set(mechanisms.filter(m => m.category === id).map(m => m.type))];
  segmented(chips, [['', 'All'], ...types.map(t => [t, t])], v => { state.type = v; renderList(); });
  showView('mechanisms');
  renderList();
  loadCdHeroes(id);
  savePrefs();
}

// Open a mechanism's page from anywhere (team page, kickoff, builder).
function goMechanism(m) {
  pickCategory(m.category);
  renderDetail(m);
}

// Category tabs shown at the top of the mechanism list.
function categoryTabs() {
  const row = el('div', null, 'catTabs');
  for (const c of CATEGORIES) {
    const b = el('button', c.name, 'catTab' + (c.id === state.cat ? ' active' : ''));
    b.addEventListener('click', () => pickCategory(c.id));
    row.append(b);
  }
  return row;
}

async function init() {
  initTheme();
  const prefs = loadPrefs(); // last category and slider settings (polish.js)
  mechanisms = await window.api.loadMechanisms();
  // Ratings are calculated from each design's facts by the rubric (rubric.js), never typed in by hand.
  for (const m of mechanisms) { const r = rubric.rate(m); m.ratings = r.ratings; m.ratingWhy = r.why; }
  $('helpBtn').addEventListener('click', showHelp);
  setupShortcuts();

  for (const [k, label] of CRITERIA) {
    const row = el('label', null, 'wrow');
    row.title = MEANING[k];
    const val = el('span', String(weights[k]), 'val');
    const slider = document.createElement('input');
    Object.assign(slider, { type: 'range', min: 0, max: 5, value: weights[k] });
    slider.addEventListener('input', () => { weights[k] = Number(slider.value); val.textContent = slider.value; rerender(); });
    state.sliders[k] = [slider, val];
    row.append(el('span', label), slider, val);
    (ADVANCED.has(k) ? $('advWeights') : $('weights')).append(row);
  }
  $('resetWeights').addEventListener('click', () => {
    for (const [k] of CRITERIA) {
      const [s, v] = state.sliders[k];
      weights[k] = defaultWeight(k); s.value = weights[k]; v.textContent = String(weights[k]);
    }
    rerender();
  });

  $('aiGo').addEventListener('click', runAiSearch);
  $('preloadGo').addEventListener('click', preloadSummaries);
  $('offlineGo').addEventListener('click', downloadOffline);
  $('aiQuery').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runAiSearch(); } });

  segmented($('relChips'), [[0, 'Any'], [3, '3+'], [4, '4+'], [5, '5']], v => { state.minRel = v; renderList(); });
  segmented($('cadChips'), [[false, 'Any'], [true, 'Has CAD']], v => { state.cadOnly = v; renderList(); });
  $('cadChips').title = 'Has CAD = FRCDesign.org has real top-team examples of this design with CAD you can open.';

  $('search').addEventListener('input', () => { if ($('viewTeams').classList.contains('hidden')) renderList(); });

  // Top nav: the main sections. Categories are a row of tabs inside Mechanisms.
  for (const [id, label] of NAV) {
    const b = el('button', label, 'navBtn');
    b.dataset.view = id;
    b.addEventListener('click', () => (id === 'mechanisms' ? pickCategory(state.cat) : showView(id)));
    $('nav').append(b);
  }

  $('teamGo').addEventListener('click', lookupTeam);
  $('teamNum').addEventListener('keydown', e => { if (e.key === 'Enter') lookupTeam(); });

  await loadTeam();
  state.pickCategory = pickCategory;
  pickCategory(CATEGORIES.some(c => c.id === prefs?.cat) ? prefs.cat : 'intake');
  maybeStartTour();

  // Card pictures: an FRCDesign example image for mechanisms that have an examples page.
  for (const m of mechanisms.filter(x => x.fdExamples)) {
    window.api.frcdesignExamples(m.fdExamples).then(r => {
      const img = r.examples?.[m.heroIndex || 0]?.img;
      if (img) { state.heroImg[m.id] = img; updateCardImage(m.id); }
    });
  }
}

init();
