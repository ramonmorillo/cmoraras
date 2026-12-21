import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {analyzeWithCore, uncertaintyFor, interviewFor} from '../src/extractor-bridge.js';
import {VARIABLES} from '../src/clinical.js';

const run = t => analyzeWithCore(t, '2026-12-21');
const item = (r, id) => r.items.find(i => i.variableId === id);

test('el puente devuelve una fila por cada variable del modelo, con icono y estado', () => {
  const r = run('Mujer de 34 años. Enfermedad grave. Madre con depresión. Posibles efectos adversos.');
  assert.deepEqual(r.items.map(i => i.variableId), VARIABLES.map(v => v.id));
  assert.equal(item(r, 'severity').status, 'detectado'); assert.equal(item(r, 'severity').icon, '✔'); assert.equal(item(r, 'severity').proposal, 'severe');
  assert.equal(item(r, 'age').proposal, 'set_age'); assert.equal(item(r, 'age').value, 34);
  assert.equal(item(r, 'psychiatric').status, 'no_atribuible'); assert.equal(item(r, 'psychiatric').proposal, 'pending');
  assert.equal(item(r, 'adverseEffects').status, 'dudoso'); assert.equal(item(r, 'adverseEffects').icon, '⚠'); assert.ok(item(r, 'adverseEffects').question);
  assert.equal(item(r, 'adherence').status, 'no_mencionado'); assert.equal(item(r, 'adherence').icon, '○');
});
test('lo que no es firme nunca lleva valor propuesto; interacciones (manual) nunca es firme', () => {
  const r = run('Sin interacciones relevantes. Posibles efectos adversos. Paciente polimedicado.');
  for (const i of r.items) if (!['detectado', 'ausencia_explicita'].includes(i.status)) assert.equal(i.proposal, 'pending', i.variableId);
  assert.equal(item(r, 'interactions').status, 'dudoso');
});
test('la evidencia incluye la expresión localizable dentro de la frase', () => {
  const e = item(run('Paciente de 7 años. Enfermedad grave.'), 'severity').evidence[0];
  assert.ok(e.fragment.includes(e.matched)); assert.equal(e.matched, 'Enfermedad grave');
});
test('incertidumbre con el algoritmo original: fiable con pocas variables pendientes, y explica por qué no cuando no lo es', () => {
  const all = {age: '34', reproductive: 'no', severity: 'mild', progression: 'stable', crises: 'no', psychiatric: 'no', nonPsychiatric: 'no', careComplexity: 'single', modifyingTreatment: 'none', therapeuticComplexity: 'simple', interactions: 'low', adverseEffects: 'none', adherence: 'good', dependency: 'independent', qualityOfLife: 'preserved', training: 'adequate'};
  const u = uncertaintyFor({age: '34', values: Object.fromEntries(Object.entries(all).filter(([k]) => k !== 'age'))});
  assert.equal(u.reliable, true); assert.deepEqual(u.pending.sort(), ['socioeconomic']); assert.deepEqual(u.levels, ['P3']);
  const none = uncertaintyFor({age: '', values: {}}); assert.equal(none.reliable, false); assert.ok(none.reason);
});
test('la asignación directa se respeta: con embarazo confirmado el nivel posible es P1', () => {
  const u = uncertaintyFor({age: '30', values: {reproductive: 'yes', severity: 'mild', progression: 'stable', crises: 'no', psychiatric: 'no', nonPsychiatric: 'no', careComplexity: 'single', modifyingTreatment: 'none', therapeuticComplexity: 'simple', interactions: 'low', adverseEffects: 'none', adherence: 'good', dependency: 'independent', qualityOfLife: 'preserved', training: 'adequate'}});
  assert.deepEqual(u.levels, ['P1']);
});
test('la entrevista excluye lo ya decidido por el profesional', () => {
  const r = run('Paciente en seguimiento.');
  assert.ok(interviewFor(r.interview, []).some(i => i.variableId === 'adherence'));
  assert.ok(!interviewFor(r.interview, ['adherence']).some(i => i.variableId === 'adherence'));
});
test('el puente no usa red, almacenamiento, consola ni reloj', () => {
  const src = fs.readFileSync(new URL('../src/extractor-bridge.js', import.meta.url), 'utf8');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|console\.|new Date\(|Date\.now/.test(src));
});
