// THROWAWAY DEMO — written by Claude, not student work.
// 3D CAD viewer: opens over the app when you click an Onshape CAD card.
// Shows Onshape's picture right away; the spinnable 3D model loads on request (slow the first time,
// then saved). Uses three.js (MIT license), copied into src/vendor by tools/vendor-three.js.

import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { OrbitControls } from './vendor/OrbitControls.js';

let current = null; // the open viewer: { overlay, renderer, controls, frame, observer }

function make(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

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
const onKey = (e) => { if (e.key === 'Escape') close(); };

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
  const stage = make('div', null, 'cadStage');
  const status = make('p', 'Asking Onshape for a picture…', 'hint');
  modal.append(head, stage, status);
  overlay.append(modal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
  current = { overlay };
  const mine = current;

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
    status.textContent = 'Picture from Onshape. "Load 3D" downloads the model so you can spin it: the first time takes Onshape 3–5 minutes (about 40 MB); after that it opens instantly.';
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
    mount(gltf.scene, stage, mine);
    status.textContent = 'Drag to spin · right-drag to pan · scroll to zoom · Esc to close';
  }, (err) => { status.textContent = `Couldn't read the 3D model (${err.message || err}).`; });
}

function mount(model, stage, mine) {
  const w = stage.clientWidth, h = stage.clientHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
  stage.replaceChildren(renderer.domElement);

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

  const observer = new ResizeObserver(() => {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !H) return;
    renderer.setSize(W, H);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  });
  observer.observe(stage);

  Object.assign(mine, { renderer, controls, observer });
  const loop = () => {
    controls.update();
    renderer.render(scene, camera);
    mine.frame = requestAnimationFrame(loop);
  };
  loop();
  let meshes = 0;
  model.traverse(o => { if (o.isMesh) meshes++; });
  stage.dataset.meshes = String(meshes); // read by the self-test
}

window.cadViewer = { show, close };
