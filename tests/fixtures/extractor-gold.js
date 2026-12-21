// Banco sintético de 36 casos (TOTALMENTE FICTICIOS; ninguna historia real) con referencia manual.
// 'dev' (12) se usó para ajustar el adaptador; 'eval' (24) se redactó antes de ejecutar el adaptador sobre ellos.
// Codificación: id de opción del modelo (p. ej. 'severe', 'yes'; la edad, en años cumplidos como texto);
// 'review' = debe quedar para revisión (dudoso, derivado, variable manual, grado sin criterio operativo, solo familiar);
// ausente = sin información en el texto. La referencia se fijó por las definiciones de raras-model.js,
// no por la salida del extractor. No es validación clínica externa.
const c = (set, id, title, text, gold) => ({id, set, title, text, gold});
export const REFERENCE_DATE = '2026-12-21'; // fecha fija de la evaluación (nunca el reloj)
export const GOLD = [
  c('dev', 'D01', 'Embarazo y edad', 'Mujer de 34 años embarazada de 12 semanas.', {reproductive: 'yes', age: '34'}),
  c('dev', 'D02', 'Gravedad y progresión', 'Paciente de 7 años. Enfermedad grave con progresión rápida.', {age: '7', severity: 'severe', progression: 'rapid'}),
  c('dev', 'D03', 'Edad en meses (años cumplidos)', 'Lactante de 8 meses.', {age: '0'}),
  c('dev', 'D04', 'Sin crisis con periodo', 'Sin ingresos en el último año.', {crises: 'no'}),
  c('dev', 'D05', 'Episodio agudo reciente', '2 ingresos en el último año por descompensación metabólica.', {crises: 'yes'}),
  c('dev', 'D06', 'Antecedentes familiares', 'Madre con depresión. Padre con diabetes.', {psychiatric: 'review', nonPsychiatric: 'review'}),
  c('dev', 'D07', 'Centro de referencia y multisistémica', 'Seguimiento en CSUR. Afectación multisistémica.', {careComplexity: 'high'}),
  c('dev', 'D08', 'Recuento de medicamentos', 'Toma 6 medicamentos de forma crónica.', {therapeuticComplexity: 'moderate'}),
  c('dev', 'D09', 'Adherencia y efectos adversos', 'Buena adherencia. Sin efectos adversos.', {adherence: 'good', adverseEffects: 'none'}),
  c('dev', 'D10', 'Barrera idiomática', 'No habla castellano; precisa intérprete.', {training: 'difficulties'}),
  c('dev', 'D11', 'Tratamiento específico y periodicidad', 'Tratamiento con agalsidasa. Revisiones cada 3 meses.', {modifyingTreatment: 'close'}),
  c('dev', 'D12', 'Varón', 'Varón de 45 años.', {age: '45', reproductive: 'no'}),

  c('eval', 'E01', 'Informe completo', 'Mujer de 28 años con enfermedad de Fabry. Enfermedad moderada, progresión lenta. Deseo gestacional inminente en el próximo año. 1 ingreso en el último año por crisis. Ansiedad controlada. Hipertensión arterial leve. Seguimiento en centro de referencia con afectación multisistémica. Tratamiento con agalsidasa; revisiones cada 6 meses. Toma 7 medicamentos. Buena adherencia. Sin efectos adversos. Calidad de vida conservada. Independiente para las ABVD. Comprende bien el tratamiento. Maneja bien aplicaciones.',
    {reproductive: 'yes', age: '28', severity: 'moderate', progression: 'slow', crises: 'yes', psychiatric: 'mild', nonPsychiatric: 'mild', careComplexity: 'high', modifyingTreatment: 'standard', therapeuticComplexity: 'moderate', adherence: 'good', adverseEffects: 'none', qualityOfLife: 'preserved', dependency: 'independent', training: 'adequate', digitalSkills: 'sufficient'}),
  c('eval', 'E02', 'Informe mínimo', 'Paciente en seguimiento.', {}),
  c('eval', 'E03', 'Varón estable', 'Varón de 15 años. Sin crisis en el último año. Clínicamente estable. Sin progresión.', {reproductive: 'no', age: '15', crises: 'no', progression: 'stable'}),
  c('eval', 'E04', 'Niña con dependencia', 'Niña de 2 años con enfermedad rara. Tratamiento sintomático. Dependencia total. Calidad de vida gravemente afectada.', {age: '2', modifyingTreatment: 'none', dependency: 'high', qualityOfLife: 'severe'}),
  c('eval', 'E05', 'Solo antecedentes familiares', 'Hermano con epilepsia. Madre con ansiedad.', {psychiatric: 'review', nonPsychiatric: 'review'}),
  c('eval', 'E06', 'Embarazo, lactancia y deseo descartados', 'No está embarazada ni en lactancia ni con deseo gestacional.', {reproductive: 'no'}),
  c('eval', 'E07', 'Deseo gestacional sin plazo', 'Mujer de 40 años con deseo gestacional.', {age: '40', reproductive: 'review'}),
  c('eval', 'E08', 'Lactancia del lactante', 'Lactante de 4 meses con lactancia materna.', {age: '0'}),
  c('eval', 'E09', 'Gravedad negada', 'Enfermedad no grave.', {severity: 'review'}),
  c('eval', 'E10', 'Ausencia de crisis sin periodo', 'Sin crisis.', {crises: 'review'}),
  c('eval', 'E11', 'Crisis antigua', 'Crisis hiperamoniémica hace 3 años.', {crises: 'review'}),
  c('eval', 'E12', 'Polimedicado sin número', 'Paciente polimedicado.', {therapeuticComplexity: 'review'}),
  c('eval', 'E13', 'Pocos medicamentos', '3 medicamentos de forma crónica.', {therapeuticComplexity: 'review'}),
  c('eval', 'E14', 'Hiperpolifarmacia y nutrición enteral', 'Toma 12 medicamentos. Nutrición enteral por gastrostomía.', {therapeuticComplexity: 'high'}),
  c('eval', 'E15', 'Dieta estricta', 'Dieta hipoproteica estricta. Toma 5 medicamentos.', {therapeuticComplexity: 'high'}),
  c('eval', 'E16', 'Sin tratamiento específico', 'Sin tratamiento específico. Manejo sintomático.', {modifyingTreatment: 'none'}),
  c('eval', 'E17', 'Tratamiento sin periodicidad', 'En tratamiento con risdiplam.', {modifyingTreatment: 'review'}),
  c('eval', 'E18', 'Interacciones (variable manual)', 'Interacciones clínicamente relevantes con anticonvulsivantes.', {interactions: 'review'}),
  c('eval', 'E19', 'Efecto adverso grave', 'Efecto adverso grave con la infusión.', {adverseEffects: 'severe'}),
  c('eval', 'E20', 'Efectos adversos posibles', 'Posibles efectos adversos con el tratamiento.', {adverseEffects: 'review'}),
  c('eval', 'E21', 'Mala adherencia', 'Mala adherencia. No acude a las revisiones.', {adherence: 'poor'}),
  c('eval', 'E22', 'Medida cuantitativa de adherencia', 'EVA de adherencia 70 %.', {adherence: 'review'}),
  c('eval', 'E23', 'Situación social', 'Vive sola, sin apoyo familiar. Sin acceso a internet. Dificultades de comprensión del tratamiento.', {socioeconomic: 'unfavorable', digitalSkills: 'difficulties', training: 'difficulties'}),
  c('eval', 'E24', 'Texto en inglés (fuera de alcance)', 'Child aged 5 years with severe disease. Poor adherence.', {age: '5', severity: 'severe', adherence: 'poor'})
];
