// Pruebas del analizador local con historias clínicas FICTICIAS.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {analyzeText, detectDisease, proposalToForm, NETWORK_FREE} from '../src/extractor.js';
import {calculate, normalizeCase} from '../src/clinical.js';
import {CASES} from './fixtures/cases.js';

const item = (text, id) => analyzeText(text).items.find(i => i.variableId === id);
const FIRM = new Set(['detectado', 'ausencia_explicita']);

test('devuelve una entrada por cada una de las 18 variables; sin texto todo queda «no mencionado» (desconocido)', () => {
  const r = analyzeText('');
  assert.equal(r.items.length, 18);
  assert.ok(r.items.every(i => i.status === 'no_mencionado' && i.proposal === 'pending'));
});

test('casos sintéticos: ninguna propuesta firme contradice el valor clínico de referencia', () => {
  for (const [name, c] of Object.entries(CASES)) for (const i of analyzeText(c.text).items) {
    if (!FIRM.has(i.status)) continue;
    const got = i.proposal === 'set_age' ? String(i.value) : i.proposal;
    assert.equal(got, i.variableId === 'age' ? c.age : c.values[i.variableId], `${name}: ${i.variableId}`);
  }
});

test('equivalencia manual / asistida: confirmadas las propuestas y corregidas las dudosas, el resultado es idéntico', () => {
  for (const [name, c] of Object.entries(CASES)) {
    const manual = calculate(normalizeCase({age: c.age, values: c.values}));
    const assisted = {values: {}, age: ''};
    for (const i of analyzeText(c.text).items) {
      // Propuesta firme: el profesional la acepta. Dudosa / no mencionada: el profesional la completa (como en la interfaz).
      const accepted = FIRM.has(i.status) ? proposalToForm(i) : (i.variableId === 'age' ? {age: c.age} : {values: {[i.variableId]: c.values[i.variableId]}});
      Object.assign(assisted.values, accepted.values || {}); if (accepted.age) assisted.age = accepted.age;
    }
    const r = calculate(normalizeCase(assisted));
    assert.equal(r.total, manual.total, name); assert.equal(r.calculatedPriority, manual.calculatedPriority, name);
    assert.equal(r.total, c.expected.total, `${name}: total esperado (cálculo manual)`); assert.equal(r.calculatedPriority, c.expected.priority, name);
    assert.deepEqual(r.subtotals, c.expected.subtotals, name);
  }
});

test('negaciones', () => {
  assert.equal(item('No presenta mala adherencia.', 'adherence').status, 'dudoso');
  assert.equal(item('Sin antecedentes psiquiátricos.', 'psychiatric').proposal, 'no');
  assert.equal(item('Sin efectos adversos.', 'adverseEffects').proposal, 'none');
  assert.equal(item('Sin interacciones relevantes.', 'interactions').proposal, 'low');
  assert.equal(item('No se descarta progresión rápida.', 'progression').status, 'dudoso');
});

test('contradicciones: evidencias incompatibles → contradictorio, sin propuesta', () => {
  const i = item('Buena adherencia según la madre. Mala adherencia según registro de dispensación.', 'adherence');
  assert.equal(i.status, 'contradictorio'); assert.equal(i.proposal, 'pending');
  assert.equal(item('Paciente de 45 años. Edad: 54.', 'age').status, 'contradictorio');
});

test('abreviaturas clínicas (HTA, ABVD, RAM, CSUR, DM2, TES)', () => {
  assert.equal(item('HTA controlada.', 'nonPsychiatric').proposal, 'mild');
  assert.equal(item('DM2 en tratamiento.', 'nonPsychiatric').status, 'dudoso');
  assert.equal(item('Independiente para ABVD.', 'dependency').proposal, 'independent');
  assert.equal(item('RAM grave por TES: anafilaxia.', 'adverseEffects').proposal, 'severe');
  assert.equal(item('Seguimiento en CSUR.', 'careComplexity').proposal, 'high');
  assert.equal(item('En TES con revisiones cada 2 meses.', 'modifyingTreatment').proposal, 'close');
});

test('datos ausentes: el diagnóstico de enfermedad rara no genera propuestas de gravedad, dependencia, complejidad, adherencia ni sociales', () => {
  const r = analyzeText('Mujer de 40 años con atrofia muscular espinal, distrofia muscular de Duchenne y síndrome de Alagille.');
  for (const id of ['severity', 'progression', 'crises', 'careComplexity', 'modifyingTreatment', 'therapeuticComplexity', 'adherence', 'dependency', 'qualityOfLife', 'training', 'socioeconomic', 'digitalSkills'])
    assert.equal(r.items.find(i => i.variableId === id).status, 'no_mencionado', id);
  assert.equal(r.items.find(i => i.variableId === 'reproductive').status, 'no_mencionado', 'ser mujer no implica situación reproductiva');
});

test('antecedentes familiares: no atribuibles al paciente', () => {
  assert.equal(item('Antecedentes familiares: madre con depresión grave.', 'psychiatric').status, 'no_atribuible');
  assert.equal(item('Padre con HTA.', 'nonPsychiatric').status, 'no_atribuible');
  // En formación y situación social sí cuenta el cuidador (paciente/cuidador, Tabla 4).
  assert.equal(item('Madre cuidadora con barrera idiomática.', 'training').proposal, 'difficulties');
});

test('tratamientos suspendidos y antecedentes: no se proponen como actuales', () => {
  const i = item('Metotrexato suspendido en 2019 por toxicidad grave.', 'adverseEffects');
  assert.equal(i.status, 'dudoso'); assert.match(i.rule, /suspendido|antecedente|previo/);
  assert.equal(item('Recibió agalsidasa, suspendida por decisión del paciente.', 'modifyingTreatment').status, 'dudoso');
  assert.equal(item('Embarazos previos sin incidencias.', 'reproductive').status, 'dudoso');
});

test('temporalidad de crisis: sin periodo explícito requiere revisión; en el último año se propone', () => {
  assert.equal(item('Crisis hiperamoniémica en 2019.', 'crises').status, 'dudoso');
  assert.equal(item('Dos ingresos en el último año por descompensación metabólica.', 'crises').proposal, 'yes');
  assert.equal(item('Sin descompensaciones en el último año.', 'crises').proposal, 'no');
  assert.equal(item('Sin descompensaciones.', 'crises').status, 'dudoso');
});

test('incertidumbre diagnóstica: sospecha vs confirmado', () => {
  assert.deepEqual(detectDisease('Sospecha de síndrome de Alagille, pendiente de estudio genético.'), [{name: 'Síndrome de Alagille', diagnosis: 'suspected'}]);
  assert.deepEqual(detectDisease('Enfermedad de Fabry confirmada por estudio genético.'), [{name: 'Enfermedad de Fabry', diagnosis: 'confirmed'}]);
  assert.deepEqual(detectDisease('Se descarta enfermedad de Wilson.'), []);
  assert.deepEqual(detectDisease('Hermano con AME.'), []);
  assert.equal(item('Posible comorbilidad: ansiedad.', 'psychiatric').status, 'dudoso');
});

test('valores numéricos y unidades: edad en años y meses, número de medicamentos, periodicidad', () => {
  assert.equal(item('Lactante de 18 meses de edad.', 'age').value, 1);
  assert.equal(item('Paciente de 61 años.', 'age').value, 61);
  assert.equal(item('Toma 11 medicamentos.', 'therapeuticComplexity').proposal, 'high');
  assert.equal(item('Toma 6 fármacos.', 'therapeuticComplexity').proposal, 'moderate');
  assert.equal(item('Toma 3 medicamentos.', 'therapeuticComplexity').status, 'dudoso');
  assert.equal(item('Nusinersen con revisiones cada 8 meses.', 'modifyingTreatment').proposal, 'standard');
  assert.equal(item('EVA de adherencia 70 %.', 'adherence').status, 'dudoso', 'el documento no fija umbrales');
});

test('complejidad: basta una condición de alta complejidad (p. 16), prevalece sobre el recuento', () => {
  assert.equal(item('Toma 6 medicamentos. Dieta hipoproteica estricta.', 'therapeuticComplexity').proposal, 'high');
});

test('situación reproductiva: solo mujeres; lactancia del lactante no se atribuye a la paciente', () => {
  assert.equal(item('Varón de 30 años.', 'reproductive').proposal, 'no');
  assert.equal(item('Lactante de 4 meses que recibe lactancia materna.', 'reproductive').status, 'dudoso');
  assert.equal(item('Mujer de 31 años, embarazada de 20 semanas de gestación.', 'reproductive').proposal, 'yes');
  assert.equal(item('Su pareja está embarazada.', 'reproductive').status, 'no_atribuible');
});

test('historia clínica compleja ficticia: muchas variables, ninguna propuesta firme errónea', () => {
  const text = 'Mujer de 52 años con colangitis... en estudio por colestasis intrahepática genética. Enfermedad grave, progresión lenta. Sin descompensaciones en el último año. Depresión de alto impacto en seguimiento por salud mental. HTA y diabetes. Afectación multisistémica. Ácido ursodesoxicólico con revisiones cada 3 meses. Toma 12 medicamentos. Riesgo alto de interacciones. Sin efectos adversos. Adherencia irregular. Dependencia moderada. Calidad de vida gravemente deteriorada. Vive sola. Sin apoyo familiar. No tiene smartphone.';
  const exp = {severity: 'severe', progression: 'slow', crises: 'no', psychiatric: 'high', careComplexity: 'high', modifyingTreatment: 'close', therapeuticComplexity: 'high', interactions: 'high', adverseEffects: 'none', adherence: 'suboptimal', dependency: 'moderate', qualityOfLife: 'severe', socioeconomic: 'unfavorable', digitalSkills: 'difficulties'};
  const r = analyzeText(text);
  for (const [id, v] of Object.entries(exp)) assert.equal(r.items.find(i => i.variableId === id).proposal, v, id);
  assert.equal(r.items.find(i => i.variableId === 'nonPsychiatric').status, 'dudoso');
  assert.equal(r.items.find(i => i.variableId === 'reproductive').status, 'no_mencionado');
});

test('procesamiento exclusivamente local: sin red ni proveedores de IA en el analizador', () => {
  assert.equal(NETWORK_FREE, true);
  const code = fs.readFileSync(new URL('../src/extractor.js', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /fetch\s*\(|XMLHttpRequest|WebSocket|openai|anthropic|gemini/i);
});
