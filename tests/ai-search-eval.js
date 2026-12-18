// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Runs many plain-English requests through the real AI search (same code the app uses) and checks
// whether the local model understood each one. Run: node tests/ai-search-eval.js
// Requests run one at a time on purpose: a laptop can't run several copies of the model at once.

const fs = require('fs');
const path = require('path');
const { advancedSearch, OLLAMA_MODEL } = require('../ai-search');
const { compat } = require('../src/compat.js');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mechanisms.json'), 'utf8'));
const catalog = data.map(m => ({ id: m.id, name: m.name, category: m.category, type: m.type, summary: m.summary }));
// Same meanings the app sends (src/renderer.js MEANING).
const criteria = [
  ['cost', '5 = cheapest'], ['buildTime', '5 = fastest to build'], ['complexity', '5 = SIMPLEST, 1 = most complex'],
  ['effectiveness', '5 = performs or scores best'], ['weight', '5 = lightest'], ['manufacturing', '5 = easiest to make with basic tools'],
  ['reliability', '5 = rarely breaks'], ['packaging', '5 = most compact, easiest to fit in the robot'],
  ['robustness', '5 = survives hits and defense best'], ['programming', '5 = easiest to program and control'],
  ['serviceability', '5 = quickest to repair at competition'],
].map(([key, meaning]) => ({ key, label: key, meaning }));

// expect: cat = category; complex/simple = complexity limit; pair = any of these ids in pairWith;
// top = these criteria should be among the highest weights.
const CASES = [
  { q: 'a complex arm that works simply with a cascade elevator', cat: 'arm', complex: true, pair: ['cascade-elevator'] },
  { q: 'the cheapest, simplest intake a rookie team can build', cat: 'intake', simple: true, top: ['cost'] },
  { q: 'a shooter that can score from anywhere on the field', cat: 'shooter', top: ['effectiveness'] },
  { q: 'a drivebase that wins pushing matches and survives heavy defense', cat: 'drivebase', top: ['robustness'] },
  { q: 'an elevator we can repair quickly between matches', cat: 'elevator', top: ['serviceability'] },
  { q: 'a light climber that will not break', cat: 'climber', top: ['weight', 'reliability'] },
  { q: 'an intake that hands notes simply to a hooded flywheel shooter', cat: 'intake', pair: ['hooded-flywheel'] },
  { q: 'swerve-level performance but our programmers are brand new', cat: 'drivebase', top: ['programming', 'effectiveness'] },
  { q: 'a compact arm for a really small robot', cat: 'arm', top: ['packaging'] },
  { q: 'an advanced, high-end shooter that works with our under-the-bumper intake', cat: 'shooter', complex: true, pair: ['utb-fixed', 'utb-funnel', 'mecanum-centering'] },
  { q: 'we only have hand tools and no CNC, we need a cheap elevator', cat: 'elevator', top: ['manufacturing', 'cost'] },
  { q: 'a claw that can survive getting hit by defenders', cat: 'intake', top: ['robustness'] },
  { q: 'a simple climber that works with our single jointed arm', cat: 'climber', simple: true, pair: ['single-arm'] },
  { q: 'competition is in two weeks, we need a shooter we can build fast', cat: 'shooter', top: ['buildTime'] },
  { q: 'the most effective intake possible, money is no object', cat: 'intake', top: ['effectiveness'] },
  { q: 'an arm our programmers can control easily that carries a roller claw', cat: 'arm', top: ['programming'], pair: ['claw-motorized'] },
  { q: 'drive base for a rookie team with a tiny budget', cat: 'drivebase', top: ['cost'] },
  { q: 'a really sophisticated elevator that reaches high fast and works with a pivoting wrist', cat: 'elevator', complex: true, pair: ['wrist-roller'] },
  { q: 'shooter that fits in a tight space and is easy to fix', cat: 'shooter', top: ['packaging', 'serviceability'] },
  { q: 'something that holds the robot up at the end of the match and works with a telescoping arm', cat: 'climber', pair: ['telescoping-arm'] },
];

function check(c, r) {
  const p = r.parsed, fails = [];
  if (c.cat && p.category !== c.cat) fails.push(`category ${p.category} (wanted ${c.cat})`);
  const cx = p.limits.find(l => l.criterion === 'complexity');
  if (c.complex && !(cx && cx.max <= 2)) fails.push(`no "complex" rule (${cx ? `${cx.min}-${cx.max}` : 'none'})`);
  if (c.simple && !(cx && cx.min >= 4)) fails.push(`no "simple" rule (${cx ? `${cx.min}-${cx.max}` : 'none'})`);
  if (c.pair && !c.pair.some(id => p.pairWith.includes(id))) fails.push(`pairWith [${p.pairWith}] (wanted one of ${c.pair})`);
  if (c.top) {
    const maxW = Math.max(...Object.values(p.weights));
    const topKeys = Object.entries(p.weights).filter(([, w]) => w > 0 && w >= maxW - 1).map(([k]) => k);
    const missing = c.top.filter(k => !topKeys.includes(k));
    if (missing.length) fails.push(`weights missed ${missing} (top: ${topKeys.join(',') || 'none'})`);
  }
  return fails;
}

(async () => {
  console.log(`AI search test: ${CASES.length} requests, model ${OLLAMA_MODEL}, one at a time\n`);
  const results = [];
  const t0 = Date.now();
  for (const [i, c] of CASES.entries()) {
    let r, fails;
    try {
      r = await advancedSearch(c.q, catalog, criteria, c.cat || 'intake');
      fails = check(c, r);
    } catch (err) {
      fails = [`ERROR: ${err.message}`];
    }
    const ok = fails.length === 0;
    results.push({ ...c, ok, fails, result: r });
    console.log(`${String(i + 1).padStart(2)}. ${ok ? 'PASS' : 'FAIL'}  ${r ? `${r.seconds}s` : ''}  "${c.q}"`);
    if (r) {
      const p = r.parsed;
      const w = Object.entries(p.weights).filter(([, v]) => v > 0).map(([k, v]) => `${k}${v}`).join(' ');
      const lim = p.limits.map(l => `${l.criterion} ${l.min}-${l.max}`).join(', ');
      console.log(`      -> ${p.category} | weights: ${w || 'none'} | rules: ${lim || 'none'} | with: ${p.pairWith.join(',') || 'none'}`);
      if (r.fixes?.length) console.log(`      keyword backup fixed: ${r.fixes.join('; ')}`);
      // Best partner by the compatibility rules, to show what the app would rank first.
      if (p.pairWith.length) {
        const targets = data.filter(m => p.pairWith.includes(m.id));
        const best = data.filter(m => m.category === p.category)
          .map(m => ({ m, fit: Math.min(...targets.map(t => compat(m, t).fit)) }))
          .sort((x, y) => y.fit - x.fit)[0];
        if (best) console.log(`      best fit with ${p.pairWith.join(' + ')}: ${best.m.name} (${best.fit}/5)`);
      }
    }
    for (const f of fails) console.log(`      ✗ ${f}`);
  }
  const passed = results.filter(x => x.ok).length;
  const rescued = results.filter(x => x.ok && x.result?.fixes?.length).length;
  console.log(`\n${passed}/${CASES.length} passed in ${Math.round((Date.now() - t0) / 1000)}s (${rescued} of those needed the keyword backup)`);
  fs.writeFileSync(path.join(__dirname, 'ai-search-eval-results.json'), JSON.stringify(results, null, 2));
})();
