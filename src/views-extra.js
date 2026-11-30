// THROWAWAY DEMO — written by Claude, not student work. Do not submit.
// Extra screens: team profile & decisions, robot builder, build plan, kickoff, mentor,
// and the new mechanism tabs (calculators, failures, parts, prototype check), plus the PDF binder.
// Shares helpers and state with renderer.js (el, $, open, section, loading, mechanisms, state, …).

// ---------- Team data (saved to team-data.json) ----------

const DEFAULT_TEAM = {
  me: 'Me',
  profile: { name: 'Our team', members: 15, budget: 5000, weightLb: 125, motorSlots: 20, tools: { cnc: false, printer: true, lathe: false, mill: false }, experience: 'mid', programmers: 'some' },
  robot: {},
  votes: {},     // mechId -> { person: true }
  comments: {},  // mechId -> [{ who, text, date }]
  decisions: [], // [{ date, title, choice, alternatives, reasons }]
};
let team = structuredClone(DEFAULT_TEAM);
let saveTimer = null;
function saveTeam() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => window.api.teamSave(team), 300);
}
async function loadTeam() {
  const t = await window.api.teamLoad();
  if (t) team = { ...structuredClone(DEFAULT_TEAM), ...t, profile: { ...DEFAULT_TEAM.profile, ...(t.profile || {}), tools: { ...DEFAULT_TEAM.profile.tools, ...(t.profile?.tools || {}) } } };
}
const today = () => new Date().toISOString().slice(0, 10);
const byIdM = (id) => mechanisms.find(m => m.id === id);

// Turns the team profile into slider weights, so rankings fit the team without touching sliders.
function profileWeights(p) {
  const w = { cost: 3, buildTime: 3, complexity: 3, effectiveness: 4, weight: 3, manufacturing: 3, reliability: 4, packaging: 2, robustness: 3, programming: 3, serviceability: 3 };
  w.cost = p.budget < 2000 ? 5 : p.budget < 5000 ? 4 : 2;
  w.manufacturing = p.tools.cnc || p.tools.mill ? 2 : 5;
  if (p.experience === 'rookie') Object.assign(w, { complexity: 5, buildTime: 4, reliability: 5, effectiveness: 3 });
  if (p.experience === 'veteran') Object.assign(w, { complexity: 1, effectiveness: 5 });
  w.programming = p.programmers === 'new' ? 5 : p.programmers === 'strong' ? 1 : 3;
  if (p.members < 10) Object.assign(w, { buildTime: 5, serviceability: 4 });
  return w;
}
function applyWeights(w) {
  for (const [k] of CRITERIA) {
    weights[k] = w[k] ?? 0;
    const [s, v] = state.sliders[k];
    s.value = weights[k]; v.textContent = String(weights[k]);
  }
  if (CRITERIA.some(([k]) => ADVANCED.has(k) && weights[k] > 0)) $('advanced').open = true;
}

// ---------- Team view: profile, decision log, export ----------

function renderTeamView() {
  const main = $('teamMain');
  main.replaceChildren(el('h1', 'Team', 'pageTitle'), el('p', 'Your team\'s profile shapes the rankings and the robot builder. Votes, comments, and decisions are saved on this computer and go into the binder.', 'lede'));
  const p = team.profile;

  const prof = section('Team profile');
  const form = el('div', null, 'formGrid');
  const field = (label, input) => { const l = el('label', null, 'field'); l.append(el('span', label), input); form.append(l); return input; };
  const inp = (type, value, onChange) => { const i = document.createElement('input'); i.type = type; i.value = value; i.addEventListener('change', () => { onChange(type === 'number' ? Number(i.value) : i.value); saveTeam(); }); return i; };
  const sel = (opts, value, onChange) => { const s = document.createElement('select'); opts.forEach(([v, t]) => { const o = el('option', t); o.value = v; s.append(o); }); s.value = value; s.addEventListener('change', () => { onChange(s.value); saveTeam(); }); return s; };
  field('Your name (for votes and comments)', inp('text', team.me, v => { team.me = v || 'Me'; }));
  field('Team name', inp('text', p.name, v => { p.name = v; }));
  field('Members', inp('number', p.members, v => { p.members = v; }));
  field('Budget for this robot ($)', inp('number', p.budget, v => { p.budget = v; }));
  field('Weight limit (lb), check this season\'s rules', inp('number', p.weightLb, v => { p.weightLb = v; }));
  field('Motor power slots', inp('number', p.motorSlots, v => { p.motorSlots = v; }));
  field('Experience', sel([['rookie', 'Rookie / first years'], ['mid', 'A few seasons'], ['veteran', 'Veteran / elite']], p.experience, v => { p.experience = v; }));
  field('Programmers', sel([['new', 'New to coding'], ['some', 'Some experience'], ['strong', 'Strong']], p.programmers, v => { p.programmers = v; }));
  prof.append(form);
  const tools = el('div', null, 'chips');
  for (const [k, label] of [['cnc', 'CNC router'], ['printer', '3D printer'], ['lathe', 'Lathe'], ['mill', 'Mill']]) {
    const c = el('button', `${p.tools[k] ? '✓ ' : ''}${label}`, 'chip' + (p.tools[k] ? ' on' : ''));
    c.addEventListener('click', () => { p.tools[k] = !p.tools[k]; saveTeam(); renderTeamView(); });
    tools.append(c);
  }
  prof.append(el('div', 'Tools we have (click to toggle)', 'hint small'), tools);
  const apply = el('button', 'Set my priorities from this profile', 'primary');
  apply.addEventListener('click', () => { applyWeights(profileWeights(p)); apply.textContent = '✓ Priorities set. Rankings now fit your team'; });
  prof.append(apply);
  main.append(prof);

  // Decision log
  const dec = section('Decision log', 'what you chose, and why: great for your engineering notebook and awards');
  const add = el('div', null, 'formGrid');
  const mk = (ph) => { const i = document.createElement('input'); i.placeholder = ph; add.append(i); return i; };
  const title = mk('Decision (e.g. "Which intake?")'), choice = mk('What we chose'), alts = mk('What else we considered'), why = mk('Why');
  const addBtn = el('button', 'Add decision', 'primary');
  addBtn.addEventListener('click', () => {
    if (!title.value.trim() || !choice.value.trim()) return;
    team.decisions.unshift({ date: today(), title: title.value.trim(), choice: choice.value.trim(), alternatives: alts.value.trim(), reasons: why.value.trim() });
    saveTeam(); renderTeamView();
  });
  dec.append(add, addBtn);
  if (team.decisions.length) {
    const t = el('table', null, 'evTable');
    const hr = el('tr'); ['Date', 'Decision', 'Chose', 'Instead of', 'Why', ''].forEach(h => hr.append(el('th', h))); t.append(hr);
    team.decisions.forEach((d, i) => {
      const tr = el('tr');
      const del = el('button', '✕', 'textBtn'); del.title = 'Delete';
      del.addEventListener('click', () => { team.decisions.splice(i, 1); saveTeam(); renderTeamView(); });
      const td = el('td'); td.append(del);
      tr.append(el('td', d.date), el('td', d.title), el('td', d.choice), el('td', d.alternatives || '—'), el('td', d.reasons || '—'), td);
      t.append(tr);
    });
    dec.append(t);
  } else dec.append(el('p', 'No decisions yet.', 'hint'));
  main.append(dec);

  // Team votes summary
  const votes = section('Team favorites', 'from the 👍 votes on mechanism pages');
  const voted = Object.entries(team.votes).map(([id, who]) => ({ m: byIdM(id), n: Object.keys(who).length, who: Object.keys(who) })).filter(v => v.m && v.n).sort((a, b) => b.n - a.n);
  if (voted.length) voted.forEach(v => {
    const row = el('button', null, 'pairRow link');
    row.append(el('span', `👍 ${v.n}`, 'fitNum'), el('strong', `${v.m.name}`), el('span', `${catOf(v.m.category).name} · ${v.who.join(', ')}`, 'hint'));
    row.addEventListener('click', () => { goMechanism(v.m); });
    votes.append(row);
  });
  else votes.append(el('p', 'No votes yet. Open any mechanism and click 👍.', 'hint'));
  main.append(votes);

  // Export
  const exp = section('Technical binder', 'one click turns all of this into a PDF');
  const go = el('button', 'Export binder as PDF', 'primary');
  const status = el('p', '', 'hint');
  go.addEventListener('click', async () => {
    go.disabled = true; status.textContent = 'Making the PDF…';
    const r = await window.api.exportBinder(binderHtml());
    go.disabled = false;
    status.textContent = r.error || `Saved to ${r.file} and opened it.`;
  });
  exp.append(el('p', 'Includes your team profile, chosen robot with checks, build plan, decision log, team favorites with comments, and sources.', 'hint'), go, status);
  main.append(exp);
}

// ---------- Team votes and comments on a mechanism page ----------

function teamPanel(m) {
  const box = section('Team', 'votes and comments, saved on this computer');
  const who = team.votes[m.id] || {};
  const mine = !!who[team.me];
  const vote = el('button', `👍 ${Object.keys(who).length}${mine ? ' · you voted' : ''}`, 'chip' + (mine ? ' on' : ''));
  vote.addEventListener('click', () => {
    team.votes[m.id] = team.votes[m.id] || {};
    if (mine) delete team.votes[m.id][team.me]; else team.votes[m.id][team.me] = true;
    saveTeam(); box.replaceWith(teamPanel(m));
  });
  const addRobot = el('button', team.robot[m.category] === m.id ? '✓ On our robot' : '+ Add to our robot', 'chip' + (team.robot[m.category] === m.id ? ' on' : ''));
  addRobot.addEventListener('click', () => {
    if (team.robot[m.category] === m.id) delete team.robot[m.category]; else team.robot[m.category] = m.id;
    saveTeam(); box.replaceWith(teamPanel(m));
  });
  const row = el('div', null, 'chips');
  row.append(vote, addRobot);
  if (Object.keys(who).length) row.append(el('span', Object.keys(who).join(', '), 'hint'));
  box.append(row);

  for (const c of team.comments[m.id] || []) {
    const q = el('div', null, 'comment');
    q.append(el('strong', c.who), el('span', ` · ${c.date}`, 'hint'), el('div', c.text));
    box.append(q);
  }
  const input = document.createElement('input');
  input.placeholder = `Comment as ${team.me}…`;
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !input.value.trim()) return;
    (team.comments[m.id] = team.comments[m.id] || []).push({ who: team.me, text: input.value.trim(), date: today() });
    saveTeam(); box.replaceWith(teamPanel(m));
  });
  box.append(input);
  return box;
}

// ---------- Mechanism tabs: calculators, parts, failures, prototype check ----------

function buildCalc(pane, m) {
  const c = calcs.CALCS[m.category];
  if (!c) { pane.append(el('p', 'No calculator for this category yet.', 'hint')); return; }
  const sec = section(c.title, 'change any number; results update instantly');
  sec.append(el('p', c.about, 'hint'));
  const vals = Object.fromEntries(c.inputs.map(i => [i.key, i.value]));
  const form = el('div', null, 'formGrid');
  const out = el('div');
  const update = () => {
    const r = c.run(vals);
    out.replaceChildren();
    const g = el('div', null, 'stats');
    r.outputs.forEach(o => { const s = el('div', null, 'stat'); s.append(el('span', `${o.value}${o.unit && o.value !== '—' ? ' ' + o.unit : ''}`, 'bigNum small'), el('span', o.label, 'hint')); g.append(s); });
    out.append(g);
    r.checks.forEach(ch => out.append(el('p', `${ch.ok ? '✓' : '⚠'} ${ch.text}`, ch.ok ? 'up' : 'down')));
  };
  for (const i of c.inputs) {
    const l = el('label', null, 'field');
    let input;
    if (i.type === 'motor') {
      input = document.createElement('select');
      Object.keys(calcs.MOTORS).forEach(name => input.append(el('option', name)));
      input.value = i.value;
      input.addEventListener('change', () => { vals[i.key] = input.value; update(); });
    } else {
      input = document.createElement('input');
      Object.assign(input, { type: 'number', value: i.value, step: i.step });
      input.addEventListener('input', () => { const n = Number(input.value); if (Number.isFinite(n) && n > 0) { vals[i.key] = n; update(); } });
    }
    l.append(el('span', `${i.label}${i.unit ? ` (${i.unit})` : ''}`), input);
    form.append(l);
  }
  sec.append(form, out, el('p', 'Motor specs are approximate published numbers. Rules of thumb are starting points: prototype and test.', 'hint small'));
  update();
  pane.append(sec);
}

const VENDOR_SEARCH = {
  'WCP': 'https://wcproducts.com/search?q=', 'AndyMark': 'https://www.andymark.com/search?q=',
  'Swerve Drive Specialties': 'https://www.swervedrivespecialties.com/search?q=', 'The Thrifty Bot': 'https://www.thethriftybot.com/search?q=',
  'REV': 'https://www.revrobotics.com/search.php?search_query=',
};
function buildParts(pane, m) {
  const e = m.estimate || {};
  const sec = section('Weight and cost', 'rough demo estimates');
  const g = el('div', null, 'stats');
  for (const [v, l] of [[`${e.weightLb ?? '—'} lb`, 'estimated weight'], [e.costUsd ? `$${e.costUsd[0]}–$${e.costUsd[1]}` : '—', 'estimated cost'], [String(m.interface?.motors ?? '—'), 'motors']]) {
    const s = el('div', null, 'stat'); s.append(el('span', v, 'bigNum small'), el('span', l, 'hint')); g.append(s);
  }
  sec.append(g, el('p', e.note || '', 'hint small'));
  const parts = section('Typical parts', 'each opens a search on the store\'s site');
  for (const p of m.parts || []) {
    const b = el('button', null, 'pairRow link');
    b.append(el('span', '🛒', 'fitNum'), el('strong', p.name), el('span', `Search ${p.vendor} for "${p.query}"`, 'hint'));
    b.addEventListener('click', () => open((VENDOR_SEARCH[p.vendor] || VENDOR_SEARCH.WCP) + encodeURIComponent(p.query)));
    parts.append(b);
  }
  pane.append(sec, parts);
}

function buildFailures(pane, m) {
  const sec = section('How it fails', 'pulled from Chief Delphi by the local AI, with sources');
  sec.append(loading('Reading Chief Delphi for failures. This takes 30 seconds to a few minutes, and waits behind any AI summary already running.'));
  pane.append(sec);
  window.api.aiFailures(m.name, m.cdQuery).then(r => {
    sec.querySelector('.loading')?.remove();
    if (r.error) { sec.append(el('p', r.error === 'ollama-off' ? 'Ollama isn\'t running. Open it from the Start menu.' : r.error, 'hint')); return; }
    if (!r.failures.length) { sec.append(el('p', 'The top threads don\'t describe any failures for this design.', 'hint')); return; }
    for (const f of r.failures) {
      const card = el('div', null, 'failure');
      card.append(el('strong', f.problem), el('div', `Cause: ${f.cause}`, 'hint'), el('div', `Fix: ${f.fix}`));
      const cites = el('div');
      f.sources.forEach(n => { const s = r.sources[n - 1]; if (!s) return; const a = el('button', `[${n}]`, 'cite'); a.title = `${s.user} · ${s.likes} likes`; a.addEventListener('click', () => open(s.url)); cites.append(a); });
      card.append(cites);
      sec.append(card);
    }
    sec.append(el('p', `Found by ${r.model}${r.cached ? ' (saved copy)' : ` in ${r.seconds}s`}. Small local models make mistakes: click the [numbers] to check.`, 'hint small'));
  });
}

function buildCheck(pane, m) {
  const sec = section('Check my prototype', 'upload a photo; the local AI checks it against FRCDesign\'s expert rules');
  const file = document.createElement('input');
  Object.assign(file, { type: 'file', accept: 'image/*' });
  const preview = el('div');
  const out = el('div');
  file.addEventListener('change', () => {
    const f = file.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const original = String(reader.result);
      const img = document.createElement('img');
      img.src = original; img.className = 'protoImg';
      preview.replaceChildren(img);
      await img.decode().catch(() => {});
      // Convert to a JPEG no bigger than 1024 px: the local model can't read every format
      // (like .webp), and smaller pictures are much faster for it to look at.
      const scale = Math.min(1, 1024 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((img.naturalWidth || 1) * scale);
      canvas.height = Math.round((img.naturalHeight || 1) * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      out.replaceChildren(loading('Looking at your photo. This can take a few minutes on this computer.'));
      const r = await window.api.aiCritique(dataUrl.split(',')[1], m.name, m.guides);
      out.replaceChildren();
      if (r.error) { out.append(el('p', r.error === 'ollama-off' ? 'Ollama isn\'t running. Open it from the Start menu.' : r.error, 'hint')); return; }
      out.append(el('p', r.sees, 'aiVerdict'));
      if (r.good.length) { out.append(el('div', 'Looks right', 'aiSub')); const ul = el('ul', null, 'aiPoints'); r.good.forEach(g => ul.append(el('li', g))); out.append(ul); }
      if (r.concerns.length) {
        out.append(el('div', 'Possible problems', 'aiSub'));
        r.concerns.forEach(c => { const d = el('div', null, 'failure'); d.append(el('strong', c.issue), el('div', `What shows it: ${c.evidence}`, 'hint'), el('div', `Rule: ${c.rule}`, 'hint'), el('div', `Try: ${c.suggestion}`)); out.append(d); });
      }
      if (r.cantTell?.length) { out.append(el('div', 'Can\'t tell from a photo (check these by testing)', 'aiSub')); const ul = el('ul', null, 'aiPoints'); r.cantTell.forEach(t => ul.append(el('li', t))); out.append(ul); }
      out.append(el('p', `Confidence: ${r.confidence}. A ${r.seconds}s look from a small local model at one photo: treat this as a second opinion, not a verdict.`, 'hint small'));
    };
    reader.readAsDataURL(f);
  });
  sec.append(file, preview, out);
  pane.append(sec);
}

// ---------- Robot builder + build plan ----------

function renderBuilder() {
  const main = $('builderMain');
  main.replaceChildren(el('h1', 'Robot builder', 'pageTitle'), el('p', 'Pick one mechanism per job. The builder adds up weight, motors, and cost against your team profile, and checks that everything connects.', 'lede'));
  const p = team.profile;

  const picksSec = section('Our robot', `limits from the Team page: ${p.weightLb} lb, ${p.motorSlots} motor slots, $${p.budget}`);
  const grid = el('div', null, 'formGrid');
  for (const slot of builder.SLOTS) {
    const options = mechanisms.filter(m => m.category === slot).map(m => ({ m, s: score(m) })).sort((a, b) => b.s - a.s);
    const s = document.createElement('select');
    s.append(el('option', '— none —'));
    options.forEach(({ m, s: sc }) => { const o = el('option', `${m.name} (${sc.toFixed(1)})`); o.value = m.id; s.append(o); });
    s.value = team.robot[slot] || '— none —';
    s.addEventListener('change', () => { if (s.selectedIndex === 0) delete team.robot[slot]; else team.robot[slot] = s.value; saveTeam(); renderBuilder(); });
    const l = el('label', null, 'field');
    l.append(el('span', catOf(slot).name), s);
    grid.append(l);
  }
  const auto = el('button', 'Auto-pick the best for my priorities', 'textBtn');
  auto.addEventListener('click', () => {
    // Best-scoring drivebase, intake, and shooter; then the best-scoring others that connect well.
    for (const slot of ['drivebase', 'intake', 'shooter']) {
      const best = mechanisms.filter(m => m.category === slot).sort((a, b) => score(b) - score(a))[0];
      if (best) team.robot[slot] = best.id;
    }
    saveTeam(); renderBuilder();
  });
  const clear = el('button', 'Clear', 'textBtn');
  clear.addEventListener('click', () => { team.robot = {}; saveTeam(); renderBuilder(); });
  picksSec.append(grid, auto, el('span', ' · '), clear);
  main.append(picksSec);

  const picks = Object.fromEntries(Object.entries(team.robot).map(([k, id]) => [k, byIdM(id)]).filter(([, m]) => m));
  if (!Object.keys(picks).length) { main.append(el('p', 'Pick some mechanisms above, or use Auto-pick.', 'hint')); return; }
  const r = builder.analyze(picks, p);

  const tot = el('div', null, 'stats');
  for (const [v, l, bad] of [
    [`${r.totals.weightLb} / ${p.weightLb} lb`, 'mechanism weight', r.totals.weightLb > p.weightLb],
    [`${r.totals.motors} / ${p.motorSlots}`, 'motors', r.totals.motors > p.motorSlots],
    [`$${r.totals.costLow}–$${r.totals.costHigh}`, `vs. $${p.budget} budget`, r.totals.costLow > p.budget],
  ]) { const s = el('div', null, 'stat' + (bad ? ' badStat' : '')); s.append(el('span', v, 'bigNum small'), el('span', l, 'hint')); tot.append(s); }
  main.append(tot);

  const checks = section('Checks');
  r.checks.forEach(c => checks.append(el('p', `${c.level === 'ok' ? '✓' : c.level === 'warn' ? '⚠' : '✕'} ${c.text}`, c.level === 'ok' ? 'up' : c.level === 'warn' ? 'warnText' : 'down')));
  main.append(checks);

  if (r.pairs.length) {
    const pairs = section('How the mechanisms work together', 'calculated from how each one connects');
    r.pairs.sort((a, b) => a.fit - b.fit).forEach(x => {
      const row = el('div', null, 'pairRow');
      row.append(el('span', `${x.fit}/5`, 'fitNum'), el('strong', `${x.a.name} + ${x.b.name}`), el('span', x.reasons.join(' '), 'hint'));
      pairs.append(row);
    });
    main.append(pairs);
  }

  const planSec = section('6-week build plan', 'harder mechanisms get more prototyping time');
  const pl = plan.makePlan(Object.values(picks), { members: p.members });
  pl.warnings.forEach(w => planSec.append(el('p', `⚠ ${w}`, 'warnText')));
  const weeks = el('div', null, 'weeks');
  for (const w of pl.weeks) {
    const col = el('div', null, 'week');
    col.append(el('div', `Week ${w.n}`, 'weekN'), el('div', w.focus, 'hint small'));
    w.tasks.forEach(t => { const d = el('div', null, 'taskItem'); d.append(el('span', t.team, 'teamTag'), el('span', t.text)); col.append(d); });
    weeks.append(col);
  }
  planSec.append(weeks);
  main.append(planSec);

  const log = el('button', 'Record this robot in the decision log', 'primary');
  log.addEventListener('click', () => {
    team.decisions.unshift({ date: today(), title: 'Robot design', choice: Object.values(picks).map(m => m.name).join(' + '), alternatives: '', reasons: `Robot builder: ${r.totals.weightLb} lb, ${r.totals.motors} motors, $${r.totals.costLow}–$${r.totals.costHigh}.` });
    saveTeam(); log.textContent = '✓ Added to the decision log (Team page)';
  });
  main.append(log);
}

// ---------- Kickoff mode ----------

function renderKickoff() {
  const main = $('kickoffMain');
  main.replaceChildren(el('h1', 'Kickoff mode', 'pageTitle'), el('p', 'Paste the game overview and scoring sections of this season\'s game manual (a few pages). The local AI works out the game piece and the robot\'s jobs, and suggests mechanisms for each.', 'lede'));
  const ta = document.createElement('textarea');
  ta.rows = 12; ta.placeholder = 'Paste game manual text here…';
  const go = el('button', 'Analyze the game', 'primary');
  const out = el('div');
  go.addEventListener('click', async () => {
    go.disabled = true;
    out.replaceChildren(loading('Reading the manual. This takes a few minutes on this computer.'));
    const r = await window.api.aiKickoff(ta.value, mechanisms.map(m => ({ id: m.id, name: m.name, category: m.category })));
    go.disabled = false;
    out.replaceChildren();
    if (r.error) { out.append(el('p', r.error === 'ollama-off' ? 'Ollama isn\'t running. Open it from the Start menu.' : r.error, 'hint')); return; }
    const sec = section('What the robot needs to do', `read by the local AI in ${r.seconds}s; check it against the manual`);
    sec.append(el('p', `Game piece: ${r.gamePiece}`, 'aiVerdict'));
    for (const t of r.tasks) {
      const row = el('div', null, 'failure');
      row.append(el('strong', `${t.task} → ${catOf(t.category).name}`), el('div', t.why, 'hint'));
      const chips = el('div', null, 'chips');
      t.suggested.map(byIdM).filter(Boolean).forEach(m => { const c = el('button', m.name, 'chip'); c.addEventListener('click', () => goMechanism(m)); chips.append(c); });
      row.append(chips);
      sec.append(row);
    }
    if (r.notes) sec.append(el('p', `Rules to watch: ${r.notes}`, 'hint'));
    const send = el('button', 'Send the first suggestions to the robot builder', 'primary');
    send.addEventListener('click', () => {
      for (const t of r.tasks) { const first = t.suggested.map(byIdM).find(Boolean); if (first) team.robot[first.category] = first.id; }
      saveTeam(); showView('builder');
    });
    sec.append(send);
    out.append(sec);
  });
  main.append(ta, go, out);
}

// ---------- Ask a mentor ----------

const mentorLog = [];
function renderMentor() {
  const main = $('mentorMain');
  main.replaceChildren(el('h1', 'Ask a mentor', 'pageTitle'), el('p', 'Ask any FRC design question. The local AI answers from Chief Delphi posts and cites them, so you can check.', 'lede'));
  const log = el('div');
  for (const x of mentorLog) log.append(mentorBubble(x));
  const row = el('div', null, 'askRow');
  const input = document.createElement('input');
  input.placeholder = 'e.g. why does my intake jam on game pieces that come in at an angle?';
  const go = el('button', 'Ask', 'primary');
  const ask = async () => {
    const q = input.value.trim();
    if (!q) return;
    input.value = '';
    const entry = { q, r: null };
    mentorLog.push(entry);
    const bubble = mentorBubble(entry);
    log.append(bubble);
    entry.r = await window.api.aiMentor(q);
    bubble.replaceWith(mentorBubble(entry));
  };
  go.addEventListener('click', ask);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') ask(); });
  row.append(input, go);
  main.append(log, row);
}
function mentorBubble({ q, r }) {
  const box = el('div', null, 'mentorItem');
  box.append(el('div', q, 'mentorQ'));
  if (!r) { box.append(loading('Reading Chief Delphi and writing an answer. This takes a minute or two.')); return box; }
  if (r.error) { box.append(el('p', r.error === 'ollama-off' ? 'Ollama isn\'t running. Open it from the Start menu.' : r.error, 'hint')); return box; }
  const a = el('div', null, 'ai');
  a.append(el('p', r.answer, 'aiVerdict'));
  const ul = el('ul', null, 'aiPoints');
  for (const p of r.points) {
    const li = el('li', p.text + ' ');
    p.sources.forEach(n => { const s = r.sources[n - 1]; if (!s) return; const c = el('button', `[${n}]`, 'cite'); c.title = `${s.user} · ${s.thread}`; c.addEventListener('click', () => open(s.url)); li.append(c); });
    ul.append(li);
  }
  a.append(ul, el('p', `${r.caveat} Answered by ${r.model}${r.cached ? ' (saved copy)' : ` in ${r.seconds}s`}.`, 'hint small'));
  box.append(a);
  return box;
}

// ---------- Binder PDF ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function binderHtml() {
  const p = team.profile;
  const picks = Object.fromEntries(Object.entries(team.robot).map(([k, id]) => [k, byIdM(id)]).filter(([, m]) => m));
  const chosen = Object.values(picks);
  const a = chosen.length ? builder.analyze(picks, p) : null;
  const pl = chosen.length ? plan.makePlan(chosen, { members: p.members }) : null;
  const voted = Object.entries(team.votes).map(([id, who]) => ({ m: byIdM(id), who: Object.keys(who) })).filter(v => v.m && v.who.length).sort((x, y) => y.who.length - x.who.length);
  const rows = (arr) => arr.join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.name)} technical binder</title><style>
body{font-family:Segoe UI,Arial,sans-serif;color:#1a1d24;margin:0;font-size:11pt;line-height:1.45}
h1{font-size:24pt;margin:0 0 4px}h2{font-size:15pt;border-bottom:2px solid #f5a524;padding-bottom:3px;margin:22px 0 8px}
table{width:100%;border-collapse:collapse;margin:6px 0}th,td{border:1px solid #ccd;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f3f4f7}
.muted{color:#667}.ok{color:#1f7a4a}.warn{color:#9a6a00}.bad{color:#b3261e}.demo{background:#fdecea;border:1px solid #b3261e;padding:6px 10px;font-size:9.5pt}
</style></head><body>
<p class="demo">Made with a THROWAWAY DEMO app written by Claude. Ratings and estimates in it are not researched. Verify everything before using it in a real binder.</p>
<h1>${esc(p.name)}: Technical Binder</h1><p class="muted">Generated ${today()} · ${esc(p.members)} members · budget $${esc(p.budget)} · ${esc(p.experience)} team, ${esc(p.programmers)} programmers</p>
<h2>Our robot</h2>${chosen.length ? `<table><tr><th>Job</th><th>Mechanism</th><th>Weight</th><th>Cost</th><th>Motors</th></tr>${rows(Object.entries(picks).map(([slot, m]) => `<tr><td>${esc(catOf(slot).name)}</td><td>${esc(m.name)}</td><td>${esc(m.estimate?.weightLb)} lb</td><td>$${esc(m.estimate?.costUsd?.[0])}–$${esc(m.estimate?.costUsd?.[1])}</td><td>${esc(m.interface?.motors)}</td></tr>`))}</table>
<p><b>Totals:</b> ${a.totals.weightLb} lb · ${a.totals.motors} motors · $${a.totals.costLow}–$${a.totals.costHigh}</p>
<ul>${rows(a.checks.map(c => `<li class="${c.level}">${esc(c.text)}</li>`))}</ul>` : '<p class="muted">No robot chosen yet.</p>'}
${pl ? `<h2>Build plan</h2><table><tr><th>Week</th><th>Focus</th><th>Tasks</th></tr>${rows(pl.weeks.map(w => `<tr><td>${w.n}</td><td>${esc(w.focus)}</td><td>${rows(w.tasks.map(t => `<b>${esc(t.team)}:</b> ${esc(t.text)}<br>`))}</td></tr>`))}</table>${rows(pl.warnings.map(w => `<p class="warn">⚠ ${esc(w)}</p>`))}` : ''}
<h2>Decision log</h2>${team.decisions.length ? `<table><tr><th>Date</th><th>Decision</th><th>Chose</th><th>Instead of</th><th>Why</th></tr>${rows(team.decisions.map(d => `<tr><td>${esc(d.date)}</td><td>${esc(d.title)}</td><td>${esc(d.choice)}</td><td>${esc(d.alternatives)}</td><td>${esc(d.reasons)}</td></tr>`))}</table>` : '<p class="muted">No decisions recorded.</p>'}
<h2>Team favorites and comments</h2>${voted.length ? rows(voted.map(v => `<p><b>${esc(v.m.name)}</b> (${esc(catOf(v.m.category).name)}): ${v.who.length} vote(s) from ${esc(v.who.join(', '))}</p>${rows((team.comments[v.m.id] || []).map(c => `<p class="muted">“${esc(c.text)}” · ${esc(c.who)}, ${esc(c.date)}</p>`))}`)) : '<p class="muted">No votes yet.</p>'}
<h2>Sources</h2><ul>${rows(chosen.flatMap(m => (m.guides || []).map(g => `<li>${esc(m.name)}: FRCDesign.org, https://www.frcdesign.org${esc(g.page)}</li>`)))}
<li>Chief Delphi discussions: https://www.chiefdelphi.com</li><li>Match results: The Blue Alliance, https://www.thebluealliance.com</li></ul>
</body></html>`;
}
