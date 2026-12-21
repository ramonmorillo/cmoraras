// Interfaz de SIAF-CMO Enfermedades Raras. Adaptada de la herramienta de referencia SIAF-CMO (ver docs/arquitectura.md) (mismo flujo de 7 pasos, misma
// gestión de estado, borradores, informes y almacenamiento). No contiene constantes clínicas: todo procede del modelo.
import {VARIABLES, DIMENSIONS, MODEL, MAX_SCORE, PERIODICITY_TEXT, OVERRIDE_TEXT, DISEASE_GROUPS, DISEASE_SUGGESTIONS, PRIORITY_LABELS, INTERVENTION_STATUSES, SCORING,
  calculate, actionCatalog, exportCase, importCase, toCSV, normalizeCase, finalizeCase, validateClinicalValue, overrideIsValid, lowersPriority, parseAge, AGE_RANGE,
  JUSTIFICATION_MIN, REINFORCED_JUSTIFICATION_MIN, VERSION, variableById} from './clinical.js';
import {analyzeWithCore, uncertaintyFor, interviewFor, ENGINE_LABEL} from './extractor-bridge.js';
import {allCases, saveCase, deleteCase, clearCases, saveDraft, loadDraft, clearDraft} from './storage.js';
import {buildWorkflowState, detectNeeds} from './workflow.js';
import {buildReport, reportToText} from './report.js';
import {reportToPdf} from './pdf.js';
import {confirmDialog} from './cmo-ds/cmo-flow.js';
const ask = (title, message, confirmLabel = 'Continuar') => confirmDialog({title, message, confirmLabel, danger: true});

const freshCase = () => normalizeCase({values: {}});
let form = freshCase();
let currentStage = 1;
let dirty = false;
const $ = s => document.querySelector(s);
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'}[c]));
const pts = p => `${p} ${p === 1 ? 'punto' : 'puntos'}`;
const optionText = o => `${o.label} (${pts(o.points)})`;

function render() { renderForm(); hydrateForm(); update(); renderSaved(); goToStage(currentStage, false); }
function hydrateForm() {
  $('#pseudo').value = form.pseudoId || ''; $('#hospital').value = form.hospital || ''; $('#pharmacist').value = form.pharmacist || '';
  $('#diseaseName').value = form.disease?.name || ''; $('#diseaseGroup').value = form.disease?.group || ''; $('#diagnosis').value = form.disease?.diagnosis || '';
  $('#overridePriority').value = form.override?.priority || ''; $('#overrideMotive').value = form.override?.motive || ''; $('#overrideJustification').value = form.override?.justification || '';
  document.querySelectorAll('select[data-var]').forEach(s => { s.value = form.values?.[s.dataset.var] || 'pending'; });
  $('#age').value = form.age ?? '';
  $('#nextReview').value = form.plan?.nextReview || ''; $('#planNotes').value = form.plan?.notes || ''; $('#planAgreements').value = form.plan?.agreements || '';
}
function syncIdentity() { form.pseudoId = $('#pseudo').value.trim(); form.hospital = $('#hospital').value.trim(); form.pharmacist = $('#pharmacist').value.trim(); }
function validateIdentity() {
  syncIdentity(); clearValidation(); const missing = [];
  if (!form.hospital) missing.push(['hospital', 'Indique el hospital o centro sanitario.']);
  if (!form.pharmacist) missing.push(['pharmacist', 'Indique el farmacéutico/a responsable.']);
  if (/\b\d{8}[a-z]\b|\b[xyz]\d{7}[a-z]\b/i.test(form.pseudoId)) missing.push(['pseudo', 'El identificador parece un DNI/NIE: use un código seudonimizado.']);
  if (missing.length) { goToStage(1); showFieldError(missing[0][0], missing.map(m => m[1]).join(' ')); return false; }
  return true;
}
/** Cambios que afectan a la estratificación: si estaba validada, la validación queda anulada (pendiente de revalidar). */
function markOutdated() { if (form.completedAt && !form.outdated) { form.outdated = true; form.status = 'draft'; toast('Ha modificado datos tras validar: la validación previa queda anulada y debe repetirse.', true); } markDirty(); }
function markDirty() { dirty = true; }
function clearProvenance(id) { if (form.provenance?.[id]) { const p = {...form.provenance}; delete p[id]; form.provenance = p; } }

function setClinicalVariable(id, value, measure = null) {
  const v = variableById(id); if (!v) return {ok: false, message: 'La propuesta no corresponde a ninguna variable del modelo.'};
  if (v.kind === 'age') {
    if (parseAge(measure) === null) return {ok: false, message: `Edad fuera de rango (${AGE_RANGE.min}–${AGE_RANGE.max}).`};
    form.age = String(measure); $('#age').value = form.age;
  } else {
    if (!validateClinicalValue(v, value)) return {ok: false, message: `El valor propuesto no es admisible para ${v.label}.`};
    form.values = {...form.values, [id]: value};
    const control = document.querySelector(`[data-var="${CSS.escape(id)}"]`); if (control) control.value = value;
  }
  markOutdated(); update(); return {ok: true};
}

function renderForm() {
  $('#diseaseGroup').innerHTML = '<option value="">No registrado</option>' + DISEASE_GROUPS.map(([id, l]) => `<option value="${id}">${escapeHtml(l)}</option>`).join('');
  $('#diseaseSuggestions').innerHTML = DISEASE_SUGGESTIONS.map(s => `<option value="${escapeHtml(s)}"></option>`).join('');
  const syncDisease = () => { form.disease = {name: $('#diseaseName').value.trim(), group: $('#diseaseGroup').value, diagnosis: $('#diagnosis').value}; markDirty(); update(); };
  ['diseaseName', 'diseaseGroup', 'diagnosis'].forEach(id => { $('#' + id).oninput = syncDisease; $('#' + id).onchange = syncDisease; });
  $('#variables').innerHTML = '';
  for (const [dim, d] of Object.entries(DIMENSIONS)) {
    const sec = document.createElement('section'); sec.className = 'panel';
    sec.innerHTML = `<h3>${escapeHtml(d.label)} <span id="sub-${dim}" class="chip"></span></h3><p class="help source-ref">${escapeHtml(d.table)}, p. ${escapeHtml(d.page)} · máximo ${d.max} puntos</p><div class="variable-grid"></div>`;
    const grid = sec.querySelector('.variable-grid');
    VARIABLES.filter(v => v.dim === dim).forEach(v => {
      const card = document.createElement('div'); card.className = `var-card kind-${v.kind}`; card.dataset.card = v.id; card.id = `card-${v.id}`;
      const tag = v.kind === 'direct' ? '<span class="var-tag">Asignación directa · P1</span>' : v.kind === 'info' ? '<span class="var-tag">Informativa · no puntúa</span>' : `<span class="var-tag">Máx. ${v.kind === 'age' ? 4 : Math.max(...v.options.map(o => o.points))} p</span>`;
      const defs = (v.options || []).filter(o => o.definition);
      const help = `${v.help ? `<p>${escapeHtml(v.help)}</p>` : ''}${v.note ? `<p class="note">${escapeHtml(v.note)}</p>` : ''}${defs.length ? `<details><summary>Definiciones operativas</summary><dl>${defs.map(o => `<dt>${escapeHtml(o.label)}</dt><dd>${escapeHtml(o.definition)}</dd>`).join('')}</dl></details>` : ''}`;
      const control = v.kind === 'age'
        ? `<label>Edad (años cumplidos)<input id="age" type="number" min="${AGE_RANGE.min}" max="${AGE_RANGE.max}" step="1" inputmode="numeric" placeholder="Edad" aria-describedby="ageBand"></label><p id="ageBand" class="help"></p>`
        : `<select data-var="${v.id}" aria-labelledby="lbl-${v.id}"><option value="pending">Pendiente</option>${v.options.map(o => `<option value="${o.id}">${escapeHtml(v.kind === 'weighted' ? optionText(o) : o.label)}</option>`).join('')}</select>`;
      card.innerHTML = `<h4 id="lbl-${v.id}">${escapeHtml(v.label)} ${tag}</h4><p class="source-ref">${escapeHtml(v.code)} · p. ${escapeHtml(v.page)} · ${v.source === 'interview' ? 'entrevista' : 'HCE / fuentes del hospital'}</p>${help}<div>${control}</div>`;
      grid.append(card);
    });
    $('#variables').append(sec);
  }
  document.querySelectorAll('select[data-var]').forEach(s => { s.onchange = () => { const values = {...form.values}; if (s.value === 'pending') delete values[s.dataset.var]; else values[s.dataset.var] = s.value; form.values = values; clearProvenance(s.dataset.var); markOutdated(); update(); }; });
  $('#age').oninput = () => { form.age = $('#age').value; clearProvenance('age'); markOutdated(); update(); };
}

function readOverride() { return {priority: $('#overridePriority').value, motive: $('#overrideMotive').value.trim(), justification: $('#overrideJustification').value.trim(), ...(form.override?.date ? {date: form.override.date} : {})}; }

function update() {
  syncIdentity();
  form.override = readOverride();
  form.plan = {nextReview: $('#nextReview').value, notes: $('#planNotes').value.trim(), agreements: $('#planAgreements').value.trim()};
  const r = calculate(form);
  const completed = SCORING.length - r.pendingCount;
  $('#completionCount').textContent = `${completed} de ${SCORING.length}`;
  $('#completionInfo').textContent = r.informativePending.length ? '· variable informativa sin valorar' : '· variable informativa valorada';
  $('#completionFill').style.width = `${Math.round(100 * completed / SCORING.length)}%`;
  document.querySelector('.completion-bar').setAttribute('aria-valuenow', String(completed));
  $('#scopeWarning').hidden = form.disease?.group !== 'other';
  const ageD = r.details.find(d => d.variable.id === 'age');
  $('#ageBand').textContent = ageD.pending ? 'Pendiente: registre la edad.' : `${ageD.response} → ${pts(ageD.points)}${ageD.review ? ` · ${ageD.review}` : ''}`;
  for (const [k, v] of Object.entries(r.subtotals)) $('#sub-' + k)?.replaceChildren(document.createTextNode(`${v}/${DIMENSIONS[k].max}`));
  document.querySelectorAll('[data-card]').forEach(c => c.classList.toggle('is-pending', Boolean(r.details.find(d => d.variable.id === c.dataset.card)?.pending)));

  // Paso 3: revisión
  $('#detail').innerHTML = r.details.map(d => { const v = d.variable, prov = form.provenance?.[v.id];
    const points = v.kind === 'info' ? 'NA' : v.kind === 'direct' ? (d.auto ? 'Prioridad 1' : '—') : d.pending ? '—' : d.points;
    return `<tr${d.pending ? ' class="pending-row"' : ''}><th scope="row" data-label="Variable">${escapeHtml(v.label)}<small class="muted"> ${escapeHtml(v.code)}</small></th><td data-label="Respuesta">${escapeHtml(d.response)}</td><td data-label="Puntos">${escapeHtml(points)}</td><td data-label="Estado">${d.pending ? '<span class="status-badge st-review">Pendiente</span>' : '<span class="status-badge st-no">Completada</span>'}</td><td data-label="Procedencia">${d.pending ? '—' : prov ? `Asistida (${prov.decision === 'edited' ? 'corregida' : 'confirmada'})` : 'Manual'}</td><td><button type="button" class="secondary" data-edit="${v.id}">Editar</button></td></tr>`; }).join('');
  document.querySelectorAll('[data-edit]').forEach(b => { b.onclick = () => { goToStage(2); const card = document.getElementById(`card-${b.dataset.edit}`); card?.scrollIntoView({behavior: 'smooth', block: 'center'}); card?.querySelector('select,input')?.focus(); }; });
  $('#reviewCompleted').textContent = completed; $('#reviewPending').textContent = r.pendingCount;
  $('#reviewAssisted').textContent = Object.keys(form.provenance || {}).length;
  $('#reviewDisease').textContent = form.disease?.name || 'No indicada';

  // Paso 4: estratificación
  $('#score').textContent = `${r.total}/${MAX_SCORE}`;
  $('#calcPriority').textContent = PRIORITY_LABELS[r.calculatedPriority];
  $('#priority').textContent = PRIORITY_LABELS[r.finalPriority];
  $('#priority').parentElement.className = `prio-${r.finalPriority.toLowerCase()}`;
  $('#provisional').textContent = form.outdated ? 'Pendiente de revalidar' : form.completedAt ? (form.status === 'completed' ? 'Validada (definitiva)' : 'Validada (provisional)') : r.pending ? `Provisional: ${r.pendingCount} pendiente(s)` : 'Datos completos · sin validar';
  $('#explanation').textContent = r.explanation;
  $('#auto').hidden = !r.automaticCauses.length; $('#auto').textContent = r.automaticCauses.length ? `Criterio automático activado: ${r.automaticCauses.join('; ')} → Prioridad 1 (p. 19).` : '';
  const impact = $('#pendingImpact'); impact.hidden = !r.pending;
  impact.textContent = r.priorityMayChange ? `Hay ${r.pendingCount} variable(s) pendiente(s) que podrían modificar el nivel: la puntuación podría alcanzar ${r.maxPossibleTotal}/${MAX_SCORE} y la prioridad ${PRIORITY_LABELS[r.maxPossiblePriority]}. No se presenta una clasificación definitiva.` : `Hay ${r.pendingCount} variable(s) pendiente(s); con los datos actuales no modificarían la prioridad (${PRIORITY_LABELS[r.calculatedPriority]}), pero el resultado sigue siendo provisional.`;
  const rw = $('#reviewWarnings'); rw.hidden = !r.reviews.length; rw.innerHTML = r.reviews.map(x => `<li>${escapeHtml(x)}</li>`).join('');
  $('#validatedInfo').textContent = form.validatedResult && form.completedAt ? `Resultado del algoritmo al validar: ${form.validatedResult.total}/${MAX_SCORE} · ${PRIORITY_LABELS[form.validatedResult.calculatedPriority] || ''}; prioridad final validada: ${PRIORITY_LABELS[form.validatedResult.finalPriority] || ''}${form.outdated ? ' (validación anulada por cambios posteriores)' : ''}.` : '';
  $('#overrideHelp').textContent = `${OVERRIDE_TEXT} Registre motivo y justificación. Disminuir el nivel no está contemplado expresamente en el documento: requiere justificación reforzada (≥${REINFORCED_JUSTIFICATION_MIN} caracteres). La prioridad algorítmica se conserva siempre.`;
  const ov = form.override; const lowers = lowersPriority(ov, r.calculatedPriority);
  $('#overrideError').textContent = !ov.priority ? '' : ov.priority === r.calculatedPriority ? 'La prioridad seleccionada coincide con la algorítmica: no constituye modificación.'
    : !overrideIsValid(ov, r.calculatedPriority) ? `La modificación no se aplicará hasta registrar el motivo y una justificación de al menos ${lowers ? REINFORCED_JUSTIFICATION_MIN : JUSTIFICATION_MIN} caracteres${lowers ? ' (descenso de nivel: justificación reforzada)' : ''}.`
    : lowers ? `Está disminuyendo el nivel${r.automaticCauses.length ? ' por debajo de una Prioridad 1 de asignación directa' : ''}: no contemplado expresamente en el documento; quedará registrado en el informe.` : '';

  window.cmoWorkflow = buildWorkflowState(form, r);
  window.currentResult = r;
  renderNeeds(r); renderActionsPanel(r); renderReport(r);
  if (dirty) saveDraft(form, currentStage);
}

function renderNeeds(r) {
  const groups = detectNeeds(r);
  const pending = r.details.filter(d => d.pending);
  $('#needs').innerHTML = (groups.length ? groups.map(g => `<article class="panel need-card${g.pharmacotherapeutic ? ' need-pharm' : ''}"><span class="need-tag">${g.pharmacotherapeutic ? 'Necesidades farmacoterapéuticas' : 'Necesidades no farmacoterapéuticas'}</span><h3>${escapeHtml(g.label)} <span class="chip">${g.subtotal}/${g.max}</span></h3><ul>${g.items.map(x => `<li><strong>${escapeHtml(x.label)}</strong> <small class="muted">${escapeHtml(x.code)}</small>: ${escapeHtml(x.response)}${x.auto ? ' — <em>asignación directa a Prioridad 1</em>' : x.informative ? ' — <em>variable informativa (no puntúa)</em>' : ` (${pts(x.points)})`}</li>`).join('')}</ul></article>`).join('') : '<p class="panel empty-state">Ninguna variable confirmada ha puntuado con los datos actuales.</p>')
    + (pending.length ? `<article class="panel"><h3>Variables pendientes (${pending.length})</h3><p class="help">No generan necesidades ni suman puntos hasta que se valoren.</p><ul>${pending.map(d => `<li>${escapeHtml(d.variable.label)}</li>`).join('')}</ul></article>` : '');
}

function renderActionsPanel(r) {
  const catalog = actionCatalog(r.finalPriority);
  const statusOf = id => form.interventions?.[id] || 'recommended';
  const statusOptions = id => Object.entries(INTERVENTION_STATUSES).map(([k, l]) => `<option value="${k}"${statusOf(id) === k ? ' selected' : ''}>${l}</option>`).join('');
  const counts = Object.fromEntries(Object.keys(INTERVENTION_STATUSES).map(k => [k, catalog.filter(a => statusOf(a.id) === k).length]));
  const groups = [...new Set(catalog.map(a => a.group))];
  $('#actions').innerHTML = `<p class="help"><strong>${PRIORITY_LABELS[r.finalPriority]}</strong>${r.override ? ' (prioridad final profesional)' : ''}: ${catalog.length} actuaciones · ${counts.done} realizadas · ${counts.planned} planificadas · ${counts.not_applicable} no proceden · ${counts.recommended} pendientes de valoración.</p>`
    + groups.map(g => { const items = catalog.filter(a => a.group === g); return `<section class="action-group"><h3>${escapeHtml(items[0].groupLabel)}</h3><ul class="intervention-list">${items.map(a => `<li class="intervention status-${statusOf(a.id)}"><span>${escapeHtml(a.label)} <small class="level">${a.level}</small></span><select data-intervention="${a.id}" aria-label="Estado: ${escapeHtml(a.label)}">${statusOptions(a.id)}</select></li>`).join('')}</ul></section>`; }).join('');
  document.querySelectorAll('[data-intervention]').forEach(s => { s.onchange = () => { const iv = {...form.interventions}; if (s.value === 'recommended') delete iv[s.dataset.intervention]; else iv[s.dataset.intervention] = s.value; form.interventions = iv; markDirty(); update(); }; });
  $('#periodicityText').innerHTML = `<strong>Periodicidad de aplicación del modelo:</strong> ${escapeHtml(PERIODICITY_TEXT)}`;
}

function renderReport(r) {
  const report = buildReport(form, r);
  const panel = $('#finalResult');
  ['copyHce', 'downloadPdf', 'print', 'summary'].forEach(id => { $('#' + id).disabled = !report.exportable; });
  $('#reportBlocked').hidden = report.exportable; $('#reportBlocked').textContent = report.blockedReason;
  if (!report.exportable) { panel.className = 'panel empty-state'; panel.innerHTML = `<h3>Informe no disponible</h3><p>${escapeHtml(report.blockedReason)}</p><button type="button" class="primary" data-goto="4">Ir a estratificación</button>`; $('#hceText').value = ''; panel.querySelector('[data-goto]')?.addEventListener('click', () => goToStage(4)); return; }
  const s = report.stratification, c = report.clinical, i = report.interventions;
  const li = items => items.map(x => `<li>${escapeHtml(x)}</li>`).join('');
  const ilist = items => `<ul>${items.map(x => `<li><span class="muted">${escapeHtml(x.group)}:</span> ${escapeHtml(x.label)}</li>`).join('')}</ul>`;
  panel.className = `panel result ${s.finalPriorityCode.toLowerCase()} report-preview`;
  panel.innerHTML = `<h3>${escapeHtml(report.title)}</h3>
  <div class="result-banner"><strong>${escapeHtml(s.finalPriority)}${report.statusLabel === 'Provisional' ? ' (provisional)' : ''}</strong><span>Puntuación ${s.total}/${s.max} · algoritmo: ${escapeHtml(s.calculatedPriority)}${s.override ? ` · modificada a ${escapeHtml(s.override.priority)}` : ''}</span></div>
  <dl><dt>Fecha de evaluación</dt><dd>${escapeHtml(report.evaluationDate)}</dd><dt>Centro</dt><dd>${escapeHtml(report.hospital)}</dd><dt>Farmacéutico/a</dt><dd>${escapeHtml(report.pharmacist)}</dd><dt>Identificador</dt><dd>${escapeHtml(report.patientId || 'No registrado')}</dd><dt>Enfermedad principal</dt><dd>${escapeHtml([c.disease || 'No registrada', c.diseaseGroup, c.diagnosis].filter(Boolean).join(' · '))}</dd>${c.age ? `<dt>Edad</dt><dd>${escapeHtml(c.age)}</dd>` : ''}<dt>Dimensiones</dt><dd>${escapeHtml(s.subtotals.map(x => `${x.short} ${x.points}/${x.max}`).join(' · '))}</dd><dt>Justificación</dt><dd>${escapeHtml(s.explanation)}</dd>${s.override ? `<dt>Modificación profesional</dt><dd>${escapeHtml(s.override.priority)} · ${escapeHtml(s.override.motive)}. ${escapeHtml(s.override.justification)}</dd>` : ''}<dt>Estado de validación</dt><dd>${escapeHtml(report.validationLabel)}</dd><dt>Versión</dt><dd>${escapeHtml(report.tool)} · modelo v${escapeHtml(report.model.version)}</dd></dl>
  ${report.relevantVariables.length ? `<h4>Variables relevantes</h4><ul>${li(report.relevantVariables.map(f => `${f.dimensionLabel} · ${f.label}: ${f.response}${f.points ? ` (${f.points} p)` : ''}`))}</ul>` : ''}
  ${report.pharmacotherapeuticNeeds.length ? `<h4>Necesidades farmacoterapéuticas</h4><ul>${li(report.pharmacotherapeuticNeeds.map(f => `${f.label}: ${f.response}`))}</ul>` : ''}
  ${report.otherNeeds.length ? `<h4>Otras necesidades identificadas</h4><ul>${li(report.otherNeeds.map(f => `${f.dimensionLabel} · ${f.label}: ${f.response}`))}</ul>` : ''}
  <h4>Intervenciones farmacéuticas</h4>${i.done.length ? `<p><strong>Realizadas</strong></p>${ilist(i.done)}` : ''}${i.planned.length ? `<p><strong>Planificadas</strong></p>${ilist(i.planned)}` : ''}${i.recommended.length ? `<details><summary>Pendientes de valoración (${i.recommended.length})</summary>${ilist(i.recommended)}</details>` : ''}${i.notApplicableCount ? `<p class="help">${i.notApplicableCount} actuación(es) marcadas como «No procede».</p>` : ''}
  <h4>Plan de seguimiento</h4><ul>${li([report.plan.periodicity, report.plan.nextReview && `Próxima valoración prevista: ${report.plan.nextReview}`, report.plan.notes && `Observaciones: ${report.plan.notes}`, report.plan.agreements && `Acuerdos con el paciente o cuidador: ${report.plan.agreements}`].filter(Boolean))}</ul>
  ${report.warnings.length ? `<div class="warning"><strong>Advertencias</strong><ul>${li(report.warnings)}</ul></div>` : ''}
  <p class="help">${escapeHtml(report.source)}</p><p class="help">${escapeHtml(report.disclaimer)}</p>`;
  $('#hceText').value = reportToText(report);
}

function goToStage(stage, scroll = true) {
  currentStage = Number(stage);
  document.querySelectorAll('.stage').forEach(s => s.classList.toggle('active', Number(s.dataset.stage) === currentStage));
  document.querySelectorAll('[data-go]').forEach(b => { const n = Number(b.dataset.go); b.classList.toggle('active', n === currentStage); b.closest('li').classList.toggle('complete', n < currentStage); if (n === currentStage) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  if (scroll) window.scrollTo({top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  announce(`Paso ${currentStage} de 7`);
  if (dirty) saveDraft(form, currentStage);
}
function begin(mode) { if (!validateIdentity()) return; form.entryMode = mode; if (mode === 'manual') goToStage(2); else { $('#assistantPanel').hidden = false; $('#assistantPanel').scrollIntoView({behavior: 'smooth'}); $('#clinicalText').focus(); } }
$('#startManual').onclick = () => begin('manual');
$('#startAssisted').onclick = () => begin('assisted');
document.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { if (Number(b.dataset.go) > 1 && !validateIdentity()) return; goToStage(b.dataset.go); }; });
document.querySelectorAll('[data-back]').forEach(b => { b.onclick = () => goToStage(b.dataset.back); });
document.querySelectorAll('[data-next]').forEach(b => { b.onclick = () => { if (Number(b.dataset.next) > 1 && !validateIdentity()) return; update(); goToStage(b.dataset.next); }; });
['pseudo', 'hospital', 'pharmacist', 'nextReview', 'planNotes', 'planAgreements'].forEach(id => { $('#' + id).oninput = () => { markDirty(); update(); }; });
['overridePriority', 'overrideJustification', 'overrideMotive'].forEach(id => { $('#' + id).oninput = () => { form.override = {...readOverride()}; delete form.override.date; markOutdated(); update(); }; });

// ---- Análisis asistido: tabla de revisión profesional de las 18 variables ----
const STATUS_INFO = {detectado: ['Propuesta explícita', 'st-yes'], ausencia_explicita: ['Propuesta explícita (sin puntuación)', 'st-no'], dudoso: ['Requiere revisión', 'st-review'], contradictorio: ['Contradictorio: revisar', 'st-conflict'], no_atribuible: ['No atribuible al paciente (familiar)', 'st-review'], no_mencionado: ['Sin información en el texto', 'st-none']};
const FIRM_STATUS = new Set(['detectado', 'ausencia_explicita']);
let review = null; // solo en memoria; el texto clínico no se guarda en ningún sitio
const proposalValue = x => x.proposal === 'set_age' ? (x.value ?? '') : x.proposal === 'pending' ? '' : x.proposal;
function formValueLabel(v) { if (v.kind === 'age') return parseAge(form.age) === null ? '' : `${parseAge(form.age)} años`; const o = v.options.find(o => o.id === form.values?.[v.id]); return o ? o.label : ''; }

$('#extract').onclick = () => {
  const text = $('#clinicalText').value;
  if (!text.trim()) { toast('Pegue un texto clínico seudonimizado antes de analizar.', true); $('#clinicalText').focus(); return; }
  const analysis = analyzeWithCore(text, today());
  $('#clinicalText').value = ''; // el texto no se conserva
  review = {items: analysis.items, disease: analysis.disease, interview: analysis.interview, engine: analysis.engine, decisions: {}, prev: {}};
  renderReview(); $('#continueAssisted').hidden = false;
};
function reviewCounts() { const items = review.items, d = review.decisions; return {confirmed: items.filter(x => ['confirmed', 'edited'].includes(d[x.variableId])).length, rejected: items.filter(x => d[x.variableId] === 'rejected').length, pending: items.filter(x => !d[x.variableId] && x.status !== 'no_mencionado').length, none: items.filter(x => !d[x.variableId] && x.status === 'no_mencionado').length, firm: items.filter(x => FIRM_STATUS.has(x.status)).length, toReview: items.filter(x => ['dudoso', 'contradictorio', 'no_atribuible'].includes(x.status)).length, identified: items.filter(x => x.status !== 'no_mencionado').length}; }
function bulkEligible() { return review.items.filter(x => { const sel = document.querySelector(`[data-review-value="${x.variableId}"]`), v = variableById(x.variableId); const current = v.kind === 'age' ? (parseAge(form.age) === null ? '' : String(parseAge(form.age))) : form.values?.[x.variableId]; return FIRM_STATUS.has(x.status) && !review.decisions[x.variableId] && sel && String(sel.value) === String(proposalValue(x)) && (!current || String(current) === String(proposalValue(x))); }); }
function renderReview() {
  const c = reviewCounts();
  $('#extractSummary').hidden = false;
  $('#extractSummary').innerHTML = `<div><strong>Información identificada en ${c.identified} de ${VARIABLES.length} variables</strong>: ${c.firm} propuestas explícitas y ${c.toReview} que requieren revisión. ${VARIABLES.length - c.identified} sin información en el texto: permanecen pendientes.<br><small>Estas cifras describen lo encontrado en el texto, no la exactitud clínica de la extracción. El texto pegado se ha borrado. Motor: ${escapeHtml(review.engine || '')}.</small></div><div class="review-counters" aria-live="polite"><span>Confirmadas <b>${c.confirmed}</b></span><span>Pendientes de revisión <b>${c.pending}</b></span><span>Descartadas <b>${c.rejected}</b></span><span>Sin información <b>${c.none}</b></span></div>${uncertaintyHtml()}${interviewHtml()}<p><button type="button" class="secondary" id="clearExtraction">Limpiar análisis (no modifica el formulario)</button></p>`;
  const dis = review.disease || [];
  const disHtml = dis.length ? `<p class="help">Enfermedad mencionada en el texto: <strong>${escapeHtml(dis.map(d => `${d.name}${d.diagnosis === 'suspected' ? ' (sospecha / en estudio)' : d.diagnosis === 'confirmed' ? ' (confirmada)' : ''}`).join('; '))}</strong>. <button type="button" class="secondary" id="applyDisease">Usar como enfermedad principal</button> <small>Solo informativo; no puntúa.</small></p>` : '';
  $('#extractResults').innerHTML = disHtml + Object.entries(DIMENSIONS).map(([dim, d]) => `<div class="table-wrap review-wrap"><table class="review-table"><caption>${escapeHtml(d.label)}</caption><thead><tr><th scope="col">Variable CMO</th><th scope="col">Dato identificado</th><th scope="col">Respuesta sugerida</th><th scope="col">Evidencia textual</th><th scope="col">Estado y advertencias</th><th scope="col">Acción</th></tr></thead><tbody>${review.items.filter(x => variableById(x.variableId).dim === dim).map(reviewRow).join('')}</tbody></table></div>`).join('')
    + `<div class="bulk-confirm"><label class="inline-check"><input type="checkbox" id="bulkReviewed"> He revisado la evidencia de las propuestas explícitas</label><button type="button" id="bulkConfirm" class="primary" disabled>Confirmar propuestas explícitas revisadas</button><p class="help">Solo incorpora propuestas explícitas sin modificar y sin conflicto con datos ya registrados. Las dudosas, contradictorias, no atribuibles o sin información nunca se incorporan automáticamente.</p></div>`;
  wireReview();
}
/** Localiza en la frase la expresión que originó la propuesta (el texto completo ya no se conserva). */
function markEvidence(e) {
  const frag = e.fragment || '—', m = e.matched || '', i = m ? frag.indexOf(m) : -1;
  return i < 0 ? escapeHtml(frag) : `${escapeHtml(frag.slice(0, i))}<mark>${escapeHtml(m)}</mark>${escapeHtml(frag.slice(i + m.length))}`;
}
function questionHtml(x) {
  const q = x.question; if (!q || FIRM_STATUS.has(x.status)) return '';
  return `<details class="suggested-question"><summary>Pregunta sugerida</summary><p>${escapeHtml(q.kind === 'confirmar' && q.confirmText ? q.confirmText : q.text || '')}</p>${q.why ? `<small>${escapeHtml(q.why)}</small>` : ''}</details>`;
}
/** Incertidumbre con el algoritmo original sobre lo ya confirmado por el profesional; si no es fiable, lo dice. */
function uncertaintyHtml() {
  const u = uncertaintyFor(form);
  if (!u.reliable) return `<p class="help"><strong>Efecto de lo pendiente sobre la prioridad:</strong> no calculable de forma fiable todavía: hay demasiadas variables pendientes para enumerar las combinaciones con garantías. Confirme más variables para obtenerlo.</p>`;
  const fn = id => variableById(id)?.label || id;
  return `<p class="help"><strong>Efecto de lo pendiente sobre la prioridad (algoritmo original):</strong> ${u.pending.length ? `${u.pending.length} variable(s) pendiente(s); niveles posibles: ${escapeHtml(u.levels.map(l => PRIORITY_LABELS[l] || l).join(', '))}${u.decisive?.length ? `. Pueden modificar el nivel: ${escapeHtml(u.decisive.map(fn).join(', '))}` : ''}` : 'sin variables pendientes'}. <small>No es una estratificación definitiva.</small></p>`;
}
function interviewHtml() {
  const items = interviewFor(review.interview, Object.keys(review.decisions).filter(id => review.decisions[id] !== 'rejected')).slice(0, 12);
  if (!items.length) return '';
  return `<details class="suggested-interview"><summary>Entrevista farmacéutica sugerida (${items.length}${review.interview.items.length > 12 ? '+' : ''})</summary><ol>${items.map(i => `<li><strong>${escapeHtml(i.label)}</strong> <small>(${escapeHtml(i.categoryLabel)})</small>: ${escapeHtml(i.kind === 'confirmar' && i.confirmText ? i.confirmText : i.text || '')}</li>`).join('')}</ol><p class="help">Preguntas generadas por reglas locales a partir de lo que falta o es dudoso; no sustituyen a la valoración del profesional.</p></details>`;
}
function reviewRow(x) {
  const v = variableById(x.variableId), [label, cls] = STATUS_INFO[x.status], decision = review.decisions[x.variableId], pre = FIRM_STATUS.has(x.status) ? String(proposalValue(x)) : '';
  const current = formValueLabel(v), ev = x.evidence || [];
  const evidence = ev.length ? `<blockquote>${markEvidence(ev[0])}</blockquote>${ev.length > 1 ? `<details><summary>${ev.length} evidencias</summary><ul>${ev.map(e => `<li>${markEvidence(e)} <small>(${escapeHtml(e.rule)})</small></li>`).join('')}</ul></details>` : ''}` : '<span class="muted">—</span>';
  const control = v.kind === 'age'
    ? `<input type="number" min="${AGE_RANGE.min}" max="${AGE_RANGE.max}" step="1" data-review-value="${x.variableId}" aria-label="Edad propuesta" value="${escapeHtml(pre || (x.value ?? ''))}"${decision ? ' disabled' : ''}>`
    : `<select data-review-value="${x.variableId}" aria-label="Respuesta para ${escapeHtml(v.label)}"${decision ? ' disabled' : ''}><option value="">— Sin valor —</option>${v.options.map(o => `<option value="${o.id}"${o.id === pre ? ' selected' : ''}>${escapeHtml(v.kind === 'weighted' ? optionText(o) : o.label)}</option>`).join('')}</select>`;
  const decided = decision ? `<span class="decision decision-${decision}">${decision === 'rejected' ? 'Descartada' : decision === 'edited' ? 'Confirmada (corregida)' : 'Confirmada'}</span>${decision === 'rejected' ? ` <button type="button" class="secondary" data-review-undo="${x.variableId}">Revisar de nuevo</button>` : ` <button type="button" class="secondary" data-review-revert="${x.variableId}">Deshacer</button>`}`
    : `<button type="button" data-review-accept="${x.variableId}" aria-label="Aceptar ${escapeHtml(v.label)}">Aceptar</button><button type="button" class="secondary" data-review-reject="${x.variableId}" aria-label="Rechazar ${escapeHtml(v.label)}">Rechazar</button>`;
  return `<tr class="review-row ${cls}${decision ? ' is-decided' : ''}" data-row="${x.variableId}"><th scope="row" data-label="Variable CMO">${escapeHtml(v.label)}${current ? `<small class="current-value">En formulario: ${escapeHtml(current)}</small>` : ''}</th><td data-label="Dato identificado">${escapeHtml(x.finding) || '<span class="muted">—</span>'}</td><td data-label="Respuesta sugerida">${control}</td><td data-label="Evidencia textual" class="evidence">${evidence}</td><td data-label="Estado"><span class="status-badge ${cls}"><span aria-hidden="true">${x.icon}</span> ${label}</span><small class="rule">${escapeHtml(x.reason || x.rule)}</small>${questionHtml(x)}</td><td data-label="Acción" class="review-actions">${decided}<span class="row-msg" aria-live="polite"></span></td></tr>`;
}
/** Deshace una confirmación: restituye el valor que tenía el formulario antes de aceptar la propuesta. */
function revertAccept(id) {
  const v = variableById(id), prev = review.prev?.[id] ?? '';
  if (v.kind === 'age') { form.age = prev; $('#age').value = prev; }
  else { const vals = {...form.values}; if (prev) vals[id] = prev; else delete vals[id]; form.values = vals; const control = document.querySelector(`[data-var="${CSS.escape(id)}"]`); if (control) control.value = prev; }
  const prov = {...form.provenance}; delete prov[id]; form.provenance = prov;
  delete review.decisions[id]; markOutdated(); update(); renderReview(); focusRow(id); toast('Confirmación deshecha: se ha restituido el valor anterior del formulario.');
}
function wireReview() {
  document.querySelectorAll('[data-review-revert]').forEach(b => { b.onclick = () => revertAccept(b.dataset.reviewRevert); });
  $('#clearExtraction')?.addEventListener('click', async () => { if (!await ask('Limpiar análisis', 'Se descartarán las propuestas y decisiones de esta revisión. Los datos ya incorporados al formulario NO se modifican.', 'Limpiar')) return; review = null; $('#extractSummary').hidden = true; $('#extractResults').innerHTML = ''; $('#continueAssisted').hidden = true; toast('Análisis limpiado.'); });
  document.querySelectorAll('[data-review-accept]').forEach(b => { b.onclick = () => acceptReview(b.dataset.reviewAccept, false); });
  document.querySelectorAll('[data-review-reject]').forEach(b => { b.onclick = () => { review.decisions[b.dataset.reviewReject] = 'rejected'; renderReview(); focusRow(b.dataset.reviewReject); }; });
  document.querySelectorAll('[data-review-undo]').forEach(b => { b.onclick = () => { delete review.decisions[b.dataset.reviewUndo]; renderReview(); focusRow(b.dataset.reviewUndo); }; });
  const box = $('#bulkReviewed'), btn = $('#bulkConfirm'), refresh = () => { const n = bulkEligible().length; btn.disabled = !box.checked || !n; btn.textContent = `Confirmar ${n} propuesta${n === 1 ? '' : 's'} explícita${n === 1 ? '' : 's'} revisada${n === 1 ? '' : 's'}`; };
  box.onchange = refresh; document.querySelectorAll('[data-review-value]').forEach(s => { s.onchange = refresh; s.oninput = refresh; }); refresh();
  btn.onclick = async () => { const list = bulkEligible(); if (!box.checked || !list.length) return; let n = 0; for (const x of list) if (await acceptReview(x.variableId, true)) n++; renderReview(); toast(`${n} propuesta(s) explícita(s) incorporadas. Revise las pendientes.`); };
  $('#applyDisease')?.addEventListener('click', () => { const d = review.disease[0]; form.disease = {...form.disease, name: d.name, diagnosis: d.diagnosis || form.disease?.diagnosis || ''}; $('#diseaseName').value = d.name; $('#diagnosis').value = form.disease.diagnosis; markDirty(); update(); toast('Enfermedad registrada. Revise el grupo en Historia clínica.'); });
}
function focusRow(id) {
  document.querySelector(`[data-row="${id}"] select:not(:disabled), [data-row="${id}"] input:not(:disabled), [data-row="${id}"] button`)?.focus();
  // Si la fila decidida no tiene control enfocable (select desactivado), el foco no debe caer al <body>: pasa a la siguiente fila pendiente o al resumen.
  if (!document.querySelector('#assistantPanel')?.contains(document.activeElement)) { const next = document.querySelector('[data-review-accept]') || $('#extractSummary'); if (next) { if (!next.matches('button')) next.setAttribute('tabindex', '-1'); next.focus(); } }
}
/** Incorpora la decisión profesional de una fila. Nunca sobrescribe un dato existente sin confirmación explícita. */
async function acceptReview(id, bulk) {
  const x = review.items.find(i => i.variableId === id), v = variableById(id), sel = document.querySelector(`[data-review-value="${id}"]`), row = document.querySelector(`[data-row="${id}"] .row-msg`);
  const value = sel?.value;
  if (!value) { if (row) row.textContent = 'Seleccione o escriba una respuesta, o rechace la fila.'; sel?.focus(); return false; }
  const currentLabel = formValueLabel(v), newLabel = v.kind === 'age' ? `${parseAge(value)} años` : v.options.find(o => o.id === value)?.label;
  if (currentLabel && currentLabel !== newLabel) { if (bulk) return false; if (!await ask('Sustituir dato', `${v.label}: el formulario ya tiene «${currentLabel}». ¿Sustituirlo por «${newLabel}»?`, 'Sustituir')) return false; }
  review.prev[id] = v.kind === 'age' ? (form.age ?? '') : (form.values?.[id] ?? '');
  const result = v.kind === 'age' ? setClinicalVariable(id, null, value) : setClinicalVariable(id, value);
  if (!result.ok) { if (row) row.textContent = result.message; return false; }
  const decision = String(value) === String(proposalValue(x)) && FIRM_STATUS.has(x.status) ? 'confirmed' : 'edited';
  review.decisions[id] = decision;
  form.provenance = {...form.provenance, [id]: {source: 'extractor', engine: ENGINE_LABEL, decision, rule: x.rule, at: new Date().toISOString()}};
  if (!bulk) { renderReview(); focusRow(id); }
  return true;
}
$('#continueAssisted').onclick = () => goToStage(2);

// ---- Gestión de casos e informes ----
function persist(message) { form = saveCase(form); dirty = false; clearDraft(); renderSaved(); toast(message); }
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
$('#save').onclick = () => { if (!validateIdentity()) return; persist('Caso guardado en este navegador.'); };
$('#exportJson').onclick = () => download(`caso-cmo-raras-${today()}.json`, exportCase(form), 'application/json');
$('#exportCsv').onclick = () => download(`detalle-cmo-raras-${today()}.csv`, '\ufeff' + toCSV(calculate(form), form), 'text/csv;charset=utf-8');
$('#summary').onclick = () => download(`informe-cmo-raras-${today()}.txt`, $('#hceText').value, 'text/plain;charset=utf-8');
$('#downloadPdf').onclick = () => { const report = buildReport(form, calculate(form)); if (!report.exportable) return toast(report.blockedReason, true); download(`informe-cmo-raras-${today()}.pdf`, reportToPdf(report), 'application/pdf'); toast('PDF generado. Revise la carpeta de descargas.'); };
$('#print').onclick = () => print();
$('#copyHce').onclick = async () => { const text = $('#hceText').value; if (!text) return; const how = await copyText(text); const status = $('#copyStatus');
  status.textContent = how === 'manual' ? 'No se ha podido copiar automáticamente: el texto está seleccionado; pulse Ctrl+C (Cmd+C en Mac).' : 'Informe copiado al portapapeles. Péguelo en la historia clínica y revíselo antes de guardar.'; status.className = `copy-status ${how === 'manual' ? 'is-warning' : 'is-ok'}`; toast(status.textContent, how === 'manual'); };
$('#import').onchange = async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  if (file.size > 500_000) return toast('El fichero es demasiado grande: no se ha importado nada.', true);
  if (dirty && !await ask('Importar caso', 'La evaluación en curso tiene cambios sin guardar. ¿Reemplazarla por el caso importado?', 'Importar')) return;
  try { form = importCase(await file.text()); dirty = true; resetAssistant(); currentStage = form.completedAt ? 7 : 2; render(); toast('Caso importado. Las variables no reconocidas quedan como pendientes.'); }
  catch (err) { toast(`No se ha importado nada: ${err.message}`, true); } };
$('#clear').onclick = async () => { if (await ask('Borrar casos guardados', '¿Borrar todos los casos de CMO Enfermedades Raras guardados en este navegador? No afecta a otras herramientas ni a la evaluación en pantalla.', 'Borrar')) { clearCases(); if (form.id) { delete form.id; dirty = true; } renderSaved(); toast('Casos locales de esta herramienta borrados.'); } };
$('#newCase').onclick = async () => { if (dirty && !await ask('Nueva evaluación', 'Hay cambios sin guardar en la evaluación actual. ¿Iniciar una nueva evaluación y descartarlos?', 'Descartar e iniciar')) return; const keep = {hospital: form.hospital, pharmacist: form.pharmacist}; form = normalizeCase({...keep, values: {}}); dirty = false; clearDraft(); resetAssistant(); currentStage = 1; render(); toast('Nueva evaluación iniciada.'); $('#pseudo').focus(); };
$('#finish').onclick = () => finish(false);
$('#finishProvisional').onclick = () => finish(true);
$('#backToForm').onclick = () => { $('#pendingDialog').hidden = true; goToStage(2); };
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

function finish(allowProvisional) {
  if (!validateIdentity()) return; update();
  const r = calculate(form);
  if (form.override?.priority && form.override.priority !== r.calculatedPriority && !overrideIsValid(form.override, r.calculatedPriority)) { $('#overrideJustification').focus(); toast('Registre motivo y justificación de la modificación (o retírela) antes de validar.', true); return; }
  const pending = r.details.filter(d => d.pending && d.variable.kind !== 'info');
  if (pending.length && !allowProvisional) { $('#pendingList').innerHTML = pending.map(d => `<li>${escapeHtml(d.variable.label)}</li>`).join(''); $('#pendingCount').textContent = pending.length; $('#pendingDialog').hidden = false; $('#pendingDialog').focus(); return; }
  $('#pendingDialog').hidden = true;
  form = finalizeCase(form, pending.length ? 'provisional' : 'completed');
  persist(pending.length ? 'Estratificación validada como provisional y guardada en este navegador.' : 'Estratificación validada y guardada en este navegador.'); update(); goToStage(5);
}
function resetAssistant() { review = null; $('#assistantPanel').hidden = true; $('#extractSummary').hidden = true; $('#extractResults').innerHTML = ''; $('#continueAssisted').hidden = true; $('#clinicalText').value = ''; $('#copyStatus').textContent = ''; $('#pendingDialog').hidden = true; }
function clearValidation() { ['hospital', 'pharmacist', 'pseudo'].forEach(id => $('#' + id).removeAttribute('aria-invalid')); $('#validation').textContent = ''; }
function showFieldError(id, msg) { $('#' + id).setAttribute('aria-invalid', 'true'); $('#validation').textContent = msg; $('#' + id).focus(); }
function announce(msg) { $('#live').textContent = msg; }
let toastTimer;
function toast(msg, warn = false) { const t = $('#toast'); t.textContent = msg; t.className = `toast${warn ? ' is-warning' : ''}`; t.hidden = false; announce(msg); clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 5000); }
function renderSaved() {
  const cases = allCases();
  $('#saved').innerHTML = cases.length ? cases.map(c => `<li><span>${escapeHtml(c.pseudoId || 'Sin identificador')} · ${escapeHtml(c.disease?.name || 'enfermedad no registrada')} · ${escapeHtml(c.status === 'completed' ? 'definitivo' : c.status === 'provisional' ? 'provisional' : 'borrador')} · ${escapeHtml(new Date(c.updatedAt || Date.now()).toLocaleString('es-ES'))}</span> <button type="button" class="secondary" data-load="${escapeHtml(c.id)}">Recuperar</button> <button type="button" class="secondary" data-del="${escapeHtml(c.id)}">Eliminar</button></li>`).join('') : '<li class="help">No hay casos guardados en este navegador.</li>';
  document.querySelectorAll('[data-load]').forEach(b => { b.onclick = async () => { if (dirty && !await ask('Recuperar caso', 'Hay cambios sin guardar. ¿Abrir otro caso y descartarlos?', 'Abrir')) return; const found = allCases().find(c => c.id === b.dataset.load); if (!found) return; form = normalizeCase(found); dirty = false; resetAssistant(); currentStage = form.completedAt ? 7 : 2; render(); toast('Caso recuperado.'); }; });
  document.querySelectorAll('[data-del]').forEach(b => { b.onclick = async () => { if (!await ask('Eliminar caso', '¿Eliminar este caso del navegador?', 'Eliminar')) return; deleteCase(b.dataset.del); if (form.id === b.dataset.del) { delete form.id; dirty = true; } renderSaved(); toast('Caso eliminado.'); }; });
}
function download(name, content, type) { const url = URL.createObjectURL(new Blob([content], {type})); const a = document.createElement('a'); a.href = url; a.download = name; a.hidden = true; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
async function copyText(text) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return 'api'; } } catch { /* método alternativo */ }
  const ta = $('#hceText'); ta.closest('details')?.setAttribute('open', ''); ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
  try { if (document.execCommand('copy')) return 'exec'; } catch { /* sin soporte */ }
  return 'manual';
}

$('#appVersion').textContent = VERSION;
$('#modelVersion').textContent = MODEL.version;
$('#modelCitation').textContent = MODEL.citation;
const draft = loadDraft();
if (draft) { form = draft.form; currentStage = draft.stage; dirty = true; }
render();
if (draft) toast('Se ha recuperado la evaluación en curso de esta pestaña (no guardada).');
