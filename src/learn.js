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
    title: 'How the screens get drawn',
    text: [
      'index.html is only a skeleton: a top bar, a sidebar, and an empty box for each tab (Mechanisms, Robot builder, Team, and so on). JavaScript fills the boxes in. Clicking a tab runs showView(), which hides every box except the one you picked.',
      'The cards are not written by hand. renderList() loops over the mechanisms, scores each one, sorts them, and builds a card for each with a small helper called el(tag, text, class), which makes one piece of the page. When you move a slider, renderList() runs again and the cards rebuild instantly.',
      'The look comes from styles.css. Colors are stored as variables like --accent and --bg. Dark mode just swaps those variables, so every part of the app changes color at once.',
    ],
    flow: [['You move a slider', ''], ['renderList()', 'score + sort'], ['el() builds cards', ''], ['styles.css', 'makes it look nice']],
    code: 'function el(tag, text, cls) {\n  const e = document.createElement(tag);   // make a new piece of the page\n  if (text != null) e.textContent = text;\n  if (cls) e.className = cls;              // styles.css decides how it looks\n  return e;\n}',
    tryIt: 'Press the moon button in the top bar (or D). Only the color variables change, but the whole app switches theme.',
    quiz: ['What happens after you drag a slider?', 'renderList() runs again: it rescores every mechanism, sorts them, and rebuilds the cards with el().'],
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
    title: 'Calculators, parts, and real results',
    text: [
      'Each mechanism page has a Calculators tab with physics checks (calcs.js): roller surface speed, flywheel shot speed, elevator speed and strength, arm torque, drive speed, and climber pull. You pick a motor (like a Kraken or NEO) and a gear ratio, and it uses the motor\'s real free speed and stall torque to tell you if the design is fast or strong enough.',
      'Example: arm torque = arm weight × distance to its center × gravity. If that is more than the motor\'s torque times the gear ratio, the arm can\'t lift itself, and the calculator says so.',
      'The Parts & cost tab lists the usual parts and links straight to vendor searches (WCP, REV, AndyMark). The Overview tab shows real results: how teams that used a mechanism actually did, using Statbotics EPA (a points-per-match rating) and The Blue Alliance.',
    ],
    tryIt: 'Open the Single-jointed arm, go to Calculators, and lower the gear ratio until the torque check turns red.',
    quiz: ['Why does the arm calculator need a gear ratio?', 'The gearbox multiplies the motor\'s torque. Without enough reduction, the motor alone is too weak to lift the arm.'],
  },
  {
    title: 'The CAD Explorer: real 3D robots inside the app',
    text: [
      'Many teams publish their robot CAD on Onshape. When you click an Onshape link, main.js uses the Onshape API to download the model as a glTF file (a common 3D format) and saves it, since it can take a few minutes the first time. It also asks Onshape for the parts list (the BOM), the weight, and the center of gravity.',
      'viewer.js draws it with three.js, a 3D library. Orbit controls let you spin and zoom. Clicking a part uses a raycaster: it shoots an invisible line from the mouse into the scene and picks the first part it hits, which turns dark blue.',
      'The tools are mostly math on the parts\' positions. Measure finds the distance between two clicked points. Section view uses a clipping plane that hides everything on one side. Explode pushes each part away from the middle. X-ray makes parts see-through and draws only their sharp edges. Color by material reads each part\'s material from the BOM.',
    ],
    flow: [['Click Onshape link', ''], ['main.js downloads', 'glTF + BOM + weight'], ['Saved to cache', 'fast next time'], ['three.js draws it', 'viewer.js'], ['Click, measure, cut', 'raycaster + math']],
    tryIt: 'Open a mechanism\'s CAD models tab, open a full-robot CAD, then press M and click two points to measure. Press K to see every key.',
    quiz: ['How does the app know which part you clicked?', 'A raycaster: it shoots an invisible line from the mouse into the 3D scene and selects the first part the line hits.'],
  },
  {
    title: 'Team page, PDF binder, tour, and shortcuts',
    text: [
      'The Team tab stores your team\'s number, limits (weight, budget, motors), a decision log, votes, and comments. It\'s saved in team-data.json on your computer, so it\'s still there next time you open the app.',
      'Export binder builds one long page out of your robot, plan, and decisions, then uses Electron\'s printToPDF to save it as a PDF in Documents. That gives you something to hand a mentor or bring to a design review.',
      'polish.js adds the first-time tour, the help window (?), keyboard shortcuts, and remembered settings like your slider positions (saved in localStorage, the browser\'s small built-in storage).',
    ],
    tryIt: 'Press ? for the help window, or restart the tour from it.',
    quiz: ['Where does the team\'s decision log get saved?', 'In team-data.json on your own computer, through main.js, since the screen can\'t write files itself.'],
  },
  {
    title: 'How we know it works: tests',
    text: [
      'npm test runs 34 automatic checks in under a second. They test the math with known answers (like the 22 ÷ 6 example), the compatibility rules, the keyword backup, the calculators against physics formulas, the robot builder, and that the data file has no mistakes.',
      'A self-test opens the real app, visits every page and tab, and reports any error. Separate slow tests run the AI on 20 sample requests and grade how often it understands them.',
      'Tests matter because when you change one thing, they instantly show whether you broke something else.',
      'npm run dist uses electron-builder to pack everything into one Mechanism-Finder-Demo.exe that runs without installing anything. The code is on GitHub, and the .exe is attached to a GitHub Release.',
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
  'Teams\' real Onshape CAD opens in a built-in 3D viewer where you can measure, cut, X-ray, and see weight and center of gravity.',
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
  sum.append(el('div', '★', 'lessonNum'), el('h2', 'Explaining it to your teacher in six sentences'));
  const body = el('div', null, 'body');
  const ol = el('ol', null, 'aiPoints');
  EXPLAIN.forEach(s => ol.append(el('li', s)));
  body.append(ol, el('p', `If you can say these in your own words and answer the ${LESSONS.length} "check yourself" questions, you understand how the app works.`, 'hint'));
  sum.append(body);
  main.append(sum);
}
