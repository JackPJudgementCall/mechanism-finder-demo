// Mechanism Finder. Code written with Claude (AI).
// "How it works": a plain-English guide to every part of this app, so Jack can understand and explain it.
// Each lesson: what it is, a picture of how the pieces connect, a real example, something to try in the
// app, and a "check yourself" question with the answer hidden until clicked.

const LESSONS = [
  {
    code_files: ["main.js","preload.js","src/index.html"],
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
    code_files: ["renderer.js → renderList()","renderer.js → showView()","renderer.js → el()","styles.css"],
    title: 'How the screens get drawn',
    text: [
      'index.html is only a skeleton: a top bar, a sidebar, and an empty box for each tab (Mechanisms, Robot builder, Team, and so on). JavaScript fills the boxes in. Clicking a tab runs showView(), which hides every box except the one you picked.',
      'The cards are not written by hand. renderList() loops over the mechanisms, scores each one, sorts them, and builds a card for each with a small helper called el(tag, text, class), which makes one piece of the page. When you move a slider, renderList() runs again and the cards rebuild instantly. The filters work the same way: "Has CAD" keeps only designs that have real top-team CAD examples on FRCDesign.org, and "Minimum reliability" hides designs rated below the number you pick.',
      'The look comes from styles.css. Colors are stored as variables like --accent and --bg. Dark mode just swaps those variables, so every part of the app changes color at once.',
    ],
    flow: [['You move a slider', ''], ['renderList()', 'score + sort'], ['el() builds cards', ''], ['styles.css', 'makes it look nice']],
    code: 'function el(tag, text, cls) {\n  const e = document.createElement(tag);   // make a new piece of the page\n  if (text != null) e.textContent = text;\n  if (cls) e.className = cls;              // styles.css decides how it looks\n  return e;\n}',
    tryIt: 'Press the moon button in the top bar (or D). Only the color variables change, but the whole app switches theme.',
    quiz: ['What happens after you drag a slider?', 'renderList() runs again: it rescores every mechanism, sorts them, and rebuilds the cards with el().'],
  },
  {
    code_files: ["data/mechanisms.json"],
    title: 'The data: one file describes every mechanism',
    text: [
      'Everything the app knows about the 27 mechanisms lives in one file: data/mechanisms.json. Each mechanism is a list of facts: its name, category, a short summary, 11 ratings, how it connects to other mechanisms, what to search on Chief Delphi, and which FRCDesign pages explain it.',
      'Every rating goes from 1 to 5, and 5 is always the best for your team. So cost 5 means cheapest, weight 5 means lightest, and complexity 5 means simplest. Keeping that rule the same everywhere is what lets the app add ratings together fairly.',
      'Nobody types the ratings in. Each mechanism has design facts you can check by looking at it: how many motors, how many joints that move to a position, how many extending stages, whether it uses pneumatics, whether it sticks out past the bumper, how it\'s made (kit, bought, cut plates, or machined), and how much space it takes. rubric.js turns those facts into ratings with written rules.',
      'Example: every rating starts at 5. A double-jointed arm has 2 joints, so complexity loses 1 per joint (5 − 2 = 3). Effectiveness works the other way: it starts at 1 and gets +1 for each thing the design can do, like "reaches past the bumper". Click any rating on a mechanism page to see every step.',
      'Why rules instead of opinions? Anyone can check them, they treat every design the same way, and if you disagree with a rule you change it once and every rating updates. The honest limit: the rules themselves are our choice of what matters, so the app shows them openly.',
    ],
    code: '"facts": { "joints": 0, "stages": 0, "outsideFrame": false, "build": "plates", "size": 1, "caps": ["roller", "wide"] }\n\ncost:  start 5, −½ for its 1 motor = 4.5 → rounds to 5\nmanufacturing: cut plates start at 4 → 4\neffectiveness: start 1, +1 rollers, +1 full width = 3',
    tryIt: 'Open any mechanism, then click a rating in the Ratings panel. It opens the exact steps the rubric used. Open "The design facts these ratings come from" to see the facts.',
    quiz: ['Where does a mechanism\'s complexity rating come from?', 'The rubric: start at 5, then subtract for each moving joint, extending stage, pneumatics, and lots of motors. The facts come from the design itself, so anyone can check it.'],
  },
  {
    code_files: ["scoring.js → weightedScore()","renderer.js → renderList()"],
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
    code_files: ["compat.js → compat()"],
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
    code_files: ["main.js → cachedJson()","main.js → 'cd:search'","main.js → 'tba:team'"],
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
    code_files: ["main.js → 'ai:summarize'","ai-search.js → advancedSearch()","ai-search.js → applyKeywordRules()","ai-tools.js"],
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
    code_files: ["builder.js → analyze()","plan.js → makePlan()","views-extra.js → renderBuilder()"],
    title: 'Robot builder and build plan',
    text: [
      'The robot builder adds up the estimated weight, motors, and cost of the mechanisms you pick, and compares them to your team\'s limits. It also checks that everything has something to mount on (a wrist needs an arm or elevator), that the game piece path works, and how well each pair fits using the compatibility rules.',
      'The build plan turns your robot into 6 weeks of tasks. Harder mechanisms (low build-time and simplicity ratings) get extra prototyping time, and each one gets matching programming tasks: position control for arms and elevators, speed control for shooters.',
    ],
    tryIt: 'Go to Robot builder, click "Auto-pick", then swap the intake. Watch the checks and the 6-week plan change.',
    quiz: ['What does the builder say if you pick a pivoting wrist but no arm or elevator?', 'That the wrist has nothing to mount on. Its interface says it mounts on an arm end or an elevator carriage.'],
  },
  {
    code_files: ["calcs.js → MOTORS, CALCS","evidence.js"],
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
    code_files: ["main.js → 'onshape:model'","viewer.js","vendor/three.module.js"],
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
    code_files: ["views-extra.js → renderTeamView()","main.js → 'export:binder'","polish.js"],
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
    code_files: ["tests/math.test.js","tests/ai-search-eval.js","package.json"],
    title: 'How we know it works: tests',
    text: [
      'npm test runs 37 automatic checks in under a second. They test the math with known answers (like the 22 ÷ 6 example), that the ratings match the rubric, the compatibility rules, the keyword backup, the calculators against physics formulas, the robot builder, and that the data file has no mistakes.',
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
  'Each mechanism has ratings from 1 to 5, calculated by written rules from facts about the design; the ranking is a weighted average using our priorities.',
  'It checks whether mechanisms work together using rules about mounting, game piece handoff height, pneumatics, and motors.',
  'It pulls real information from Chief Delphi, FRCDesign, The Blue Alliance, and Onshape, and saves it so it works offline.',
  'A local AI summarizes forum discussions with clickable sources, because AI can be wrong and every claim should be checkable.',
  'Teams\' real Onshape CAD opens in a built-in 3D viewer where you can measure, cut, X-ray, and see weight and center of gravity.',
];

// Words that come up when explaining the app, in plain English.
const GLOSSARY = [
  ['Electron', 'A tool that turns web pages (HTML, CSS, JavaScript) into a desktop app. Discord and VS Code use it too.'],
  ['Main process / renderer', 'The two halves of an Electron app: main.js does the powerful work (internet, files); the renderer is what you see.'],
  ['IPC', '"Inter-process communication": how the screen sends a request to main.js and gets an answer back, through preload.js.'],
  ['API', 'A way for programs to ask a website for data directly, instead of reading the page like a person.'],
  ['API key', 'A password made just for an app, so a website knows who is asking. Kept in Windows settings, never in the code.'],
  ['Rubric', 'A written set of rules for giving a score, so every design is rated the same way and anyone can check it.'],
  ['JSON', 'A simple text format for data: names and values in curly braces. mechanisms.json is written in it.'],
  ['Cache', 'A saved copy of something downloaded, so the app doesn\'t download it again and still works offline.'],
  ['Weighted average', 'An average where some things count more than others. Here, the sliders decide how much each rating counts.'],
  ['Ollama / local model', 'A program that runs an AI model on your own computer: free and private, but smaller and slower than online AI.'],
  ['Schema', 'A fixed shape the AI\'s answer must have (like "a list of points, each with post numbers"). The app rejects answers that don\'t fit.'],
  ['glTF', 'A common file format for 3D models. Onshape can export a whole robot as one.'],
  ['three.js', 'A JavaScript library for drawing 3D scenes: the camera, lights, and parts in the CAD Explorer.'],
  ['Raycaster', 'An invisible line shot from the mouse into the 3D scene. The first part it hits is the one you clicked.'],
  ['BOM', '"Bill of materials": the list of every part in a CAD model, with how many, what material, and how heavy.'],
  ['EPA', 'Statbotics\' rating of how many points a team adds per match. Used to show how well teams with a mechanism did.'],
  ['Unit test', 'A small automatic check that runs code with a known answer and fails if the answer is wrong.'],
];

// Practice: questions a teacher or judge might ask, with a good short answer.
const TEACHER_QS = [
  ['Why is this a desktop app and not a website?', 'It needs to save data, run the AI on the computer, and work offline at competitions with no Wi-Fi. A desktop app can do all three.'],
  ['Where does the data come from? Did you make the ratings up?', 'No. The ratings are calculated by written rules (rubric.js) from facts about each design, like motors, joints, stages, and pneumatics, and you can click any rating to see every step. Everything else is live: Chief Delphi posts, FRCDesign guides, Blue Alliance robot photos and CAD, Statbotics results, and Onshape models. The weight and dollar numbers in the robot builder are still rough estimates, and they are labeled that way.'],
  ['How does the ranking actually work?', 'A weighted average: each rating times how much we care about it, added up, divided by the total of the sliders. The "Why this score" table shows the exact math for any mechanism.'],
  ['How do you know the AI isn\'t making things up?', 'It has to cite numbered posts, the app throws away citations that don\'t exist, and you can click any citation to read the real post. It\'s a starting point, not the final answer.'],
  ['What happens if the internet goes down?', 'Everything downloaded is cached, so the app uses the saved copies. You can download everything ahead of time with one button.'],
  ['How do you know your code works?', '37 automatic tests check the math, rubric, rules, and data in under a second, and a self-test opens every page of the real app and reports errors.'],
  ['What would you improve next?', 'Check the rubric against real results (do high-rated designs actually win more?), replace the rough weight and cost estimates with real part prices and CAD weights, and let teams add their own mechanisms.'],
  ['What did you learn from this project?', 'How an app is split into parts that talk to each other, how to pull data from APIs, why you test code, and why AI output needs to be checkable.'],
];

// Remembers which lessons you've marked "I can explain this" (this computer only).
function learnDone() { try { return JSON.parse(localStorage.getItem('learnDone') || '[]'); } catch { return []; } }
function setLearnDone(list) { try { localStorage.setItem('learnDone', JSON.stringify(list)); } catch { /* not saved */ } }

function renderLearn() {
  const main = $('learnMain');
  const head = el('div', null, 'listHead');
  head.append(el('h1', 'How it works', 'pageTitle'),
    el('p', 'A plain-English tour of every part of this app: what each piece does, where it lives in the code, and how to try it yourself. Tick "I can explain this" once you could say it out loud without reading.', 'lede'));
  main.replaceChildren(head);

  // Progress bar + table of contents.
  const done = new Set(learnDone());
  const prog = el('div', null, 'learnProgress');
  const progText = el('span');
  const bar = el('div', null, 'learnBar'); const fill = el('div'); bar.append(fill);
  prog.append(progText, bar);
  const tocLinks = [];
  const update = () => {
    progText.textContent = `${done.size} of ${LESSONS.length} lessons ready to explain`;
    fill.style.width = `${(done.size / LESSONS.length) * 100}%`;
    tocLinks.forEach((a, i) => a.classList.toggle('done', done.has(i)));
  };
  const toc = el('nav', null, 'learnToc');
  const jump = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  LESSONS.forEach((L, i) => {
    const a = el('button', `${i + 1}. ${L.title}`, 'tocLink');
    a.addEventListener('click', () => jump(`lesson-${i}`));
    tocLinks.push(a); toc.append(a);
  });
  [['Glossary', 'learn-glossary'], ['Practice questions', 'learn-practice'], ['Six-sentence summary', 'learn-summary']].forEach(([t, id]) => {
    const a = el('button', t, 'tocLink extra'); a.addEventListener('click', () => jump(id)); toc.append(a);
  });
  main.append(prog, toc);

  LESSONS.forEach((L, i) => {
    const card = el('section', null, 'lesson');
    card.id = `lesson-${i}`;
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
    if (L.code_files) {
      const where = el('div', null, 'whereCode');
      where.append(el('span', 'Where in the code:', 'whereLabel'));
      L.code_files.forEach(f => where.append(el('code', f, 'fileChip')));
      body.append(where);
    }
    if (L.tryIt) { const t = el('div', null, 'tryIt'); t.append(el('strong', 'Try it: '), document.createTextNode(L.tryIt)); body.append(t); }
    if (L.quiz) {
      const q = document.createElement('details');
      q.className = 'quiz';
      q.append(el('summary', `Check yourself: ${L.quiz[0]}`), el('div', L.quiz[1]));
      body.append(q);
    }
    const label = el('label', null, 'learnCheck');
    const box = document.createElement('input'); box.type = 'checkbox'; box.checked = done.has(i);
    box.addEventListener('change', () => { box.checked ? done.add(i) : done.delete(i); setLearnDone([...done]); update(); });
    label.append(box, document.createTextNode(' I can explain this'));
    body.append(label);
    card.append(body);
    main.append(card);
  });

  const extra = (id, mark, title, fill) => {
    const s = el('section', null, 'lesson'); s.id = id;
    s.append(el('div', mark, 'lessonNum'), el('h2', title));
    const body = el('div', null, 'body'); fill(body); s.append(body); main.append(s);
  };

  extra('learn-glossary', 'Aa', 'Glossary: words to know', body => {
    const dl = el('dl', null, 'glossary');
    GLOSSARY.forEach(([t, d]) => dl.append(el('dt', t), el('dd', d)));
    body.append(dl);
  });

  extra('learn-practice', '?', 'Practice: questions your teacher might ask', body => {
    body.append(el('p', 'Say your answer out loud first, then open it to compare.', 'hint'));
    TEACHER_QS.forEach(([q, a]) => {
      const d = document.createElement('details'); d.className = 'quiz';
      d.append(el('summary', q), el('div', a)); body.append(d);
    });
  });

  extra('learn-summary', '★', 'Explaining it to your teacher in six sentences', body => {
    const ol = el('ol', null, 'aiPoints');
    EXPLAIN.forEach(s => ol.append(el('li', s)));
    body.append(ol, el('p', `If you can say these in your own words and answer the ${LESSONS.length} "check yourself" questions, you understand how the app works.`, 'hint'));
  });

  update();
}
