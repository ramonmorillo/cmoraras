// Casos clínicos SINTÉTICOS (ficticios) de demostración y prueba. No corresponden a pacientes reales.
// expected: resultado calculado A MANO con las Tablas 1–4 y los cortes de la p. 18 (no con el motor).
export const CASES = {
  // Niña con AME: edad 2 + clínicas (2+3+2+0+0+2) + farm (2+4+0+1+0) + soc (3+1+0+0) = 2+9+7+4 = 22 → P1
  ame: {
    text: 'Niña de 8 años con atrofia muscular espinal, diagnóstico genético confirmado. Forma grave. Progresión rápida. Ingresó en dos ocasiones por infección con descompensación en el último año: 2 ingresos en el último año. Sin antecedentes psiquiátricos. Sin otras comorbilidades. Seguimiento en CSUR. En tratamiento con nusinersen, revisiones cada 4 meses. Portadora de gastrostomía. Sin interacciones relevantes. Reacción adversa leve tras la punción. Buena adherencia. Dependencia total para las actividades de la vida diaria. Calidad de vida moderadamente afectada. Madre cuidadora: comprende bien el tratamiento. Condiciones socioeconómicas favorables. Usa la app del hospital.',
    values: {reproductive: 'no', severity: 'severe', progression: 'rapid', crises: 'yes', psychiatric: 'no', nonPsychiatric: 'no', careComplexity: 'high', modifyingTreatment: 'close', therapeuticComplexity: 'high', interactions: 'low', adverseEffects: 'mild', adherence: 'good', dependency: 'high', qualityOfLife: 'moderate', training: 'adequate', socioeconomic: 'favorable', digitalSkills: 'sufficient'},
    age: '8', expected: {total: 22, priority: 'P1', subtotals: {demographic: 2, clinical: 9, pharmacotherapeutic: 7, social: 4}}
  },
  // Adulto con enfermedad de Wilson estable: edad 0 + clínicas 1 + farm (1+2) + soc 0 = 4 → P3
  wilson: {
    text: 'Varón de 34 años con enfermedad de Wilson. Enfermedad leve. Enfermedad estable, sin progresión. Sin crisis ni descompensaciones en el último año. Sin patología psiquiátrica. HTA controlada. Seguimiento únicamente por digestivo. Tratamiento con trientina con revisiones cada 6 meses. Toma 3 medicamentos. Sin interacciones. Bien tolerado. Olvidos puntuales. Independiente para ABVD. Calidad de vida conservada. Comprende bien el tratamiento. Condiciones socioeconómicas favorables. Maneja bien aplicaciones.',
    values: {reproductive: 'no', severity: 'mild', progression: 'stable', crises: 'no', psychiatric: 'no', nonPsychiatric: 'mild', careComplexity: 'single', modifyingTreatment: 'standard', therapeuticComplexity: 'simple', interactions: 'low', adverseEffects: 'none', adherence: 'suboptimal', dependency: 'independent', qualityOfLife: 'preserved', training: 'adequate', socioeconomic: 'favorable', digitalSkills: 'sufficient'},
    age: '34', expected: {total: 4, priority: 'P3', subtotals: {demographic: 0, clinical: 1, pharmacotherapeutic: 3, social: 0}}
  },
  // Mujer con Fabry y deseo gestacional: 0 + clínicas 1+1+0+1+0+1 + farm 2+2+0+1+0 + soc 0+1+3+0 = 13 → P3 por puntuación, P1 por asignación directa
  fabry: {
    text: 'Mujer de 29 años con enfermedad de Fabry confirmada. Deseo gestacional en el próximo año. Forma moderada. Progresión lenta. Sin descompensaciones en el último año. Ansiedad leve. Sin otras comorbilidades. Seguimiento multidisciplinar por varias especialidades. Agalsidasa con revisiones cada 3 meses. Toma 5 medicamentos. Sin interacciones relevantes. Reacción infusional leve. Buena adherencia. Independiente para ABVD. Absentismo laboral ocasional. Barrera idiomática. Condiciones socioeconómicas favorables. Brecha digital.',
    values: {reproductive: 'yes', severity: 'moderate', progression: 'slow', crises: 'no', psychiatric: 'mild', nonPsychiatric: 'no', careComplexity: 'multi', modifyingTreatment: 'close', therapeuticComplexity: 'moderate', interactions: 'low', adverseEffects: 'mild', adherence: 'good', dependency: 'independent', qualityOfLife: 'moderate', training: 'difficulties', socioeconomic: 'favorable', digitalSkills: 'difficulties'},
    age: '29', expected: {total: 13, priority: 'P1', subtotals: {demographic: 0, clinical: 4, pharmacotherapeutic: 5, social: 4}}
  }
};
