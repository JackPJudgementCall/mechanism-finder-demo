// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Real-world evidence for a design: the documented top-team robots that used it (from FRCDesign.org's
// examples) and how good those robots were (Statbotics EPA world rank). Unlike the 1–5 ratings, these
// are real numbers, and the app labels them that way.

const evidenceCache = {};

// Resolves to { robots: [{ team, year, name, cad, epa, rank, teams, percentile }], avgPct, best } or null.
function evidenceFor(m) {
  if (!m.fdExamples) return Promise.resolve(null);
  if (!evidenceCache[m.id]) {
    evidenceCache[m.id] = (async () => {
      const fd = await window.api.frcdesignExamples(m.fdExamples);
      const robots = (fd.examples || []).map(x => ({ x, ty: teamAndYear(x.name) })).filter(r => r.ty);
      const out = [];
      for (const { x, ty } of robots) { // one at a time: polite to Statbotics
        const s = await window.api.statbotics(ty.team, ty.year);
        out.push({ ...ty, name: x.name, cad: x.cad, ...(s.error ? {} : s) });
      }
      const rated = out.filter(r => r.percentile != null);
      const avgPct = rated.length ? rated.reduce((a, r) => a + r.percentile, 0) / rated.length : null;
      const best = rated.reduce((b, r) => (!b || r.rank < b.rank ? r : b), null);
      return { robots: out, avgPct, best };
    })();
  }
  return evidenceCache[m.id];
}

// "Top 3%" style wording from a percentile (0.97 → top 3%).
const topPct = (p) => `top ${Math.max(1, Math.round((1 - p) * 100))}%`;

// Small line on cards and the detail page header. Disappears if there are no documented robots.
function proofBadge(m) {
  const line = el('div', null, 'proof pending');
  if (!m.fdExamples) { line.hidden = true; return line; }
  line.textContent = 'Checking real robots…';
  evidenceFor(m).then(ev => {
    if (!ev || !ev.robots.length) { line.hidden = true; return; }
    line.classList.remove('pending');
    line.textContent = `✔ Used on ${ev.robots.length} documented top-team robot${ev.robots.length === 1 ? '' : 's'}${ev.avgPct != null ? ` · avg ${topPct(ev.avgPct)} worldwide` : ''}`;
    line.title = 'Real data, not an estimate: robots from FRCDesign.org\'s examples, ranked by Statbotics (EPA). Top teams win with many designs, so this shows the design works at a high level, not that it\'s best for you.';
  }).catch(() => { line.hidden = true; });
  return line;
}
