// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Fast automatic checks (no internet, no AI). Run: npm test
// If a code change breaks the ranking math, the compatibility rules, the keyword backup,
// or the data file, one of these fails and says what broke.

const test = require('node:test');
const assert = require('node:assert/strict');
const { weightedScore, blend, meetsLimits } = require('../src/scoring.js');
const { compat } = require('../src/compat.js');
const { applyKeywordRules } = require('../ai-search.js');
const data = require('../data/mechanisms.json');

const byId = (id) => data.find(m => m.id === id);
const KEYS = ['cost', 'buildTime', 'complexity', 'effectiveness', 'weight', 'manufacturing', 'reliability', 'packaging', 'robustness', 'programming', 'serviceability'];
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should equal ${b}`);

// ---------- Ranking math ----------

test('equal weights give a plain average', () => {
  close(weightedScore({ cost: 4, reliability: 2 }, { cost: 1, reliability: 1 }), 3);
});

test('weights change the result (the 4×5 + 2×1 ÷ 6 example)', () => {
  close(weightedScore({ cost: 4, reliability: 2 }, { cost: 5, reliability: 1 }), 22 / 6);
});

test('criteria with weight 0 are ignored', () => {
  close(weightedScore({ cost: 5, reliability: 1 }, { cost: 3, reliability: 0 }), 5);
});

test('all weights 0 gives 0, not a divide-by-zero', () => {
  assert.equal(weightedScore({ cost: 5 }, { cost: 0 }), 0);
  assert.equal(weightedScore({ cost: 5 }, {}), 0);
});

test('a missing rating counts as 0', () => {
  close(weightedScore({ cost: 4 }, { cost: 1, reliability: 1 }), 2);
});

test('score always stays between 0 and 5 for real data', () => {
  const w = Object.fromEntries(KEYS.map(k => [k, 3]));
  for (const m of data) {
    const s = weightedScore(m.ratings, w);
    assert.ok(s >= 0 && s <= 5, `${m.id} scored ${s}`);
  }
});

test('AI blend is 60% score + 40% fit, and no fit means no change', () => {
  close(blend(4, 2), 0.6 * 4 + 0.4 * 2);
  assert.equal(blend(3.5, undefined), 3.5);
});

test('hard rules keep only mechanisms inside the range', () => {
  assert.equal(meetsLimits({ complexity: 2 }, [{ criterion: 'complexity', min: 1, max: 2 }]), true);
  assert.equal(meetsLimits({ complexity: 4 }, [{ criterion: 'complexity', min: 1, max: 2 }]), false);
  assert.equal(meetsLimits({ complexity: 4 }, []), true);
  assert.equal(meetsLimits({ complexity: 4 }, undefined), true);
});

// ---------- Compatibility rules ----------

test('every pair of mechanisms gets a fit from 1 to 5 with at least one reason', () => {
  for (const a of data) for (const b of data) {
    if (a === b) continue;
    const r = compat(a, b);
    assert.ok(Number.isInteger(r.fit) && r.fit >= 1 && r.fit <= 5, `${a.id}+${b.id} fit ${r.fit}`);
    assert.ok(r.reasons.length > 0, `${a.id}+${b.id} has no reason`);
  }
});

test('handoff height matters: low intake fits a low shooter better than a mid one', () => {
  assert.ok(compat(byId('utb-fixed'), byId('fixed-shooter')).fit > compat(byId('utb-fixed'), byId('hooded-flywheel')).fit);
});

test('a wrist mounts directly on an elevator carriage', () => {
  const r = compat(byId('wrist-roller'), byId('cascade-elevator'));
  assert.ok(r.fit >= 4, `fit ${r.fit}`);
  assert.ok(r.reasons.some(x => /carriage/.test(x)));
});

test('pneumatics used by only one mechanism lowers the fit', () => {
  const pneu = compat(byId('claw-pneumatic'), byId('single-arm')).fit;
  const motor = compat(byId('claw-motorized'), byId('single-arm')).fit;
  assert.ok(pneu < motor, `pneumatic ${pneu} should be lower than motorized ${motor}`);
  assert.ok(compat(byId('claw-pneumatic'), byId('single-arm')).reasons.some(x => /pneumatic/i.test(x)));
});

// ---------- Keyword backup (AI search) ----------

const catalog = data.map(m => ({ id: m.id, name: m.name, category: m.category }));
const empty = () => ({ category: 'any', weights: Object.fromEntries(KEYS.map(k => [k, 0])), limits: [], pairWith: [], summary: '' });
const rules = (text, parsed = empty()) => { applyKeywordRules(text, parsed, catalog); return parsed; };

test('"works simply with" does not count as wanting a simple mechanism', () => {
  const p = rules('a complex arm that works simply with a cascade elevator');
  const cx = p.limits.find(l => l.criterion === 'complexity');
  assert.ok(cx && cx.max <= 2, 'should be a complex rule');
  assert.deepEqual(p.pairWith, ['cascade-elevator']);
  assert.equal(p.category, 'arm');
});

test('the first category mentioned is the one wanted; later ones are partners', () => {
  const p = rules('an intake that feeds a hooded shooter');
  assert.equal(p.category, 'intake');
  assert.ok(p.pairWith.includes('hooded-flywheel'));
});

test('rules that demand something be bad are removed', () => {
  const p = empty();
  p.limits = [{ criterion: 'packaging', min: 1, max: 3 }, { criterion: 'cost', min: 1, max: 5 }];
  rules('a shooter that can score from anywhere', p);
  assert.deepEqual(p.limits, []);
});

test('a complexity rule nobody asked for is removed', () => {
  const p = empty();
  p.limits = [{ criterion: 'complexity', min: 1, max: 2 }];
  rules('an elevator we can repair quickly between matches', p);
  assert.ok(!p.limits.some(l => l.criterion === 'complexity'));
  assert.ok(p.weights.serviceability >= 4);
});

test('a claw is an intake, not a climber', () => {
  const p = empty();
  p.category = 'climber';
  rules('a claw that can survive getting hit by defenders', p);
  assert.equal(p.category, 'intake');
  assert.ok(p.weights.robustness >= 4);
});

// ---------- Data file ----------

test('ids are unique and every category is known', () => {
  const ids = data.map(m => m.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate id');
  const cats = new Set(['intake', 'shooter', 'elevator', 'arm', 'drivebase', 'climber']);
  for (const m of data) assert.ok(cats.has(m.category), `${m.id}: unknown category ${m.category}`);
});

test('every mechanism has all 11 ratings, each a whole number from 1 to 5', () => {
  for (const m of data) for (const k of KEYS) {
    const v = m.ratings[k];
    assert.ok(Number.isInteger(v) && v >= 1 && v <= 5, `${m.id}.${k} = ${v}`);
  }
});

test('rubric: the ratings in the data file match what the rubric calculates from the facts', () => {
  const { rate } = require('../src/rubric.js');
  for (const m of data) {
    assert.ok(m.facts, `${m.id}: no facts`);
    assert.deepEqual(m.ratings, rate(m).ratings, `${m.id}: run node tools/apply-ratings.js`);
  }
});

test('rubric: a fixed under-the-bumper roller works out by hand', () => {
  const { rate } = require('../src/rubric.js');
  const m = data.find(x => x.id === 'utb-fixed');
  // 1 motor: cost 5 − ½ = 4.5 → 5. Plates: manufacturing starts at 4. Rollers + full width: effectiveness 1 + 2 = 3.
  const r = rate(m);
  assert.equal(r.ratings.cost, 5); assert.equal(r.ratings.manufacturing, 4); assert.equal(r.ratings.effectiveness, 3);
});

test('rubric: sticking out past the bumper lowers robustness', () => {
  const { rate } = require('../src/rubric.js');
  const base = { category: 'intake', interface: { motors: 1, control: 'simple' }, facts: { build: 'plates', size: 1, caps: [] } };
  const out = { ...base, facts: { ...base.facts, outsideFrame: true } };
  assert.ok(rate(out).ratings.robustness < rate(base).ratings.robustness);
});

test('every mechanism has interface data, search words, and valid FRCDesign paths', () => {
  for (const m of data) {
    assert.ok(m.interface && Array.isArray(m.interface.mountsOn), `${m.id}: no interface`);
    assert.ok(m.cdQuery && m.vsTerm, `${m.id}: missing search words`);
    for (const g of m.guides || []) assert.match(g.page, /^\/[a-z0-9_\-\/]+\/$/, `${m.id}: bad guide path`);
    if (m.fdExamples) assert.match(m.fdExamples, /^\/mechanism-examples\/[a-z0-9_\-\/]+\/$/, `${m.id}: bad examples path`);
  }
});

// ---------- Calculators ----------

const { CALCS, launchSpeed, surfaceFtS } = require('../src/calcs.js');
const run = (id, overrides = {}) => {
  const c = CALCS[id];
  const v = Object.fromEntries(c.inputs.map(i => [i.key, i.value]));
  return c.run({ ...v, ...overrides });
};

test('launch speed matches the projectile formula (12 ft away, 5 ft up, 45°)', () => {
  // v² = g·d² / (2·cos²θ·(d·tanθ − h)) = 32.17·144 / (2·0.5·7)
  close(launchSpeed(12, 5, 45), Math.sqrt((32.17 * 144) / 7));
});

test('a launch angle aimed below the target cannot reach it', () => {
  assert.equal(launchSpeed(10, 20, 30), null);
});

test('surface speed: 60 rpm on a 12 in wheel is π ft/s', () => {
  close(surfaceFtS(60, 12), Math.PI);
});

test('every calculator runs with its default inputs and returns numbers and a check', () => {
  for (const id of Object.keys(CALCS)) {
    const r = run(id);
    assert.ok(r.outputs.length > 0 && r.checks.length > 0, id);
    for (const o of r.outputs) assert.ok(o.value === '—' || Number.isFinite(Number(o.value)), `${id}: ${o.label} = ${o.value}`);
  }
});

test('more reduction makes an arm hold more easily', () => {
  const pct = (ratio) => run('arm', { ratio }).outputs.find(o => /% of stall/.test(o.label)).value;
  assert.ok(pct(100) < pct(30));
});

test('drive top speed: Kraken, 6.75:1, 4 in wheels is about 12.4 ft/s', () => {
  const top = run('drivebase').outputs[0].value;
  assert.ok(Math.abs(top - 12.4) < 0.15, `got ${top}`);
});

// ---------- Robot builder ----------

const { analyze } = require('../src/builder.js');
const limits = { weightLb: 125, motorSlots: 20, budget: 5000 };

test('builder adds up weight, cost, and motors', () => {
  const r = analyze({ drivebase: byId('tank-wcd'), intake: byId('utb-fixed'), shooter: byId('fixed-shooter') }, limits);
  assert.equal(r.totals.weightLb, 40 + 4 + 9);
  assert.equal(r.totals.motors, 4 + 1 + 2);
  assert.equal(r.totals.costLow, 800 + 150 + 400);
});

test('builder flags a wrist with nothing to mount on', () => {
  const r = analyze({ drivebase: byId('swerve'), intake: byId('wrist-roller') }, limits);
  assert.ok(r.checks.some(c => c.level === 'bad' && /Pivoting wrist/.test(c.text)));
  const fixed = analyze({ drivebase: byId('swerve'), intake: byId('wrist-roller'), elevator: byId('cascade-elevator') }, limits);
  assert.ok(!fixed.checks.some(c => c.level === 'bad' && /Pivoting wrist/.test(c.text)));
});

test('builder warns about a mismatched game piece handoff', () => {
  const r = analyze({ drivebase: byId('swerve'), intake: byId('utb-fixed'), shooter: byId('hooded-flywheel') }, limits);
  assert.ok(r.checks.some(c => /transfer stage/.test(c.text)));
});

test('builder catches going over weight and motor limits', () => {
  const heavy = { drivebase: byId('swerve'), intake: byId('otb-four-bar'), shooter: byId('turret'), elevator: byId('continuous-elevator'), arm: byId('double-arm'), climber: byId('telescoping-climber') };
  // These six add up to 122 lb: just under 125 (a warning), and over a 115 lb limit (an error).
  assert.ok(analyze(heavy, limits).checks.some(c => c.level === 'warn' && /lb left/.test(c.text)));
  // They also use exactly 20 motors: fine with 20 slots, too many with 16.
  const r = analyze(heavy, { ...limits, weightLb: 115, motorSlots: 16 });
  assert.ok(r.checks.some(c => c.level === 'bad' && /over your 115 lb/.test(c.text)));
  assert.ok(r.checks.some(c => c.level === 'bad' && /power slots/.test(c.text)));
});

test('builder needs a drivebase', () => {
  assert.ok(analyze({}, limits).checks.some(c => c.level === 'bad' && /drivebase/.test(c.text)));
});

// ---------- Build plan ----------

const { makePlan, difficulty } = require('../src/plan.js');

test('the plan has 6 weeks, each with tasks', () => {
  const p = makePlan([byId('swerve'), byId('utb-fixed'), byId('fixed-shooter')]);
  assert.equal(p.weeks.length, 6);
  for (const w of p.weeks) assert.ok(w.tasks.length > 0, `week ${w.n} empty`);
});

test('harder mechanisms get more difficulty than simple ones', () => {
  assert.ok(difficulty(byId('turret')) > difficulty(byId('utb-fixed')));
});

test('the plan warns when there are several hard mechanisms', () => {
  const p = makePlan([byId('swerve'), byId('turret'), byId('double-arm'), byId('continuous-elevator')]);
  assert.ok(p.warnings.some(w => /hard mechanisms/.test(w)));
});
