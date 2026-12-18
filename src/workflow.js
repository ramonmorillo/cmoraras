import {actionCatalog, DIMENSIONS, PERIODICITY_TEXT} from './clinical.js';

/**
 * Necesidades detectadas (paso 5). No añade reglas: según el documento (p. 11), cada estado de variable lleva
 * una puntuación «de acuerdo con su relevancia para identificar las necesidades de AF». Por tanto, una necesidad
 * es una variable confirmada con puntuación > 0, la variable de asignación directa activada o la variable
 * informativa (competencias digitales) con dificultades, que no puntúa pero orienta la atención (p. 18).
 * Las variables farmacoterapéuticas (Tabla 3) se identifican como necesidades farmacoterapéuticas.
 */
export function detectNeeds(result) {
  const groups = Object.entries(DIMENSIONS).map(([dim, d]) => {
    const items = result.details.filter(x => x.variable.dim === dim && !x.pending && (x.points > 0 || x.auto || (x.informative && x.optionId === 'difficulties')))
      .map(x => ({id: x.variable.id, code: x.variable.code, label: x.variable.label, response: x.response, points: x.points, auto: Boolean(x.auto), informative: Boolean(x.informative)}));
    return {dim, label: d.label, short: d.short, pharmacotherapeutic: dim === 'pharmacotherapeutic', subtotal: result.subtotals[dim], max: d.max, items};
  });
  return groups.filter(g => g.items.length);
}

/** Estado de flujo reutilizable (prioridad final → actuaciones acumulativas → seguimiento), sin reglas nuevas. */
export function buildWorkflowState(patientData, stratificationResult) {
  const priority = stratificationResult.finalPriority;
  const catalog = actionCatalog(priority);
  const selectedInterventions = catalog.map(a => {
    const status = patientData.interventions?.[a.id] || 'recommended';
    return {id: a.id, needId: a.group, label: a.label, level: a.level, status, selected: status !== 'not_applicable'};
  });
  return {patientData, stratificationResult, detectedNeeds: detectNeeds(stratificationResult), selectedInterventions, periodicity: PERIODICITY_TEXT};
}
