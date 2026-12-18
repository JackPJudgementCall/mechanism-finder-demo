// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// Rule-based compatibility: how simply mechanism `a` works with mechanism `b`, 1-5, with reasons.
// Uses each mechanism's `interface` data (mountsOn, provides, pieceIn, pieceOut, motors, pneumatics, control).
// Loaded by the app as a plain script (defines window.compat) and by Node tests (module.exports).

(function () {
  const ZONE = { low: 'low in the robot', mid: 'mid-height, above the bumper', high: 'high' };
  const MOUNT = { frame: 'the frame', carriage: 'the elevator carriage', 'arm-end': 'the end of the arm' };

  function compat(a, b) {
    const A = a.interface, B = b.interface;
    if (!A || !B) return { fit: 3, reasons: ['No interface data.'] };
    let fit = 3;
    const reasons = [];

    // 1. Does one mount directly onto the other?
    const aOnB = A.mountsOn.find(x => B.provides.includes(x));
    const bOnA = B.mountsOn.find(x => A.provides.includes(x));
    if (aOnB && B.provides.includes('frame')) {
      reasons.push(`Bolts to ${MOUNT.frame} of any drivebase.`);
    } else if (aOnB) {
      fit += 1; reasons.push(`Mounts directly on ${MOUNT[aOnB]}.`);
    } else if (bOnA && A.provides.includes('frame')) {
      reasons.push(`The ${b.name.toLowerCase()} bolts to this drivebase's frame.`);
    } else if (bOnA) {
      fit += 1; reasons.push(`The ${b.name.toLowerCase()} mounts directly on ${MOUNT[bOnA]}.`);
    } else if (A.mountsOn.some(x => x !== 'frame') && !A.mountsOn.includes('frame') && !B.provides.length) {
      fit -= 1; reasons.push(`Needs ${A.mountsOn.map(x => MOUNT[x]).join(' or ')}, which the ${b.name.toLowerCase()} doesn't provide.`);
    }

    // 2. Game piece handoff: does one deliver it where the other takes it?
    const moves = (X) => X.pieceIn !== 'none' || X.pieceOut !== 'none';
    if (moves(A) && moves(B)) {
      if (A.pieceOut === B.pieceIn) { fit += 1; reasons.push(`Hands the game piece off ${ZONE[A.pieceOut] || A.pieceOut}, exactly where the ${b.name.toLowerCase()} takes it.`); }
      else if (B.pieceOut === A.pieceIn) { fit += 1; reasons.push(`Takes the game piece ${ZONE[A.pieceIn] || A.pieceIn}, exactly where the ${b.name.toLowerCase()} delivers it.`); }
      else if (A.pieceOut === 'hold' || B.pieceOut === 'hold') { reasons.push('One of them holds the game piece itself, so there is no handoff to line up.'); }
      else if (ZONE[A.pieceOut] && ZONE[B.pieceIn]) { fit -= 1; reasons.push(`Delivers the game piece ${ZONE[A.pieceOut]} but the ${b.name.toLowerCase()} takes it ${ZONE[B.pieceIn]}: needs an extra transfer stage.`); }
      else if (ZONE[B.pieceOut] && ZONE[A.pieceIn]) { fit -= 1; reasons.push(`Takes the game piece ${ZONE[A.pieceIn]} but the ${b.name.toLowerCase()} delivers it ${ZONE[B.pieceOut]}: needs an extra transfer stage.`); }
    }

    // 3. Pneumatics only one of them needs means a whole air system for one mechanism.
    if (A.pneumatics !== B.pneumatics) { fit -= 1; reasons.push('Only one of them uses pneumatics, so the robot carries a whole air system for one mechanism.'); }

    // 4. Control: stacked position joints and aiming take more coordination in code.
    if ((aOnB || bOnA) && A.control === 'position' && B.control === 'position' && !A.provides.includes('frame') && !B.provides.includes('frame')) {
      fit -= 0.5; reasons.push('Two position-controlled joints stacked together need careful coordination in code.');
    }
    if (A.control === 'aim' || B.control === 'aim') { fit -= 0.5; reasons.push('Aiming adds timing and code to coordinate.'); }

    // 5. Motor count (drivebases excluded: every robot has one).
    const motors = (A.provides.includes('frame') ? 0 : A.motors) + (B.provides.includes('frame') ? 0 : B.motors);
    if (motors >= 6) { fit -= 0.5; reasons.push(`Uses ${motors} motors together: more wiring, power draw, and code.`); }

    if (!reasons.length) reasons.push('They don\'t connect directly, and nothing in their designs conflicts.');
    return { fit: Math.max(1, Math.min(5, Math.round(fit))), reasons };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { compat };
  else window.compat = compat;
})();
