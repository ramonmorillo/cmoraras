import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {evaluate, legacy, current, levelOf} from '../scripts/eval-extractor.js';
import {GOLD, REFERENCE_DATE} from './fixtures/extractor-gold.js';
import {extract, analyzeUncertainty, buildInterview} from '../src/cmo-ds/cmo-clinical-extractor.js';
import {adapter, withCase} from '../src/extractor-adapter.js';
import {VARIABLES, calculate} from '../src/clinical.js';

const run = (t, o = {}) => extract(t, adapter, {referenceDate: REFERENCE_DATE, ...o});

test('banco sintético: ≥30 casos, conjuntos dev/eval separados, ids únicos', () => {
  assert.ok(GOLD.length >= 30); assert.equal(new Set(GOLD.map(c => c.id)).size, GOLD.length);
  assert.ok(GOLD.filter(c => c.set === 'dev').length >= 10 && GOLD.filter(c => c.set === 'eval').length >= 15);
});
for (const set of ['dev', 'eval']) test(`evaluación (${set}): sin firmes indebidas, sin errores de valor/puntuación ni sobreestimación, sin peor cobertura que el extractor anterior`, () => {
  const cs = GOLD.filter(c => c.set === set), a = evaluate(legacy, cs).t, b = evaluate(current, cs).t;
  assert.equal(b.unsafe, 0); assert.equal(b.wrongValue, 0); assert.equal(b.scoring, 0); assert.equal(b.priorityDiff, 0);
  assert.ok(b.tp >= a.tp && b.fp <= a.fp);
});
test('regresión: el motor original calculate() da lo mismo para las respuestas de referencia (instantánea)', () => {
  const snap = JSON.parse(fs.readFileSync(new URL('./fixtures/calc-snapshot.json', import.meta.url), 'utf8'));
  for (const c of GOLD) assert.deepEqual(levelOf(Object.entries(c.gold).filter(([, g]) => g !== 'review')), snap[c.id], c.id);
});
test('las propuestas usan solo opciones del modelo (edad numérica)', () => {
  for (const c of GOLD) for (const v of Object.values(run(c.text).variables)) {
    const def = VARIABLES.find(x => x.id === v.id);
    for (const p of v.proposals) if (p.value != null && typeof p.value !== 'object') {
      if (v.id === 'age') assert.ok(Number.isInteger(Number(p.value)), `${c.id}/age`); else assert.ok(def.options.some(o => o.id === p.value), `${c.id}/${v.id}: ${p.value}`);
    }
  }
});
test('edad: años cumplidos; «desde hace 3 años» no es la edad', () => {
  assert.equal(run('Niño de 7 años con asma.').variables.age.value, '7');
  assert.equal(run('Lactante de 8 meses.').variables.age.value, '0');
  assert.equal(run('Paciente con asma desde hace 3 años.').variables.age.status, 'grey');
});
test('situación reproductiva (asignación directa a Prioridad 1): solo embarazo, lactancia o deseo inminente firmes', () => {
  assert.equal(run('Mujer de 34 años embarazada de 12 semanas.').variables.reproductive.value, 'yes');
  assert.notEqual(run('Mujer de 40 años con deseo gestacional.').variables.reproductive.status, 'green');
  assert.equal(run('Deseo gestacional inminente en el próximo año.').variables.reproductive.value, 'yes');
  assert.notEqual(run('Madre embarazada de 30 semanas.').variables.reproductive.status, 'green');
  assert.equal(run('Paciente en seguimiento.').variables.reproductive.status, 'grey');
});
test('antecedentes familiares no se atribuyen al paciente', () => {
  const r = run('Madre con depresión. Padre con diabetes.').variables;
  assert.notEqual(r.psychiatric.status, 'green'); assert.notEqual(r.nonPsychiatric.status, 'green');
});
test('la ausencia de información nunca es un valor seguro', () => {
  const r = run('Paciente en seguimiento.').variables;
  for (const id of Object.keys(r)) assert.equal(r[id].status, 'grey', id);
});
test('cortes del propio modelo: ≥5 y ≥10 medicamentos; seguimiento <6 / ≥6 meses', () => {
  assert.equal(run('Toma 5 medicamentos.').variables.therapeuticComplexity.value, 'moderate');
  assert.equal(run('Toma 10 medicamentos.').variables.therapeuticComplexity.value, 'high');
  assert.notEqual(run('Toma 4 medicamentos.').variables.therapeuticComplexity.status, 'green');
  assert.equal(run('Tratamiento con agalsidasa. Revisiones cada 3 meses.').variables.modifyingTreatment.value, 'close');
  assert.equal(run('Tratamiento con agalsidasa. Revisiones cada 6 meses.').variables.modifyingTreatment.value, 'standard');
  assert.notEqual(run('Tratamiento con agalsidasa.').variables.modifyingTreatment.status, 'green');
});
test('el diagnóstico de una enfermedad rara no genera por sí solo gravedad, dependencia ni calidad de vida', () => {
  const r = run('Paciente con enfermedad de Fabry y atrofia muscular espinal.').variables;
  for (const id of ['severity', 'progression', 'dependency', 'qualityOfLife', 'careComplexity']) assert.equal(r[id].status, 'grey', id);
});
test('variable manual (interacciones): nunca verde ni confirmable en bloque', () => {
  const v = run('Interacciones clínicamente relevantes. Sin interacciones.').variables.interactions;
  assert.notEqual(v.status, 'green'); assert.equal(v.batchConfirmable, false);
});
test('determinismo', () => { const t = 'Niña de 4 años. Gastrostomía. Toma 6 medicamentos.'; assert.deepEqual(run(t).variables, run(t).variables); });
test('entrevista local y análisis de incertidumbre con el motor original', () => {
  const res = run('Niña de 4 años. Toma 6 medicamentos.'); assert.ok(buildInterview(res, adapter).items.length > 0);
  const confirmed = Object.fromEntries(Object.values(res.variables).filter(v => v.status === 'green').map(v => [v.id, v.value]));
  const u = analyzeUncertainty(withCase(calculate), confirmed);
  assert.equal(typeof u.reliable, 'boolean'); if (!u.reliable) assert.ok(u.reason);
});
test('cobertura: el adaptador declara las 18 variables del modelo', () => {
  assert.deepEqual(adapter.variables.map(v => v.id), VARIABLES.map(v => v.id)); assert.equal(adapter.variables.length, 18);
});
test('privacidad: sin red, almacenamiento persistente, consola ni reloj en el adaptador', () => {
  const src = fs.readFileSync(new URL('../src/extractor-adapter.js', import.meta.url), 'utf8');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|console\.|new Date\(|Date\.now/.test(src));
});
test('el motor, el modelo y el extractor anterior siguen fijados por hash (sin modificaciones)', () => {
  const expected = JSON.parse(fs.readFileSync(new URL('./fixtures/clinical.sha256.json', import.meta.url), 'utf8'));
  const norm = t => t.replace(/export const VERSION = '[^']*';/, 'export const VERSION = X;');
  const h = (p, n) => { const t = fs.readFileSync(new URL(p, import.meta.url), 'utf8'); return crypto.createHash('sha256').update(n ? norm(t) : t).digest('hex'); };
  assert.equal(h('../src/clinical.js', true), expected['clinical.js']);
  assert.equal(h('../src/model/raras-model.js'), expected['model/raras-model.js']);
  assert.equal(h('../src/extractor.js'), expected['extractor.js']);
});

// Incertidumbre con el algoritmo ORIGINAL sobre lo confirmado por el profesional (equivale a lo que el panel común usa vía `confirmed()`).
const ALL_CONFIRMED = {age: '34', reproductive: 'no', severity: 'mild', progression: 'stable', crises: 'no', psychiatric: 'no', nonPsychiatric: 'no', careComplexity: 'single', modifyingTreatment: 'none', therapeuticComplexity: 'simple', interactions: 'low', adverseEffects: 'none', adherence: 'good', dependency: 'independent', qualityOfLife: 'preserved', training: 'adequate', digitalSkills: 'sufficient'};
test('incertidumbre con el algoritmo original: fiable con pocas pendientes y explica por qué no cuando no lo es', () => {
  const u = analyzeUncertainty(withCase(calculate), ALL_CONFIRMED);
  assert.equal(u.reliable, true); assert.deepEqual(u.pending.sort(), ['socioeconomic']); assert.deepEqual(u.levels, ['P3']);
  const none = analyzeUncertainty(withCase(calculate), {digitalSkills: 'sufficient'}); assert.equal(none.reliable, false); assert.ok(none.reason);
});
test('la asignación directa se respeta: con embarazo confirmado el nivel posible es P1', () => {
  assert.deepEqual(analyzeUncertainty(withCase(calculate), {...ALL_CONFIRMED, age: '30', reproductive: 'yes'}).levels, ['P1']);
});
test('la entrevista excluye lo ya decidido: «adherence» pendiente genera pregunta', () => {
  const r = run('Paciente en seguimiento.');
  assert.ok(buildInterview(r, adapter).items.some(i => i.variableId === 'adherence'));
});
