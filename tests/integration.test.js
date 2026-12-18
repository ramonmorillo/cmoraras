// Integración: almacenamiento, importación/exportación, CSV, informes y seguridad.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {calculate, normalizeCase, finalizeCase, exportCase, importCase, toCSV, csvCell} from '../src/clinical.js';
import {buildReport, reportToText, reportState} from '../src/report.js';
import {reportToPdf} from '../src/pdf.js';
import {CASES} from './fixtures/cases.js';

class MemStore { constructor() { this.m = new Map(); } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } clear() { throw new Error('clear() prohibido'); } }
globalThis.localStorage = new MemStore(); globalThis.sessionStorage = new MemStore();
const storage = await import('../src/storage.js');

const validated = (name, extra = {}) => finalizeCase(normalizeCase({hospital: 'Hospital Ficticio', pharmacist: 'FH Ficticio', pseudoId: 'ER-001', age: CASES[name].age, values: CASES[name].values, disease: {name: 'Atrofia muscular espinal', group: 'neurological', diagnosis: 'confirmed'}, ...extra}));
const pdfText = bytes => [...Buffer.from(bytes).toString('latin1').matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map(m => m[1].replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))).replace(/\\([()\\])/g, '$1')).join('\n');

test('almacenamiento: claves exclusivas siaf-cmo-raras-v1 y borrado sin afectar a otras herramientas', () => {
  localStorage.setItem('siaf-cmo-respiratorio-cases', '[{"id":"x"}]');
  localStorage.setItem('otra-app', 'dato');
  const saved = storage.saveCase(validated('ame'));
  assert.equal(storage.KEY, 'siaf-cmo-raras-v1'); assert.equal(storage.DRAFT_KEY, 'siaf-cmo-raras-v1-draft');
  assert.ok(localStorage.getItem('siaf-cmo-raras-v1').includes(saved.id));
  assert.equal(storage.allCases().length, 1);
  storage.deleteCase(saved.id); assert.equal(storage.allCases().length, 0);
  storage.saveCase(validated('wilson')); storage.clearCases();
  assert.equal(localStorage.getItem('siaf-cmo-raras-v1'), null);
  assert.equal(localStorage.getItem('siaf-cmo-respiratorio-cases'), '[{"id":"x"}]');
  assert.equal(localStorage.getItem('otra-app'), 'dato');
  const code = fs.readFileSync(new URL('../src/storage.js', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /\.clear\s*\(/);
});

test('borrador local: se recupera y se elimina', () => {
  storage.saveDraft(validated('fabry'), 4);
  const d = storage.loadDraft(); assert.equal(d.stage, 4); assert.equal(d.form.values.reproductive, 'yes');
  storage.clearDraft(); assert.equal(storage.loadDraft(), null);
});

test('minimización: el caso guardado y exportado no contiene texto clínico libre ni campos desconocidos', () => {
  const f = validated('ame', {clinicalText: CASES.ame.text, provenance: {severity: {source: 'extractor', decision: 'confirmed', rule: 'Gravedad explícita: grave', at: '2026-12-18', fragment: 'Forma grave.'}}});
  const json = exportCase(f); const saved = JSON.stringify(storage.saveCase(f));
  for (const s of [json, saved]) { assert.doesNotMatch(s, /clinicalText|Forma grave\.|nusinersen|fragment/); }
  assert.match(json, /"rule": "Gravedad explícita: grave"/);
});

test('JSON: identificador de modelo y versión de esquema; rechaza otros modelos CMO y ficheros malformados', () => {
  const d = JSON.parse(exportCase(validated('wilson')));
  assert.equal(d.schema, 'siaf-cmo-raras-v1'); assert.equal(d.modelId, 'cmo-eerr'); assert.equal(d.schemaVersion, 1); assert.equal(d.modelVersion, '1.0');
  const back = importCase(JSON.stringify(d)); assert.equal(calculate(back).total, 4); assert.equal(back.id, undefined);
  assert.throws(() => importCase(JSON.stringify({schema: 'siaf-cmo-respiratorio-v1', form: {}})), /otra herramienta o modelo CMO/);
  assert.throws(() => importCase(JSON.stringify({...d, modelId: 'cmo-vih'})), /otro modelo/);
  assert.throws(() => importCase('{no json'), /JSON válido/);
  assert.throws(() => importCase('[]'), /Formato/);
  assert.throws(() => importCase(JSON.stringify({...d, schemaVersion: 99})), /posterior/);
  assert.throws(() => importCase('x'.repeat(600_000)), /demasiado grande/);
  const hostile = importCase(JSON.stringify({...d, form: {...d.form, values: {severity: '<img src=x onerror=alert(1)>'}, hospital: '<script>x</script>', interventions: {'act-999': 'done', 'act-1': 'hack'}}}));
  assert.equal(hostile.values.severity, undefined); assert.deepEqual(hostile.interventions, {});
});

test('CSV: protección frente a fórmulas y una fila por variable', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  for (const p of ['+1', '-1', '@SUM(A1)', '\tx']) assert.ok(csvCell(p).startsWith('"\''), p);
  const f = validated('ame', {hospital: '=cmd|calc'});
  const csv = toCSV(calculate(f), f); const lines = csv.split('\r\n');
  assert.equal(lines.length, 1 + 18 + 2);
  assert.ok(lines[1].startsWith('"\'=cmd|calc"'));
});

test('informe: solo exportable tras validar y sin cambios posteriores', () => {
  assert.equal(reportState(normalizeCase({})).exportable, false);
  const f = validated('ame'); assert.equal(reportState(f).exportable, true);
  assert.equal(reportState({...f, outdated: true}).exportable, false);
});

test('informe: texto (HCE/TXT) y PDF proceden de la misma estructura y contienen los elementos exigidos', () => {
  const f = validated('fabry', {plan: {nextReview: '2027-03-01', notes: 'Coordinar con nefrología', agreements: 'Registro de infusiones'}, interventions: {'act-0': 'done', 'act-1': 'planned', 'act-2': 'not_applicable'},
    override: {priority: 'P1', motive: 'x', justification: 'no aplica: ya es P1'}});
  const r = calculate(f); const rep = buildReport(f, r); const txt = reportToText(rep); const pdf = pdfText(reportToPdf(rep));
  for (const needle of ['Hospital Ficticio', 'FH Ficticio', 'ER-001', 'Atrofia muscular espinal', 'Prioridad 1', '13/42', 'Situación reproductiva', 'Coordinar con nefrología', 'Registro de infusiones', 'v1.0.0', 'versión 1.0', 'Realizadas', 'Planificadas', 'anual', 'Validada']) {
    assert.ok(txt.includes(needle), `TXT: ${needle}`);
  }
  for (const needle of ['Hospital Ficticio', 'ER-001', 'Prioridad 1', '13/42']) assert.ok(pdf.includes(needle), `PDF: ${needle}`);
  assert.match(txt, /no implica aval ni validación de la SEFH/);
  assert.doesNotMatch(txt, /respirator/i);
});

test('informe provisional: advierte de variables pendientes y del posible cambio de nivel', () => {
  const {severity, crises, ...rest} = CASES.wilson.values; void severity; void crises;
  const f = finalizeCase(normalizeCase({hospital: 'H', pharmacist: 'F', age: '34', values: rest}), 'provisional');
  const rep = buildReport(f, calculate(f));
  assert.equal(rep.statusLabel, 'Provisional');
  assert.ok(rep.warnings.some(w => /Gravedad de la enfermedad; Crisis agudas/.test(w)));
});

test('modificación profesional a la baja queda registrada con advertencia', () => {
  const f = validated('ame', {override: {priority: 'P2', motive: 'Estabilidad reciente', justification: 'Situación estable tras ajuste; se revisará en la próxima visita programada con el equipo.'}});
  const r = calculate(f); const rep = buildReport(f, r); const txt = reportToText(rep);
  assert.equal(r.calculatedPriority, 'P1'); assert.equal(r.finalPriority, 'P2');
  assert.match(txt, /Modificación por criterio profesional: Prioridad 2/);
  assert.ok(rep.warnings.some(w => /solo contempla expresamente elevar/.test(w)));
});

test('seguridad de la página: CSP restrictiva, sin recursos externos, rutas relativas bajo /cmoraras/', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self';[^"]*connect-src 'none'/);
  assert.match(html, /<base href="\/cmoraras\/">/);
  assert.doesNotMatch(html.replace(/https:\/\/ramonmorillo\.es/g, ''), /(src|href)="https?:/);
  assert.doesNotMatch(html, /\son(click|load|error)=/i);
  assert.doesNotMatch(html, /respirator/i);
});
