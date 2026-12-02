// THROWAWAY DEMO — written by Claude, not student work.
// 3D CAD viewer: opens over the app when you click an Onshape CAD card.
// Shows Onshape's picture right away; the spinnable 3D model loads on request (slow the first time,
// then saved). Measuring tools: overall size, weight (from the CAD's materials), point-to-point
// distances, and a part inspector. Uses three.js (MIT license), copied into src/vendor.
// Onshape exports models in meters (the glTF standard), so 1 unit = 1 m.

import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { OrbitControls } from './vendor/OrbitControls.js';

let current = null; // the open viewer and everything it created

function make(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

// Lengths in both inches and millimeters, since FRC teams use both.
const IN_PER_M = 39.3701;
const len = (m) => `${(m * IN_PER_M).toFixed(m * IN_PER_M < 10 ? 2 : 1)} in (${Math.round(m * 1000)} mm)`;
const size3 = (v) => {
  // Largest to smallest: which axis is "up" depends on how the team modeled it.
  const d = [v.x, v.y, v.z].sort((a, b) => b - a);
  return `${d.map(x => (x * IN_PER_M).toFixed(1)).join(' × ')} in`;
};
const size3mm = (v) => [v.x, v.y, v.z].sort((a, b) => b - a).map(x => Math.round(x * 1000)).join(' × ') + ' mm';

function close() {
  if (!current) return;
  cancelAnimationFrame(current.frame);
  current.observer?.disconnect();
  current.controls?.dispose();
  current.renderer?.dispose();
  current.overlay.remove();
  document.removeEventListener('keydown', onKey);
  current = null;
}
const onKey = (e) => {
  if (e.key !== 'Escape' || !current) return;
  // Esc first leaves a measuring tool, then closes the viewer.
  if (current.tool) current.setTool?.(null); else close();
};

async function show(url, title) {
  close();
  const overlay = make('div', null, 'cadOverlay');
  const modal = make('div', null, 'cadModal');
  const head = make('div', null, 'cadHead');
  const name = make('strong', title || 'CAD model');
  const load = make('button', 'Load 3D', 'primary');
  load.hidden = true;
  const onshape = make('button', 'Open in Onshape', 'textBtn');
  onshape.addEventListener('click', () => window.api.openExternal(url));
  const x = make('button', '✕', 'textBtn cadClose');
  x.title = 'Close (Esc)';
  x.addEventListener('click', close);
  head.append(name, load, onshape, x);

  const body = make('div', null, 'cadBody');
  const stage = make('div', null, 'cadStage');
  const side = make('aside', null, 'cadSide');
  body.append(stage, side);
  const status = make('p', 'Asking Onshape for a picture…', 'hint');
  modal.append(head, body, status);
  overlay.append(modal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
  current = { overlay, side, measures: [] };
  const mine = current;

  // Side panel: size (after 3D loads), weight (asked for right away), tools.
  const sizeBox = make('div', null, 'cadFact');
  sizeBox.append(make('span', 'Overall size', 'cadLabel'), make('span', 'Load 3D to measure', 'hint'));
  const weightBox = make('div', null, 'cadFact');
  weightBox.append(make('span', 'Weight (from the CAD\'s materials)', 'cadLabel'), make('span', 'Calculating… (about 30 s the first time)', 'hint loading'));
  const tools = make('div', null, 'cadTools');
  tools.hidden = true;
  const results = make('div', null, 'cadResults');
  side.append(sizeBox, weightBox, tools, results);
  mine.sizeBox = sizeBox; mine.tools = tools; mine.results = results;

  window.api.onshapeMass(url).then(r => {
    if (current !== mine) return;
    const v = weightBox.lastChild;
    v.className = '';
    if (r.error === 'no-key') { weightBox.remove(); return; }
    if (r.error || !r.kg) { v.textContent = r.error || 'No materials set in this CAD, so no weight.'; v.className = 'hint'; return; }
    v.textContent = `${(r.kg * 2.20462).toFixed(1)} lb (${r.kg.toFixed(1)} kg)`;
    v.className = 'cadValue';
    if (r.missing) weightBox.append(make('span', `${r.missing} parts have no material in the CAD and count as zero, so the real weight is higher.`, 'hint small'));
  });

  const info = await window.api.onshapeInfo(url);
  if (current !== mine) return; // closed while waiting
  if (info.error === 'no-key') {
    // No Onshape key on this computer (e.g. someone else's): just open the model in the browser.
    close();
    window.api.openExternal(url);
    return;
  }
  if (info.error) {
    status.textContent = `${info.error} You can still open it in Onshape.`;
    return;
  }
  const img = make('img', null, 'cadThumb');
  img.src = info.img;
  img.alt = info.name;
  stage.append(img);
  name.textContent = title ? `${title} · ${info.name}` : info.name;

  const start = () => { load.hidden = true; load3d(url, stage, status, mine); };
  load.addEventListener('click', start);
  if (info.has3d) {
    start(); // saved earlier: opens in a few seconds
  } else {
    load.hidden = false;
    status.textContent = 'Picture from Onshape. "Load 3D" downloads the model so you can spin and measure it: the first time takes Onshape 3–5 minutes (about 40 MB); after that it opens instantly.';
  }
}

async function load3d(url, stage, status, mine) {
  const t0 = Date.now();
  const tick = setInterval(() => {
    const s = Math.round((Date.now() - t0) / 1000);
    status.textContent = `Onshape is preparing the 3D model… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} (the first time takes 3–5 minutes; you can keep using the app and come back)`;
  }, 1000);
  const r = await window.api.onshapeModel(url);
  clearInterval(tick);
  if (current !== mine) return;
  if (r.error) { status.textContent = r.error === 'no-key' ? 'No Onshape API key on this computer.' : r.error; return; }

  status.textContent = 'Building the 3D view…';
  await new Promise(res => setTimeout(res, 30)); // let the message paint before the heavy work
  new GLTFLoader().parse(r.gltf, '', (gltf) => {
    if (current !== mine) return;
    mount(gltf.scene, stage, mine, status);
  }, (err) => { status.textContent = `Couldn't read the 3D model (${err.message || err}).`; });
}

const HELP = 'Drag to spin · right-drag to pan · scroll to zoom · Esc to close';

function mount(model, stage, mine, status) {
  const w = stage.clientWidth, h = stage.clientHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
  stage.replaceChildren(renderer.domElement);
  const labels = make('div', null, 'cadLabels'); // HTML labels drawn over the 3D view
  stage.append(labels);

  const scene = new THREE.Scene();
  // Background follows the light/dark theme (the --stage color in styles.css).
  const stageColor = getComputedStyle(document.documentElement).getPropertyValue('--stage').trim() || '#eef1f6';
  scene.background = new THREE.Color(stageColor);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2f3a, 2.4));

  // Metal parts look black without reflections to show; soften them so details stay visible.
  model.traverse((o) => {
    if (o.isMesh && o.material && o.material.metalness > 0.4) { o.material.metalness = 0.3; o.material.roughness = 0.55; }
  });

  // Center the model and back the camera off to fit it.
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  model.position.sub(center);
  scene.add(model);
  const dim = Math.max(size.x, size.y, size.z) || 1;
  const camera = new THREE.PerspectiveCamera(45, w / h, dim / 500, dim * 50);
  camera.position.set(dim * 1.1, dim * 0.8, dim * 1.3);
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(1, 1.5, 1);
  camera.add(sun); // light follows the camera, so whatever you look at is lit
  scene.add(camera);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  // ----- Overall size -----
  mine.sizeBox.replaceChildren(make('span', 'Overall size (bounding box)', 'cadLabel'), make('span', size3(size), 'cadValue'), make('span', size3mm(size), 'hint small'));
  mine.modelSize = size;

  // ----- Measuring tools -----
  const markerGeo = new THREE.SphereGeometry(dim * 0.006, 16, 12);
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xf27a1a, depthTest: false });
  const lineMat = new THREE.LineBasicMaterial({ color: 0xf27a1a, depthTest: false });
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pending = null;       // first point of a measurement in progress
  let highlighted = null;   // { obj, saved materials } for the part inspector

  const tools = mine.tools;
  tools.hidden = false;
  const measureBtn = make('button', '📏 Measure', 'toolBtn');
  const inspectBtn = make('button', '🔍 Inspect part', 'toolBtn');
  const clearBtn = make('button', 'Clear', 'textBtn');
  tools.replaceChildren(make('span', 'Tools', 'cadLabel'), measureBtn, inspectBtn, clearBtn);

  function setTool(t) {
    mine.tool = t;
    measureBtn.classList.toggle('on', t === 'measure');
    inspectBtn.classList.toggle('on', t === 'inspect');
    renderer.domElement.style.cursor = t ? 'crosshair' : '';
    if (pending) { scene.remove(pending.marker); pending = null; }
    status.textContent = t === 'measure' ? 'Measure: click a point on the model, then a second point. (Esc to stop)'
      : t === 'inspect' ? 'Inspect: click any part to see its name and size. (Esc to stop)'
      : HELP;
  }
  mine.setTool = setTool;
  measureBtn.addEventListener('click', () => setTool(mine.tool === 'measure' ? null : 'measure'));
  inspectBtn.addEventListener('click', () => setTool(mine.tool === 'inspect' ? null : 'inspect'));
  clearBtn.addEventListener('click', () => {
    for (const m of mine.measures) { scene.remove(m.a, m.b, m.line); m.label.remove(); }
    mine.measures = [];
    unhighlight();
    renderResults();
  });

  function marker(p) {
    const s = new THREE.Mesh(markerGeo, markerMat);
    s.position.copy(p);
    s.renderOrder = 10;
    scene.add(s);
    return s;
  }

  function hitAt(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(model, true)[0] || null;
  }

  function unhighlight() {
    if (!highlighted) return;
    highlighted.meshes.forEach(([mesh, mat]) => { mesh.material = mat; });
    highlighted = null;
    mine.part = null;
  }

  // The "part" a click landed on: Onshape names each part's node, so walk up to the first named one.
  function partOf(obj) {
    let o = obj;
    while (o.parent && o.parent !== model && !o.name) o = o.parent;
    return o;
  }

  function inspect(hit) {
    unhighlight();
    const part = partOf(hit.object);
    const meshes = [];
    part.traverse(o => { if (o.isMesh) meshes.push([o, o.material]); });
    const glow = new THREE.MeshStandardMaterial({ color: 0x2f6bff, emissive: 0x2f6bff, emissiveIntensity: 0.35, roughness: 0.5 });
    meshes.forEach(([mesh]) => { mesh.material = glow; });
    highlighted = { meshes };
    const s = new THREE.Box3().setFromObject(part).getSize(new THREE.Vector3());
    mine.part = { name: part.name || hit.object.name || 'Unnamed part', size: s };
    renderResults();
  }

  function measure(hit) {
    const p = hit.point.clone();
    if (!pending) { pending = { p, marker: marker(p) }; status.textContent = 'Now click the second point.'; return; }
    const a = pending.marker, b = marker(p);
    const geo = new THREE.BufferGeometry().setFromPoints([pending.p, p]);
    const line = new THREE.Line(geo, lineMat);
    line.renderOrder = 10;
    scene.add(line);
    const meters = pending.p.distanceTo(p);
    const label = make('div', len(meters).split(' (')[0], 'measureLabel');
    labels.append(label);
    mine.measures.push({ a, b, line, label, meters, mid: pending.p.clone().add(p).multiplyScalar(0.5) });
    pending = null;
    status.textContent = 'Measured. Click two more points for another, or Esc to stop.';
    renderResults();
  }

  function renderResults() {
    const box = mine.results;
    box.replaceChildren();
    if (mine.part) {
      const p = make('div', null, 'cadFact partFact');
      p.append(make('span', 'Selected part', 'cadLabel'), make('span', mine.part.name, 'cadValue small'), make('span', size3(mine.part.size), ''), make('span', size3mm(mine.part.size), 'hint small'));
      box.append(p);
    }
    if (mine.measures.length) {
      box.append(make('span', 'Measurements', 'cadLabel'));
      mine.measures.forEach((m, i) => {
        const row = make('div', null, 'measureRow');
        const del = make('button', '✕', 'textBtn');
        del.title = 'Remove';
        del.addEventListener('click', () => {
          scene.remove(m.a, m.b, m.line); m.label.remove();
          mine.measures.splice(mine.measures.indexOf(m), 1);
          renderResults();
        });
        row.append(make('span', `${i + 1}.`, 'hint'), make('span', len(m.meters)), del);
        box.append(row);
      });
    }
  }

  // A click is a click only if the mouse barely moved (otherwise it was a drag to spin the model).
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || !mine.tool || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 4) return;
    const hit = hitAt(e);
    if (!hit) return;
    if (mine.tool === 'measure') measure(hit); else inspect(hit);
  });

  const observer = new ResizeObserver(() => {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !H) return;
    renderer.setSize(W, H);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  });
  observer.observe(stage);

  Object.assign(mine, { renderer, controls, observer });
  const v = new THREE.Vector3();
  const loop = () => {
    controls.update();
    renderer.render(scene, camera);
    // Keep each measurement's label over the middle of its line.
    for (const m of mine.measures) {
      v.copy(m.mid).project(camera);
      const behind = v.z > 1;
      m.label.style.display = behind ? 'none' : '';
      m.label.style.left = `${(v.x * 0.5 + 0.5) * stage.clientWidth}px`;
      m.label.style.top = `${(-v.y * 0.5 + 0.5) * stage.clientHeight}px`;
    }
    mine.frame = requestAnimationFrame(loop);
  };
  loop();
  status.textContent = `${HELP} · Use the tools on the right to measure.`;

  let meshes = 0;
  model.traverse(o => { if (o.isMesh) meshes++; });
  stage.dataset.meshes = String(meshes); // read by the self-test
  // For the self-test: measure across the whole model from code.
  mine.testMeasure = () => {
    const a = new THREE.Vector3(box.min.x, box.min.y, box.min.z).sub(center);
    const b = new THREE.Vector3(box.max.x, box.min.y, box.min.z).sub(center);
    setTool('measure');
    measure({ point: a }); measure({ point: b });
    return { measured: mine.measures.at(-1).meters, width: size.x };
  };
  // For screenshots: select a named part from code.
  mine.testInspect = () => {
    let mesh = null;
    model.traverse(o => { if (!mesh && o.isMesh && partOf(o).name && /roller|shaft|plate|tube/i.test(partOf(o).name)) mesh = o; });
    if (mesh) { setTool('inspect'); inspect({ object: mesh }); }
    return mine.part?.name;
  };
}

window.cadViewer = { show, close, get current() { return current; } };
