// Copies the parts of three.js the 3D viewer needs into src/vendor/, so the app works offline and
// loads scripts only from its own files (its security policy allows nothing else).
// The add-on files say `from 'three'`, which only works with a bundler; this rewrites those
// imports to point at the copied files. Run after changing the three.js version: npm run vendor
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'src', 'vendor');
fs.mkdirSync(out, { recursive: true });

const files = [
  ['node_modules/three/build/three.module.js', 'three.module.js'],
  ['node_modules/three/examples/jsm/loaders/GLTFLoader.js', 'GLTFLoader.js'],
  ['node_modules/three/examples/jsm/controls/OrbitControls.js', 'OrbitControls.js'],
  ['node_modules/three/examples/jsm/utils/BufferGeometryUtils.js', 'BufferGeometryUtils.js'],
];
for (const [from, to] of files) {
  let code = fs.readFileSync(path.join(root, from), 'utf8');
  code = code
    .split("from 'three';").join("from './three.module.js';")
    .split("from '../utils/BufferGeometryUtils.js';").join("from './BufferGeometryUtils.js';");
  fs.writeFileSync(path.join(out, to), code);
  console.log(`vendored ${to} (${Math.round(code.length / 1024)} KB)`);
}
fs.copyFileSync(path.join(root, 'node_modules/three/LICENSE'), path.join(out, 'THREE-LICENSE.txt'));
console.log('copied three.js license (MIT)');
