// Mechanism Finder. Code written with Claude (AI); see the "How it works" tab.
// CAD Explorer: everything you'd do to LOOK AT and UNDERSTAND a finished Onshape CAD, without editing it.
//   Left:   parts tree (browse, search, hide/show) and parts list (bill of materials: qty, material, weight)
//   Middle: the 3D model, standard views, display modes (shaded / X-ray / wireframe), cut-in-half
//           (section), pull-apart (exploded view), measure, select, save a picture
//   Right:  overview (size, weight, counts, versions, drawings) and details of whatever is selected
// Built for people who don't know Onshape: plain-English labels, big targets, everything works from
// the keyboard (press K for the list), and the status line says what to do next.
// Uses three.js (MIT), copied into src/vendor. Onshape exports in meters, with Z pointing up.

import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { OrbitControls } from './vendor/OrbitControls.js';

// ---------- Small helpers ----------

function make(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function button(label, title, onClick, cls = 'toolBtn') {
  const b = make('button', label, cls);
  b.type = 'button';
  b.title = title;
  b.setAttribute('aria-label', title);
  b.addEventListener('click', onClick);
  return b;
}
const IN_PER_M = 39.3701, LB_PER_KG = 2.20462;
const len = (m) => `${(m * IN_PER_M).toFixed(m * IN_PER_M < 10 ? 2 : 1)} in (${Math.round(m * 1000)} mm)`;
const dims = (v) => [v.x, v.y, v.z].sort((a, b) => b - a); // largest first
const size3 = (v) => `${dims(v).map(x => (x * IN_PER_M).toFixed(1)).join(' × ')} in`;
const size3mm = (v) => `${dims(v).map(x => Math.round(x * 1000)).join(' × ')} mm`;
const clean = (n) => String(n || '').replace(/\s*<\d+>\s*$/, '').trim() || 'Unnamed';
// The 3D library tidies names (spaces become _, some symbols are dropped); Onshape's real name is kept in userData.
const nm = (o) => clean(o?.userData?.name || o?.name);
const massLb = (s) => { const m = String(s).match(/([\d.]+)\s*lb/); return m ? Number(m[1]) : null; };

let V = null; // everything belonging to the open explorer

// ---------- Open / close ----------

function close() {
  if (!V) return;
  cancelAnimationFrame(V.frame);
  V.observer?.disconnect();
  V.controls?.dispose();
  V.renderer?.dispose();
  V.overlay.remove();
  document.removeEventListener('keydown', onKey, true);
  V = null;
}

async function show(url, title) {
  close();
  const overlay = make('div', null, 'cadOverlay');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', `CAD Explorer: ${title || 'model'}`);
  const modal = make('div', null, 'cadModal explorer');

  // Header
  const head = make('div', null, 'cadHead');
  const titleBox = make('div', null, 'cadTitle');
  const name = make('strong', title || 'CAD model');
  const sub = make('span', '', 'hint small');
  titleBox.append(name, sub);
  const versionSel = document.createElement('select');
  versionSel.className = 'cadVersion';
  versionSel.hidden = true;
  versionSel.setAttribute('aria-label', 'Which version of the CAD to view');
  const pictureBtn = button('📷 Save picture', 'Save a picture of this view (P)', () => savePicture(), 'textBtn');
  pictureBtn.disabled = true;
  const keysBtn = button('⌨ Keys', 'Keyboard controls (K)', () => toggleKeys(), 'textBtn');
  const onshapeBtn = button('Open in Onshape', 'Open this model on the Onshape website', () => window.api.openExternal(url), 'textBtn');
  const x = button('✕', 'Close (Esc)', close, 'textBtn cadClose');
  head.append(titleBox, versionSel, pictureBtn, keysBtn, onshapeBtn, x);

  // Body: left panel, stage, right panel
  const body = make('div', null, 'cadBody');
  const left = make('aside', null, 'cadLeft');
  left.hidden = true;
  const stageWrap = make('div', null, 'cadStageWrap');
  const stage = make('div', null, 'cadStage');
  stageWrap.append(stage);
  const right = make('aside', null, 'cadSide');
  body.append(left, stageWrap, right);
  const status = make('p', 'Asking Onshape for a picture…', 'hint cadStatus');
  status.setAttribute('aria-live', 'polite');
  modal.append(head, body, status);
  overlay.append(modal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.body.append(overlay);
  document.addEventListener('keydown', onKey, true);

  V = { url, title, overlay, head, name, sub, versionSel, pictureBtn, left, stage, stageWrap, right, status, measures: [], hidden: new Set(), selected: null, tool: 'select' };
  const me = V;
  const alive = () => V === me;

  // Right panel skeleton: overview first (fills in as answers arrive).
  const overview = make('section', null, 'cadCard');
  overview.append(make('h4', 'Overview', 'cadH'));
  const sizeRow = fact('Overall size', 'Load 3D to measure', true);
  const weightRow = fact('Weight (from the CAD\'s materials)', 'Calculating… (about 30 s the first time)', true);
  weightRow.lastChild.classList.add('loading');
  overview.append(sizeRow, weightRow);
  const loadBox = make('section', null, 'cadCard loadBox');
  const selBox = make('section', null, 'cadCard');
  selBox.hidden = true;
  const measBox = make('section', null, 'cadCard');
  measBox.hidden = true;
  const docBox = make('section', null, 'cadCard');
  docBox.hidden = true;
  right.append(overview, loadBox, selBox, measBox, docBox);
  Object.assign(me, { overview, sizeRow, weightRow, loadBox, selBox, measBox, docBox });

  // Weight (Onshape mass properties)
  window.api.onshapeMass(url).then(r => {
    if (!alive()) return;
    me.mass = r;
    me.onMass?.(); // the 3D view adds the center-of-gravity marker if it's already loaded
    const v = weightRow.lastChild;
    v.classList.remove('loading');
    if (r.error === 'no-key') { weightRow.remove(); return; }
    if (r.error || !r.kg) { v.textContent = r.error || 'No materials set in this CAD, so no weight.'; return; }
    v.textContent = `${(r.kg * LB_PER_KG).toFixed(1)} lb (${r.kg.toFixed(1)} kg)`;
    v.className = 'cadValue';
    if (r.missing) weightRow.append(make('span', `${r.missing} parts have no material and count as zero, so the real weight is higher.`, 'hint small'));
  });

  // Document info: name, versions, drawings
  window.api.onshapeDoc(url).then(d => {
    if (!alive() || d.error) return;
    sub.textContent = `${d.name}${d.owner ? ` · by ${d.owner}` : ''} · viewing ${d.viewing}`;
    if (d.versions?.length) {
      versionSel.replaceChildren(make('option', 'Latest (main workspace)'));
      versionSel.options[0].value = '';
      for (const ver of [...d.versions].reverse()) {
        const o = make('option', `Version: ${ver.name} (${String(ver.date).slice(0, 10)})`);
        o.value = ver.id;
        versionSel.append(o);
      }
      const m = url.match(/\/v\/([0-9a-f]{24})/);
      versionSel.value = m ? m[1] : '';
      versionSel.hidden = false;
      versionSel.addEventListener('change', () => {
        // Same document and tab, different saved version. A new version needs its own 3D export.
        const base = url.match(/documents\/([0-9a-f]{24})\/[wvm]\/[0-9a-f]{24}(\/e\/[0-9a-f]{24})?/);
        if (!base) return;
        const next = versionSel.value
          ? `https://cad.onshape.com/documents/${base[1]}/v/${versionSel.value}${base[2] || ''}`
          : url.replace(/\/v\/[0-9a-f]{24}/, '/w/' + (url.match(/\/w\/([0-9a-f]{24})/)?.[1] || ''));
        show(versionSel.value ? next : (me.workspaceUrl || url), title);
      });
    }
    me.workspaceUrl = url.includes('/w/') ? url : me.workspaceUrl;
    if (d.drawings?.length) {
      docBox.hidden = false;
      docBox.replaceChildren(make('h4', 'Drawings', 'cadH'), make('p', 'Flat, dimensioned drawings made in Onshape. They open on the Onshape website.', 'hint small'));
      for (const dr of d.drawings) {
        const base = url.match(/documents\/([0-9a-f]{24})\/([wvm])\/([0-9a-f]{24})/);
        docBox.append(button(`📐 ${dr.name}`, `Open the drawing "${dr.name}" in Onshape`, () => window.api.openExternal(`https://cad.onshape.com/documents/${base[1]}/${base[2]}/${base[3]}/e/${dr.id}`), 'linkRow'));
      }
    }
  });

  // Picture first, then the 3D model on request
  const info = await window.api.onshapeInfo(url);
  if (!alive()) return;
  if (info.error === 'no-key') { close(); window.api.openExternal(url); return; }
  if (info.error) { status.textContent = `${info.error} You can still open it in Onshape.`; return; }
  const img = make('img', null, 'cadThumb');
  img.src = info.img;
  img.alt = `Picture of ${info.name}`;
  stage.append(img);
  name.textContent = title ? `${title} · ${info.name}` : info.name;
  me.elementName = info.name;

  const start = () => { loadBox.hidden = true; load3d(me); };
  if (info.has3d) start();
  else {
    loadBox.replaceChildren(
      make('h4', 'Explore it in 3D', 'cadH'),
      make('p', 'Spin it, take it apart, cut it in half, see every part and measure anything. Onshape needs 3–5 minutes to prepare a model the first time (about 40 MB); after that it opens in seconds.', 'hint'),
      button('Load 3D model', 'Download the 3D model from Onshape', start, 'primary'));
    status.textContent = 'This is Onshape\'s picture of the model. Click "Load 3D model" on the right to explore it.';
  }
}

function fact(label, value, big) {
  const row = make('div', null, 'cadFact');
  row.append(make('span', label, 'cadLabel'), make('span', value, big ? 'hint' : ''));
  return row;
}

// ---------- Loading the 3D model ----------

async function load3d(me) {
  const t0 = Date.now();
  const tick = setInterval(() => {
    const s = Math.round((Date.now() - t0) / 1000);
    me.status.textContent = `Onshape is preparing the 3D model… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. The first time takes 3–5 minutes; you can keep using the app and come back.`;
  }, 1000);
  const r = await window.api.onshapeModel(me.url);
  clearInterval(tick);
  if (V !== me) return;
  if (r.error) { me.status.textContent = r.error === 'no-key' ? 'No Onshape API key on this computer.' : r.error; return; }
  me.status.textContent = 'Building the 3D view…';
  await new Promise(res => setTimeout(res, 30)); // let the message paint before the heavy work
  new GLTFLoader().parse(r.gltf, '', (gltf) => { if (V === me) mount(me, gltf.scene); },
    (err) => { me.status.textContent = `Couldn't read the 3D model (${err.message || err}).`; });
  // The parts list loads alongside (it's quick).
  window.api.onshapeBom(me.url).then(b => { if (V === me) { me.bom = b; me.renderBom?.(); me.onBom?.(); } });
}

// ---------- The 3D scene and every tool ----------

const HELP = 'Drag to spin · right-drag to move · scroll to zoom · click a part to select it · press K for all keys';

function mount(me, scene3d) {
  const { stage, status } = me;
  const W = stage.clientWidth, H = stage.clientHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); // keeps the image for "Save picture"
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(W, H);
  renderer.localClippingEnabled = true; // for "Cut in half"
  stage.replaceChildren(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', '3D view of the model. Use the toolbar or keyboard to explore.');
  renderer.domElement.tabIndex = 0;
  const labels = make('div', null, 'cadLabels');
  stage.append(labels);

  const scene = new THREE.Scene();
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--stage').trim() || '#eef1f6';
  scene.background = new THREE.Color(bg);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2f3a, 2.4));

  // The model sits in a holder that stands it upright (Onshape's "up" is Z; the 3D view's is Y).
  const root = scene3d.children.length === 1 ? scene3d.children[0] : scene3d;
  const holder = new THREE.Group();
  holder.add(scene3d);
  scene.add(holder);
  let upright = true;
  holder.rotation.x = -Math.PI / 2;

  // Every mesh's original material, so display modes can always go back.
  const meshes = [];
  const original = new Map();
  scene3d.traverse(o => {
    if (!o.isMesh) return;
    meshes.push(o);
    if (o.material.metalness > 0.4) { o.material.metalness = 0.3; o.material.roughness = 0.55; } // metal looks black without reflections
    original.set(o, o.material);
  });

  // "Parts": the first named node above each mesh (Onshape names every part).
  const partOf = (obj) => { let o = obj; while (o.parent && o !== root && !o.name) o = o.parent; return o; };
  const parts = [...new Set(meshes.map(partOf))];
  const subassemblies = root.children.filter(c => c.name);
  const meshesUnder = (node) => { const out = []; node.traverse(o => { if (o.isMesh) out.push(o); }); return out; };
  const subOf = (node) => { let o = node; while (o.parent && o.parent !== root) o = o.parent; return o.parent === root ? o : null; };

  // Center the model on the origin.
  let modelBox = new THREE.Box3(), modelSize = new THREE.Vector3(), modelCenter = new THREE.Vector3();
  function recenter() {
    holder.position.set(0, 0, 0);
    holder.updateMatrixWorld(true);
    modelBox.setFromObject(holder);
    modelBox.getCenter(modelCenter);
    holder.position.sub(modelCenter);
    holder.updateMatrixWorld(true);
    modelBox.setFromObject(holder);
    modelBox.getSize(modelSize);
    modelBox.getCenter(modelCenter);
  }
  recenter();
  const dim = Math.max(modelSize.x, modelSize.y, modelSize.z) || 1;

  const camera = new THREE.PerspectiveCamera(40, W / H, dim / 1000, dim * 60);
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(1, 1.5, 1);
  camera.add(sun); // light follows the camera
  scene.add(camera);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  // ----- Camera: standard views and fitting -----
  let flight = null;
  function flyTo(pos, target, ms = 380) {
    flight = { from: camera.position.clone(), to: pos, tFrom: controls.target.clone(), tTo: target, t0: performance.now(), ms };
  }
  function fit(box, dir) {
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const r = sphere.radius || dim / 2;
    const dist = (r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.08;
    const d = (dir || camera.position.clone().sub(controls.target)).clone().normalize();
    flyTo(sphere.center.clone().add(d.multiplyScalar(dist)), sphere.center.clone());
  }
  const VIEWS = {
    iso: ['Iso', new THREE.Vector3(1, 0.75, 1)], front: ['Front', new THREE.Vector3(0, 0, 1)], back: ['Back', new THREE.Vector3(0, 0, -1)],
    left: ['Left', new THREE.Vector3(-1, 0, 0)], right: ['Right', new THREE.Vector3(1, 0, 0)],
    top: ['Top', new THREE.Vector3(0, 1, 0.0001)], bottom: ['Bottom', new THREE.Vector3(0, -1, 0.0001)],
  };
  const view = (k) => { fit(visibleBox(), VIEWS[k][1]); say(`${VIEWS[k][0]} view.`); };
  function visibleBox() {
    const b = new THREE.Box3();
    for (const p of parts) if (isShown(p)) b.expandByObject(p);
    return b.isEmpty() ? modelBox.clone() : b;
  }
  camera.position.copy(VIEWS.iso[1].clone().normalize().multiplyScalar(dim * 1.9));
  controls.target.set(0, 0, 0);

  // ----- Materials: display modes, selection glow, section cut -----
  const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  let mode = 'shaded'; // shaded | xray | wire
  let sectionOn = false;
  const derived = new Map(); // original material → { xray, wire }
  // Selected parts turn dark blue (Jack's pick), with a slight glow so they still stand out from blue robot parts.
  const glow = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, emissive: 0x1d4ed8, emissiveIntensity: 0.55, roughness: 0.4 });
  function variant(mat) {
    if (!derived.has(mat)) {
      const wire = mat.clone(); wire.wireframe = true;
      derived.set(mat, { wire });
    }
    return derived.get(mat);
  }
  // X-ray: every non-selected part becomes the same soft "ghost" (one calm color instead of a blur of
  // faded colors), with thin outlines so shapes stay readable. Selected parts stay solid.
  const ghost = new THREE.MeshStandardMaterial({ color: 0x8a97ad, transparent: true, opacity: 0.1, depthWrite: false, roughness: 1, metalness: 0 });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x33415c, transparent: true, opacity: 0.35, depthWrite: false });
  // Wireframe: only each part's real edges, crisp and dark, like a technical drawing. Surfaces are
  // filled with the background color so edges behind them are hidden ("hidden edges removed");
  // "Show hidden edges" makes the fill invisible so every edge shows.
  const ink = getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#1b2230';
  const wireEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(ink) });
  const wireFill = new THREE.MeshBasicMaterial({ color: new THREE.Color(bg), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  let showHiddenEdges = false;
  function setHiddenEdges(on) {
    showHiddenEdges = on;
    wireFill.transparent = on; wireFill.opacity = on ? 0 : 1; wireFill.depthWrite = !on;
    wireFill.needsUpdate = true;
  }
  let edgesReady = null; // a promise while the outlines are being made
  const edgeLines = [];
  function ensureEdges() {
    if (!edgesReady) {
      edgesReady = (async () => {
        for (let i = 0; i < meshes.length; i++) {
          const m = meshes[i];
          const line = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 35), mode === 'wire' ? wireEdge : edgeMat); // only sharp edges
          line.visible = (mode === 'xray' || mode === 'wire') && !selectedMeshes.has(m);
          m.add(line); // child of the part: follows hide/show and "pull apart"
          edgeLines.push(line);
          if (i % 40 === 39) {
            if (mode !== 'shaded') say(`Adding outlines… ${Math.round(((i + 1) / meshes.length) * 100)}% (they fill in as they're ready)`);
            await new Promise(r => setTimeout(r, 0)); // let the app stay responsive between batches
          }
        }
        if (mode !== 'shaded') { applyLook(); say('Outlines ready.'); }
      })();
    }
    return edgesReady;
  }
  function setXrayStrength(seeThrough) { // 0 = barely see-through, 1 = almost invisible
    ghost.opacity = 0.3 - 0.27 * seeThrough;
    edgeMat.opacity = 0.55 - 0.35 * seeThrough;
  }
  const selectedMeshes = new Set();
  const origSide = new Map(); // each material's own side setting, restored when the cut is removed
  function applyLook() {
    const used = new Set([glow, ghost, edgeMat, wireEdge, wireFill]);
    for (const m of meshes) {
      const base = original.get(m);
      let mat = selectedMeshes.has(m) ? glow : mode === 'shaded' ? base : mode === 'xray' ? ghost : mode === 'material' ? classMat(materialClass(partOf(m))) : wireFill;
      m.material = mat;
      m.renderOrder = selectedMeshes.has(m) ? 2 : 0; // selected parts draw after the others, so they stay crisp
      used.add(mat);
    }
    for (const l of edgeLines) {
      l.material = mode === 'wire' ? wireEdge : edgeMat;
      l.visible = (mode === 'xray' || mode === 'wire') && !selectedMeshes.has(l.parent);
    }
    for (const mat of used) {
      if (!origSide.has(mat)) origSide.set(mat, mat.side);
      mat.clippingPlanes = sectionOn ? [clip] : null;
      mat.side = sectionOn ? THREE.DoubleSide : origSide.get(mat); // see inside the cut parts
      mat.needsUpdate = true;
    }
  }

  // ----- Hide / show / isolate -----
  const isShown = (node) => { for (let o = node; o && o !== holder; o = o.parent) if (!o.visible) return false; return true; };
  function setVisible(node, v) { node.visible = v; refreshTree(); }
  function showAll() { scene3d.traverse(o => { o.visible = true; }); refreshTree(); say('Everything is showing again.'); }
  function isolate(node) {
    if (!node) return say('Select a part or group first, then Isolate shows only that.');
    for (const p of parts) p.visible = false;
    for (const s of root.children) s.visible = true;
    let found = false;
    node.traverse(o => { o.visible = true; if (o.isMesh) found = true; });
    for (let o = node.parent; o && o !== holder; o = o.parent) o.visible = true;
    // Keep part-level visibility: parts not under the node stay hidden.
    for (const p of parts) { let under = false; for (let o = p; o; o = o.parent) if (o === node) under = true; p.visible = under; }
    refreshTree();
    if (found) fit(new THREE.Box3().setFromObject(node));
    say(`Showing only ${nm(node)}. Press Shift+H (or "Show all") to bring everything back.`);
  }

  // ----- Selection -----
  const bomRow = (name) => (me.bom?.rows || []).find(r => r.name === clean(name));
  function select(node, nodesGroup) {
    selectedMeshes.clear();
    me.selected = node;
    me.selectedGroup = nodesGroup || null;
    const targets = nodesGroup || (node ? [node] : []);
    for (const t of targets) meshesUnder(t).forEach(m => selectedMeshes.add(m));
    applyLook();
    renderSelected();
    refreshTree();
  }
  function renderSelected() {
    const box = me.selBox;
    const node = me.selected;
    if (!node) { box.hidden = true; return; }
    box.hidden = false;
    const group = me.selectedGroup;
    const isPart = parts.includes(node);
    const b = new THREE.Box3();
    (group || [node]).forEach(n => b.expandByObject(n));
    const s = b.getSize(new THREE.Vector3());
    const row = isPart ? bomRow(nm(node)) : null;
    const path = [];
    for (let o = node.parent; o && o !== root && o !== holder; o = o.parent) if (o.name) path.unshift(nm(o));
    const count = new Set([...(group || [node])].flatMap(n => meshesUnder(n).map(partOf))).size;
    box.replaceChildren(make('h4', isPart ? 'Selected part (dark blue)' : 'Selected group (dark blue)', 'cadH'), make('div', nm(node), 'cadValue small'));
    if (path.length) box.append(make('div', `in ${path.join(' › ')}`, 'hint small'));
    const facts = make('div', null, 'factGrid');
    const add = (k, v) => { if (v) facts.append(make('span', k, 'hint'), make('span', v)); };
    add('Size', size3(s));
    add('', size3mm(s));
    if (!isPart) add('Parts inside', String(count));
    if (!isPart && me.bom?.rows?.length) {
      const w = (group || [node]).reduce((acc, n) => { const g = groupWeight(n); return { lb: acc.lb + g.lb, missing: acc.missing + g.missing }; }, { lb: 0, missing: 0 });
      add('Weight', `${w.lb.toFixed(1)} lb${w.missing ? ` (+${w.missing} parts with no weight set)` : ''}`);
    }
    if (isPart && mode === 'material') add('Made of', materialClass(node));
    if (group) add('Copies', String(group.length));
    if (row) {
      add('On the robot', `${row.qty} ${row.qty === 1 ? 'copy' : 'copies'}`);
      add('Material', row.material || 'not set in the CAD');
      add('Weight each', row.mass || 'not set (no material)');
      add('Part number', row.partNumber);
      add('Vendor', row.vendor);
      add('Description', row.description);
    }
    box.append(facts);
    const acts = make('div', null, 'chips');
    acts.append(
      button('🎯 Zoom to it', 'Zoom the camera to the selection (Z)', () => fit(b), 'chip'),
      button('◐ Isolate', 'Show only this (Q)', () => isolate(group ? group[0] : node), 'chip'),
      button(isShown(node) ? '🙈 Hide' : '👁 Show', 'Hide or show it (H)', () => { (group || [node]).forEach(n => setVisible(n, !isShown(n))); renderSelected(); }, 'chip'),
      button('✕ Deselect', 'Clear the selection', () => select(null), 'chip'));
    box.append(acts);
  }

  // ----- Section ("Cut in half") -----
  const section = { axis: 'front', amount: 0.5, flip: false };
  const AXES = { front: ['Front to back', new THREE.Vector3(0, 0, 1)], side: ['Side to side', new THREE.Vector3(1, 0, 0)], top: ['Top to bottom', new THREE.Vector3(0, 1, 0)] };
  function updateClip() {
    const n = AXES[section.axis][1].clone().multiplyScalar(section.flip ? 1 : -1);
    const lo = modelBox.min.dot(AXES[section.axis][1]), hi = modelBox.max.dot(AXES[section.axis][1]);
    const at = lo + (hi - lo) * section.amount;
    clip.normal.copy(n);
    clip.constant = -n.dot(AXES[section.axis][1].clone().multiplyScalar(at));
  }

  // ----- Explode ("Pull apart") -----
  let explodeAmount = 0;
  let explodeData = null;
  function prepareExplode() {
    holder.updateMatrixWorld(true);
    explodeData = parts.map(p => {
      const parent = p.parent;
      const worldOrigin = p.getWorldPosition(new THREE.Vector3());
      const partCenter = new THREE.Box3().setFromObject(p).getCenter(new THREE.Vector3());
      const sub = subOf(p);
      const subCenter = sub ? new THREE.Box3().setFromObject(sub).getCenter(new THREE.Vector3()) : modelCenter.clone();
      // Subassemblies move away from the robot's center; parts move away from their subassembly's center.
      const t = subCenter.clone().sub(modelCenter).add(partCenter.clone().sub(subCenter).multiplyScalar(0.6));
      const a = parent.worldToLocal(worldOrigin.clone());
      const b = parent.worldToLocal(worldOrigin.clone().add(t));
      return { p, orig: p.position.clone(), unit: b.sub(a) };
    });
  }
  function setExplode(f) {
    if (!explodeData) prepareExplode();
    explodeAmount = f;
    for (const d of explodeData) d.p.position.copy(d.orig).addScaledVector(d.unit, f);
  }
  function resetExplode() { if (explodeData) setExplode(0); explodeData = null; explodeAmount = 0; }

  // ----- Upright toggle -----
  function setUpright(v) {
    resetExplode();
    upright = v;
    holder.rotation.x = v ? -Math.PI / 2 : 0;
    recenter();
    updateClip();
    placeCG();
    fit(modelBox, VIEWS.iso[1]);
    say(v ? 'Standing upright (Onshape\'s up direction).' : 'Showing as exported (if the model looked tipped over, this may fix it).');
  }

  // ----- Picking (click a part / measure) -----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitAt(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    for (const h of raycaster.intersectObject(holder, true)) {
      if (!h.object.isMesh || !isShown(h.object)) continue;
      if (sectionOn && clip.distanceToPoint(h.point) < 0) continue; // cut away
      return h;
    }
    return null;
  }

  // ----- Measure -----
  const markerGeo = new THREE.SphereGeometry(dim * 0.005, 16, 12);
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xf27a1a, depthTest: false });
  const lineMat = new THREE.LineBasicMaterial({ color: 0xf27a1a, depthTest: false });
  let pending = null;
  function marker(p) { const s = new THREE.Mesh(markerGeo, markerMat); s.position.copy(p); s.renderOrder = 10; scene.add(s); return s; }
  function measurePoint(p) {
    if (!pending) { pending = { p, m: marker(p) }; say('Now click the second point.'); return; }
    const b = marker(p);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([pending.p, p]), lineMat);
    line.renderOrder = 10;
    scene.add(line);
    const meters = pending.p.distanceTo(p);
    const label = make('div', len(meters).split(' (')[0], 'measureLabel');
    labels.append(label);
    me.measures.push({ a: pending.m, b, line, label, meters, mid: pending.p.clone().add(p).multiplyScalar(0.5) });
    pending = null;
    renderMeasures();
    say(`Measured ${len(meters)}. Click two more points for another, or Esc to stop measuring.`);
  }
  function clearMeasures() {
    for (const m of me.measures) { scene.remove(m.a, m.b, m.line); m.label.remove(); }
    me.measures = [];
    if (pending) { scene.remove(pending.m); pending = null; }
    renderMeasures();
  }
  function renderMeasures() {
    const box = me.measBox;
    box.hidden = !me.measures.length;
    box.replaceChildren(make('h4', 'Measurements', 'cadH'));
    me.measures.forEach((m, i) => {
      const row = make('div', null, 'measureRow');
      row.append(make('span', `${i + 1}.`, 'hint'), make('span', len(m.meters)),
        button('✕', `Remove measurement ${i + 1}`, () => { scene.remove(m.a, m.b, m.line); m.label.remove(); me.measures.splice(me.measures.indexOf(m), 1); renderMeasures(); }, 'textBtn'));
      box.append(row);
    });
    if (me.measures.length) box.append(button('Clear all', 'Remove every measurement', clearMeasures, 'textBtn'));
  }

  // ----- Tools: select (default) or measure -----
  function setTool(t) {
    me.tool = t;
    toolbarState();
    renderer.domElement.style.cursor = t === 'measure' ? 'crosshair' : '';
    if (pending) { scene.remove(pending.m); pending = null; }
    say(t === 'measure' ? 'Measure: click a point on the model, then a second point.' : HELP);
  }

  // Clicks (not drags) on the model select a part, or place measuring points.
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 4) return;
    const hit = hitAt(e);
    if (me.tool === 'measure') { if (hit) measurePoint(hit.point.clone()); return; }
    if (!hit) { select(null); return; }
    // Click once: the part. Click the same part again: its whole subassembly.
    const part = partOf(hit.object);
    if (me.selected === part) { const s = subOf(part); select(s || part); say(`Selected the whole ${nm(s || part)}.`); }
    else { select(part); say(`Selected ${nm(part)}. Click it again to select its whole group.`); }
  });
  renderer.domElement.addEventListener('dblclick', () => { if (me.selected) fit(new THREE.Box3().setFromObject(me.selected)); });

  // ---------- Weight by group (from the parts list's "weight each") ----------
  const partLb = (p) => massLb(bomRow(nm(p))?.mass || '');
  function groupWeight(node) {
    let lb = 0, missing = 0;
    for (const p of new Set(meshesUnder(node).map(partOf))) {
      const w = partLb(p);
      if (w == null) missing++; else lb += w;
    }
    return { lb, missing };
  }
  const weightsCard = make('section', null, 'cadCard');
  weightsCard.hidden = true;
  function renderGroupWeights() {
    if (!me.bom?.rows?.length || !subassemblies.length) return;
    const rows = subassemblies.map(s => ({ s, ...groupWeight(s) })).sort((a, b) => b.lb - a.lb);
    const max = Math.max(...rows.map(r => r.lb)) || 1;
    weightsCard.hidden = false;
    weightsCard.replaceChildren(make('h4', 'Weight by group', 'cadH'));
    for (const r of rows) {
      const row = button('', `Select ${nm(r.s)} (${r.lb.toFixed(1)} lb)`, () => { select(r.s); fit(new THREE.Box3().setFromObject(r.s)); }, 'weightRow');
      const barEl = make('span', null, 'wBar');
      const fill = make('span', null, 'wFill');
      fill.style.width = `${(r.lb / max) * 100}%`;
      barEl.append(fill);
      row.append(make('span', nm(r.s), 'wName'), barEl, make('span', `${r.lb.toFixed(1)} lb`, 'wNum'));
      weightsCard.append(row);
    }
    const missing = rows.reduce((a, r) => a + r.missing, 0);
    weightsCard.append(make('span', `From the parts list's weights.${missing ? ` ${missing} parts have no weight set, so groups are really a bit heavier.` : ''}`, 'hint small'));
  }

  // ---------- Center of gravity (from Onshape's mass properties) ----------
  const cgMat = new THREE.MeshBasicMaterial({ color: 0xf27a1a, depthTest: false, transparent: true });
  const cgLineMat = new THREE.LineDashedMaterial({ color: 0xf27a1a, dashSize: dim * 0.015, gapSize: dim * 0.01, depthTest: false });
  const cg = new THREE.Group();
  cg.renderOrder = 20;
  scene.add(cg);
  let cgOn = true;
  const cgRow = make('div', null, 'cadFact');
  cgRow.hidden = true;
  function placeCG() {
    cg.clear();
    const c = me.mass?.centroid;
    if (!c) { cgBtn.disabled = true; cgRow.hidden = true; return; }
    cgBtn.disabled = false;
    holder.updateMatrixWorld(true);
    const p = scene3d.localToWorld(new THREE.Vector3(c[0], c[1], c[2]));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(dim * 0.018, 24, 16), cgMat);
    ball.position.copy(p);
    ball.renderOrder = 20;
    const floor = new THREE.Vector3(p.x, modelBox.min.y, p.z);
    const drop = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, floor]), cgLineMat);
    drop.computeLineDistances();
    drop.renderOrder = 20;
    cg.add(ball, drop);
    cg.visible = cgOn;
    const height = p.y - modelBox.min.y;
    cgRow.hidden = false;
    cgRow.replaceChildren(make('span', 'Center of gravity', 'cadLabel'),
      make('span', `${(height * IN_PER_M).toFixed(1)} in up`, 'cadValue'),
      make('span', `Above the lowest point of the model${upright ? '' : ' (if the model isn\'t upright, this isn\'t its height)'}. Lower is harder to tip over. The orange ball shows where it is.`, 'hint small'));
  }
  const cgBtn = button('⊕ Center of gravity', 'Show or hide the center of gravity (G)', () => {
    cgOn = !cgOn; cg.visible = cgOn; toolbarState();
    say(cgOn ? 'Center of gravity shown: the orange ball, with a dashed line to the floor.' : 'Center of gravity hidden.');
  });
  cgBtn.disabled = true;

  // ---------- Color by material (from the parts list) ----------
  const MATERIALS = [
    ['Aluminum', /alum|6061|7075|5052|6063|\bal\b/i, 0xa9bccf],
    ['Steel', /steel|4140|1018|1045|stainless|\bss\b/i, 0x4b5563],
    ['Polycarbonate', /polycarb|lexan|makrolon|\bpc\b/i, 0x7dd3fc],
    ['Plastic (nylon, Delrin, 3D print…)', /nylon|delrin|acetal|pom|pla\b|abs\b|petg|uhmw|hdpe|plastic|onyx|resin|polyprop|asa\b/i, 0xfbbf24],
    ['Rubber / urethane', /rubber|urethane|neoprene|silicone|tpu|elastomer/i, 0x374151],
    ['Carbon fiber', /carbon/i, 0x111827],
    ['Wood', /wood|ply|birch|mdf/i, 0xc08552],
    ['Brass / copper / bronze', /brass|copper|bronze/i, 0xd4a017],
  ];
  const classCache = new Map();
  function materialClass(p) {
    if (!classCache.has(p)) {
      const m = bomRow(nm(p))?.material || '';
      classCache.set(p, !m ? 'No material set' : (MATERIALS.find(([, re]) => re.test(m))?.[0] || 'Other'));
    }
    return classCache.get(p);
  }
  const classColor = (c) => MATERIALS.find(([n]) => n === c)?.[2] ?? (c === 'Other' ? 0xa78bfa : 0xf3f4f6);
  const classMats = new Map();
  const classMat = (c) => {
    if (!classMats.has(c)) classMats.set(c, new THREE.MeshStandardMaterial({ color: classColor(c), roughness: 0.6, metalness: 0.1 }));
    return classMats.get(c);
  };
  const legendCard = make('section', null, 'cadCard');
  legendCard.hidden = true;
  function renderLegend() {
    legendCard.hidden = mode !== 'material';
    if (legendCard.hidden) return;
    legendCard.replaceChildren(make('h4', 'Materials', 'cadH'));
    if (!me.bom?.rows?.length) { legendCard.append(make('p', 'Loading the parts list, which says what each part is made of…', 'hint loading')); return; }
    const groups = new Map();
    for (const p of parts) { const c = materialClass(p); (groups.get(c) || groups.set(c, []).get(c)).push(p); }
    for (const [c, ps] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
      const row = button('', `Select every ${c} part (${ps.length})`, () => {
        select(ps[0], ps);
        const b = new THREE.Box3(); ps.forEach(p => b.expandByObject(p)); fit(b);
        say(`Selected all ${ps.length} ${c} parts.`);
      }, 'legendRow');
      const sw = make('span', null, 'swatch');
      sw.style.background = `#${new THREE.Color(classColor(c)).getHexString()}`;
      row.append(sw, make('span', c, 'wName'), make('span', String(ps.length), 'wNum'));
      legendCard.append(row);
    }
    legendCard.append(make('span', 'Click a material to select every part made of it.', 'hint small'));
  }

  me.onBom = () => { classCache.clear(); renderGroupWeights(); renderLegend(); if (mode === 'material') applyLook(); renderSelected(); };
  me.onMass = () => placeCG();

  // ---------- Toolbar ----------
  const bar = make('div', null, 'cadToolbar');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', '3D tools');
  const group = (label, ...kids) => { const g = make('div', null, 'tbGroup'); g.append(make('span', label, 'tbLabel'), ...kids); return g; };

  const viewSel = document.createElement('select');
  viewSel.setAttribute('aria-label', 'Camera view');
  viewSel.title = 'Camera view (0–6)';
  [['', 'Choose a view…'], ['iso', '0 · Iso (3D)'], ['front', '1 · Front'], ['back', '2 · Back'], ['left', '3 · Left'], ['right', '4 · Right'], ['top', '5 · Top'], ['bottom', '6 · Bottom']]
    .forEach(([v, t]) => { const o = make('option', t); o.value = v; viewSel.append(o); });
  viewSel.addEventListener('change', () => { if (viewSel.value) view(viewSel.value); viewSel.value = ''; });
  const fitBtn = button('⤢ Fit', 'Fit everything on screen (F)', () => { fit(visibleBox()); say('Fit to screen.'); });

  const modeBtns = {
    shaded: button('◼ Solid', 'Solid view (S)', () => setMode('shaded')),
    xray: button('◻ X-ray', 'See-through view: shows hidden parts inside (X)', () => setMode('xray')),
    wire: button('▦ Wireframe', 'Wireframe view: just the edges of each shape (W)', () => setMode('wire')),
    material: button('🎨 By material', 'Color every part by what it\'s made of (B)', () => setMode('material')),
  };
  const xraySlider = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 100, value: 60 });
  xraySlider.setAttribute('aria-label', 'How see-through X-ray is');
  xraySlider.title = 'How see-through (X-ray)';
  xraySlider.addEventListener('input', () => setXrayStrength(xraySlider.value / 100));
  const xrayExtras = make('span', null, 'tbExtras');
  xrayExtras.append(make('span', 'see-through', 'hint small'), xraySlider);
  xrayExtras.hidden = true;
  setXrayStrength(0.6);
  const hiddenBtn = button('Show hidden edges', 'Also show edges on the far side of parts (wireframe)', () => {
    setHiddenEdges(!showHiddenEdges);
    hiddenBtn.classList.toggle('on', showHiddenEdges);
    hiddenBtn.setAttribute('aria-pressed', String(showHiddenEdges));
    say(showHiddenEdges ? 'Showing every edge, including ones behind other parts.' : 'Hiding edges that are behind other parts.');
  }, 'toolBtn small');
  const wireExtras = make('span', null, 'tbExtras');
  wireExtras.append(hiddenBtn);
  wireExtras.hidden = true;
  async function setMode(m) {
    mode = m;
    xrayExtras.hidden = m !== 'xray';
    wireExtras.hidden = m !== 'wire';
    applyLook();
    toolbarState();
    renderLegend();
    if (m === 'xray' || m === 'wire') ensureEdges(); // usually already made in the background
    if (m === 'material') say('Colored by material. The key on the right shows what each color means; click one to select those parts.');
    else if (m === 'xray') say(me.selected ? 'X-ray view: the selected part stays solid so you can find it inside. Drag "see-through" to adjust.' : 'X-ray view: click any part to make it stand out solid. Drag "see-through" to adjust.');
    else if (m === 'wire') say('Wireframe view: just the edges of each part, like a technical drawing. "Show hidden edges" shows the ones behind too.');
    else say('Solid view.');
  }

  const cutBtn = button('✂ Cut in half', 'Cut the model open to see inside (C)', () => setSection(!sectionOn));
  const cutAxis = document.createElement('select');
  cutAxis.setAttribute('aria-label', 'Cut direction');
  Object.entries(AXES).forEach(([k, [t]]) => { const o = make('option', t); o.value = k; cutAxis.append(o); });
  cutAxis.addEventListener('change', () => { section.axis = cutAxis.value; updateClip(); });
  const cutSlider = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 100, value: 50 });
  cutSlider.setAttribute('aria-label', 'Where to cut');
  cutSlider.addEventListener('input', () => { section.amount = cutSlider.value / 100; updateClip(); });
  const cutFlip = button('⇄', 'Keep the other half', () => { section.flip = !section.flip; updateClip(); }, 'toolBtn small');
  const cutExtras = make('span', null, 'tbExtras');
  cutExtras.append(cutAxis, cutSlider, cutFlip);
  function setSection(on) { sectionOn = on; cutExtras.hidden = !on; updateClip(); applyLook(); toolbarState(); say(on ? 'Cut in half. Drag the slider to move the cut, or change its direction.' : 'Cut removed.'); }

  const explodeSlider = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 100, value: 0 });
  explodeSlider.setAttribute('aria-label', 'Pull the parts apart');
  explodeSlider.title = 'Pull apart (E toggles)';
  explodeSlider.addEventListener('input', () => setExplode(explodeSlider.value / 100));

  const selectBtn = button('👆 Select', 'Click parts to select them', () => setTool('select'));
  const measureBtn = button('📏 Measure', 'Click two points to measure the distance (M)', () => setTool(me.tool === 'measure' ? 'select' : 'measure'));
  const uprightBtn = button('↻ Upright', 'Turn the model upright, or back (U)', () => setUpright(!upright));
  const showAllBtn = button('👁 Show all', 'Show every hidden part (Shift+H)', showAll);

  bar.append(
    group('View', viewSel, fitBtn, uprightBtn),
    group('Look', modeBtns.shaded, modeBtns.xray, modeBtns.wire, modeBtns.material, xrayExtras, wireExtras),
    group('Inside', cutBtn, cutExtras),
    group('Pull apart', explodeSlider),
    group('Tools', selectBtn, measureBtn, cgBtn, showAllBtn));
  me.stageWrap.append(bar);
  cutExtras.hidden = true;
  function toolbarState() {
    for (const [k, b] of Object.entries(modeBtns)) { b.classList.toggle('on', mode === k); b.setAttribute('aria-pressed', String(mode === k)); }
    cutBtn.classList.toggle('on', sectionOn); cutBtn.setAttribute('aria-pressed', String(sectionOn));
    selectBtn.classList.toggle('on', me.tool === 'select');
    measureBtn.classList.toggle('on', me.tool === 'measure'); measureBtn.setAttribute('aria-pressed', String(me.tool === 'measure'));
    uprightBtn.classList.toggle('on', upright);
    cgBtn.classList.toggle('on', cgOn && !cgBtn.disabled); cgBtn.setAttribute('aria-pressed', String(cgOn));
  }

  // ---------- Left panel: parts tree and parts list ----------
  const left = me.left;
  left.hidden = false;
  const tabs = make('div', null, 'cadTabs');
  tabs.setAttribute('role', 'tablist');
  const treeTab = button('Parts tree', 'Browse the model\'s parts and groups', () => showLeft('tree'), 'cadTab');
  const bomTab = button('Parts list', 'Every unique part: how many, material, and weight', () => showLeft('bom'), 'cadTab');
  tabs.append(treeTab, bomTab);
  const search = Object.assign(document.createElement('input'), { type: 'search', placeholder: 'Search parts…' });
  search.setAttribute('aria-label', 'Search parts by name');
  const listBox = make('div', null, 'cadList');
  listBox.setAttribute('role', 'tree');
  left.append(tabs, search, listBox);
  let leftMode = 'tree';
  function showLeft(m) {
    leftMode = m;
    treeTab.classList.toggle('on', m === 'tree'); treeTab.setAttribute('aria-selected', String(m === 'tree'));
    bomTab.classList.toggle('on', m === 'bom'); bomTab.setAttribute('aria-selected', String(m === 'bom'));
    search.placeholder = m === 'tree' ? 'Search parts…' : 'Search the parts list…';
    m === 'tree' ? renderTree() : renderBom();
  }
  search.addEventListener('input', () => (leftMode === 'tree' ? renderTree() : renderBom()));

  const expanded = new Set([root]);
  const namedKids = (node) => node.children.filter(c => c.name);
  const partCount = new Map();
  const countParts = (node) => { if (!partCount.has(node)) partCount.set(node, new Set(meshesUnder(node).map(partOf)).size); return partCount.get(node); };

  function treeRow(node, depth) {
    const row = make('div', null, 'treeRow' + (me.selected === node ? ' sel' : '') + (isShown(node) ? '' : ' off'));
    row.setAttribute('role', 'treeitem');
    row.style.paddingLeft = `${6 + depth * 14}px`;
    const kids = namedKids(node);
    const caret = button(kids.length ? (expanded.has(node) ? '▾' : '▸') : '·', kids.length ? (expanded.has(node) ? 'Collapse' : 'Expand') : 'Part', () => {
      if (!kids.length) return;
      expanded.has(node) ? expanded.delete(node) : expanded.add(node);
      renderTree();
    }, 'treeCaret');
    if (kids.length) row.setAttribute('aria-expanded', String(expanded.has(node)));
    const eye = button(node.visible ? '👁' : '🙈', node.visible ? `Hide ${nm(node)}` : `Show ${nm(node)}`, () => setVisible(node, !node.visible), 'treeEye');
    const label = button(nm(node), `Select ${nm(node)}`, () => { select(node); }, 'treeName');
    label.addEventListener('dblclick', () => fit(new THREE.Box3().setFromObject(node)));
    row.append(caret, eye, label);
    if (kids.length) row.append(make('span', String(countParts(node)), 'treeCount'));
    return row;
  }
  function renderTree() {
    if (leftMode !== 'tree') return;
    const scroll = listBox.scrollTop;
    listBox.replaceChildren();
    const q = search.value.trim().toLowerCase();
    if (q) {
      // Search: a flat list of matching parts and groups, with where they live.
      const hits = [];
      root.traverse(o => { if (o.name && o !== root && nm(o).toLowerCase().includes(q)) hits.push(o); });
      listBox.append(make('div', `${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length > 200 ? ' (showing 200)' : ''}`, 'hint small'));
      hits.slice(0, 200).forEach(o => listBox.append(treeRow(o, 0)));
      return;
    }
    const walk = (node, depth) => {
      for (const c of namedKids(node)) {
        listBox.append(treeRow(c, depth));
        if (expanded.has(c)) walk(c, depth + 1);
      }
    };
    walk(root, 0);
    listBox.scrollTop = scroll;
  }
  function refreshTree() { if (leftMode === 'tree') renderTree(); }

  // Parts list (bill of materials) from Onshape
  let bomSort = 'item';
  function renderBom() {
    if (leftMode !== 'bom') return;
    listBox.replaceChildren();
    const b = me.bom;
    if (!b) { listBox.append(make('p', 'Loading the parts list…', 'hint loading')); return; }
    if (b.error) { listBox.append(make('p', b.error === 'no-key' ? 'Needs an Onshape key.' : b.error, 'hint')); return; }
    if (!b.rows.length) { listBox.append(make('p', b.note || 'No parts list for this model.', 'hint')); return; }
    const q = search.value.trim().toLowerCase();
    let rows = b.rows.filter(r => !q || `${r.name} ${r.description} ${r.material} ${r.partNumber} ${r.vendor}`.toLowerCase().includes(q));
    const sorts = { item: (a, c) => Number(a.item) - Number(c.item), qty: (a, c) => c.qty - a.qty, mass: (a, c) => (massLb(c.mass) ?? -1) * c.qty - (massLb(a.mass) ?? -1) * a.qty, name: (a, c) => a.name.localeCompare(c.name) };
    rows = [...rows].sort(sorts[bomSort]);
    const pieces = b.rows.reduce((s, r) => s + r.qty, 0);
    const listed = b.rows.reduce((s, r) => s + (massLb(r.mass) ?? 0) * r.qty, 0);
    const missing = b.rows.filter(r => massLb(r.mass) == null).length;
    listBox.append(make('div', `${b.rows.length} unique parts · ${pieces} pieces in total · ${listed.toFixed(1)} lb listed${missing ? ` (${missing} parts have no weight)` : ''}`, 'hint small bomTotals'));
    const sortSel = document.createElement('select');
    sortSel.setAttribute('aria-label', 'Sort the parts list');
    [['item', 'Sort: Onshape order'], ['qty', 'Sort: most copies'], ['mass', 'Sort: heaviest total'], ['name', 'Sort: name A–Z']].forEach(([v, t]) => { const o = make('option', t); o.value = v; sortSel.append(o); });
    sortSel.value = bomSort;
    sortSel.addEventListener('change', () => { bomSort = sortSel.value; renderBom(); });
    listBox.append(sortSel);
    for (const r of rows.slice(0, 400)) {
      const row = button('', `Find ${r.name} in the model`, () => findPart(r.name), 'bomRow');
      row.append(make('span', `${r.qty}×`, 'bomQty'));
      const txt = make('span', null, 'bomText');
      txt.append(make('span', r.name, 'bomName'), make('span', [r.material || 'no material', r.mass || null, r.description || null].filter(Boolean).join(' · '), 'hint small'));
      row.append(txt);
      listBox.append(row);
    }
  }
  me.renderBom = renderBom;
  // Select every copy of a part by its name and zoom to them.
  function findPart(name) {
    const copies = parts.filter(p => nm(p) === name);
    if (!copies.length) return say(`"${name}" is in the parts list but not drawn in the 3D model (it may be hidden or excluded in Onshape).`);
    select(copies[0], copies);
    const b = new THREE.Box3(); copies.forEach(c => b.expandByObject(c));
    fit(b);
    say(`Found ${copies.length} ${copies.length === 1 ? 'copy' : 'copies'} of ${name}.`);
  }

  // ---------- Right panel: overview ----------
  me.sizeRow.replaceChildren(make('span', 'Overall size', 'cadLabel'), make('span', size3(modelSize), 'cadValue'), make('span', size3mm(modelSize), 'hint small'));
  const counts = make('div', null, 'cadFact');
  counts.append(make('span', 'What\'s in it', 'cadLabel'), make('span', `${parts.length} parts in ${subassemblies.length} group${subassemblies.length === 1 ? '' : 's'}`));
  const chips = make('div', null, 'chips');
  subassemblies.forEach(s => chips.append(button(nm(s), `Select the ${nm(s)} group`, () => { select(s); fit(new THREE.Box3().setFromObject(s)); }, 'chip')));
  counts.append(chips);
  me.overview.append(counts, cgRow);
  me.overview.after(legendCard, weightsCard);
  if (me.mass) placeCG();      // weight came back before the 3D model finished
  if (me.bom) me.onBom();      // parts list came back first

  // ---------- Keyboard (accessible from anywhere in the explorer) ----------
  const orbit = (dTheta, dPhi) => {
    const off = camera.position.clone().sub(controls.target);
    const s = new THREE.Spherical().setFromVector3(off);
    s.theta += dTheta; s.phi = Math.min(Math.PI - 0.05, Math.max(0.05, s.phi + dPhi));
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s));
  };
  const zoom = (k) => { const off = camera.position.clone().sub(controls.target).multiplyScalar(k); camera.position.copy(controls.target).add(off); };
  me.keys = (e) => {
    const k = e.key;
    if (k === 'Escape') {
      if (me.keysPanel) return toggleKeys();
      if (me.tool === 'measure') return setTool('select');
      if (sectionOn) return setSection(false);
      if (me.selected) return select(null);
      return close();
    }
    const views = { '0': 'iso', '1': 'front', '2': 'back', '3': 'left', '4': 'right', '5': 'top', '6': 'bottom' };
    if (views[k]) return view(views[k]);
    const step = 0.17;
    switch (k) {
      case 'ArrowLeft': return orbit(-step, 0);
      case 'ArrowRight': return orbit(step, 0);
      case 'ArrowUp': return orbit(0, -step);
      case 'ArrowDown': return orbit(0, step);
      case '+': case '=': return zoom(0.85);
      case '-': case '_': return zoom(1.18);
    }
    switch (k.toLowerCase()) {
      case 'f': return fit(visibleBox());
      case 'z': return me.selected && fit(new THREE.Box3().setFromObject(me.selected));
      case 's': return setMode('shaded');
      case 'x': return setMode(mode === 'xray' ? 'shaded' : 'xray');
      case 'w': return setMode(mode === 'wire' ? 'shaded' : 'wire');
      case 'b': return setMode(mode === 'material' ? 'shaded' : 'material');
      case 'g': return cgBtn.disabled ? say('No center of gravity: this CAD has no materials set.') : cgBtn.click();
      case 'c': return setSection(!sectionOn);
      case 'e': { const v = explodeAmount > 0 ? 0 : 0.6; explodeSlider.value = String(v * 100); setExplode(v); return say(v ? 'Pulled apart. Drag the "Pull apart" slider to adjust.' : 'Put back together.'); }
      case 'm': return setTool(me.tool === 'measure' ? 'select' : 'measure');
      case 'h': return e.shiftKey ? showAll() : me.selected && (setVisible(me.selected, !me.selected.visible), renderSelected());
      case 'q': return isolate(me.selected);
      case 'u': return setUpright(!upright);
      case 'p': return savePicture();
      case 'k': return toggleKeys();
    }
  };

  // ---------- Save a picture ----------
  me.savePicture = async () => {
    renderer.render(scene, camera);
    const r = await window.api.saveImage(renderer.domElement.toDataURL('image/png'), me.title || me.elementName || 'cad');
    say(r.error || `Picture saved to ${r.file}`);
  };
  me.pictureBtn.disabled = false;

  // ---------- Resize + draw loop ----------
  const observer = new ResizeObserver(() => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  observer.observe(stage);
  Object.assign(me, { renderer, controls, observer });

  const proj = new THREE.Vector3();
  const loop = (now) => {
    if (flight) {
      const t = Math.min(1, (now - flight.t0) / flight.ms), e = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(flight.from, flight.to, e);
      controls.target.lerpVectors(flight.tFrom, flight.tTo, e);
      if (t >= 1) flight = null;
    }
    controls.update();
    renderer.render(scene, camera);
    for (const m of me.measures) {
      proj.copy(m.mid).project(camera);
      m.label.style.display = proj.z > 1 ? 'none' : '';
      m.label.style.left = `${(proj.x * 0.5 + 0.5) * stage.clientWidth}px`;
      m.label.style.top = `${(-proj.y * 0.5 + 0.5) * stage.clientHeight}px`;
    }
    me.frame = requestAnimationFrame(loop);
  };

  function say(text) { status.textContent = text; }
  me.say = say;

  applyLook();
  toolbarState();
  showLeft('tree');
  fit(modelBox, VIEWS.iso[1]);
  me.frame = requestAnimationFrame(loop);
  say(`${HELP}.`);
  renderer.domElement.focus();
  // Make the X-ray outlines in the background now, so they're ready before anyone asks.
  setTimeout(() => { if (V === me) ensureEdges(); }, 1500);

  // Hooks for the self-test.
  stage.dataset.meshes = String(meshes.length);
  me.test = {
    parts: () => parts.length, subs: () => subassemblies.map(s => nm(s)), size: () => modelSize.clone(),
    view, setMode, setSection, setExplode, isolate, showAll, findPart, select, partOf, meshes,
    measure: () => {
      const a = modelBox.min.clone(), b = new THREE.Vector3(modelBox.max.x, modelBox.min.y, modelBox.min.z);
      setTool('measure'); measurePoint(a); measurePoint(b); setTool('select');
      return { measured: me.measures.at(-1).meters, width: modelSize.x };
    },
    visibleParts: () => parts.filter(isShown).length,
    edges: () => ensureEdges(),
    tree: () => listBox.querySelectorAll('.treeRow').length,
    showLeft,
  };
}

// ---------- Keyboard routing ----------
// While the explorer is open it gets the keys (the app's own shortcuts wait), except while typing.
function onKey(e) {
  if (!V) return;
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range';
  if (typing && e.key !== 'Escape') return;
  if (typing && e.key === 'Escape') { e.target.blur(); e.stopPropagation(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  e.stopPropagation();
  if (V.keys) {
    // Arrow keys on a slider move the slider, not the camera.
    if (e.target.type === 'range' && /^Arrow/.test(e.key)) return;
    e.preventDefault();
    V.keys(e);
  } else if (e.key === 'Escape') close();
}

const KEYS = [
  ['Drag', 'Spin'], ['Right-drag', 'Move sideways'], ['Scroll', 'Zoom'], ['Click a part', 'Select it (click again for its group)'],
  ['Double-click', 'Zoom to the selection'], ['← → ↑ ↓', 'Spin'], ['+ / −', 'Zoom in / out'], ['F', 'Fit everything'], ['Z', 'Zoom to selection'],
  ['0–6', 'Iso, front, back, left, right, top, bottom'], ['S / X / W', 'Solid / X-ray / wireframe'], ['B', 'Color by material'], ['G', 'Center of gravity'], ['C', 'Cut in half'], ['E', 'Pull apart'],
  ['M', 'Measure'], ['H', 'Hide selection'], ['Shift+H', 'Show all'], ['Q', 'Isolate selection'], ['U', 'Upright'], ['P', 'Save picture'], ['Esc', 'Step back / close'],
];
function toggleKeys() {
  if (!V) return;
  if (V.keysPanel) { V.keysPanel.remove(); V.keysPanel = null; return; }
  const p = make('div', null, 'keysPanel');
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-label', 'Keyboard controls');
  p.append(make('h4', 'Keyboard controls', 'cadH'));
  const grid = make('div', null, 'keys');
  KEYS.forEach(([k, what]) => grid.append(make('kbd', k), make('span', what)));
  p.append(grid, button('Close (K or Esc)', 'Close the keyboard list', toggleKeys, 'textBtn'));
  V.stageWrap.append(p);
  V.keysPanel = p;
}
function savePicture() { V?.savePicture?.(); }

window.cadViewer = { show, close, get current() { return V; } };
