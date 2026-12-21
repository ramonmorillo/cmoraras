// Evaluación de usabilidad AUTOMATIZADA del panel de análisis asistido de Enfermedades Raras (mediciones objetivas;
// NO sustituye una prueba con usuarios). Mismos criterios que el arnés del hub (tests/panel.usability.mjs). Texto sintético.
//   node scripts/usability-panel.mjs [--json]     (requiere Playwright con Chromium)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import {createRequire} from 'node:module';
import {CASES} from '../tests/fixtures/cases.js';
const require = createRequire(import.meta.url); const pw = (() => { for (const p of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { return require(p); } catch {} } throw new Error('Playwright no disponible'); })();
const ROOT = path.resolve('.'); const T = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json'};
const server = http.createServer((q, s) => { const u = decodeURIComponent(q.url.split('?')[0]); if (!u.startsWith('/cmoraras/')) { s.writeHead(404); return s.end(); }
  const f = path.join(ROOT, u.slice(10) || 'index.html'); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); } s.writeHead(200, {'content-type': T[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s); });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await pw.chromium.launch(); const results = [];
const start = async page => { await page.goto(`${origin}/cmoraras/`); await page.fill('#hospital', 'Hospital Ficticio'); await page.fill('#pharmacist', 'FH Ficticio'); await page.fill('#pseudo', 'ER-UX-01'); await page.click('#startAssisted'); };
for (const [name, w, h] of [['escritorio', 1280, 900], ['tableta', 768, 1024], ['móvil', 375, 700], ['reflujo 320 px (≈400 % zoom)', 320, 640]]) {
  const page = await (await browser.newContext({viewport: {width: w, height: h}})).newPage(); const errors = [], net = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('request', r => { if (!r.url().startsWith(origin) && !/^(blob|data):/.test(r.url())) net.push(r.url()); });
  await start(page); await page.fill('#clinicalText', CASES.fabry.text); await page.click('#extract'); await page.waitForSelector('[data-review-accept]');
  const m = await page.evaluate(() => {
    const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const ctl = [...document.querySelectorAll('#assistantPanel button, #assistantPanel select, #assistantPanel input, #assistantPanel textarea')].filter(vis);
    const sizes = ctl.map(e => { const r = e.getBoundingClientRect(); return {h: Math.round(r.height), w: Math.round(r.width)}; });
    const lum = c => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const bg = e => { for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
    const ratio = e => { const a = lum(getComputedStyle(e).color), b = lum(bg(e)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
    const st = [...document.querySelectorAll('.review-row [class*="st-"], .review-row td:nth-child(4) *')].filter(vis); const contr = st.map(e => +ratio(e).toFixed(2));
    const wide = [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 3).map(e => `${e.tagName}#${e.id}.${String(e.className).slice(0, 30)}`);
    return {overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth, wide, controls: ctl.length, below24: sizes.filter(s => s.h < 24 || s.w < 24).length, below44: sizes.filter(s => s.h < 44).length, minH: Math.min(...sizes.map(s => s.h)), minStatusContrast: contr.length ? Math.min(...contr) : null, filas: document.querySelectorAll('.review-row').length};
  });
  await start(page); await page.focus('#clinicalText'); await page.keyboard.insertText(CASES.fabry.text);
  let keys = 0; for (let i = 0; i < 5; i++) { await page.keyboard.press('Tab'); keys++; if (await page.evaluate(() => document.activeElement?.id === 'extract')) break; }
  await page.keyboard.press('Enter'); keys++; await page.waitForSelector('[data-review-accept]');
  let lost = 0, noFocus = 0, decided = 0, selects = 0, n0 = await page.locator('[data-review-accept]').count();
  for (let i = 0; i < 200 && await page.locator('[data-review-accept]').count() > 0; i++) {
    await page.keyboard.press('Tab'); keys++;
    const info = await page.evaluate(() => { const e = document.activeElement; if (!e?.dataset?.reviewAccept) return null; const sel = e.closest('tr').querySelector('[data-review-value]'); const s = getComputedStyle(e); return {id: e.dataset.reviewAccept, empty: sel && sel.value === '', focus: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none'}; });
    if (!info) continue; if (!info.focus) noFocus++;
    if (info.empty) { await page.focus(`[data-review-value="${info.id}"]`); await page.keyboard.press('ArrowDown'); await page.focus(`[data-review-accept="${info.id}"]`); keys += 3; selects++; }
    await page.keyboard.press('Enter'); keys++; decided++; await page.waitForTimeout(30);
    if (await page.evaluate(() => document.activeElement === document.body)) lost++;
  }
  results.push({vista: name, ancho: w, ...m, teclado: {propuestasAceptables: n0, aceptadas: decided, conSeleccionManual: selects, pulsacionesTotalesTarea: keys, focoPerdidoTrasAceptar: lost, sinIndicadorDeFoco: noFocus}, erroresJS: errors.length, peticionesExternas: net.length});
  await page.context().close();
}
await browser.close(); server.close();
for (const r of results) console.log(JSON.stringify(r));
