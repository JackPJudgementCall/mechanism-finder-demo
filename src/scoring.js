// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// The ranking math, kept separate so tests/math.test.js can check it.
// Loaded by the app as a plain script (window.scoring) and by Node tests (module.exports).

(function () {
  // Weighted average 0-5: each rating × how much you care, divided by the total caring.
  // Criteria with weight 0 are ignored; a missing rating counts as 0.
  function weightedScore(ratings, weights) {
    let total = 0, weightSum = 0;
    for (const [k, w] of Object.entries(weights)) {
      if (!w) continue;
      total += (ratings[k] ?? 0) * w;
      weightSum += w;
    }
    return weightSum ? total / weightSum : 0;
  }

  // AI search "works simply with…": 60% your priorities, 40% the compatibility rating.
  function blend(score, fit) {
    return fit == null ? score : 0.6 * score + 0.4 * fit;
  }

  // Hard rules like { criterion: 'complexity', min: 1, max: 2 }.
  function meetsLimits(ratings, limits) {
    return (limits || []).every(l => (ratings[l.criterion] ?? 0) >= l.min && (ratings[l.criterion] ?? 0) <= l.max);
  }

  const api = { weightedScore, blend, meetsLimits };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.scoring = api;
})();
