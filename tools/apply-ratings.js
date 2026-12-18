// Mechanism Finder. Code written with Claude (AI).
// Writes each mechanism's design facts into data/mechanisms.json and recalculates its 1–5 ratings
// with the rubric (src/rubric.js). Run: node tools/apply-ratings.js
// The facts are things you can check by looking at the design; see FACT_MEANING in src/rubric.js.

const fs = require('fs');
const path = require('path');
const { rate } = require('../src/rubric.js');

const FILE = path.join(__dirname, '..', 'data', 'mechanisms.json');

// joints, stages, outsideFrame, build, size, caps (+ codeExtras). Motors, pneumatics, and control
// are already in each mechanism's "interface".
const F = (joints, stages, outsideFrame, build, size, caps, codeExtras = 0, steering = 0) => ({ joints, stages, outsideFrame, build, size, codeExtras, steering, caps });
const FACTS = {
  // Intakes
  'otb-full-width': F(1, 0, true, 'plates', 2, ['roller', 'wide', 'reach']),
  'otb-four-bar': F(1, 0, true, 'machined', 2, ['roller', 'wide', 'reach']),
  'utb-fixed': F(0, 0, false, 'plates', 1, ['roller', 'wide']),
  'utb-funnel': F(0, 0, false, 'plates', 2, ['roller', 'wide', 'center']),
  'wrist-roller': F(1, 0, false, 'plates', 1, ['roller']),
  'claw-pneumatic': F(1, 0, false, 'plates', 1, []),
  'claw-motorized': F(1, 0, false, 'plates', 1, ['roller']),
  'mecanum-centering': F(0, 0, false, 'cots', 1, ['roller', 'wide', 'center']),
  // Shooters
  'hooded-flywheel': F(1, 0, false, 'plates', 2, ['flywheel', 'angle']),
  'dual-flywheel': F(0, 0, false, 'plates', 2, ['flywheel', 'spin']),
  'turret': F(2, 0, false, 'machined', 3, ['flywheel', 'angle', 'aim']),
  'fixed-shooter': F(0, 0, false, 'plates', 2, ['flywheel']),
  'catapult': F(1, 0, false, 'plates', 2, ['big']),
  // Elevators
  'cascade-elevator': F(0, 2, false, 'cots', 3, ['lift', 'high', 'fast']),
  'continuous-elevator': F(0, 2, false, 'plates', 3, ['lift', 'high', 'firstStage']),
  'single-stage-elevator': F(0, 1, false, 'cots', 2, ['lift']),
  // Arms
  'single-arm': F(1, 0, false, 'plates', 2, ['swing']),
  'double-arm': F(2, 0, true, 'machined', 3, ['swing', 'reach', 'anywhere']),
  'fourbar-arm': F(1, 0, false, 'plates', 2, ['swing', 'level']),
  'telescoping-arm': F(1, 1, true, 'machined', 3, ['swing', 'reach', 'anywhere']),
  // Drivebases
  'swerve': F(0, 0, false, 'cots', 1, ['sideways', 'faceAny', 'push', 'speed'], 1, 4),
  'tank-wcd': F(0, 0, false, 'cots', 2, ['push']),
  'mecanum-drive': F(0, 0, false, 'cots', 1, ['sideways', 'faceAny']),
  'kitbot': F(0, 0, false, 'kit', 2, ['push']),
  // Climbers
  'telescoping-climber': F(0, 1, false, 'plates', 2, ['lift', 'reachHigh']),
  'winch-climber': F(0, 0, false, 'plates', 1, ['lift', 'hold']),
  'arm-climber': F(1, 0, false, 'plates', 2, ['lift', 'reachHigh', 'reuse']),
};

const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
for (const m of data) {
  if (!FACTS[m.id]) throw new Error(`No facts for ${m.id}`);
  m.facts = FACTS[m.id];
  const before = JSON.stringify(m.ratings);
  m.ratings = rate(m).ratings;
  m.ratingNote = 'Calculated from the design facts with the written rubric (src/rubric.js). Click a rating to see every step.';
  if (before !== JSON.stringify(m.ratings)) console.log(`${m.id}: ${before} -> ${JSON.stringify(m.ratings)}`);
}
fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + '\n');
console.log('Updated', data.length, 'mechanisms.');
