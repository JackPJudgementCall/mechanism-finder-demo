// Mechanism Finder. Code written with Claude (AI).
// Copies the API keys from this computer's Windows user settings into bundled-keys.json so the built
// .exe works on team computers. bundled-keys.json is in .gitignore: it must never go to GitHub.
// Run automatically by "npm run dist". Prints only which keys were found, never the keys themselves.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const NAMES = ['TBA_API_KEY', 'ONSHAPE_ACCESS_KEY', 'ONSHAPE_SECRET_KEY'];
function read(name) {
  if (process.env[name]) return process.env[name];
  try {
    const out = execSync(`reg query HKCU\\Environment /v ${name}`, { encoding: 'utf8' });
    const m = out.match(new RegExp(`${name}\\s+REG_\\w+\\s+(\\S+)`));
    return m ? m[1] : null;
  } catch { return null; }
}
const keys = {};
for (const n of NAMES) { const v = read(n); if (v) keys[n] = v; console.log(`${n}: ${v ? 'found' : 'MISSING'}`); }
fs.writeFileSync(path.join(__dirname, '..', 'bundled-keys.json'), JSON.stringify(keys));
