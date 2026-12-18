// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Mechanism calculators (like a mini ReCalc). Plain physics plus FRC rules of thumb, labeled as such.
// Loaded by the app as a plain script (window.calcs) and by Node tests (module.exports).

(function () {
  // Approximate published motor specs: free speed (rpm), stall torque (N·m).
  const MOTORS = {
    'Kraken X60': { rpm: 6000, stall: 7.09 },
    'NEO Vortex': { rpm: 6784, stall: 3.6 },
    'NEO': { rpm: 5676, stall: 2.6 },
    'Falcon 500': { rpm: 6380, stall: 4.69 },
    'CIM': { rpm: 5330, stall: 2.41 },
  };
  const G_FT = 32.17;          // gravity, ft/s²
  const LB_PER_N = 0.224809;
  const KG_PER_LB = 0.453592;
  const M_PER_IN = 0.0254;
  const EFF = 0.8;             // rule of thumb: real mechanisms reach ~80% of motor free speed
  const STALL_SAFE = 0.4;      // rule of thumb: keep steady loads under ~40% of stall torque

  const surfaceFtS = (rpm, diaIn) => (rpm / 60) * Math.PI * (diaIn / 12);
  const motor = (name) => MOTORS[name] || MOTORS['Kraken X60'];
  const r1 = (x) => Math.round(x * 10) / 10;

  // Speed a projectile needs to hit a target `d` ft away and `h` ft higher, launched at `angleDeg`.
  // Returns null when that angle can't reach (aimed below the target).
  function launchSpeed(d, h, angleDeg) {
    const t = (angleDeg * Math.PI) / 180;
    const denom = 2 * Math.cos(t) ** 2 * (d * Math.tan(t) - h);
    return denom > 0 ? Math.sqrt((G_FT * d * d) / denom) : null;
  }

  const num = (key, label, unit, value, step = 1) => ({ key, label, unit, value, step });
  const motorIn = { key: 'motor', label: 'Motor', type: 'motor', value: 'Kraken X60' };

  const CALCS = {
    intake: {
      title: 'Roller speed check',
      about: 'Rule of thumb (Team 254\'s intake golden rules): the roller surface should move at least twice as fast as the robot drives, so game pieces get pulled in instead of pushed away.',
      inputs: [motorIn, num('ratio', 'Gear reduction (motor turns per roller turn)', ':1', 1.6, 0.1), num('dia', 'Roller diameter', 'in', 2), num('drive', 'Robot top speed', 'ft/s', 15)],
      run: (v) => {
        const rpm = (motor(v.motor).rpm * EFF) / v.ratio;
        const surf = surfaceFtS(rpm, v.dia);
        return {
          outputs: [{ label: 'Roller speed', value: Math.round(rpm), unit: 'rpm' }, { label: 'Roller surface speed', value: r1(surf), unit: 'ft/s' }, { label: 'Surface ÷ drive speed', value: r1(surf / v.drive), unit: '×' }],
          checks: [{ ok: surf >= 2 * v.drive, text: surf >= 2 * v.drive ? 'At least 2× drive speed: good.' : `Below 2× drive speed. Use less reduction or bigger rollers (need ${r1(2 * v.drive)} ft/s).` }],
        };
      },
    },
    shooter: {
      title: 'Flywheel and shot check',
      about: 'Physics for the shot, plus a rule of thumb: a single flywheel with a hood launches the game piece at roughly half the wheel\'s surface speed (real numbers vary with compression; test it).',
      inputs: [motorIn, num('ratio', 'Gear reduction (motor turns per wheel turn)', ':1', 1, 0.1), num('dia', 'Flywheel diameter', 'in', 4), num('dist', 'Distance to target', 'ft', 12), num('height', 'Target height above the launch point', 'ft', 5), num('angle', 'Launch angle', '°', 45)],
      run: (v) => {
        const rpm = (motor(v.motor).rpm * EFF) / v.ratio;
        const surf = surfaceFtS(rpm, v.dia), exit = surf * 0.5;
        const need = launchSpeed(v.dist, v.height, v.angle);
        return {
          outputs: [{ label: 'Flywheel speed', value: Math.round(rpm), unit: 'rpm' }, { label: 'Wheel surface speed', value: r1(surf), unit: 'ft/s' }, { label: 'Estimated exit speed', value: r1(exit), unit: 'ft/s' }, { label: 'Exit speed needed', value: need ? r1(need) : '—', unit: need ? 'ft/s' : '' }],
          checks: [need === null
            ? { ok: false, text: 'At this angle the shot can\'t reach the target height. Raise the launch angle.' }
            : { ok: exit >= need, text: exit >= need ? `Estimated exit speed covers the ${r1(need)} ft/s needed.` : `Too slow: about ${r1(need)} ft/s needed. Use less reduction or a bigger wheel.` }],
        };
      },
    },
    elevator: {
      title: 'Elevator speed and strength',
      about: 'Speed from the motor and spool/sprocket size; strength compared to the stall rule of thumb (steady loads under ~40% of stall torque keep motors from overheating).',
      inputs: [motorIn, num('count', 'Number of motors', '', 2), num('ratio', 'Gear reduction', ':1', 12, 0.5), num('dia', 'Spool or sprocket diameter', 'in', 1.75, 0.05), num('travel', 'Travel (how far it lifts)', 'in', 50), num('load', 'Weight it lifts (carriage + mechanism)', 'lb', 20)],
      run: (v) => {
        const m = motor(v.motor);
        const speed = ((m.rpm * EFF) / v.ratio / 60) * Math.PI * v.dia; // in/s
        const forceLb = (v.count * m.stall * v.ratio * EFF) / ((v.dia / 2) * M_PER_IN) * LB_PER_N;
        const frac = v.load / forceLb;
        return {
          outputs: [{ label: 'Lift speed', value: r1(speed), unit: 'in/s' }, { label: 'Time to full height', value: r1(v.travel / speed), unit: 's' }, { label: 'Max force (at stall)', value: Math.round(forceLb), unit: 'lb' }, { label: 'Load as % of stall', value: Math.round(frac * 100), unit: '%' }],
          checks: [{ ok: frac <= STALL_SAFE, text: frac <= STALL_SAFE ? 'Under 40% of stall: holds without straining.' : 'Over 40% of stall: add reduction, a motor, or a constant-force spring.' }],
        };
      },
    },
    arm: {
      title: 'Arm torque check',
      about: 'Worst case is the arm held straight out sideways. Torque needed = weight × distance to its center of mass. Compared to the ~40% of stall rule of thumb.',
      inputs: [motorIn, num('count', 'Number of motors', '', 1), num('ratio', 'Gear reduction', ':1', 60, 1), num('mass', 'Arm + end effector weight', 'lb', 10), num('len', 'Pivot to center of mass', 'in', 15)],
      run: (v) => {
        const m = motor(v.motor);
        const need = v.mass * KG_PER_LB * 9.81 * v.len * M_PER_IN; // N·m
        const have = v.count * m.stall * v.ratio * EFF;
        const frac = need / have;
        const degS = ((m.rpm * EFF) / v.ratio / 60) * 360;
        return {
          outputs: [{ label: 'Torque needed (arm level)', value: r1(need), unit: 'N·m' }, { label: 'Torque available (stall)', value: Math.round(have), unit: 'N·m' }, { label: 'Load as % of stall', value: Math.round(frac * 100), unit: '%' }, { label: 'Top speed', value: Math.round(degS), unit: '°/s' }],
          checks: [{ ok: frac <= STALL_SAFE, text: frac <= STALL_SAFE ? 'Under 40% of stall: the arm can hold position.' : 'Over 40% of stall: add reduction, a motor, or a counterbalance spring.' }],
        };
      },
    },
    drivebase: {
      title: 'Drive speed check',
      about: 'Rule of thumb: most competitive FRC robots have a real top speed of roughly 12–18 ft/s. Faster is hard to control; slower gets out-cycled.',
      inputs: [motorIn, num('ratio', 'Drive gear reduction', ':1', 6.75, 0.05), num('dia', 'Wheel diameter', 'in', 4)],
      run: (v) => {
        const top = surfaceFtS((motor(v.motor).rpm * EFF) / v.ratio, v.dia);
        return {
          outputs: [{ label: 'Real top speed (about 80% of free speed)', value: r1(top), unit: 'ft/s' }],
          checks: [{ ok: top >= 12 && top <= 18, text: top < 12 ? 'Slower than most competitive robots. Less reduction speeds it up.' : top > 18 ? 'Very fast: hard to control and accelerates slowly. More reduction helps.' : 'In the usual 12–18 ft/s range.' }],
        };
      },
    },
    climber: {
      title: 'Climber pull check',
      about: 'Can it lift the whole robot? Compared to the ~40% of stall rule of thumb, since the robot hangs on it at the end of the match.',
      inputs: [motorIn, num('count', 'Number of motors', '', 1), num('ratio', 'Gear reduction', ':1', 60, 1), num('dia', 'Spool diameter', 'in', 1, 0.05), num('robot', 'Robot weight (with battery and bumpers)', 'lb', 140), num('height', 'Climb height', 'in', 20)],
      run: (v) => {
        const m = motor(v.motor);
        const pull = (v.count * m.stall * v.ratio * EFF) / ((v.dia / 2) * M_PER_IN) * LB_PER_N;
        const speed = ((m.rpm * EFF) / v.ratio / 60) * Math.PI * v.dia;
        const frac = v.robot / pull;
        return {
          outputs: [{ label: 'Max pull (at stall)', value: Math.round(pull), unit: 'lb' }, { label: 'Robot as % of stall', value: Math.round(frac * 100), unit: '%' }, { label: 'Climb speed (no load)', value: r1(speed), unit: 'in/s' }, { label: 'Climb time (no load)', value: r1(v.height / speed), unit: 's' }],
          checks: [{ ok: frac <= STALL_SAFE, text: frac <= STALL_SAFE ? 'Under 40% of stall: climbs without straining.' : 'Over 40% of stall: add reduction, a motor, or a smaller spool. Make sure a ratchet holds it when power cuts.' }],
        };
      },
    },
  };

  const api = { MOTORS, CALCS, launchSpeed, surfaceFtS, EFF, STALL_SAFE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.calcs = api;
})();
