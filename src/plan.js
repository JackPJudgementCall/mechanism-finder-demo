// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Build plan: turns a chosen robot into a 6-week schedule with tasks per subteam.
// Harder mechanisms (low build-time and complexity ratings) get more prototyping time.
// Loaded as a plain script (window.plan) or by Node tests.

(function () {
  const WEEKS = 6;

  // 1 (easy) to 3 (hard), from how fast and how simple it is to build.
  function difficulty(m) {
    const pts = (6 - m.ratings.buildTime) + (6 - m.ratings.complexity); // 2..10
    return pts <= 3 ? 1 : pts <= 5 ? 2 : 3;
  }

  // picks: list of chosen mechanisms. Returns { weeks: [{ n, focus, tasks: [{team, text}] }], warnings }.
  function makePlan(picks, opts = {}) {
    const weeks = Array.from({ length: WEEKS }, (_, i) => ({ n: i + 1, focus: '', tasks: [] }));
    const task = (w, team, text) => weeks[Math.min(w, WEEKS) - 1].tasks.push({ team, text });
    weeks[0].focus = 'Strategy, design, and drivebase';
    weeks[1].focus = 'Prototype and CAD';
    weeks[2].focus = 'Prototype and CAD';
    weeks[3].focus = 'Build';
    weeks[4].focus = 'Build and integrate';
    weeks[5].focus = 'Test, tune, and drive practice';

    task(1, 'Strategy', 'Read the game manual; list what the robot must do (pick up, score, climb).');
    task(1, 'Strategy', 'Confirm the mechanism choices with the robot builder; record the decision and reasons.');
    task(1, 'Electrical', 'Plan the electrical layout: battery, power distribution, and where each motor\'s wires run.');

    const drive = picks.find(m => m.category === 'drivebase');
    const mechs = picks.filter(m => m.category !== 'drivebase');

    if (drive) {
      task(1, 'Mechanical', `Order and build the ${drive.name.toLowerCase()} first: everything else bolts to it.`);
      task(1, 'Programming', `Get the ${drive.name.toLowerCase()} driving${drive.id === 'swerve' ? ' (swerve needs module offsets and a gyro set up)' : ''}.`);
      task(2, 'Programming', 'Autonomous basics: drive a path, and log data from every sensor.');
    }

    const warnings = [];
    let hardCount = 0;
    for (const m of mechs) {
      const d = difficulty(m);
      if (d === 3) hardCount++;
      const name = m.name.toLowerCase();
      // Prototype starts week 2; harder ones prototype longer, so their build starts later.
      task(2, 'Mechanical', `Prototype the ${name} (cardboard, wood, quick parts) to test the idea.`);
      if (d >= 2) task(3, 'Mechanical', `Keep prototyping the ${name}: test with real game pieces.`);
      task(d >= 3 ? 3 : 2, 'CAD', `CAD the ${name} on the robot.`);
      task(d >= 3 ? 5 : 4, 'Mechanical', `Build the competition ${name}.`);
      const control = m.interface?.control;
      const code = control === 'position' ? 'position control (encoder + PID) with preset positions'
        : control === 'velocity' ? 'velocity control so it spins at a steady speed'
        : control === 'aim' ? 'aiming with vision, plus a fallback for when it loses the target'
        : 'simple on/off commands';
      task(d >= 3 ? 4 : 3, 'Programming', `Write the ${name} code: ${code}. Test it on the prototype.`);
      if (m.interface?.pneumatics) task(4, 'Electrical', `Plumb the pneumatics for the ${name}.`);
    }
    task(5, 'Mechanical', 'Mount every mechanism and check the robot weight.');
    task(5, 'Electrical', 'Wire everything; label every wire at both ends.');
    task(5, 'Programming', 'Connect mechanisms into full sequences (pick up → score) and set up driver controls.');
    task(6, 'Drive team', 'Drive practice every day; time full cycles.');
    task(6, 'Programming', 'Tune autonomous routines and fix whatever drivers complain about.');
    task(6, 'Mechanical', 'Build spare parts for anything that broke during testing; pack the pit.');

    if (hardCount >= 2) warnings.push(`${hardCount} hard mechanisms in one build season is a lot. Consider simplifying one, or start prototyping them on kickoff weekend.`);
    if (opts.members && opts.members < 10 && mechs.length >= 4) warnings.push(`With ${opts.members} members, ${mechs.length} mechanisms plus a drivebase is ambitious. Fewer, better mechanisms usually win.`);
    if (!drive) warnings.push('No drivebase chosen yet.');
    return { weeks, warnings };
  }

  const api = { makePlan, difficulty, WEEKS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.plan = api;
})();
