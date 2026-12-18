import {VERSION, VERSION_DATE, MODEL, DIMENSIONS, MAX_SCORE, PERIODICITY_TEXT, PRIORITY_LABELS, DISEASE_GROUPS, INTERVENTION_STATUSES, actionCatalog} from './clinical.js';
import {detectNeeds} from './workflow.js';

// Estructura ÚNICA del informe: la vista previa, el texto para historia clínica, el TXT, la impresión y el PDF
// se generan a partir de ella (vía el núcleo CMO en src/cmo-ds/), lo que garantiza su coherencia.

export {PRIORITY_LABELS};
export const DISCLAIMER = 'Herramienta de apoyo profesional: no diagnóstica, no prescriptiva, no sustitutiva del juicio clínico, no producto sanitario certificado y pendiente de validación asistencial.';
export const TOOL_NAME = 'SIAF-CMO Enfermedades Raras';
const pad = n => String(n).padStart(2, '0');
const DIAGNOSIS = {confirmed: 'Diagnóstico confirmado', suspected: 'En estudio / sospecha diagnóstica'};

export function formatDate(value, withTime = false) {
  if (!value) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const date = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  return withTime ? `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}` : date;
}

/** El informe solo es exportable con la estratificación validada y sin cambios posteriores. */
export function reportState(form) {
  if (!form.completedAt) return {exportable: false, reason: 'Valide la estratificación en el paso 4 para generar los informes.'};
  if (form.outdated) return {exportable: false, reason: 'Se han modificado datos tras validar la estratificación. Vuelva a validarla en el paso 4.'};
  return {exportable: true, reason: ''};
}

export function buildReport(form, result) {
  const state = reportState(form);
  const pendingLabels = result.details.filter(d => d.pending && d.variable.kind !== 'info').map(d => d.variable.label);
  const needs = detectNeeds(result);
  const flatNeeds = needs.flatMap(g => g.items.map(i => ({...i, dimension: g.dim, dimensionLabel: g.short})));
  const catalog = actionCatalog(result.finalPriority);
  const statusOf = id => form.interventions?.[id] || 'recommended';
  const byStatus = status => catalog.filter(a => statusOf(a.id) === status).map(a => ({group: a.groupLabel, label: a.label}));
  const provisional = form.status === 'provisional' || result.pending;
  const warnings = [];
  if (provisional) {
    warnings.push(`Resultado provisional: ${pendingLabels.length} variable(s) pendiente(s) de valoración (${pendingLabels.join('; ')}).`);
    if (result.priorityMayChange) warnings.push(`Si se completaran las variables pendientes, la puntuación podría alcanzar ${result.maxPossibleTotal}/${MAX_SCORE} y la prioridad podría llegar a ${PRIORITY_LABELS[result.maxPossiblePriority]}.`);
  }
  if (result.informativePending.length) warnings.push('Competencias digitales (variable informativa) no valoradas.');
  result.reviews.forEach(r => warnings.push(r));
  if (result.overrideLowers) warnings.push('La prioridad final es inferior a la calculada: el documento solo contempla expresamente elevar el nivel (p. 20). Justificación profesional documentada.');
  if (result.overrideLowersAutomatic) warnings.push('Se ha disminuido una Prioridad 1 de asignación directa (situación reproductiva).');
  if (form.disease?.group === 'other') warnings.push('Enfermedad no incluida en los cuatro grupos contemplados por la adaptación del modelo (p. 10): aplicar con criterio profesional.');
  if (!form.disease?.name) warnings.push('No se ha registrado la enfermedad rara principal.');

  const diseaseGroup = DISEASE_GROUPS.find(g => g[0] === form.disease?.group)?.[1] || '';
  return {
    exportable: state.exportable,
    blockedReason: state.reason,
    title: 'Atención farmacéutica en enfermedades raras — Modelo CMO',
    tool: `${TOOL_NAME} v${VERSION} (${VERSION_DATE})`,
    toolVersion: VERSION,
    model: {name: MODEL.name, version: MODEL.version, citation: MODEL.citation},
    evaluationDate: formatDate(form.completedAt, true),
    statusLabel: provisional ? 'Provisional' : 'Definitiva',
    validationLabel: !form.completedAt ? 'No validada' : form.outdated ? 'Pendiente de revalidar' : provisional ? 'Validada como provisional' : 'Validada',
    pharmacist: form.pharmacist || '',
    hospital: form.hospital || '',
    patientId: form.pseudoId || '',
    clinical: {
      disease: form.disease?.name || '',
      diseaseGroup,
      diagnosis: DIAGNOSIS[form.disease?.diagnosis] || '',
      age: (() => { const d = result.details.find(x => x.variable.id === 'age'); return d && !d.pending ? `${d.response} (${d.points} p)` : ''; })()
    },
    stratification: {
      total: result.total,
      max: MAX_SCORE,
      subtotals: Object.entries(result.subtotals).map(([k, v]) => ({label: DIMENSIONS[k].label, short: DIMENSIONS[k].short, points: v, max: DIMENSIONS[k].max})),
      scorePriority: PRIORITY_LABELS[result.scorePriority],
      calculatedPriority: PRIORITY_LABELS[result.calculatedPriority],
      finalPriority: PRIORITY_LABELS[result.finalPriority],
      finalPriorityCode: result.finalPriority,
      automaticCauses: result.automaticCauses,
      explanation: result.explanation,
      override: result.override ? {priority: PRIORITY_LABELS[result.override.priority], motive: result.override.motive || '', justification: result.override.justification || '', date: formatDate(result.override.date, true)} : null,
      pending: pendingLabels,
      assistedCount: Object.keys(form.provenance || {}).length
    },
    relevantVariables: result.details.filter(d => !d.pending && (d.points > 0 || d.auto)).map(d => ({id: d.variable.id, dimension: d.variable.dim, dimensionLabel: DIMENSIONS[d.variable.dim].short, label: d.variable.label, response: d.response, points: d.points})),
    needs: flatNeeds,
    pharmacotherapeuticNeeds: flatNeeds.filter(n => n.dimension === 'pharmacotherapeutic'),
    otherNeeds: flatNeeds.filter(n => n.dimension !== 'pharmacotherapeutic'),
    interventions: {done: byStatus('done'), planned: byStatus('planned'), recommended: byStatus('recommended'), notApplicable: byStatus('not_applicable'), notApplicableCount: byStatus('not_applicable').length},
    plan: {periodicity: PERIODICITY_TEXT, nextReview: formatDate(form.plan?.nextReview), notes: form.plan?.notes || '', agreements: form.plan?.agreements || ''},
    warnings,
    disclaimer: DISCLAIMER,
    source: `Modelo: ${MODEL.citation} Implementación digital independiente; no implica aval ni validación de la SEFH.`
  };
}

export {INTERVENTION_STATUSES};
// Texto para historia clínica / TXT: lo genera el núcleo CMO desde esta estructura (ver src/assessment.js).
import {toCoreReport} from './assessment.js';
import {reportToText as coreText, toPlain} from './cmo-ds/cmo-report.js';
export {toPlain};
export const reportToText = r => coreText(toCoreReport(r, {version: VERSION}));
