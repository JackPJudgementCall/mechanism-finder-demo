// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Ratings rubric: every 1–5 rating is CALCULATED from facts about the design using the written rules
// below, instead of being typed in by hand. Anyone can check a rating by following its steps.
// Loaded as a plain script (window.rubric) or by Node tests and tools.

(function () {
  // What each fact means. These are things you can check by looking at the design, not opinions.
  const FACT_MEANING = {
    motors: 'Motors it uses',
    pneumatics: 'Uses pneumatics (needs a compressor, tank, and valves)',
    control: 'What the code has to control: simple (on/off), velocity (a set speed), position (a set angle or height), or aim (tracking a target)',
    joints: 'Parts that swing, slide, or turn to a set position (not counting spinning rollers, wheels, or swerve steering)',
    stages: 'Extending stages (like elevator or telescope sections)',
    outsideFrame: 'Sticks out past the frame/bumper during a match',
    build: 'How it is made: kit (comes in the FIRST Kit of Parts), cots (mostly bought ready-made), plates (cut plates and tubes with basic tools), or machined (needs precise machined or CNC parts)',
    size: 'Space it takes in the robot: 1 = one small area, 2 = about half the robot, 3 = most of the robot or a full-height tower',
    codeExtras: 'Extra math the code needs beyond the basics (like swerve kinematics)',
    steering: 'Wheel modules that steer on their own (swerve has 4)',
  };

  // What the mechanism can do. Effectiveness = 1 + how many of these it has (max 5).
  const CAPS = {
    intake: { roller: 'Grabs with spinning rollers ("touch it, own it")', wide: 'Covers most of the robot\'s width', reach: 'Reaches past the bumper', center: 'Lines the piece up by itself' },
    shooter: { flywheel: 'Steady exit speed from a spinning wheel', angle: 'Shot angle can change, so it scores from many distances', aim: 'Aims without turning the robot', spin: 'Controls the piece\'s spin', big: 'Throws big or odd-shaped pieces' },
    elevator: { lift: 'Lifts a mechanism straight up', high: 'Reaches higher than the robot\'s starting height', fast: 'All stages move together, so the carriage moves fast', firstStage: 'Carriage reaches the top of the first stage before the others move' },
    arm: { swing: 'Swings through a wide arc', level: 'Keeps the end level as it moves', reach: 'Reaches far outside the frame', anywhere: 'Can reach points in any direction (two motions)' },
    drivebase: { sideways: 'Moves sideways', faceAny: 'Drives any direction while facing any way', push: 'Strong in pushing matches (traction wheels)', speed: 'Full speed in every direction' },
    climber: { lift: 'Lifts the whole robot', hold: 'Holds on when power cuts (ratchet)', reachHigh: 'Reaches a high bar', reuse: 'Can reuse a scoring mechanism' },
  };

  const BUILD_TIME = { kit: 0, cots: 0, plates: 0.5, machined: 1.5 };
  const MAKE = { kit: 5, cots: 4, plates: 4, machined: 2 };
  const CONTROL = { simple: 5, velocity: 4, position: 3, aim: 2 };

  // Each rule: where it starts, then a list of [reason, change] steps. 5 is always best for the team.
  const RULES = {
    cost: (f) => f.build === 'kit' ? [['Comes free in the FIRST Kit of Parts', 0]] : [
      ['Each motor + controller costs money: −½ per motor', -0.5 * f.motors],
      [`Pneumatics system`, f.pneumatics ? -1.5 : 0],
      ['Bought ready-made assemblies cost more', f.build === 'cots' ? -1 : 0],
      ['Precise machined parts cost more', f.build === 'machined' ? -1 : 0],
      ['Each extending stage adds tubes, bearings, and rigging: −½ each', -0.5 * f.stages],
    ],
    weight: (f) => [
      ['Bigger mechanisms weigh more: −1 per size step above 1', -(f.size - 1)],
      ['Each extending stage: −½', -0.5 * f.stages],
      ['Each moving joint: −½', -0.5 * f.joints],
      ['Each motor (about 1–1.5 lb with gearing): −¼', -0.25 * f.motors],
      ['Pneumatics tank, compressor, and valves', f.pneumatics ? -0.5 : 0],
    ],
    complexity: (f) => [
      ['Each moving joint: −1', -f.joints],
      ['Each extending stage: −½', -0.5 * f.stages],
      ['Pneumatics', f.pneumatics ? -0.5 : 0],
      ['Many motors to wire and gear', f.motors >= 4 ? -1 : f.motors >= 2 ? -0.5 : 0],
      ['Each steered wheel module: −½', -0.5 * f.steering],
    ],
    buildTime: (f) => f.build === 'kit' ? [['Comes as a kit with instructions', 0]] : [
      ['Each moving joint: −¾', -0.75 * f.joints],
      ['Each extending stage: −¾', -0.75 * f.stages],
      [`How it's made (${f.build})`, -BUILD_TIME[f.build]],
      ['4 or more motors to mount and wire', f.motors >= 4 ? -0.5 : 0],
      ['Each steered wheel module to assemble: −¼', -0.25 * f.steering],
    ],
    manufacturing: (f) => [
      [`How it's made (${f.build}) sets the start`, MAKE[f.build] - 5],
      ['2+ stages need precise alignment', f.stages >= 2 ? -1 : 0],
      ['2+ joints need precise pivots', f.joints >= 2 ? -1 : 0],
    ],
    reliability: (f) => [
      ['Each moving joint can fail: −¾', -0.75 * f.joints],
      ['Each stage adds rigging that can slip or snap: −½', -0.5 * f.stages],
      ['Sticks out where it can get hit', f.outsideFrame ? -0.5 : 0],
      ['4 or more motors (more things to fail)', f.motors >= 4 ? -0.5 : 0],
      ['Each steered wheel module: −¼', -0.25 * f.steering],
    ],
    robustness: (f) => [
      ['Sticks out past the bumper where robots hit it', f.outsideFrame ? -2 : 0],
      ['2+ joints: more places to bend', f.joints >= 2 ? -1 : 0],
      ['Each extending stage: −½', -0.5 * f.stages],
      ['Very large (gets hit more)', f.size === 3 ? -0.5 : 0],
    ],
    programming: (f) => [
      [`What the code controls (${f.control}) sets the start`, CONTROL[f.control] - 5],
      ['Joints that must move together: −1 per joint after the first', -Math.max(0, f.joints - 1)],
      ['Extra math (like swerve kinematics)', -f.codeExtras],
    ],
    serviceability: (f) => [
      ['Each moving joint: −½', -0.5 * f.joints],
      ['Each extending stage: −½', -0.5 * f.stages],
      ['4 or more motors to swap', f.motors >= 4 ? -1 : 0],
      ['Machined parts are hard to replace at an event', f.build === 'machined' ? -0.5 : 0],
      ['Each steered wheel module: −¼', -0.25 * f.steering],
      ['Very large (hard to reach inside)', f.size === 3 ? -0.5 : 0],
    ],
    packaging: (f) => [
      ['Takes more space: −1½ per size step above 1', -1.5 * (f.size - 1)],
    ],
  };

  const clamp = (x) => Math.max(1, Math.min(5, Math.round(x)));

  // All the facts for one mechanism, joining the ones in "interface" with the ones in "facts".
  function factsOf(m) {
    const i = m.interface || {}, f = m.facts || {};
    return { motors: i.motors || 0, pneumatics: !!i.pneumatics, control: i.control || 'simple',
      joints: f.joints || 0, stages: f.stages || 0, outsideFrame: !!f.outsideFrame, build: f.build || 'plates',
      size: f.size || 1, codeExtras: f.codeExtras || 0, steering: f.steering || 0, caps: f.caps || [] };
  }

  // Returns { ratings: {cost: 3, ...}, why: {cost: {start, steps: [[reason, change]], raw, value}, ...} }
  function rate(m) {
    const f = factsOf(m);
    const ratings = {}, why = {};
    for (const [k, rule] of Object.entries(RULES)) {
      const steps = rule(f).filter(([, d]) => d !== 0 || rule(f).length === 1);
      const raw = 5 + steps.reduce((a, [, d]) => a + d, 0);
      ratings[k] = clamp(raw);
      why[k] = { start: 5, steps, raw, value: ratings[k] };
    }
    const caps = CAPS[m.category] || {};
    const has = f.caps.filter(c => caps[c]);
    ratings.effectiveness = clamp(1 + has.length);
    why.effectiveness = { start: 1, steps: has.map(c => [caps[c], 1]), raw: 1 + has.length, value: ratings.effectiveness,
      missing: Object.keys(caps).filter(c => !has.includes(c)).map(c => caps[c]) };
    return { ratings, why, facts: f };
  }

  const api = { rate, factsOf, RULES, CAPS, FACT_MEANING };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.rubric = api;
})();
