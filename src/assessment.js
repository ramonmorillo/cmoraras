// Adaptador de SIAF-CMO Enfermedades Raras al informe único del núcleo CMO (src/cmo-ds/cmo-report.js, cmo-report/1).
// No contiene reglas clínicas: traduce la estructura de src/report.js (buildReport) sin recalcular nada.
import {createReport} from './cmo-ds/cmo-report.js';

const levelCode = code => Number(String(code).slice(1)) || null;
const items = list => list.map(({group, label}) => ({group, label}));

export function toCoreInput(report, {version = ''} = {}) {
  const s = report.stratification, c = report.clinical;
  return {
    title: report.title,
    tool: {name: 'SIAF-CMO Enfermedades Raras', version},
    model: {name: report.model.name, version: report.model.version, source: report.source},
    evaluationDate: '',
    status: report.statusLabel === 'Definitiva' ? 'final' : 'provisional',
    hospital: report.hospital, pharmacist: report.pharmacist, patientId: report.patientId,
    context: [
      {label: 'Fecha de evaluación', value: report.evaluationDate},
      {label: 'Enfermedad rara principal', value: c.disease},
      {label: 'Grupo de enfermedad (modelo)', value: c.diseaseGroup},
      {label: 'Situación diagnóstica', value: c.diagnosis},
      {label: 'Edad', value: c.age},
      {label: 'Estado de validación', value: report.validationLabel}
    ],
    stratification: {
      score: s.total, maxScore: s.max,
      subtotals: s.subtotals.map(x => ({label: x.short, points: x.points, max: x.max})),
      calculatedLevel: s.calculatedPriority, finalLevel: s.finalPriority, levelCode: levelCode(s.finalPriorityCode),
      rules: s.automaticCauses.map(a => `Asignación directa a Prioridad 1: ${a}`),
      override: s.override ? {level: s.override.priority, motive: s.override.motive, justification: `${s.override.justification}${s.override.date ? ` (${s.override.date})` : ''}`} : null,
      pending: s.pending, assistedCount: s.assistedCount
    },
    factors: [
      {dimension: '', label: 'Justificación de la prioridad', detail: s.explanation},
      ...report.relevantVariables.map(f => ({dimension: f.dimensionLabel, label: f.label, detail: f.response, points: f.points}))
    ],
    needs: {
      confirmed: report.pharmacotherapeuticNeeds.map(n => ({dimension: n.dimensionLabel, label: n.label, detail: n.response})),
      potential: []
    },
    interventions: {done: items(report.interventions.done), planned: items(report.interventions.planned), recommended: items(report.interventions.recommended), notApplicableCount: report.interventions.notApplicableCount},
    plan: {
      periodicity: report.plan.periodicity, nextReview: report.plan.nextReview,
      notes: [report.plan.notes, report.plan.agreements && `Acuerdos con el paciente o cuidador: ${report.plan.agreements}`].filter(Boolean).join(' · ')
    },
    warnings: [
      ...report.otherNeeds.filter(n => n.informative).map(n => `${n.label}: ${n.response}`),
      ...report.warnings
    ],
    disclaimer: report.disclaimer
  };
}

export const toCoreReport = (report, opts) => createReport(toCoreInput(report, opts));
