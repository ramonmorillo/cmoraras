// Motor clínico determinista de SIAF-CMO Enfermedades Raras.
// No contiene constantes clínicas: todas proceden de src/model/raras-model.js (fuente única, trazable al documento).
// Reutiliza la arquitectura de la herramienta de referencia SIAF-CMO (calculate/normalizeCase/finalizeCase/actionCatalog), adaptada a
// variables ordinales con varias opciones, a una variable de asignación directa y a una variable informativa.
import {MODEL, DIMENSIONS, VARIABLES, THRESHOLDS, MAX_SCORE, ACTIONS, ACTION_GROUPS, PRIORITY_LABELS, PERIODICITY_TEXT, OVERRIDE_TEXT, DISEASE_GROUPS, DISEASE_SUGGESTIONS} from './model/raras-model.js';

export {MODEL, DIMENSIONS, VARIABLES, THRESHOLDS, MAX_SCORE, ACTIONS, ACTION_GROUPS, PRIORITY_LABELS, PERIODICITY_TEXT, OVERRIDE_TEXT, DISEASE_GROUPS, DISEASE_SUGGESTIONS};
export const VERSION = '1.0.0';
export const VERSION_DATE = 'diciembre de 2026';
export const APP_ID = 'siaf-cmo-raras';
export const EXPORT_SCHEMA = 'siaf-cmo-raras-v1';
export const CASE_SCHEMA_VERSION = 1;

const PRIORITY_RANK = {P1: 1, P2: 2, P3: 3};
const LEVELS_FOR = {P1: ['P3', 'P2', 'P1'], P2: ['P3', 'P2'], P3: ['P3']};
export const variableById = id => VARIABLES.find(v => v.id === id);
const AGE = variableById('age');
export const AGE_RANGE = AGE.range;
export const SCORING = VARIABLES.filter(v => v.kind !== 'info');
export const maxPointsOf = v => v.kind === 'age' ? Math.max(...v.bands.map(b => b.points)) : v.kind === 'weighted' ? Math.max(...v.options.map(o => o.points)) : 0;

/** Edad en años cumplidos (entero 0–120). Devuelve null si está vacía, no es un número o queda fuera de rango. */
export function parseAge(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim().replace(',', '.');
  if (text === '') return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < AGE_RANGE.min || n > AGE_RANGE.max) return null;
  return Math.floor(n);
}
export const ageBand = years => AGE.bands.find(b => years <= b.max);

/** Puntuación de una variable. La ausencia de dato es SIEMPRE «pendiente» (nunca «No» ni 0 por defecto). */
export function scoreVariable(v, form = {}) {
  if (v.kind === 'age') {
    const years = parseAge(form.age);
    if (years === null) return {pending: true, points: 0, response: 'Pendiente: edad no registrada o fuera de rango (0–120)'};
    const band = ageBand(years);
    const out = {points: band.points, response: `${years} años · ${band.label}`, optionId: band.label};
    if (String(form.age).trim().replace(',', '.') !== String(years)) out.review = `Edad registrada (${form.age}) convertida a años cumplidos (${years}).`;
    return out;
  }
  const value = form.values?.[v.id];
  const option = v.options.find(o => o.id === value);
  if (!option) return {pending: true, points: 0, response: 'Pendiente'};
  const out = {points: v.kind === 'weighted' ? option.points : 0, response: option.label, optionId: option.id};
  if (v.kind === 'info') out.informative = true;
  if (v.kind === 'direct' && v.autoPriority?.option === option.id) out.auto = v.autoPriority.label;
  return out;
}

/** Puntos de corte (p. 18): ≥22 → P1; 17–21 → P2; ≤16 → P3. */
export const priorityFromScore = total => total >= THRESHOLDS.P1 ? 'P1' : total >= THRESHOLDS.P2 ? 'P2' : 'P3';

/** Modificación profesional: prioridad reconocida, motivo y justificación explícita (≥12 caracteres). */
export const JUSTIFICATION_MIN = 12;
export const REINFORCED_JUSTIFICATION_MIN = 40; // descenso de nivel: no contemplado expresamente en el documento (decisión CP-04)
export const lowersPriority = (o, calculated) => Boolean(o && calculated && PRIORITY_RANK[o.priority] > PRIORITY_RANK[calculated]);
export function overrideIsValid(o, calculated = null) {
  if (!(o && PRIORITY_RANK[o.priority] && typeof o.motive === 'string' && o.motive.trim().length > 0 && typeof o.justification === 'string')) return false;
  const min = lowersPriority(o, calculated) ? REINFORCED_JUSTIFICATION_MIN : JUSTIFICATION_MIN;
  return o.justification.trim().length >= min;
}

export function calculate(form = {}) {
  const details = VARIABLES.map(v => ({variable: v, ...scoreVariable(v, form)}));
  const scoringPending = details.filter(d => d.pending && d.variable.kind !== 'info');
  const infoPending = details.filter(d => d.pending && d.variable.kind === 'info');
  const subtotals = Object.fromEntries(Object.keys(DIMENSIONS).map(k => [k, 0]));
  details.forEach(d => { subtotals[d.variable.dim] += d.points; });
  const total = Object.values(subtotals).reduce((a, b) => a + b, 0);
  const autos = details.filter(d => d.auto).map(d => d.auto);
  const scorePriority = priorityFromScore(total);
  const calculatedPriority = autos.length ? 'P1' : scorePriority;
  // Rango alcanzable con las variables pendientes (aritmética del propio modelo, sin reglas nuevas).
  const maxPossibleTotal = total + scoringPending.reduce((a, d) => a + maxPointsOf(d.variable), 0);
  const autoPossible = scoringPending.some(d => d.variable.kind === 'direct');
  const maxPossiblePriority = autos.length || autoPossible || priorityFromScore(maxPossibleTotal) === 'P1' ? 'P1' : priorityFromScore(maxPossibleTotal);
  const pending = scoringPending.length > 0;
  const override = overrideIsValid(form.override, calculatedPriority) && form.override.priority !== calculatedPriority ? {...form.override} : null;
  const finalPriority = override?.priority || calculatedPriority;
  const direction = override ? (PRIORITY_RANK[override.priority] < PRIORITY_RANK[calculatedPriority] ? 'up' : PRIORITY_RANK[override.priority] > PRIORITY_RANK[calculatedPriority] ? 'down' : 'same') : null;
  const reviews = details.filter(d => d.review).map(d => d.review);
  const result = {
    details, subtotals, total, maxScore: MAX_SCORE, scorePriority, calculatedPriority, finalPriority,
    automaticCauses: autos, pending, pendingCount: scoringPending.length, pendingIds: scoringPending.map(d => d.variable.id),
    informativePending: infoPending.map(d => d.variable.id),
    maxPossibleTotal, maxPossiblePriority, priorityMayChange: pending && maxPossiblePriority !== calculatedPriority,
    override, overrideDirection: direction, overrideLowers: direction === 'down', overrideLowersAutomatic: direction === 'down' && autos.length > 0,
    reviews, applicable: true
  };
  result.explanation = explain(result);
  return result;
}

/** Explicación comprensible y trazable del resultado (sin reglas adicionales). */
export function explain(r) {
  const dims = Object.entries(r.subtotals).map(([k, v]) => `${DIMENSIONS[k].short} ${v}/${DIMENSIONS[k].max}`).join('; ');
  const parts = [`Puntuación ${r.total}/${MAX_SCORE} (${dims}).`];
  parts.push(`Por puntuación corresponde ${PRIORITY_LABELS[r.scorePriority]} (cortes: ≥${THRESHOLDS.P1} Prioridad 1; ${THRESHOLDS.P2}–${THRESHOLDS.P1 - 1} Prioridad 2; ≤${THRESHOLDS.P2 - 1} Prioridad 3).`);
  if (r.automaticCauses.length) parts.push(`Criterio de asignación directa activado: ${r.automaticCauses.join('; ')} → Prioridad 1 independientemente de la puntuación.`);
  if (r.pending) parts.push(r.priorityMayChange
    ? `${r.pendingCount} variable(s) pendiente(s): la puntuación podría llegar a ${r.maxPossibleTotal}/${MAX_SCORE} y la prioridad a ${PRIORITY_LABELS[r.maxPossiblePriority]}. Resultado provisional.`
    : `${r.pendingCount} variable(s) pendiente(s) que no modificarían la prioridad con los datos actuales. Resultado provisional hasta completarlas.`);
  if (r.override) parts.push(`Modificada por criterio profesional a ${PRIORITY_LABELS[r.override.priority]}${r.overrideLowers ? ' (descenso de nivel: no contemplado expresamente en el documento)' : ''}.`);
  return parts.join(' ');
}

// ---------------------------------------------------------------------------------------------
// Actuaciones (acumulativas, p. 20). Identificador estable = posición en ACTIONS.
export const actionId = index => `act-${index}`;
export function actionCatalog(priority) {
  const levels = LEVELS_FOR[priority] || LEVELS_FOR.P3;
  return ACTIONS.map((a, index) => ({id: actionId(index), group: a.group, groupLabel: ACTION_GROUPS[a.group], level: a.level, label: a.label}))
    .filter(a => levels.includes(a.level));
}
export function actionsFor(priority) {
  const catalog = actionCatalog(priority);
  return Object.fromEntries(Object.entries(ACTION_GROUPS).map(([k, label]) => [k, {label, items: catalog.filter(a => a.group === k).map(a => a.label)}]));
}
export const INTERVENTION_STATUSES = Object.freeze({recommended: 'Pendiente de valoración', done: 'Realizada', planned: 'Planificada', not_applicable: 'No procede'});

// ---------------------------------------------------------------------------------------------
// Normalización (formulario, almacenamiento local e importación). Descarta lo no reconocido, que queda pendiente.
export function validateClinicalValue(v, value) {
  if (!v || v.kind === 'age') return false;
  return v.options.some(o => o.id === value);
}
const cleanText = (value, max = 200) => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max) : '';
const knownGroups = new Set(DISEASE_GROUPS.map(g => g[0]));

export function normalizeCase(form = {}) {
  const values = {};
  for (const [id, value] of Object.entries(form.values || {})) { const v = variableById(id); if (validateClinicalValue(v, value)) values[id] = value; }
  const interventions = {};
  for (const [id, status] of Object.entries(form.interventions || {})) {
    const m = /^act-(\d{1,3})$/.exec(id);
    if (m && Number(m[1]) < ACTIONS.length && INTERVENTION_STATUSES[status] && status !== 'recommended') interventions[id] = status;
  }
  const provenance = {};
  for (const [id, p] of Object.entries(form.provenance || {})) {
    const known = id === 'age' ? parseAge(form.age) !== null : Boolean(values[id]);
    if (variableById(id) && known && p && typeof p === 'object' && ['confirmed', 'edited'].includes(p.decision)) provenance[id] = {source: 'extractor', decision: p.decision, rule: cleanText(p.rule, 200), at: cleanText(p.at, 30)};
  }
  const plan = {
    nextReview: /^\d{4}-\d{2}-\d{2}$/.test(form.plan?.nextReview || '') ? form.plan.nextReview : '',
    notes: cleanText(form.plan?.notes, 2000), agreements: cleanText(form.plan?.agreements, 2000)
  };
  const o = form.override && typeof form.override === 'object' ? form.override : null;
  const override = o ? {priority: PRIORITY_RANK[o.priority] ? o.priority : '', motive: cleanText(o.motive), justification: cleanText(o.justification, 2000), ...(typeof o.date === 'string' ? {date: cleanText(o.date, 30)} : {})} : null;
  const age = typeof form.age === 'number' ? (Number.isFinite(form.age) ? String(form.age) : '') : typeof form.age === 'string' ? form.age.trim().slice(0, 6) : '';
  return {
    ...(typeof form.id === 'string' ? {id: cleanText(form.id, 80)} : {}),
    schemaVersion: CASE_SCHEMA_VERSION, modelId: MODEL.id, modelVersion: MODEL.version,
    hospital: cleanText(form.hospital), pharmacist: cleanText(form.pharmacist), pseudoId: cleanText(form.pseudoId, 60),
    disease: {
      name: cleanText(form.disease?.name, 160),
      group: knownGroups.has(form.disease?.group) ? form.disease.group : '',
      diagnosis: ['confirmed', 'suspected'].includes(form.disease?.diagnosis) ? form.disease.diagnosis : ''
    },
    age, values, interventions, provenance, plan, override,
    entryMode: ['manual', 'assisted'].includes(form.entryMode) ? form.entryMode : 'manual',
    status: ['draft', 'completed', 'provisional'].includes(form.status) ? form.status : 'draft',
    completedAt: typeof form.completedAt === 'string' ? cleanText(form.completedAt, 40) : null,
    validatedResult: form.validatedResult && typeof form.validatedResult === 'object' ? {
      total: Number(form.validatedResult.total) || 0,
      calculatedPriority: PRIORITY_RANK[form.validatedResult.calculatedPriority] ? form.validatedResult.calculatedPriority : '',
      finalPriority: PRIORITY_RANK[form.validatedResult.finalPriority] ? form.validatedResult.finalPriority : ''
    } : null,
    outdated: form.outdated === true,
    updatedAt: typeof form.updatedAt === 'string' ? cleanText(form.updatedAt, 40) : undefined
  };
}

/** Valida la estratificación: conserva el resultado del algoritmo en el momento de validar. */
export function finalizeCase(form, status = 'completed') {
  const f = normalizeCase(form);
  const r = calculate(f);
  if (f.override?.priority && overrideIsValid(f.override, r.calculatedPriority) && !f.override.date) f.override.date = new Date().toISOString();
  return {...f, status, completedAt: new Date().toISOString(), outdated: false, validatedResult: {total: r.total, calculatedPriority: r.calculatedPriority, finalPriority: r.finalPriority}};
}

// ---------------------------------------------------------------------------------------------
// Exportación e importación JSON (identificador de modelo y versión de esquema).
export function exportCase(form) {
  return JSON.stringify({schema: EXPORT_SCHEMA, app: APP_ID, appVersion: VERSION, modelId: MODEL.id, modelVersion: MODEL.version, schemaVersion: CASE_SCHEMA_VERSION, exportedAt: new Date().toISOString(), form: normalizeCase(form)}, null, 2);
}
export function importCase(json, {maxBytes = 500_000} = {}) {
  if (typeof json !== 'string' || !json.trim()) throw new Error('El fichero está vacío.');
  if (json.length > maxBytes) throw new Error('El fichero es demasiado grande.');
  let d;
  try { d = JSON.parse(json); } catch { throw new Error('El fichero no es un JSON válido.'); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Formato no reconocido.');
  if (d.schema !== EXPORT_SCHEMA) throw new Error(/^siaf-cmo-/.test(String(d.schema || '')) || d.schema === 'cmo-export/1' ? 'El fichero procede de otra herramienta o modelo CMO: no es compatible con CMO Enfermedades Raras.' : 'Esquema no compatible.');
  if (d.modelId !== MODEL.id) throw new Error('El fichero corresponde a otro modelo clínico.');
  if (Number(d.schemaVersion) > CASE_SCHEMA_VERSION) throw new Error('El fichero procede de una versión posterior de la herramienta.');
  if (!d.form || typeof d.form !== 'object' || Array.isArray(d.form)) throw new Error('El fichero no contiene un caso.');
  const form = normalizeCase(d.form);
  delete form.id; // un caso importado se guarda como caso nuevo
  return form;
}

/** Celda CSV con protección frente a fórmulas (=, +, -, @, tabulador, retorno). */
export const csvCell = value => { let text = String(value ?? ''); if (/^[=+\-@\t\r]/.test(text)) text = "'" + text; return `"${text.replace(/"/g, '""')}"`; };
export function toCSV(result, form = {}) {
  const f = normalizeCase(form);
  const head = ['Centro', 'Farmacéutico/a', 'Identificador seudonimizado', 'Código', 'Dimensión', 'Variable', 'Respuesta', 'Puntos', 'Estado', 'Procedencia'];
  const rows = result.details.map(d => [f.hospital, f.pharmacist, f.pseudoId, d.variable.code, DIMENSIONS[d.variable.dim].short, d.variable.label, d.response,
    d.variable.kind === 'info' ? 'NA' : d.variable.kind === 'direct' ? (d.auto ? 'Prioridad 1' : '0') : d.points, d.pending ? 'Pendiente' : 'Completada', f.provenance[d.variable.id] ? 'Asistida (confirmada)' : (d.pending ? '' : 'Manual')]);
  const summary = [
    [f.hospital, f.pharmacist, f.pseudoId, 'TOTAL', '', 'Puntuación total', `${result.total}/${MAX_SCORE}`, result.total, result.pending ? 'Provisional' : 'Completa', ''],
    [f.hospital, f.pharmacist, f.pseudoId, 'PRIORIDAD', '', 'Prioridad calculada / final', `${PRIORITY_LABELS[result.calculatedPriority]} / ${PRIORITY_LABELS[result.finalPriority]}`, '', '', '']
  ];
  return [head, ...rows, ...summary].map(r => r.map(csvCell).join(';')).join('\r\n');
}
