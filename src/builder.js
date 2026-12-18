// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Robot builder: totals and checks for a whole robot made of chosen mechanisms.
// Needs compat (src/compat.js). Loaded as a plain script (window.builder) or by Node tests.

(function () {
  const compatFn = typeof module !== 'undefined' && module.exports ? require('./compat.js').compat : window.compat;

  // The slots a robot can fill, in the order the game piece usually travels.
  const SLOTS = ['drivebase', 'intake', 'shooter', 'elevator', 'arm', 'climber'];

  // picks: { drivebase: mech, intake: mech, ... } (any can be missing)
  // limits: { weightLb, motorSlots, budget }
  function analyze(picks, limits) {
    const chosen = SLOTS.map(s => picks[s]).filter(Boolean);
    const sum = (f) => chosen.reduce((a, m) => a + f(m), 0);
    const totals = {
      weightLb: sum(m => m.estimate?.weightLb || 0),
      costLow: sum(m => m.estimate?.costUsd?.[0] || 0),
      costHigh: sum(m => m.estimate?.costUsd?.[1] || 0),
      motors: sum(m => m.interface?.motors || 0),
      pneumatics: chosen.some(m => m.interface?.pneumatics),
    };
    const checks = [];
    const add = (level, text) => checks.push({ level, text }); // level: ok | warn | bad

    if (!picks.drivebase) add('bad', 'No drivebase yet: every robot needs one.');

    // Weight, motors, budget.
    if (limits.weightLb) {
      const left = limits.weightLb - totals.weightLb;
      if (left < 0) add('bad', `About ${-left} lb over your ${limits.weightLb} lb limit (frame, wiring, and fasteners not even counted yet).`);
      else if (left < 15) add('warn', `Only about ${left} lb left under ${limits.weightLb} lb. Frame, electronics, and wiring usually add 15–25 lb.`);
      else add('ok', `About ${left} lb left under ${limits.weightLb} lb for frame, electronics, and wiring.`);
    }
    if (limits.motorSlots) {
      if (totals.motors > limits.motorSlots) add('bad', `${totals.motors} motors, but only ${limits.motorSlots} power slots.`);
      else add('ok', `${totals.motors} of ${limits.motorSlots} motor power slots used.`);
    }
    if (limits.budget) {
      if (totals.costLow > limits.budget) add('bad', `Even the low estimate ($${totals.costLow}) is over your $${limits.budget} budget.`);
      else if (totals.costHigh > limits.budget) add('warn', `Could go over budget: $${totals.costLow}–$${totals.costHigh} vs. $${limits.budget}.`);
      else add('ok', `$${totals.costLow}–$${totals.costHigh}, within your $${limits.budget} budget.`);
    }
    if (totals.pneumatics) add('warn', 'Uses pneumatics: budget weight and space for a compressor, tank, and valves.');

    // Mounting: everything that doesn't bolt to the frame needs something that provides its mount.
    const provided = new Set(chosen.flatMap(m => m.interface?.provides || []));
    if (picks.drivebase) provided.add('frame');
    for (const m of chosen) {
      const needs = m.interface?.mountsOn || [];
      if (needs.length && !needs.some(x => provided.has(x))) {
        add('bad', `${m.name} needs ${needs.map(x => x === 'arm-end' ? 'an arm' : x === 'carriage' ? 'an elevator' : 'a drivebase').join(' or ')} to mount on.`);
      }
    }

    // Game piece path: intake → shooter handoff.
    const i = picks.intake, s = picks.shooter;
    if (i && s && i.interface?.pieceOut !== 'hold') {
      const out = i.interface?.pieceOut, inn = s.interface?.pieceIn;
      if (out === inn) add('ok', `Game piece path: ${i.name} hands off ${out} → ${s.name} takes it ${inn}.`);
      else add('warn', `Game piece path: ${i.name} delivers ${out} but ${s.name} takes it ${inn}. You'll need a transfer stage (indexer).`);
    }

    // How well each pair works together (drivebase left out: everything bolts to it).
    const pairs = [];
    const others = chosen.filter(m => m.category !== 'drivebase');
    for (let a = 0; a < others.length; a++) for (let b = a + 1; b < others.length; b++) {
      const r = compatFn(others[a], others[b]);
      pairs.push({ a: others[a], b: others[b], fit: r.fit, reasons: r.reasons });
    }
    const weakest = pairs.reduce((w, p) => (!w || p.fit < w.fit ? p : w), null);
    if (weakest && weakest.fit <= 2) add('warn', `Weakest pairing: ${weakest.a.name} + ${weakest.b.name} (${weakest.fit}/5). ${weakest.reasons[0]}`);

    return { totals, checks, pairs };
  }

  const api = { SLOTS, analyze };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.builder = api;
})();
