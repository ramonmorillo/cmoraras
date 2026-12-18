// Configuración clínica del modelo CMO para pacientes con enfermedades raras (EERR).
// FUENTE ÚNICA de variables, opciones, puntuaciones, umbrales, excepciones y actuaciones.
// Fuente: «Adaptación del Modelo de Atención Farmacéutica CMO al Paciente con Enfermedades Raras», v1.0.
// Las páginas citadas (page) son las IMPRESAS en el documento (página del PDF = impresa + 1).
// Los textos de las opciones reproducen literalmente el documento; las aclaraciones propias se marcan como «Nota de implementación».
// No contiene lógica: el motor determinista está en src/clinical.js. Trazabilidad: docs/matriz-trazabilidad-clinica.md

export const MODEL = Object.freeze({
  id: 'cmo-eerr',
  name: 'Adaptación del Modelo de Atención Farmacéutica CMO al Paciente con Enfermedades Raras',
  version: '1.0',
  coordinators: 'Coordinadores: Ramón Morillo Verdugo y Mónica Climente Martí',
  publisher: 'Proyecto MAPEX · Sociedad Española de Farmacia Hospitalaria (SEFH)',
  // Sin URL: publicación oficial no verificada (CP-07: se cita sin enlace hasta su publicación definitiva).
  sourceUrl: '',
  citation: 'Morillo Verdugo R, Climente Martí M (coords.). Adaptación del Modelo de Atención Farmacéutica CMO al Paciente con Enfermedades Raras. Versión 1.0. Proyecto MAPEX, Sociedad Española de Farmacia Hospitalaria (SEFH); 2026.'
});

export const DIMENSIONS = Object.freeze({
  demographic: {label: 'Variables demográficas', short: 'Demográficas', max: 4, table: 'Tabla 1', page: '12'},
  clinical: {label: 'Variables clínicas', short: 'Clínicas', max: 13, table: 'Tabla 2', page: '13–15'},
  pharmacotherapeutic: {label: 'Variables farmacoterapéuticas', short: 'Farmacoterapéuticas', max: 14, table: 'Tabla 3', page: '15–16'},
  social: {label: 'Variables sociosanitarias', short: 'Sociosanitarias', max: 11, table: 'Tabla 4', page: '17–18'}
});

export const MAX_SCORE = 42; // p. 18: «siendo la puntuación máxima alcanzable de 42 puntos»

// Puntos de corte (p. 18): ≥22 → P1; <22 y >16 → P2; ≤16 → P3.
export const THRESHOLDS = Object.freeze({P1: 22, P2: 17});

/* Tipos de variable (p. 11):
 *  direct   — asignación directa de prioridad (no suma puntos).
 *  weighted — ponderada (0–4 puntos por opción).
 *  info     — informativa: no puntúa ni asigna prioridad.
 *  age      — ponderada a partir de la edad en años cumplidos (tramos de la Tabla 1).
 * source: origen previsto del dato según p. 19 ('hce' = historia clínica electrónica u otras fuentes; 'interview' = entrevista).
 */
const opt = (id, label, points, definition = '') => ({id, label, points, definition});

export const VARIABLES = Object.freeze([
  // ---------------- Demográficas (Tabla 1, p. 12)
  {id: 'reproductive', code: 'DEM-01', dim: 'demographic', kind: 'direct', page: '12, 19', source: 'hce',
    label: 'Situación reproductiva',
    help: 'Paciente embarazada, en periodo de lactancia o con deseo gestacional inminente (en el próximo año) → Prioridad 1 independientemente de la puntuación total (p. 19: «las mujeres embarazadas…»).',
    note: 'Aplicable a mujeres (p. 19; decisión del responsable clínico CP-03).',
    options: [opt('yes', 'Sí: mujer embarazada, en periodo de lactancia o con deseo gestacional inminente (en el próximo año)', 0), opt('no', 'No / no procede', 0)],
    autoPriority: {option: 'yes', priority: 'P1', label: 'Situación reproductiva (embarazo, lactancia o deseo gestacional inminente)'}},
  {id: 'age', code: 'DEM-02', dim: 'demographic', kind: 'age', page: '12', source: 'hce',
    label: 'Edad',
    help: 'Tramos: neonatos y lactantes (hasta 2 años) 4; preescolar y escolar (3–11) 2; adolescentes (12–17) 3; entre 18 y 60 años 0; más de 60 años 1.',
    note: 'Se usan años cumplidos (2 años → «hasta 2 años»; 60 años → «entre 18 y 60»), decisión CP-02.',
    bands: [
      {max: 2, label: 'Neonatos y lactantes (hasta 2 años)', points: 4},
      {max: 11, label: 'Preescolar y escolar (3-11 años)', points: 2},
      {max: 17, label: 'Adolescentes (12-17 años)', points: 3},
      {max: 60, label: 'Entre 18 y 60 años', points: 0},
      {max: Infinity, label: 'Más de 60 años', points: 1}
    ],
    range: {min: 0, max: 120}},
  // ---------------- Clínicas (Tabla 2, pp. 13–15)
  {id: 'severity', code: 'CLI-01', dim: 'clinical', kind: 'weighted', page: '13', source: 'hce',
    label: 'Gravedad de la enfermedad',
    options: [
      opt('mild', 'Enfermedad leve', 0, 'Manifestaciones clínicas controladas, sin afectación funcional relevante, sin daño orgánico significativo y sin riesgo inmediato de progresión o complicaciones graves.'),
      opt('moderate', 'Enfermedad moderada', 1, 'Presencia de síntomas persistentes o afectación clínica relevante que puede limitar parcialmente la autonomía o funcionalidad, con necesidad de seguimiento periódico y riesgo de progresión si no se controla adecuadamente.'),
      opt('severe', 'Enfermedad grave', 2, 'Situación con riesgo vital, discapacidad importante o daño orgánico relevante, asociada a alta probabilidad de complicaciones graves, necesidad de tratamiento intensivo o seguimiento estrecho.')
    ]},
  {id: 'progression', code: 'CLI-02', dim: 'clinical', kind: 'weighted', page: '13', source: 'hce',
    label: 'Curso progresivo',
    options: [
      opt('stable', 'Enfermedad estable, sin evidencia de deterioro clínico, funcional u orgánico (durante el último año)', 0),
      opt('slow', 'Enfermedad de progresión lenta, con deterioro gradual y necesidad de seguimiento periódico', 1),
      opt('rapid', 'Enfermedad de progresión rápida, con deterioro clínico u orgánico acelerado y alta probabilidad de complicaciones', 3)
    ]},
  {id: 'crises', code: 'CLI-03', dim: 'clinical', kind: 'weighted', page: '13', source: 'hce',
    label: 'Crisis agudas / descompensaciones',
    options: [
      opt('no', 'No. Ausencia de episodios agudos que requieran intervención urgente (durante el último año)', 0),
      opt('yes', 'Sí. Presencia de crisis o descompensaciones con necesidad de actuación urgente, hospitalización o tratamiento intensivo (durante el último año)', 2)
    ]},
  {id: 'psychiatric', code: 'CLI-04', dim: 'clinical', kind: 'weighted', page: '13–14', source: 'hce',
    label: 'Comorbilidades psiquiátricas',
    help: 'Las principales asociadas a las EERR son: ansiedad, depresión, estrés psicológico crónico, trastornos sueño-vigilia, deterioro cognitivo / problemas neuropsicológicos y aislamiento social.',
    options: [
      opt('no', 'No', 0),
      opt('mild', 'Presencia de comorbilidades psiquiátricas leves o controladas', 1, 'Leve: Son aquellas asociadas a afectación orgánica clínicamente relevante o progresiva, con posible limitación funcional parcial y necesidad de seguimiento estrecho o intervenciones terapéuticas específicas. Pueden aumentar el riesgo de complicaciones y complejidad asistencial, aunque sin situación de riesgo vital inmediato.'),
      opt('high', 'Presencia de comorbilidades psiquiátricas de alto impacto', 2, 'Alto impacto: Son aquellas comorbilidades psiquiátricas con repercusión significativa sobre la calidad de vida, la funcionalidad, la adherencia al tratamiento o el manejo de la enfermedad. Pueden requerir seguimiento especializado en salud mental y aumentar de forma importante la complejidad asistencial, interfiriendo en la autonomía del paciente o de sus cuidadores.')
    ]},
  {id: 'nonPsychiatric', code: 'CLI-05', dim: 'clinical', kind: 'weighted', page: '14', source: 'hce',
    label: 'Comorbilidades no psiquiátricas',
    help: 'No se incluyen las manifestaciones propias de la enfermedad rara, sino comorbilidades adicionales coexistentes.',
    options: [
      opt('no', 'No', 0),
      opt('mild', 'Paciente con afectación orgánica leve o controlada', 1, 'Leve: Son aquellas asociadas a afectación orgánica clínicamente relevante o progresiva, con posible limitación funcional parcial y necesidad de seguimiento estrecho o intervenciones terapéuticas específicas. Pueden aumentar el riesgo de complicaciones y complejidad asistencial, aunque sin situación de riesgo vital inmediato.'),
      opt('moderate', 'Paciente con afectación moderada', 2, 'Moderada: Son aquellas asociadas a afectación orgánica clínicamente relevante o progresiva, con posible repercusión funcional parcial y necesidad de seguimiento estrecho o intervenciones terapéuticas específicas. Pueden incrementar el riesgo de complicaciones y la complejidad asistencial, aunque sin situación de fallo orgánico avanzado o riesgo vital inmediato.')
    ]},
  {id: 'careComplexity', code: 'CLI-06', dim: 'clinical', kind: 'weighted', page: '14–15', source: 'hce',
    label: 'Complejidad asistencial',
    options: [
      opt('single', 'Enfermedad con afectación limitada y necesidad de seguimiento por una única especialidad', 0),
      opt('multi', 'Enfermedad con afectación de más de un sistema u órgano y necesidad de coordinación entre distintas especialidades', 1),
      opt('high', 'Enfermedad con afectación multisistémica o alta complejidad clínica que requiere seguimiento por múltiples especialidades y/o necesidad de atención en centro de referencia (CSUR u otros centros especializados) con coordinación estructurada', 2)
    ]},
  // ---------------- Farmacoterapéuticas (Tabla 3, pp. 15–16)
  {id: 'modifyingTreatment', code: 'FAR-01', dim: 'pharmacotherapeutic', kind: 'weighted', page: '15', source: 'hce',
    label: 'Tratamiento modificador para la enfermedad rara',
    options: [
      opt('none', 'Manejo fundamentalmente sintomático o de soporte, sin tratamiento modificador del curso de la enfermedad', 0),
      opt('standard', 'Tratamiento específico convencional o dirigido con necesidad de seguimiento periódico habitual (≥6 meses)', 1),
      opt('close', 'Tratamiento específico convencional o dirigido que requiera un seguimiento clínico-farmacoterapéutico estrecho (<6 meses) y/o evaluaciones específicas adicionales de resultados en salud', 2)
    ]},
  {id: 'therapeuticComplexity', code: 'FAR-02', dim: 'pharmacotherapeutic', kind: 'weighted', page: '15–16', source: 'hce',
    label: 'Complejidad terapéutica',
    options: [
      opt('simple', 'Tratamiento simple: ≤4 medicamentos, tratamiento estable, sin necesidad de ajustes frecuentes, monitorización intensiva ni dispositivos y técnicas complejas para su administración', 0),
      opt('moderate', 'Tratamiento moderadamente complejo: polifarmacia (≥5 medicamentos) o necesidad de ajustes/monitorización en un periodo ≥6 meses', 2),
      opt('high', 'Tratamiento altamente complejo. Presenta alguna de las siguientes condiciones: hiperpolifarmacia (≥10 medicamentos), dietas terapéuticas estrictas, ajustes frecuentes en un periodo <6 meses o necesidad de dispositivos y técnicas complejas para administración o soporte terapéutico domiciliario', 4)
    ]},
  {id: 'interactions', code: 'FAR-03', dim: 'pharmacotherapeutic', kind: 'weighted', page: '16', source: 'hce',
    label: 'Interacciones farmacológicas',
    options: [
      opt('low', 'Riesgo bajo de interacciones farmacológicas clínicamente relevantes', 0),
      opt('high', 'Riesgo alto de interacciones farmacológicas clínicamente relevantes que requieren vigilancia, ajuste terapéutico o monitorización estrecha', 2)
    ]},
  {id: 'adverseEffects', code: 'FAR-04', dim: 'pharmacotherapeutic', kind: 'weighted', page: '16', source: 'hce',
    label: 'Efectos adversos',
    options: [
      opt('none', 'Paciente sin sospecha o evidencia de efectos adversos', 0),
      opt('mild', 'Paciente con sospecha o evidencia de efectos adversos leves o moderados', 1, 'Leves: signos o síntomas fácilmente tolerables que no causan pérdida de tiempo en actividades normales; no requieren terapia ni evaluación médica; transitorios. Moderados: pueden interferir con las actividades diarias del paciente, pero generalmente mejoran con medidas terapéuticas.'),
      opt('severe', 'Paciente con sospecha o evidencia de efectos adversos graves', 3, 'Graves: interrumpen las actividades diarias normales y generalmente requieren terapia farmacológica sistémica u otro tratamiento; usualmente son incapacitantes.')
    ]},
  {id: 'adherence', code: 'FAR-05', dim: 'pharmacotherapeutic', kind: 'weighted', page: '16, 19', source: 'interview',
    label: 'Adherencia',
    help: 'Medida a través de la entrevista con el paciente y/o cuidador, el registro de dispensación y la aplicación de herramientas validadas de adherencia, como la Escala Visual Analógica de Adherencia (EVA) y el cuestionario AdheQuart.',
    options: [
      opt('good', 'Buena adherencia al tratamiento (cumplimiento adecuado) y/o bajo riesgo de no adherencia', 0),
      opt('suboptimal', 'Adherencia subóptima o irregular (dificultades puntuales de cumplimiento) y/o riesgo intermedio de no adherencia', 2),
      opt('poor', 'Mala adherencia (incumplimiento frecuente con impacto clínico) y/o alto riesgo de no cumplimiento', 3)
    ]},
  // ---------------- Sociosanitarias (Tabla 4, pp. 17–18)
  {id: 'dependency', code: 'SOC-01', dim: 'social', kind: 'weighted', page: '17, 19', source: 'interview',
    label: 'Dependencia funcional',
    options: [
      opt('independent', 'Paciente independiente para actividades básicas e instrumentales de la vida diaria', 0),
      opt('moderate', 'Paciente con dependencia moderada (requiere apoyo parcial para actividades diarias)', 2),
      opt('high', 'Paciente con alta dependencia (requiere ayuda continua o total)', 3)
    ]},
  {id: 'qualityOfLife', code: 'SOC-02', dim: 'social', kind: 'weighted', page: '17, 19', source: 'interview',
    label: 'Calidad de vida',
    options: [
      opt('preserved', 'Conservada, sin limitaciones relevantes en actividad diaria, social, laboral o escolar', 0),
      opt('moderate', 'Moderadamente afectada, con limitaciones funcionales, sociales, laborales o escolares parciales, como absentismo ocasional, reducción de rendimiento o necesidad de adaptaciones', 1),
      opt('severe', 'Gravemente deteriorada, con alto impacto físico, emocional o social, incapacidad para mantener actividad laboral/escolar habitual o limitación significativa de la autonomía', 3)
    ]},
  {id: 'training', code: 'SOC-03', dim: 'social', kind: 'weighted', page: '17', source: 'hce',
    label: 'Formación del paciente/cuidador',
    options: [
      opt('adequate', 'Paciente/cuidador sin dificultades relevantes para comprender y manejar las pautas terapéuticas y el autocuidado asociado a la enfermedad', 0),
      opt('difficulties', 'Paciente/cuidador con dificultades en la comprensión o manejo del tratamiento y autocuidado debido a baja alfabetización sanitaria, barrera idiomática, dificultades cognitivas', 3)
    ]},
  {id: 'socioeconomic', code: 'SOC-04', dim: 'social', kind: 'weighted', page: '17–18, 19', source: 'interview',
    label: 'Nivel socioeconómico',
    options: [
      opt('favorable', 'Paciente con condiciones socioeconómicas favorables', 0),
      opt('unfavorable', 'Paciente con condiciones socioeconómicas desfavorables', 2, 'Se considera desfavorable si sus condiciones pueden provocar que no se mantenga la medicación o no se administre el tratamiento en las condiciones de salubridad y conservación adecuadas o mantenimiento de condiciones de vida saludables; o si se encuentra en una situación sin hogar, aislamiento social, sin apoyo familiar (con o sin dependencia funcional), inestabilidad financiera, etc.')
    ]},
  {id: 'digitalSkills', code: 'SOC-05', dim: 'social', kind: 'info', page: '18, 19', source: 'interview',
    label: 'Competencias digitales (variable informativa)',
    help: 'Variable informativa: orienta la atención farmacéutica (p. ej., canales telemáticos), sin contribuir a la puntuación ni a la asignación del nivel de prioridad.',
    options: [
      opt('sufficient', 'Paciente/cuidador con acceso y capacidad suficiente para utilizar herramientas digitales y canales telemáticos de seguimiento (apps, portales sanitarios o herramientas digitales de salud)', 0),
      opt('difficulties', 'Paciente/cuidador con dificultades de acceso o manejo de herramientas digitales que limitan el seguimiento remoto, la comunicación telemática o el uso autónomo de recursos digitales de salud', 0)
    ]}
]);

export const PRIORITY_LABELS = Object.freeze({P1: 'Prioridad 1', P2: 'Prioridad 2', P3: 'Prioridad 3'});

// Grupos de enfermedades raras contemplados por la adaptación (pp. 7 y 10). Informativo: no puntúa.
export const DISEASE_GROUPS = Object.freeze([
  ['metabolic', 'Errores congénitos del metabolismo'],
  ['neurological', 'Enfermedades neurológicas'],
  ['hepatobiliary', 'Enfermedades hepatobiliares'],
  ['complementRenal', 'Patologías relacionadas con el complemento y la afectación renal'],
  ['other', 'Otra enfermedad rara no incluida en estos grupos']
]);
// Sugerencias locales del campo de texto libre: solo entidades mencionadas en el propio documento. No puntúan.
export const DISEASE_SUGGESTIONS = Object.freeze([
  'Atrofia muscular espinal', 'Distrofia muscular de Duchenne', 'Distrofia muscular de Becker', 'Enfermedad de Fabry',
  'Enfermedad de Wilson', 'Síndrome de Alagille', 'Trastornos del ciclo de la urea', 'Colestasis intrahepática genética'
]);

// Periodicidad de aplicación del modelo (p. 20). No hay periodicidad de seguimiento diferenciada por nivel.
export const PERIODICITY_TEXT = 'Aplicar el modelo al inicio del tratamiento y/o cuando exista algún cambio en el mismo. Independientemente de la prioridad, reestratificar con periodicidad anual salvo: a) decisión del profesional; b) cambio en la dosis o la posología del tratamiento. El farmacéutico puede aplicar el modelo siempre que lo considere necesario (p. 20). El documento no establece una periodicidad de seguimiento distinta para cada nivel.';
export const OVERRIDE_TEXT = 'La puntuación no exime el criterio profesional: si se considera elevar a un paciente a un nivel superior por circunstancias particulares o puntuales, es conveniente realizarlo (p. 20).';

// Actuaciones de AF (Tablas 5–7). Acumulativas (p. 20): P1 = P1+P2+P3; P2 = P2+P3; P3 = P3.
export const CUMULATIVE = true;
export const ACTION_GROUPS = Object.freeze({
  sft: 'Seguimiento farmacoterapéutico-clínico',
  edu: 'Educación y formación del paciente y el entorno de cuidados',
  coord: 'Coordinación con otros equipos'
});
const A = (level, group, label) => ({level, group, label});
export const ACTIONS = Object.freeze([
  // Tabla 5 — Prioridad 3 (pp. 20–22)
  A('P3', 'sft', 'Revisar y validar el tratamiento específico, sintomático o de soporte, considerando su adecuación (en especial, al fenotipo o genotipo de la enfermedad), efectividad y seguridad, así como la edad, el peso, la función renal y hepática y las comorbilidades.'),
  A('P3', 'sft', 'Conciliar y revisar la medicación concomitante, incluyendo automedicación, suplementos y productos de fitoterapia, para detectar interacciones, duplicidades y otros problemas relacionados con la medicación.'),
  A('P3', 'sft', 'Evaluar, en las revisiones habituales, la respuesta y seguridad del tratamiento mediante los parámetros clínicos, analíticos u otros parámetros disponibles que se hayan establecido en base a los OFT, incluyendo, cuando proceda, los resultados proporcionados por los pacientes o cuidadores mediante PROMs.'),
  A('P3', 'sft', 'Identificar y valorar las sospechas de reacciones adversas al tratamiento y notificarlas, cuando corresponda, a través de los canales de farmacovigilancia establecidos.'),
  A('P3', 'sft', 'Valorar la adherencia e identificar dificultades para iniciar o mantener el tratamiento, acordando medidas de apoyo.'),
  A('P3', 'sft', 'Comprobar que la formulación, vía y dispositivos de administración se adecuan a las necesidades del paciente, especialmente ante dificultades de deglución, limitaciones funcionales o administración por sonda.'),
  A('P3', 'sft', 'Verificar las medidas de prevención y monitorización requeridas por cada tratamiento, de acuerdo con su ficha técnica y los protocolos asistenciales.'),
  A('P3', 'sft', 'Aplicar el seguimiento específico requerido por terapias complejas o avanzadas, conforme a sus protocolos cuando proceda.'),
  A('P3', 'sft', 'Revisar periódicamente la evidencia científica disponible y las recomendaciones terapéuticas, valorando con el equipo asistencial la necesidad de actualizar el abordaje y los OFT del paciente.'),
  A('P3', 'edu', 'Facilitar información escrita y/o verbal, adecuada a la edad: información sobre patología, importancia del tratamiento, cumplimiento terapéutico y prevención.'),
  A('P3', 'edu', 'Adaptar los materiales ante barreras cognitivas, idiomáticas o de alfabetización sanitaria.'),
  A('P3', 'edu', 'Facilitar un plan de medicación comprensible y actualizado: finalidad, dosis, horarios, conservación, administración e instrucciones específicas ante incidencias.'),
  A('P3', 'edu', 'Formar en el manejo de la medicación, los dispositivos y las herramientas de monitorización (aplicaciones, registros y otros materiales digitales), adaptando la formación a las condiciones individuales y comprobando la comprensión del paciente o cuidador.'),
  A('P3', 'edu', 'Favorecer la autonomía progresiva y preparar la transición a la atención de adultos, según la edad y capacidad del paciente.'),
  A('P3', 'edu', 'Explicar los signos de alarma y las situaciones que requieren consulta, indicando a quién contactar y con qué urgencia y facilitar un plan individualizado de actuación ante crisis o descompensaciones, cuando corresponda.'),
  A('P3', 'edu', 'Promover el autocuidado y la participación en las decisiones, adaptando las recomendaciones a la enfermedad, edad, autonomía y circunstancias del paciente.'),
  A('P3', 'edu', 'Facilitar materiales y fuentes de información fiables sobre su enfermedad, asociaciones de pacientes (AAPP) y los canales de contacto con FH.'),
  A('P3', 'coord', 'Registrar las intervenciones, los problemas detectados y los OFT en la historia clínica.'),
  A('P3', 'coord', 'Compartir la información relevante con el equipo responsable y el centro de referencia, favoreciendo criterios y mensajes coherentes.'),
  A('P3', 'coord', 'Coordinar las dispensaciones y consultas para facilitar la continuidad del tratamiento y reducir desplazamientos evitables.'),
  A('P3', 'coord', 'Identificar dificultades del paciente o del entorno de cuidados para acceder al tratamiento y mantenerlo adecuadamente, y facilitar los recursos pertinentes, como programas de proximidad o apoyos psicosociales.'),
  A('P3', 'coord', 'Establecer un plan de contingencia ante problemas de suministro o imposibilidad de administración, con el equipo y los centros implicados.'),
  A('P3', 'coord', 'Realizar registros estructurados de los OFT, los problemas detectados, las intervenciones realizadas y los resultados en salud obtenidos, para facilitar la continuidad asistencial, la evaluación de los tratamientos y la generación de evidencia en práctica clínica real.'),
  // Tabla 6 — Prioridad 2 (pp. 22–23)
  A('P2', 'sft', 'Desarrollar un plan de intervención sobre los problemas identificados, concretando objetivos, actuaciones y criterios para evaluar su resolución.'),
  A('P2', 'sft', 'Realizar un seguimiento proactivo y programado de la respuesta al tratamiento, acordando con el equipo los parámetros y la periodicidad de revisión según la enfermedad y las necesidades del paciente.'),
  A('P2', 'sft', 'Profundizar en las causas de adherencia subóptima o factores pronósticos mediante métodos complementarios, como la entrevista, los registros de dispensación y los cuestionarios adecuados a la población.'),
  A('P2', 'sft', 'Reevaluar de forma proactiva con el equipo medidas de simplificación o adaptación de la pauta ante complejidad terapéutica, dificultades de administración o interferencia con la vida cotidiana, comprobando su utilidad en revisiones posteriores.'),
  A('P2', 'sft', 'Reforzar el seguimiento tras inicios o cambios de tratamiento y transiciones asistenciales, mediante contactos planificados para comprobar la tolerabilidad, la comprensión de las nuevas pautas y la continuidad terapéutica.'),
  A('P2', 'edu', 'Realizar intervenciones educativas y motivacionales dirigidas a las barreras identificadas (cognitivas, idiomáticas o de alfabetización sanitaria, por ejemplo), revisando su resultado en contactos posteriores.'),
  A('P2', 'edu', 'Acordar objetivos alcanzables con el paciente/cuidador y revisar de forma programada los avances y las dificultades para cumplirlos, adaptando la organización de la medicación a sus rutinas, necesidades de apoyo y actividad escolar o laboral, y respetando los requisitos de administración.'),
  A('P2', 'edu', 'Reentrenar al paciente o cuidador cuando se detecten dificultades con la preparación, administración o conservación del tratamiento, comprobando la adquisición de las habilidades necesarias y su mantenimiento en el seguimiento.'),
  A('P2', 'edu', 'Explorar de forma proactiva la sobrecarga del cuidador, malestar emocional o pérdida de capacidad que interfieran en el manejo terapéutico y coordinar apoyos para mantener una administración segura.'),
  A('P2', 'coord', 'Programar contactos proactivos entre visitas, presenciales o a distancia según la necesidad.'),
  A('P2', 'coord', 'Coordinar las actuaciones con las especialidades y servicios de apoyo implicados, especialmente ante afectación multisistémica o dificultades emocionales, nutricionales y sociales.'),
  A('P2', 'coord', 'Acordar con los equipos implicados el seguimiento tras ingresos, altas o cambios de tratamiento, verificando la transmisión de la información, la disponibilidad de la medicación y la comprensión del nuevo plan por parte del paciente o cuidador.'),
  A('P2', 'coord', 'Recoger la experiencia del paciente sobre información, acceso y coordinación, mediante PREMs cuando proceda, y promover actuaciones de mejora sobre los problemas detectados, revisando su resultado.'),
  A('P2', 'coord', 'Analizar, junto con las especialidades y los servicios implicados, las posibles discrepancias entre los resultados comunicados por los pacientes (PROs) y los parámetros clínicos disponibles, para comprender sus causas y orientar la toma de decisiones compartida.'),
  A('P2', 'coord', 'Establecer, en el seno de los equipos o comités multidisciplinares, según el centro, protocolos compartidos de seguimiento farmacoterapéutico (SFT) que definan los PNTs y las responsabilidades de los profesionales implicados, para facilitar la continuidad asistencial y la consecución de los OFT acordados.'),
  A('P2', 'coord', 'Revisar de forma anticipada la disponibilidad del tratamiento ante dificultades previsibles de suministro o administración, y coordinar las medidas del plan de contingencia.'),
  // Tabla 7 — Prioridad 1 (pp. 24–25)
  A('P1', 'sft', 'Intensificar el seguimiento de los problemas que comprometen la seguridad, la respuesta al tratamiento o su continuidad, estableciendo objetivos a corto plazo, contactos adicionales y criterios explícitos de alerta y actuación.'),
  A('P1', 'sft', 'Revisar de forma estrecha la medicación ante cambios clínicos o terapéuticos relevantes, priorizando la resolución de discrepancias, interacciones y otros problemas que comprometan la seguridad, y comprobando el resultado de las medidas acordadas.'),
  A('P1', 'sft', 'Reevaluar con el equipo los objetivos y las alternativas de intervención cuando persistan una respuesta insuficiente, problemas de tolerabilidad o dificultades graves de adherencia, estableciendo plazos de revisión ajustados al riesgo y comprobando de forma estrecha el resultado de las actuaciones.'),
  A('P1', 'sft', 'Anticipar y abordar con el equipo las dificultades que puedan impedir una administración segura o comprometer la continuidad del tratamiento, acordando alternativas y verificando su aplicación mediante un seguimiento estrecho.'),
  A('P1', 'sft', 'Evaluar de forma exhaustiva la adecuación y seguridad del tratamiento durante el embarazo, la lactancia o la planificación gestacional, en coordinación con los especialistas responsables, y acordar un seguimiento individualizado que permita anticipar y revisar los cambios necesarios.'),
  A('P1', 'edu', 'Desarrollar un programa educativo intensivo sobre las dificultades que comprometen el manejo del tratamiento, con comprobación práctica del aprendizaje y refuerzo frecuente hasta alcanzar un manejo adecuado.'),
  A('P1', 'edu', 'Revisar y actualizar el plan personalizado de medicación y actuación ante incidencias previsibles, adaptado a la complejidad del tratamiento y a la capacidad del paciente o cuidador.'),
  A('P1', 'edu', 'Reforzar de forma continuada el reconocimiento y la comunicación temprana de cambios clínicos, efectos adversos o dificultades que requieran una intervención rápida.'),
  A('P1', 'coord', 'Participar en la revisión multidisciplinar de los casos de mayor complejidad, con una frecuencia ajustada al riesgo de cada paciente, compartiendo la evolución de los objetivos y las intervenciones pendientes.'),
  A('P1', 'coord', 'Promover los circuitos de comunicación rápida ante incidencias relevantes, incluida la coordinación con urgencias, Centros, Servicios y Unidades de Referencia (CSUR) o centros con experiencia cuando esté indicado, y comprobar la puesta en marcha de las actuaciones acordadas.'),
  A('P1', 'coord', 'Preparar de forma anticipada y conjuntamente los ingresos programados, intervenciones o traslados que puedan alterar la administración del tratamiento.'),
  A('P1', 'coord', 'Coordinar de forma prioritaria la resolución de barreras que comprometan la continuidad inmediata del tratamiento, manteniendo el contacto con el paciente, el entorno de cuidados y los servicios implicados.'),
  A('P1', 'coord', 'Establecer y aplicar, en el seno de los equipos o comités multidisciplinares, protocolos compartidos de SFT para pacientes de mayor complejidad, que definan los procedimientos y las responsabilidades dentro del centro, así como los criterios y circuitos de derivación y coordinación con CSUR o centros con experiencia, para facilitar la continuidad asistencial y la consecución de los OFT acordados.'),
  A('P1', 'coord', 'Activar y coordinar el plan de contingencia ante una interrupción inminente o efectiva del tratamiento, acordando con el equipo las alternativas pertinentes y realizando un seguimiento estrecho hasta restablecer su continuidad.'),
  A('P1', 'coord', 'Colaborar con el equipo asistencial en la identificación y valoración de nuevas oportunidades terapéuticas para pacientes sin alternativas de tratamiento adecuadas, incluida la posible participación en ensayos clínicos.')
]);
export const ACTION_TABLES = Object.freeze({P3: 'Tabla 5 (pp. 20–22)', P2: 'Tabla 6 (pp. 22–23)', P1: 'Tabla 7 (pp. 24–25)'});
