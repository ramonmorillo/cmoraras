// Pruebas del motor clínico. Los valores esperados se han transcrito A MANO desde el documento fuente
// (Tablas 1–7 y texto de pp. 11, 18–20; páginas impresas), sin usar el motor ni la configuración para generarlos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate, normalizeCase, finalizeCase, actionCatalog, overrideIsValid, priorityFromScore, VARIABLES, PERIODICITY_TEXT, MAX_SCORE} from '../src/clinical.js';

// Puntuaciones del documento por variable y opción (transcripción independiente).
const DOC_POINTS = {
  severity: {mild: 0, moderate: 1, severe: 2},                       // Tabla 2, p. 13
  progression: {stable: 0, slow: 1, rapid: 3},                       // Tabla 2, p. 13
  crises: {no: 0, yes: 2},                                           // Tabla 2, p. 13
  psychiatric: {no: 0, mild: 1, high: 2},                            // Tabla 2, pp. 13–14
  nonPsychiatric: {no: 0, mild: 1, moderate: 2},                     // Tabla 2, p. 14
  careComplexity: {single: 0, multi: 1, high: 2},                    // Tabla 2, pp. 14–15
  modifyingTreatment: {none: 0, standard: 1, close: 2},              // Tabla 3, p. 15
  therapeuticComplexity: {simple: 0, moderate: 2, high: 4},          // Tabla 3, pp. 15–16
  interactions: {low: 0, high: 2},                                   // Tabla 3, p. 16
  adverseEffects: {none: 0, mild: 1, severe: 3},                     // Tabla 3, p. 16
  adherence: {good: 0, suboptimal: 2, poor: 3},                      // Tabla 3, p. 16
  dependency: {independent: 0, moderate: 2, high: 3},                // Tabla 4, p. 17
  qualityOfLife: {preserved: 0, moderate: 1, severe: 3},             // Tabla 4, p. 17
  training: {adequate: 0, difficulties: 3},                          // Tabla 4, p. 17
  socioeconomic: {favorable: 0, unfavorable: 2}                      // Tabla 4, pp. 17–18
};
const DOC_AGE = [[0, 4], [1, 4], [2, 4], [3, 2], [11, 2], [12, 3], [17, 3], [18, 0], [60, 0], [61, 1], [95, 1], [120, 1]]; // Tabla 1, p. 12
const MIN_VALUES = {reproductive: 'no', severity: 'mild', progression: 'stable', crises: 'no', psychiatric: 'no', nonPsychiatric: 'no', careComplexity: 'single', modifyingTreatment: 'none', therapeuticComplexity: 'simple', interactions: 'low', adverseEffects: 'none', adherence: 'good', dependency: 'independent', qualityOfLife: 'preserved', training: 'adequate', socioeconomic: 'favorable', digitalSkills: 'sufficient'};
const MAX_VALUES = {...MIN_VALUES, severity: 'severe', progression: 'rapid', crises: 'yes', psychiatric: 'high', nonPsychiatric: 'moderate', careComplexity: 'high', modifyingTreatment: 'close', therapeuticComplexity: 'high', interactions: 'high', adverseEffects: 'severe', adherence: 'poor', dependency: 'high', qualityOfLife: 'severe', training: 'difficulties', socioeconomic: 'unfavorable'};
const caseWith = (values, age = 30, extra = {}) => normalizeCase({hospital: 'H', pharmacist: 'F', age: String(age), values, ...extra});

test('estructura: 18 variables (1 asignación directa, 16 ponderadas incl. edad, 1 informativa) y máximo 42 (p. 11, 18)', () => {
  assert.equal(VARIABLES.length, 18);
  assert.equal(VARIABLES.filter(v => v.kind === 'direct').length, 1);
  assert.equal(VARIABLES.filter(v => v.kind === 'info').length, 1);
  assert.equal(VARIABLES.filter(v => v.kind === 'weighted' || v.kind === 'age').length, 16);
  assert.equal(MAX_SCORE, 42);
});

test('puntuación mínima: 0 puntos → Prioridad 3, definitiva', () => {
  const r = calculate(caseWith(MIN_VALUES, 30));
  assert.equal(r.total, 0); assert.equal(r.calculatedPriority, 'P3'); assert.equal(r.pending, false);
});

test('puntuación máxima alcanzable: 42 puntos (4+13+14+11) → Prioridad 1', () => {
  const r = calculate(caseWith(MAX_VALUES, 1));
  assert.equal(r.total, 42);
  assert.deepEqual(r.subtotals, {demographic: 4, clinical: 13, pharmacotherapeutic: 14, social: 11});
  assert.equal(r.calculatedPriority, 'P1');
});

test('cada variable y cada opción de respuesta puntúa según el documento', () => {
  for (const [id, options] of Object.entries(DOC_POINTS)) for (const [opt, points] of Object.entries(options)) {
    const r = calculate(caseWith({...MIN_VALUES, [id]: opt}, 30));
    assert.equal(r.total, points, `${id}=${opt}`);
  }
});

test('edad: tramos de la Tabla 1 en años cumplidos, incluidos los límites', () => {
  for (const [age, points] of DOC_AGE) assert.equal(calculate(caseWith(MIN_VALUES, age)).total, points, `${age} años`);
  assert.equal(calculate(caseWith(MIN_VALUES, '2.9')).total, 4, '2 años y 11 meses = 2 años cumplidos');
  assert.ok(calculate(caseWith(MIN_VALUES, '2.9')).reviews.length, 'aviso de conversión a años cumplidos');
});

test('edad ausente o fuera de rango queda pendiente (nunca 0)', () => {
  for (const age of ['', 'abc', '-1', '121']) { const r = calculate(caseWith(MIN_VALUES, age)); assert.ok(r.pendingIds.includes('age'), age); }
});

test('puntos de corte (p. 18): 16→P3, 17→P2, 21→P2, 22→P1', () => {
  assert.equal(priorityFromScore(16), 'P3'); assert.equal(priorityFromScore(17), 'P2');
  assert.equal(priorityFromScore(21), 'P2'); assert.equal(priorityFromScore(22), 'P1');
  // Casos completos construidos a mano:
  const p16 = {...MIN_VALUES, therapeuticComplexity: 'high', adverseEffects: 'severe', adherence: 'poor', dependency: 'high', qualityOfLife: 'severe'}; // 4+3+3+3+3 = 16
  const p17 = {...p16, severity: 'moderate'};                                    // 17
  const p21 = {...p17, crises: 'yes', careComplexity: 'high'};                   // 21
  const p22 = {...p21, psychiatric: 'mild'};                                     // 22
  for (const [vals, total, prio] of [[p16, 16, 'P3'], [p17, 17, 'P2'], [p21, 21, 'P2'], [p22, 22, 'P1']]) {
    const r = calculate(caseWith(vals, 30)); assert.equal(r.total, total); assert.equal(r.calculatedPriority, prio);
  }
});

test('asignación directa: situación reproductiva → Prioridad 1 con independencia de la puntuación (p. 19), sin sumar puntos', () => {
  const r = calculate(caseWith({...MIN_VALUES, reproductive: 'yes'}, 30));
  assert.equal(r.total, 0); assert.equal(r.scorePriority, 'P3'); assert.equal(r.calculatedPriority, 'P1');
  assert.equal(r.automaticCauses.length, 1);
  const r2 = calculate(caseWith({...MAX_VALUES, reproductive: 'yes'}, 30)); // excepción + puntuación alta: sigue P1
  assert.equal(r2.calculatedPriority, 'P1');
});

test('variable informativa (competencias digitales): no puntúa ni cambia la prioridad ni hace provisional el resultado', () => {
  const a = calculate(caseWith({...MIN_VALUES, digitalSkills: 'difficulties'}, 30));
  const b = calculate(caseWith({...MIN_VALUES, digitalSkills: 'sufficient'}, 30));
  const {digitalSkills, ...noInfo} = MIN_VALUES; void digitalSkills;
  const c = calculate(caseWith(noInfo, 30));
  assert.equal(a.total, 0); assert.equal(b.total, 0); assert.equal(c.total, 0);
  assert.equal(c.pending, false); assert.deepEqual(c.informativePending, ['digitalSkills']);
});

test('datos incompletos: pendiente ≠ No; rango alcanzable y advertencia de cambio de nivel', () => {
  const {severity, adherence, ...partial} = MIN_VALUES; void severity; void adherence;
  const r = calculate(caseWith(partial, 30));
  assert.equal(r.pending, true); assert.equal(r.pendingCount, 2);
  assert.equal(r.maxPossibleTotal, 5); assert.equal(r.priorityMayChange, false);
  const {reproductive, ...noRepro} = MIN_VALUES; void reproductive;
  const r2 = calculate(caseWith(noRepro, 30));
  assert.equal(r2.maxPossiblePriority, 'P1', 'situación reproductiva pendiente puede llevar a P1'); assert.equal(r2.priorityMayChange, true);
  const empty = calculate(normalizeCase({}));
  assert.equal(empty.pendingCount, 17); assert.equal(empty.total, 0); assert.equal(empty.maxPossibleTotal, 42);
});

test('valores no reconocidos se descartan y quedan pendientes', () => {
  const r = calculate(caseWith({...MIN_VALUES, severity: 'yes', adherence: 'muy mala'}, 30));
  assert.deepEqual(r.pendingIds.sort(), ['adherence', 'severity']);
});

test('modificación manual: requiere motivo y justificación; subir ≥12 caracteres, bajar ≥40 (justificación reforzada)', () => {
  const f = caseWith({...MIN_VALUES}, 30);
  assert.equal(overrideIsValid({priority: 'P1', motive: '', justification: 'justificación suficiente'}, 'P3'), false);
  assert.equal(overrideIsValid({priority: 'P1', motive: 'Clínico', justification: 'corta'}, 'P3'), false);
  const up = calculate({...f, override: {priority: 'P1', motive: 'Clínico', justification: 'Inicio de terapia avanzada inminente'}});
  assert.equal(up.calculatedPriority, 'P3'); assert.equal(up.finalPriority, 'P1'); assert.equal(up.overrideDirection, 'up');
  const p1 = caseWith({...MIN_VALUES, reproductive: 'yes'}, 30);
  const downShort = calculate({...p1, override: {priority: 'P3', motive: 'Otro', justification: 'Texto de 20 caracter'}});
  assert.equal(downShort.finalPriority, 'P1', 'descenso sin justificación reforzada no se aplica');
  const down = calculate({...p1, override: {priority: 'P3', motive: 'Otro', justification: 'Justificación reforzada y documentada del descenso de nivel asistencial.'}});
  assert.equal(down.finalPriority, 'P3'); assert.equal(down.calculatedPriority, 'P1'); assert.equal(down.overrideLowersAutomatic, true);
});

test('validación: conserva el resultado del algoritmo; modificar datos exige revalidar (recalcula)', () => {
  const v = finalizeCase(caseWith({...MIN_VALUES}, 30, {override: {priority: 'P2', motive: 'Clínico', justification: 'Cambio de tratamiento previsto'}}));
  assert.deepEqual(v.validatedResult, {total: 0, calculatedPriority: 'P3', finalPriority: 'P2'});
  assert.ok(v.override.date);
  const edited = normalizeCase({...v, values: {...v.values, crises: 'yes'}, outdated: true});
  const r = calculate(edited); assert.equal(r.total, 2); assert.equal(edited.outdated, true);
});

test('actuaciones acumulativas (p. 20): P3=23 (Tabla 5), P2=23+16 (Tabla 6), P1=39+15 (Tabla 7)', () => {
  assert.equal(actionCatalog('P3').length, 23);
  assert.equal(actionCatalog('P2').length, 39);
  assert.equal(actionCatalog('P1').length, 54);
  const ids = p => actionCatalog(p).map(a => a.id);
  assert.ok(ids('P3').every(id => ids('P2').includes(id)) && ids('P2').every(id => ids('P1').includes(id)));
  assert.ok(actionCatalog('P3').every(a => a.level === 'P3'));
});

test('correspondencia prioridad final → actuaciones: la modificación profesional cambia el catálogo', () => {
  const f = caseWith({...MIN_VALUES}, 30, {override: {priority: 'P1', motive: 'Clínico', justification: 'Situación clínica puntual relevante'}});
  assert.equal(actionCatalog(calculate(f).finalPriority).length, 54);
});

test('periodicidad: única para todos los niveles (p. 20), sin frecuencias inventadas por nivel', () => {
  assert.match(PERIODICITY_TEXT, /anual/); assert.match(PERIODICITY_TEXT, /dosis o la posología/);
  assert.doesNotMatch(PERIODICITY_TEXT, /cada \d+ ?[–-]? ?\d* meses/);
});
