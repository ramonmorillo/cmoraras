// Pruebas de extremo a extremo en Chromium real (Playwright). Ejecutar: npm run test:e2e
// Sirve el repositorio (o E2E_ROOT) bajo /cmoraras/, la misma ruta que GitHub Pages. Capturas en E2E_OUT o en un tmp.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {CASES} from '../fixtures/cases.js';

const require = createRequire(import.meta.url);
const loadPlaywright = () => { for (const p of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { return require(p); } catch { /* siguiente */ } } return null; };
const playwright = loadPlaywright();
const ROOT = path.resolve(process.env.E2E_ROOT || '.');
const OUT = process.env.E2E_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'cmoraras-e2e-'));
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml'};
function serve() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      if (!url.startsWith('/cmoraras/')) { res.writeHead(404); return res.end(); }
      const file = path.join(ROOT, url.slice('/cmoraras/'.length) || 'index.html');
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'});
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}
const skip = !playwright ? 'Playwright no disponible' : false;
let server, browser, base, origin;
test.before(async () => { if (skip) return; server = await serve(); origin = `http://127.0.0.1:${server.address().port}`; base = `${origin}/cmoraras/`; browser = await playwright.chromium.launch(); });
test.after(async () => { await browser?.close(); server?.close(); });

async function open(options = {}) {
  const context = await browser.newContext({acceptDownloads: true, viewport: {width: 1280, height: 900}, ...options});
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {origin});
  const page = await context.newPage();
  const errors = [], external = [], consoleMsgs = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { consoleMsgs.push(m.text()); if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (!r.url().startsWith(origin) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) external.push(r.url()); });
  await page.goto(base);
  return {context, page, errors, external, consoleMsgs};
}
const identity = async page => { await page.fill('#hospital', 'Hospital Ficticio'); await page.fill('#pharmacist', 'FH Ficticio'); await page.fill('#pseudo', 'ER-E2E-01'); };
async function fillManual(page, c) {
  await page.fill('#age', c.age);
  for (const [id, v] of Object.entries(c.values)) await page.selectOption(`select[data-var="${id}"]`, v);
}
const confirmDialogAccept = async page => { const b = page.locator('dialog[open] button, .cmo-dialog button').filter({hasText: /Borrar|Eliminar|Descartar|Importar|Sustituir|Abrir|Continuar/}).first(); await b.click({timeout: 4000}); };

test('flujo manual completo, informe, PDF, copia, guardado, exportación/importación y borrado', {skip}, async () => {
  const {page, errors, external, consoleMsgs, context} = await open();
  await identity(page); await page.click('#startManual');
  await page.fill('#diseaseName', 'Atrofia muscular espinal'); await page.selectOption('#diseaseGroup', 'neurological'); await page.selectOption('#diagnosis', 'confirmed');
  await fillManual(page, CASES.ame);
  assert.equal(await page.textContent('#completionCount'), '17 de 17');
  await page.screenshot({path: path.join(OUT, 'paso2-historia.png'), fullPage: false});
  await page.click('[data-stage="2"] [data-next="3"]');
  assert.equal(await page.textContent('#reviewPending'), '0');
  await page.click('[data-stage="3"] [data-next="4"]');
  assert.equal(await page.textContent('#score'), '22/42');
  assert.equal(await page.textContent('#priority'), 'Prioridad 1');
  await page.screenshot({path: path.join(OUT, 'paso4-estratificacion.png')});
  await page.click('#finish');
  assert.match(await page.textContent('#provisional'), /Validada \(definitiva\)/);
  assert.match(await page.textContent('#needs'), /Necesidades farmacoterapéuticas/);
  await page.click('[data-stage="5"] [data-next="6"]');
  assert.equal(await page.locator('[data-intervention]').count(), 54);
  await page.selectOption('[data-intervention="act-0"]', 'done'); await page.selectOption('[data-intervention="act-1"]', 'planned');
  await page.fill('#planAgreements', 'Registro de dosis en diario');
  await page.click('[data-stage="6"] [data-next="7"]');
  const hce = await page.inputValue('#hceText');
  assert.match(hce, /PRIORIDAD 1/); assert.match(hce, /Registro de dosis en diario/); assert.match(hce, /Realizadas en esta consulta/);
  await page.click('#copyHce');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), hce);
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.click('#downloadPdf')]);
  const pdfPath = path.join(OUT, 'informe.pdf'); await pdf.saveAs(pdfPath); assert.ok(fs.readFileSync(pdfPath).subarray(0, 5).toString() === '%PDF-');
  const [txt] = await Promise.all([page.waitForEvent('download'), page.click('#summary')]); assert.match(txt.suggestedFilename(), /\.txt$/);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('#exportCsv')]); const csvPath = path.join(OUT, 'c.csv'); await csv.saveAs(csvPath); assert.match(fs.readFileSync(csvPath, 'utf8'), /Gravedad de la enfermedad/);
  const [json] = await Promise.all([page.waitForEvent('download'), page.click('#exportJson')]); const jsonPath = path.join(OUT, 'caso.json'); await json.saveAs(jsonPath);
  await page.screenshot({path: path.join(OUT, 'paso7-informe.png'), fullPage: true});
  // Persistencia local con clave propia
  const keys = await page.evaluate(() => Object.keys(localStorage)); assert.deepEqual(keys, ['siaf-cmo-raras-v1']);
  // Edición tras validar: invalida y recalcula
  await page.click('[data-go="2"]'); await page.selectOption('select[data-var="crises"]', 'no');
  await page.click('[data-go="4"]'); assert.equal(await page.textContent('#score'), '20/42'); assert.match(await page.textContent('#provisional'), /revalidar/);
  await page.click('[data-go="7"]'); assert.equal(await page.isDisabled('#downloadPdf'), true);
  // Importación del JSON exportado y rechazo de otro modelo
  await page.evaluate(() => localStorage.setItem('otra-herramienta', 'conservar'));
  await page.setInputFiles('#import', jsonPath); await confirmDialogAccept(page);
  await page.waitForFunction(() => document.querySelector('#score').textContent === '22/42');
  const foreign = path.join(OUT, 'resp.json'); fs.writeFileSync(foreign, JSON.stringify({schema: 'siaf-cmo-respiratorio-v1', form: {}}));
  await page.setInputFiles('#import', foreign); await confirmDialogAccept(page).catch(() => {});
  await page.waitForFunction(() => /otra herramienta o modelo CMO/.test(document.querySelector('#toast').textContent));
  // Recuperar y borrar casos
  assert.ok(await page.locator('[data-load]').count() >= 1);
  await page.click('#clear'); await confirmDialogAccept(page);
  await page.waitForFunction(() => !localStorage.getItem('siaf-cmo-raras-v1'));
  assert.equal(await page.evaluate(() => localStorage.getItem('otra-herramienta')), 'conservar');
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  assert.ok(!consoleMsgs.some(m => /nusinersen|Atrofia|ER-E2E/.test(m)), 'sin datos clínicos en consola');
  assert.doesNotMatch(page.url(), /ER-E2E|Atrofia/);
  await context.close();
});

test('flujo asistido: propuestas con evidencia, aceptar/corregir/rechazar, texto no conservado y mismo resultado que el manual', {skip}, async () => {
  const {page, errors, external, context} = await open();
  await identity(page); await page.click('#startAssisted');
  await page.fill('.cmo-xp__text', CASES.fabry.text); await page.click('[data-xp="analyze"]');
  assert.equal(await page.inputValue('.cmo-xp__text'), '');
  assert.match(await page.textContent('#extractorPanel'), /Deseo gestacional/);
  await page.screenshot({path: path.join(OUT, 'paso1-asistido.png'), fullPage: true});
  // Fila dudosa: el profesional corrige y acepta
  await page.selectOption('[data-xp-value="careComplexity"]', 'multi'); await page.click('[data-xp-accept="careComplexity"]');
  // Interacciones es una variable de juicio profesional: el motor nuevo nunca la propone como firme; el profesional la valora y acepta
  assert.match(await page.textContent('[data-xp-row="interactions"]'), /Requiere revisión/);
  await page.selectOption('[data-xp-value="interactions"]', 'low'); await page.click('[data-xp-accept="interactions"]');
  // Rechazo de una propuesta explícita
  await page.click('[data-xp-reject="digitalSkills"]');
  await page.check('[data-xp="bulkbox"]'); await page.click('[data-xp="bulk"]');
  await page.click('#applyDisease');
  await page.click('#continueAssisted');
  await page.selectOption('select[data-var="digitalSkills"]', 'difficulties');
  await page.click('[data-stage="2"] [data-next="3"]');
  assert.equal(await page.textContent('#reviewPending'), '0');
  assert.match(await page.textContent('#detail'), /Asistida \(corregida\)/);
  await page.click('[data-stage="3"] [data-next="4"]');
  assert.equal(await page.textContent('#score'), '13/42');
  assert.equal(await page.textContent('#calcPriority'), 'Prioridad 1');
  assert.match(await page.textContent('#auto'), /Situación reproductiva/);
  // Ningún almacenamiento contiene el texto clínico
  await page.click('#finish');
  const stored = await page.evaluate(() => JSON.stringify({...localStorage}) + JSON.stringify({...sessionStorage}));
  assert.doesNotMatch(stored, /Agalsidasa con revisiones|Barrera idiomática\.|Brecha digital\./);
  // Navegación hacia atrás y nueva evaluación
  await page.click('[data-stage="5"] [data-back="4"]'); assert.ok(await page.isVisible('[data-stage="4"]'));
  await page.click('#newCase');
  assert.equal(await page.textContent('#completionCount'), '0 de 17');
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  await context.close();
});

test('panel de extracción asistida: iconos de estado, evidencia localizada, pregunta sugerida, deshacer, no sobrescritura y limpiar', {skip}, async () => {
  const {page, errors, external, context} = await open();
  await identity(page); await page.click('#startAssisted');
  await page.fill('.cmo-xp__text', 'Mujer de 34 años. Enfermedad grave. Madre con depresión. Posibles efectos adversos con el tratamiento.'); await page.click('[data-xp="analyze"]');
  const sev = await page.textContent('[data-xp-row="severity"]'); assert.match(sev, /✔/); assert.match(sev, /Propuesta explícita/);
  assert.equal(await page.textContent('[data-xp-row="severity"] mark'), 'Enfermedad grave');
  const psy = await page.textContent('[data-xp-row="psychiatric"]'); assert.match(psy, /○/); assert.match(psy, /Mención no atribuible/); assert.match(psy, /familiar/i); // el panel común muestra la mención descartada, sin proponer valor
  assert.match(await page.textContent('[data-xp-row="adherence"]'), /○/);
  assert.match(await page.textContent('[data-xp-row="adverseEffects"]'), /Pregunta sugerida/);
  assert.match(await page.textContent('.cmo-xp__summary'), /Efecto de lo pendiente sobre el nivel/);
  assert.match(await page.textContent('.cmo-xp__summary'), /Entrevista farmacéutica sugerida/);
  // Aceptar y deshacer: restituye el valor anterior del formulario
  await page.click('[data-xp-accept="severity"]');
  assert.equal(await page.inputValue('select[data-var="severity"]'), 'severe');
  await page.click('[data-xp-revert="severity"]');
  assert.equal(await page.inputValue('select[data-var="severity"]'), 'pending'); // vuelve a «Pendiente»
  // Nunca sobrescribe un dato manual sin confirmación explícita
  await page.click('#continueAssisted');
  await page.selectOption('select[data-var="severity"]', 'mild');
  await page.click('[data-stage="2"] [data-back="1"]');
  await page.click('[data-xp-accept="severity"]');
  await page.click('button:has-text("Cancelar")');
  assert.equal(await page.inputValue('select[data-var="severity"]'), 'mild');
  // Limpiar análisis no modifica el formulario
  await page.click('[data-xp="clear"]'); await page.click('.cmo-modal__actions button[value="ok"]');
  await page.waitForSelector('.cmo-xp__summary', {state: 'detached'});
  assert.equal(await page.inputValue('select[data-var="severity"]'), 'mild');
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  await context.close();
});

test('recuperación del borrador tras recargar y bajada de prioridad con justificación reforzada', {skip}, async () => {
  const {page, errors, context} = await open();
  await identity(page); await page.click('#startManual');
  await fillManual(page, CASES.ame);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#score').textContent === '22/42');
  await page.click('[data-go="4"]');
  await page.selectOption('#overridePriority', 'P2'); await page.fill('#overrideMotive', 'Estabilidad');
  await page.fill('#overrideJustification', 'Breve justificación');
  assert.equal(await page.textContent('#priority'), 'Prioridad 1');
  assert.match(await page.textContent('#overrideError'), /40 caracteres/);
  await page.fill('#overrideJustification', 'Situación estable tras ajuste de pauta; revisión programada con el equipo.');
  assert.equal(await page.textContent('#priority'), 'Prioridad 2');
  assert.equal(await page.textContent('#calcPriority'), 'Prioridad 1');
  assert.deepEqual(errors, []);
  await context.close();
});

test('diseño responsive en móvil, sin errores', {skip}, async () => {
  const {page, errors, external, context} = await open({...playwright.devices['iPhone 13']});
  await identity(page); await page.click('#startManual');
  await page.screenshot({path: path.join(OUT, 'movil-historia.png'), fullPage: false});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `desbordamiento horizontal ${overflow}px`);
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  await context.close();
});
