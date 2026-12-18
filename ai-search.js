// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// AI advanced search with the local model (Ollama). Used by main.js and by tests/ai-search-test.js,
// so the tests check exactly what the app runs.

const { z } = require('zod');

const OLLAMA_URL = 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen3.5:4b';

// Ask the local model for JSON in a fixed shape. Throws an Error with a readable message.
async function ollamaJSON(system, user, schema, numCtx = 4096, images = undefined) {
  let res;
  try {
    res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5 * 60 * 1000),
      body: JSON.stringify({
        model: OLLAMA_MODEL, stream: false, think: false, keep_alive: '2m',
        format: z.toJSONSchema(schema),
        options: { num_ctx: numCtx, temperature: 0.1 },
        // images: base64 pictures for models that can see (used by the prototype critique)
        messages: [{ role: 'system', content: system }, { role: 'user', content: user, ...(images ? { images } : {}) }],
      }),
    });
  } catch (err) {
    throw new Error(err.name === 'TimeoutError' ? 'The local AI took too long. Close other programs and try again.' : 'ollama-off');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(res.status === 404 ? `Model ${OLLAMA_MODEL} isn't installed.` : `Local AI error (${res.status}): ${body.error || 'unknown'}`);
  }
  const data = await res.json();
  let parsed;
  try { parsed = schema.safeParse(JSON.parse(data.message?.content || 'null')); } catch { parsed = { success: false }; }
  if (!parsed.success) throw new Error('The local AI reply could not be read. Try rewording your request.');
  return { value: parsed.data, seconds: (data.total_duration || 0) / 1e9 };
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));

// Turns a plain-English request into search settings, then (if the request names a mechanism
// the result must work with) rates how simply each candidate works with it.
async function advancedSearch(text, catalog, criteria, currentCategory) {
  const ids = catalog.map(c => c.id);
  const keys = criteria.map(c => c.key);
  const cats = [...new Set(catalog.map(c => c.category))];

  // Step 1: understand the request.
  const Parse = z.object({
    category: z.enum([...cats, 'any']),
    weights: z.object(Object.fromEntries(keys.map(k => [k, z.number()]))),
    limits: z.array(z.object({ criterion: z.enum(keys), min: z.number(), max: z.number() })),
    pairWith: z.array(z.enum(ids)),
    summary: z.string(),
  });
  const system = `You turn a robotics student's plain-English request into search settings for a database of FRC robot mechanisms.

Criteria. Every rating is 1-5 and 5 is ALWAYS best for the team:
${criteria.map(c => `- ${c.key}: ${c.meaning}`).join('\n')}

Fill in:
- category: the kind of mechanism they want, or "any" if unclear.
- weights: 0-5 for how much each criterion matters to them. 0 = they didn't mention it.
- limits: hard rules they insist on. Because complexity 5 means SIMPLEST, a request for something complex, advanced, or high-end means {"criterion":"complexity","min":1,"max":2}. A request for something simple means {"criterion":"complexity","min":4,"max":5}. Use the same idea for other criteria.
- pairWith: ids of mechanisms the result must work smoothly with, only if they name or clearly describe one. Otherwise [].
- summary: one short sentence restating what they want.

Mechanisms (id: name, category):
${catalog.map(c => `${c.id}: ${c.name}, ${c.category}`).join('\n')}

Example: "a complex arm that works simply with a cascade elevator" ->
{"category":"arm","weights":{"effectiveness":4},"limits":[{"criterion":"complexity","min":1,"max":2}],"pairWith":["cascade-elevator"],"summary":"A complex, capable arm that integrates simply with a cascade elevator."}
(Weights not shown in the example are 0.)`;

  const step1 = await ollamaJSON(system, text, Parse);
  const p = step1.value;
  const parsed = {
    category: p.category,
    weights: Object.fromEntries(keys.map(k => [k, clamp(p.weights[k], 0, 5)])),
    limits: p.limits.map(l => {
      const lo = clamp(l.min, 1, 5), hi = clamp(l.max, 1, 5);
      return { criterion: l.criterion, min: Math.min(lo, hi), max: Math.max(lo, hi) };
    }),
    pairWith: [...new Set(p.pairWith)],
    summary: p.summary,
  };

  // Keyword backup: obvious words the small model sometimes misses.
  const fixes = applyKeywordRules(text, parsed, catalog);

  // Compatibility ("works simply with…") is no longer asked of the AI: the app calculates it
  // from each mechanism's interface data (src/compat.js). That halves the wait and gives the same
  // answer every time, with reasons.
  return { parsed, fixes, model: OLLAMA_MODEL, seconds: Math.round(step1.seconds) };
}

// ---------- Keyword backup ----------

// Words that clearly mean a category. The first one mentioned is the thing they want;
// later ones are usually what it has to work with.
const CATEGORY_WORDS = [
  ['intake', /\b(intake|claw|collector|ground pick ?up)\b/],
  ['shooter', /\b(shooter|shoot|flywheel|launcher|catapult|turret)\b/],
  ['elevator', /\belevators?\b/],
  ['arm', /\b(arm|pivot)\b/],
  ['drivebase', /\b(drive ?base|drivetrain|drive train|chassis|swerve|tank drive|mecanum drive|kitbot)\b/],
  ['climber', /\b(climb(er|ing)?|hang(ing)?|hold(s)? the robot up|end of the match)\b/],
];

// Names people use for specific mechanisms (for "works with …").
const ALIASES = [
  ['cascade-elevator', /\bcascade\b/], ['continuous-elevator', /\bcontinuous\b/], ['single-stage-elevator', /\bsingle[- ]stage\b/],
  ['single-arm', /\bsingle[- ]jointed\b/], ['double-arm', /\bdouble[- ]jointed\b/], ['fourbar-arm', /\bfour[- ]?bar arm\b/], ['telescoping-arm', /\btelescoping arm\b/],
  ['hooded-flywheel', /\bhood(ed)?\b/], ['dual-flywheel', /\bdual flywheel\b/], ['turret', /\bturret\b/], ['fixed-shooter', /\bfixed[- ]angle\b/], ['catapult', /\bcatapult\b/],
  ['otb-full-width', /\b(over[- ]the[- ]bumper|slapdown)\b/], ['otb-four-bar', /\bfour[- ]?bar (intake|deploy)/], ['utb-fixed', /\b(under[- ]the[- ]bumper|bumper gap)\b/],
  ['utb-funnel', /\bfunnel\b/], ['mecanum-centering', /\bmecanum (intake|wheel intake|centering)\b/], ['wrist-roller', /\b(pivoting )?wrist\b/],
  ['claw-pneumatic', /\bpneumatic claw\b/], ['claw-motorized', /\b(roller|motorized) claw\b/],
  ['swerve', /\bswerve\b/], ['tank-wcd', /\b(tank drive|west coast|wcd)\b/], ['mecanum-drive', /\bmecanum drive\b/], ['kitbot', /\bkitbot\b/],
  ['telescoping-climber', /\btelescoping (hook|climber)\b/], ['winch-climber', /\bwinch\b/], ['arm-climber', /\barm climber\b/],
];

// Words that mean a criterion matters a lot (weight raised to at least the number given).
const WEIGHT_WORDS = [
  ['cost', 5, /\b(cheap(est)?|budget|inexpensive|low[- ]cost|money is tight|tiny budget)\b/],
  ['buildTime', 5, /\b(fast to build|build (it )?fast|quick to build|in (one|two|2|1) weeks?|short on time|deadline)\b/],
  ['effectiveness', 4, /\b(most effective|best performance|score from anywhere|high[- ]performance|powerful|reaches high fast|swerve[- ]level)\b/],
  ['weight', 5, /\b(light(weight)?|lightest)\b/],
  ['manufacturing', 5, /\b(hand tools|no cnc|without a cnc|basic tools|no machine shop)\b/],
  ['reliability', 5, /\b(won'?t break|will not break|reliable|never breaks|durable)\b/],
  ['packaging', 5, /\b(compact|small robot|tight space|fits in)\b/],
  ['robustness', 5, /\b(defen[cs]e|defenders|pushing|survives? hits|getting hit|robust|tough)\b/],
  ['programming', 5, /\b(programmers?|easy to (code|program|control)|control easily|new to coding)\b/],
  ['serviceability', 5, /\b(repair|easy to fix|fix(ed)? quickly|between matches|serviceable)\b/],
];
const COMPLEX_WORDS = /\b(complex|advanced|sophisticated|high[- ]end|elite|state[- ]of[- ]the[- ]art)\b/;
const SIMPLE_WORDS = /\b(simple|simplest|rookie|basic|beginner)\b/; // not "simply": "works simply with" is about fit

function applyKeywordRules(text, parsed, catalog) {
  const t = text.toLowerCase();
  const fixes = [];

  // Category: the first category word in the request wins.
  let first = null, firstAt = Infinity;
  for (const [cat, re] of CATEGORY_WORDS) {
    const m = t.match(re);
    if (m && m.index < firstAt) { first = cat; firstAt = m.index; }
  }
  if (first && parsed.category !== first) { fixes.push(`category ${parsed.category} → ${first}`); parsed.category = first; }

  // Works-with: named mechanisms outside the wanted category.
  for (const [id, re] of ALIASES) {
    const mech = catalog.find(c => c.id === id);
    if (!mech || mech.category === parsed.category || parsed.pairWith.includes(id)) continue;
    if (re.test(t)) { parsed.pairWith.push(id); fixes.push(`works with + ${id}`); }
  }
  // Drop pairs inside the wanted category (that's a comparison, not a partner).
  const before = parsed.pairWith.length;
  parsed.pairWith = parsed.pairWith.filter(id => catalog.find(c => c.id === id)?.category !== parsed.category);
  if (parsed.pairWith.length < before) fixes.push('removed same-category partner');

  // Priorities.
  for (const [k, min, re] of WEIGHT_WORDS) {
    if (re.test(t) && (parsed.weights[k] ?? 0) < min) { fixes.push(`${k} ${parsed.weights[k] ?? 0} → ${min}`); parsed.weights[k] = min; }
  }

  // Other rules: drop ones that do nothing (1-5) or demand something be BAD (e.g. packaging 1-3 =
  // "must be bulky"). Nobody asks for that; the test showed the small model invents these.
  const sensible = parsed.limits.filter(l => l.criterion === 'complexity' || (l.min > 1 && l.max === 5));
  if (sensible.length < parsed.limits.length) fixes.push(`removed ${parsed.limits.length - sensible.length} rule(s) nobody asked for`);
  parsed.limits = sensible;

  // Complexity rules. Complex wins if both kinds of words appear.
  const wantComplex = COMPLEX_WORDS.test(t), wantSimple = !wantComplex && SIMPLE_WORDS.test(t);
  const others = parsed.limits.filter(l => l.criterion !== 'complexity');
  const cx = parsed.limits.find(l => l.criterion === 'complexity');
  if (wantComplex && !(cx && cx.max <= 2)) { parsed.limits = [...others, { criterion: 'complexity', min: 1, max: 2 }]; fixes.push('rule: complex'); }
  else if (wantSimple && !(cx && cx.min >= 4)) { parsed.limits = [...others, { criterion: 'complexity', min: 4, max: 5 }]; fixes.push('rule: simple'); }
  else if (!wantComplex && !wantSimple && cx) { parsed.limits = others; fixes.push('removed complexity rule nobody asked for'); }

  return fixes;
}

module.exports = { advancedSearch, applyKeywordRules, ollamaJSON, OLLAMA_URL, OLLAMA_MODEL };
