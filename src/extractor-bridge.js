// Puente entre el CMO Clinical Extractor (núcleo común) y el panel de revisión profesional de SIAF-CMO Enfermedades Raras.
// Convierte el resultado del núcleo al formato de filas que ya usa el panel (confirmar / corregir / rechazar), sin cambiar
// ninguna decisión clínica: no puntúa, no fija prioridades y no escribe en el formulario. Toda propuesta queda pendiente de validación profesional.
// Privacidad: función pura y local; no guarda el texto, no usa red, almacenamiento ni consola.
import {extract, buildInterview, analyzeUncertainty, EXTRACTOR_VERSION} from './cmo-ds/cmo-clinical-extractor.js';
import {adapter, withCase} from './extractor-adapter.js';
import {analyzeText} from './extractor.js'; // solo para la enfermedad mencionada (informativa, no puntúa)
import {VARIABLES, calculate, parseAge} from './clinical.js';

export const ENGINE_LABEL = `CMO Clinical Extractor ${EXTRACTOR_VERSION}`;
const ICON = {detectado: '✔', ausencia_explicita: '✔', dudoso: '⚠', contradictorio: '✖', no_atribuible: '⚠', no_mencionado: '○'};
const ZERO_VALUES = new Set(['no', 'none']);

/** Estado del panel a partir del estado del núcleo (verde/ámbar/rojo/gris). */
function panelStatus(v) {
  if (v.status === 'green' && v.value !== null && v.value !== undefined) return ZERO_VALUES.has(String(v.value)) ? 'ausencia_explicita' : 'detectado';
  if (v.status === 'red') return 'contradictorio';
  if (v.status === 'amber') return 'dudoso';
  if (v.status === 'grey' && v.excluded?.length) return 'no_atribuible';
  return 'no_mencionado';
}

/** Analiza el texto en local y devuelve las 18 filas del modelo + enfermedad mencionada + entrevista sugerida. */
export function analyzeWithCore(text, referenceDate) {
  const result = extract(text, adapter, {referenceDate});
  const interview = buildInterview(result, adapter);
  const questionOf = Object.fromEntries(interview.items.map(i => [i.variableId, i]));
  const items = VARIABLES.map(def => {
    const v = result.variables[def.id], status = panelStatus(v), p = v.proposals[0] || null;
    const evidence = v.proposals.filter(x => x.evidence).map(x => ({fragment: x.evidence.text, matched: x.evidence.matched, rule: x.ruleDescription || x.rule || '', start: x.evidence.start, end: x.evidence.end}));
    const excl = v.excluded?.[0];
    if (status === 'no_atribuible' && excl) evidence.push({fragment: excl.evidence?.text || '', matched: excl.evidence?.matched || '', rule: excl.reason || 'Mención no atribuible al paciente', start: excl.evidence?.start, end: excl.evidence?.end});
    const firm = status === 'detectado' || status === 'ausencia_explicita';
    const q = questionOf[def.id] || null;
    return {
      variableId: def.id, status,
      proposal: firm ? (def.kind === 'age' ? 'set_age' : String(v.value)) : 'pending',
      value: firm && def.kind === 'age' ? Number(v.value) : null,
      finding: p?.evidence?.matched || '',
      rule: p?.ruleDescription || p?.rule || excl?.reason || '',
      reason: p?.reason || v.notes?.[0] || excl?.reason || '',
      evidence, icon: ICON[status], resolution: v.resolution,
      question: q ? {text: q.text, confirmText: q.confirmText, why: q.why, kind: q.kind, category: q.categoryLabel} : null
    };
  });
  return {items, disease: analyzeText(text).disease, interview, summary: result.summary, notice: result.notice, warnings: result.warnings, engine: ENGINE_LABEL};
}

/** Análisis de incertidumbre con el algoritmo ORIGINAL (calculate) sobre los valores del formulario YA validados por el profesional. */
export function uncertaintyFor(form) {
  const confirmed = {};
  const years = parseAge(form.age); if (years !== null) confirmed.age = String(years);
  for (const [id, val] of Object.entries(form.values || {})) if (val) confirmed[id] = val;
  // «digitalSkills» es informativa (no puntúa): se fija un valor neutro solo para que no figure como pendiente que afecte al nivel.
  confirmed.digitalSkills ??= 'sufficient';
  return analyzeUncertainty(withCase(calculate), confirmed);
}

/** Entrevista sugerida (preguntas locales basadas en reglas) excluyendo lo ya decidido por el profesional. */
export function interviewFor(interview, decidedIds = []) {
  const done = new Set(decidedIds);
  return interview.items.filter(i => !done.has(i.variableId));
}
