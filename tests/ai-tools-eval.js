// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Slow check of the four AI tools against the real local model (needs Ollama). Run: npm run eval:tools
// Prints what each tool returned so a person can judge whether it makes sense.

const { failures, kickoff, mentor, critique } = require('../ai-tools');
const data = require('../data/mechanisms.json');

const UA = { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; frc-intake-demo)' } };
const strip = (h) => String(h).replace(/<aside[\s\S]*?<\/aside>/gi, ' ').replace(/<blockquote[\s\S]*?<\/blockquote>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

async function posts(query, n = 3) {
  const s = await (await fetch(`https://www.chiefdelphi.com/search.json?q=${encodeURIComponent(query)}`, UA)).json();
  const out = [];
  for (const t of (s.topics || []).filter(t => !/build (thread|blog)|open alliance/i.test(t.title)).slice(0, n)) {
    const d = await (await fetch(`https://www.chiefdelphi.com/t/${t.id}.json`, UA)).json();
    for (const p of d.post_stream.posts) {
      const text = strip(p.cooked);
      if (text.length >= 40) out.push({ text, isQuestion: p.post_number === 1, likes: (p.actions_summary || []).find(a => a.id === 2)?.count || 0, thread: t.title });
    }
    await new Promise(r => setTimeout(r, 400));
  }
  return out.sort((a, b) => (b.isQuestion - a.isQuestion) || (b.likes - a.likes)).slice(0, 16);
}

const show = (label, obj) => console.log(`\n===== ${label} =====\n${JSON.stringify(obj, null, 2)}`);

(async () => {
  const t0 = Date.now();
  try {
    show('MENTOR: "how much compression should an intake roller have?"', await mentor('how much compression should an intake roller have?', await posts('intake compression')));
  } catch (e) { console.log('MENTOR FAILED', e.message); }

  try {
    const game = `GAME OVERVIEW. In this year's game, robots collect foam balls 7 inches in diameter that are scattered on the carpet.
Robots score balls by shooting them into a goal 8 feet high, or by placing them in a low goal at floor level. Robots may extend
up to 12 inches beyond their frame perimeter on one side at a time. At the end of the match, robots earn points for hanging from
a horizontal bar 4 feet above the floor. Robots must weigh no more than 125 pounds, not including bumpers and battery.`;
    show('KICKOFF (made-up game)', await kickoff(game, data.map(m => ({ id: m.id, name: m.name, category: m.category }))));
  } catch (e) { console.log('KICKOFF FAILED', e.message); }

  try {
    // A JPEG robot photo (254's 2025 robot, from The Blue Alliance). The model can't read .webp.
    const img = Buffer.from(await (await fetch('https://i.imgur.com/MZ3lWM4.jpeg', UA)).arrayBuffer()).toString('base64');
    const rules = '- Rollers should spin at least twice as fast as the robot drives.\n- Use enough compression to grab the game piece firmly.\n- Protect the intake from hits; keep it strong and simple.\n- Make it easy to repair.';
    show('CRITIQUE (254 2025 robot photo)', await critique(img, 'robot', rules));
  } catch (e) { console.log('CRITIQUE FAILED', e.message); }

  try {
    show('FAILURES (over the bumper intake)', await failures('Full-width over-the-bumper roller', await posts('over the bumper intake')));
  } catch (e) { console.log('FAILURES FAILED', e.message); }

  console.log(`\nDone in ${Math.round((Date.now() - t0) / 1000)}s`);
})();
