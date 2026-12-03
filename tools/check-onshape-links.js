// Diagnostic: try every Onshape link the app has seen (FRCDesign pages + The Blue Alliance media, from the
// saved copies in cache/) the same way main.js does, and report which requests fail and why.
// Run: node tools/check-onshape-links.js   (needs ONSHAPE_ACCESS_KEY / ONSHAPE_SECRET_KEY)
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const env = (n) => process.env[n] || (() => { try { return execSync(`reg query HKCU\\Environment /v ${n}`, { encoding: 'utf8' }).match(new RegExp(`${n}\\s+REG_\\w+\\s+(\\S+)`))[1]; } catch { return null; } })();
const auth = 'Basic ' + Buffer.from(`${env('ONSHAPE_ACCESS_KEY')}:${env('ONSHAPE_SECRET_KEY')}`).toString('base64');
const cacheDir = path.join(__dirname, '..', 'cache');

// Collect links from saved FRCDesign pages and TBA media lists.
const links = new Set();
for (const f of fs.readdirSync(cacheDir)) {
  if (!f.endsWith('.json')) continue;
  const text = fs.readFileSync(path.join(cacheDir, f), 'utf8');
  for (const m of text.matchAll(/https:\/\/cad\.onshape\.com\/documents\/[^"'\s\\<>]+/g)) links.add(m[0].replace(/&amp;/g, '&'));
}
const parse = (url) => {
  const m = url.match(/cad\.onshape\.com\/documents\/([0-9a-f]{24})\/([wvm])\/([0-9a-f]{24})(?:\/e\/([0-9a-f]{24}))?/);
  return m ? { did: m[1], wvm: m[2], wvmid: m[3], eid: m[4] || null } : null;
};
async function get(apiPath, accept) {
  try {
    const res = await fetch(`https://cad.onshape.com/api/v10${apiPath}`, { headers: { Authorization: auth, Accept: accept }, signal: AbortSignal.timeout(90000) });
    let body = '';
    if (!res.ok) body = (await res.text()).slice(0, 200).replace(/\s+/g, ' ');
    return { status: res.status, body, res };
  } catch (err) {
    return { status: 'NETWORK', body: err.cause?.code || err.message };
  }
}

(async () => {
  console.log(`${links.size} Onshape links found in the cache\n`);
  const seen = new Set();
  const tally = {};
  for (const url of links) {
    const ref0 = parse(url);
    if (ref0) { const k = `${ref0.did}-${ref0.wvmid}-${ref0.eid}`; if (seen.has(k)) continue; seen.add(k); }
    await new Promise(r => setTimeout(r, 700)); // gentle
    const ref = ref0;
    if (!ref) { console.log(`UNPARSED  ${url}`); continue; }
    const e = await get(`/documents/d/${ref.did}/${ref.wvm}/${ref.wvmid}/elements`, 'application/json');
    if (e.status !== 200) { tally[`elements ${e.status}`] = (tally[`elements ${e.status}`] || 0) + 1; console.log(`elements ${e.status}  ${url}\n          ${e.body}`); continue; }
    const els = await e.res.json();
    const pick = els.find(x => x.id === ref.eid) || els.find(x => x.elementType === 'ASSEMBLY') || els.find(x => x.elementType === 'PARTSTUDIO');
    if (!pick) { console.log(`no model  ${url}`); continue; }
    const t = await get(`/thumbnails/d/${ref.did}/${ref.wvm}/${ref.wvmid}/e/${pick.id}/s/600x340`, 'image/png');
    const kind = pick.elementType === 'ASSEMBLY' ? 'assemblies' : 'partstudios';
    const mp = await get(`/${kind}/d/${ref.did}/${ref.wvm}/${ref.wvmid}/e/${pick.id}/massproperties`, 'application/json');
    const bom = kind === 'assemblies' ? await get(`/assemblies/d/${ref.did}/${ref.wvm}/${ref.wvmid}/e/${pick.id}/bom?indented=false`, 'application/json') : { status: '—' };
    for (const [n, r] of [['thumb', t], ['mass', mp], ['bom', bom]]) { const k = `${n} ${r.status}`; tally[k] = (tally[k] || 0) + 1; }
    const bad = [t, mp, bom].some(r => r.status === 'NETWORK' || (typeof r.status === 'number' && r.status >= 400));
    console.log(`${bad ? 'FAIL' : 'ok  '}  ${ref.wvm} ${pick.elementType.padEnd(10)} thumb ${t.status}  mass ${mp.status}  bom ${bom.status}  ${pick.name}`);
    for (const r of [['thumb', t], ['mass', mp], ['bom', bom]]) if (typeof r[1].status === 'number' && r[1].status >= 400) console.log(`          ${r[0]}: ${r[1].body}`);
  }
  console.log('\nSummary (request status: how many):', JSON.stringify(tally));
})();
