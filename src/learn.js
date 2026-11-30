// THROWAWAY DEMO — written by Claude, not student work.
// "How it works": a plain-English guide to every part of this app, so Jack can understand and explain it.
// Each lesson: what it is, a picture of how the pieces connect, a real example, something to try in the
// app, and a "check yourself" question with the answer hidden until clicked.

const LESSONS = [
  {
    title: 'The big picture: three parts that talk to each other',
    text: [
      'The app is built with Electron, which lets you make a desktop app out of web pages. Every Electron app has two halves that run separately, plus a guarded door between them.',
      'main.js is the back room. It can touch your computer and the internet: it downloads Chief Delphi threads, reads the data file, talks to the AI, and saves files. renderer.js (and the other files in src/) is what you see: the buttons, cards, and pages. It is not allowed to touch files or the internet directly.',
      'preload.js is the door between them. It lists exactly which requests the screen is allowed to make, like "load the mechanisms" or "summarize this thread." That split is a security rule: if a web page ever showed something sneaky, it still couldn\'t reach your files.',
    ],
    flow: [['What you see', 'renderer.js'], ['The door', 'preload.js'], ['The back room', 'main.js'], ['Internet, files, AI', 'Chief Delphi, TBA, Ollama…']],
    tryIt: 'Open the Mechanisms tab and click any card. The page asks main.js (through preload.js) for FRCDesign guides and Chief Delphi posts, and fills in as the answers arrive.',
    quiz: ['Why can\'t renderer.js just download Chief Delphi pages itself?', 'For security: the screen isn\'t allowed to touch the internet or files directly. It has to ask main.js through the short list of requests in preload.js.'],
  },
  {
    title: 'The data: one file describes every mechanism',
    text: [
      'Everything the app knows about the 27 mechanisms lives in one file: data/mechanisms.json. Each mechanism is a list of facts: its name, category, a short summary, 11 ratings, how it connects to other mechanisms, what to search on Chief Delphi, and which FRCDesign pages explain it.',
      'Every rating goes from 1 to 5, and 5 is always the best for your team. So cost 5 means cheapest, weight 5 means lightest, and complexity 5 means simplest. Keeping that rule the same everywhere is what lets the app add ratings together fairly.',
      'In this demo the ratings are estimates, not research. In a real version, every rating would come from research with a source.',
    ],
    code: '{\n  "name": "Fixed under-the-bumper roller",\n  "category": "intake",\n  "ratings": { "cost": 5, "complexity": 5, "effectiveness": 3, "reliability": 5, … },\n  "interface": { "pieceIn": "floor", "pieceOut": "low", "motors": 1, "pneumatics": false }\n}',
    tryIt: 'Open any mechanism, then the Overview tab. The Ratings panel shows that mechanism\'s numbers straight from this file.',
    quiz: ['If an intake has complexity 1, is it simple or complicated?', 'Complicated. 5 is always best for the team, and for complexity "best" means simplest, so 1 is the most complex.'],
  },
  {
    title: 'The ranking: a weighted average',
    text: [
      'The sliders say how much your team cares about each thing. The app multiplies each rating by how much you care, adds those up, then divides by the total amount of caring. That\'s called a weighted average.',
      'Example: an intake has cost 4 and reliability 2. You care 5 about cost and 1 about reliability. Score = (4 × 5 + 2 × 1) ÷ (5 + 1) = 22 ÷ 6 = 3.67 out of 5. If you cared equally about both, it would just be the plain average: 3.',
      'Then the cards are sorted from highest score to lowest. Every mechanism page has a "Why this score" table that shows this exact math, so you can check it by hand.',
    ],
    code: 'function weightedScore(ratings, weights) {\n  let total = 0, weightSum = 0;\n  for (const [k, w] of Object.entries(weights)) {\n    if (!w) continue;            // weight 0 = ignore this criterion\n    total += (ratings[k] ?? 0) * w;\n    weightSum += w;\n  }\n  return weightSum ? total / weightSum : 0;   // never divide by zero\n}',
    tryIt: 'Drag the Cost slider to 5 and the rest down: cheap mechanisms jump to the top. Then open one and read its "Why this score" table.',
    quiz: ['What happens if every slider is at 0?', 'The score is 0 for everything. There\'s nothing to score, and the code checks for that instead of dividing by zero.'],
  },
  {
    title: 'Compatibility: rules for how mechanisms fit together',
    text: [
      'Some mechanisms work well together and some don\'t. The app works this out with five simple rules, using how each mechanism connects (the "interface" in the data file). It starts every pair at 3 out of 5 and adds or subtracts.',
      'One: does one mount directly on the other, like a wrist on an elevator carriage? (+1) Two: does the game piece come out at the same height the next one takes it? (+1 if yes, −1 if it needs an extra transfer stage.) Three: does only one of them need pneumatics? (−1, because the robot carries a whole air system for one part.) Four: do they need tricky coordination in code, like two stacked joints or aiming? (−½ each.) Five: do they use 6 or more motors together? (−½)',
      'Example: an under-the-bumper intake drops the game piece low, but a hooded shooter takes it mid-height. That needs an extra transfer stage, so the pair scores 2/5. The same intake with a fixed shooter that takes it low scores 4/5.',
    ],
    flow: [['Start at 3', ''], ['Mounts directly?', '+1'], ['Handoff height matches?', '+1 / −1'], ['Pneumatics mismatch?', '−1'], ['Tricky code? Many motors?', '−½ each'], ['Score 1–5', 'with reasons']],
    tryIt: 'Click "+ Compare" on an intake and a shooter, then "Compare side by side". The bottom panel shows their compatibility and the reasons.',
    quiz: ['Why does a pneumatic claw on an arm lose a point?', 'Only the claw uses pneumatics, so the robot has to carry a compressor, tank, and valves just for that one mechanism.'],
  },
  {
    title: 'Getting information from the internet',
    text: [
      'The app pulls from four places. Chief Delphi is a forum; adding ".json" to its pages gives data the app can read, including how many people liked each reply. FRCDesign.org is a website, so the app reads its pages and picks out the titles, intros, and CAD links (always linking back and giving credit). The Blue Alliance and Onshape need API keys: passwords made just for apps, stored in Windows settings, never in the code.',
      'Everything downloaded is saved (that\'s called caching). Chief Delphi and team data are reused for a day, web pages for a week, AI answers for a month. If the internet goes down, the app uses the saved copy instead. That\'s how it works offline at competition.',
      'The app is also polite: it waits a little between requests so it never floods a website.',
    ],
    flow: [['Need a thread', ''], ['Saved copy fresh?', 'use it'], ['Otherwise download', 'and save'], ['Internet down?', 'use old copy']],
    tryIt: 'Click "Download everything for offline" in the sidebar, then turn off Wi-Fi and open mechanisms. They still load.',
    quiz: ['Why aren\'t the API keys in the code on GitHub?', 'Anyone could copy them from the public code. They\'re stored in Windows settings on Jack\'s computer instead, and the app reads them from there.'],
  },
  {
    title: 'The AI parts (and why they can be wrong)',
    text: [
      'The AI runs on this computer using Ollama and a small model called qwen3.5:4b. It\'s free and private, but slow and sometimes wrong. That\'s why it shows its sources.',
      'For a summary, the app downloads the top Chief Delphi threads, numbers each post [P1], [P2]…, and asks the AI to write the main points in a fixed format, citing post numbers. The app then checks the format and throws away citations that don\'t exist. Click any [number] to read the real post.',
      'For "Describe what you need", the AI turns plain English into settings (category, priorities, rules). Testing showed it got 17 of 20 requests right on its own, so a keyword backup fixes obvious misses: "cheap" always means cost matters, "claw" always means an intake.',
    ],
    flow: [['Download threads', ''], ['Number the posts', '[P1] [P2]…'], ['Ask the AI', 'fixed format'], ['Check the answer', 'drop fake citations'], ['Show with sources', 'click to verify']],
    tryIt: 'Open a mechanism\'s Community tab and wait for the summary. Click a [number] next to a point and see whether the post really says that.',
    quiz: ['Why does the app make the AI cite post numbers?', 'So a person can check every claim. A small AI can be wrong, and citations let you catch it.'],
  },
  {
    title: 'Robot builder and build plan',
    text: [
      'The robot builder adds up the estimated weight, motors, and cost of the mechanisms you pick, and compares them to your team\'s limits. It also checks that everything has something to mount on (a wrist needs an arm or elevator), that the game piece path works, and how well each pair fits using the compatibility rules.',
      'The build plan turns your robot into 6 weeks of tasks. Harder mechanisms (low build-time and simplicity ratings) get extra prototyping time, and each one gets matching programming tasks: position control for arms and elevators, speed control for shooters.',
    ],
    tryIt: 'Go to Robot builder, click "Auto-pick", then swap the intake. Watch the checks and the 6-week plan change.',
    quiz: ['What does the builder say if you pick a pivoting wrist but no arm or elevator?', 'That the wrist has nothing to mount on. Its interface says it mounts on an arm end or an elevator carriage.'],
  },
  {
    title: 'How we know it works: tests',
    text: [
      'npm test runs 34 automatic checks in under a second. They test the math with known answers (like the 22 ÷ 6 example), the compatibility rules, the keyword backup, the calculators against physics formulas, the robot builder, and that the data file has no mistakes.',
      'A self-test opens the real app, visits every page and tab, and reports any error. Separate slow tests run the AI on 20 sample requests and grade how often it understands them.',
      'Tests matter because when you change one thing, they instantly show whether you broke something else.',
    ],
    code: 'test(\'weights change the result (the 4×5 + 2×1 ÷ 6 example)\', () => {\n  close(weightedScore({ cost: 4, reliability: 2 }, { cost: 5, reliability: 1 }), 22 / 6);\n});',
    quiz: ['If someone changed the scoring code and made a mistake, how would you find out?', 'Run npm test. The math tests compare against known answers and would fail, showing exactly which one broke.'],
  },
];

const EXPLAIN = [
  'It\'s a desktop app that helps an FRC team decide which mechanisms to build, ranked by what our team cares about.',
  'Each mechanism has ratings from 1 to 5; the ranking is a weighted average using our priorities.',
  'It checks whether mechanisms work together using rules about mounting, game piece handoff height, pneumatics, and motors.',
  'It pulls real information from Chief Delphi, FRCDesign, The Blue Alliance, and Onshape, and saves it so it works offline.',
  'A local AI summarizes forum discussions with clickable sources, because AI can be wrong and every claim should be checkable.',
];

function renderLearn() {
  const main = $('learnMain');
  const head = el('div', null, 'listHead');
  head.append(el('h1', 'How it works', 'pageTitle'),
    el('p', 'A plain-English tour of every part of this app: what each piece does, how they connect, and how to try it yourself. Each lesson ends with a question to check yourself.', 'lede'));
  main.replaceChildren(head);

  LESSONS.forEach((L, i) => {
    const card = el('section', null, 'lesson');
    card.append(el('div', String(i + 1), 'lessonNum'), el('h2', L.title));
    const body = el('div', null, 'body');
    L.text.forEach(t => body.append(el('p', t)));
    if (L.flow) {
      const flow = el('div', null, 'flow');
      L.flow.forEach(([name, sub], j) => {
        if (j) flow.append(el('span', '→', 'flowArrow'));
        const box = el('div', name, 'flowBox');
        if (sub) box.append(el('small', sub));
        flow.append(box);
      });
      body.append(flow);
    }
    if (L.code) body.append(el('div', L.code, 'codeBox'));
    if (L.tryIt) { const t = el('div', null, 'tryIt'); t.append(el('strong', 'Try it: '), document.createTextNode(L.tryIt)); body.append(t); }
    if (L.quiz) {
      const q = document.createElement('details');
      q.className = 'quiz';
      q.append(el('summary', `Check yourself: ${L.quiz[0]}`), el('div', L.quiz[1]));
      body.append(q);
    }
    card.append(body);
    main.append(card);
  });

  const sum = el('section', null, 'lesson');
  sum.append(el('div', '★', 'lessonNum'), el('h2', 'Explaining it to your teacher in five sentences'));
  const body = el('div', null, 'body');
  const ol = el('ol', null, 'aiPoints');
  EXPLAIN.forEach(s => ol.append(el('li', s)));
  body.append(ol, el('p', 'If you can say these in your own words and answer the eight "check yourself" questions, you understand how the app works.', 'hint'));
  sum.append(body);
  main.append(sum);
}
