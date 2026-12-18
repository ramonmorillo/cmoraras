import {VARIABLES, DISEASE_SUGGESTIONS, scoreVariable, parseAge, variableById} from './clinical.js';

// Analizador local y determinista de texto clínico (sin red, sin IA, sin servicios externos). Propone; nunca decide.
// Arquitectura reutilizada de la herramienta de referencia SIAF-CMO (extractor v2.0: contexto lingüístico, negación, incertidumbre,
// familiares, agregación con contradicciones); reglas y diccionarios sustituidos por los de enfermedades raras.
// Cada propuesta conserva la evidencia literal SOLO en memoria y requiere confirmación profesional.
// Estados: detectado, ausencia_explicita (opción sin puntuación), dudoso, contradictorio, no_atribuible, no_mencionado.
// Principio: el diagnóstico de una enfermedad rara NUNCA genera por sí solo propuestas de discapacidad, dependencia,
// gravedad, complejidad, falta de adherencia ni necesidades sociales.
export const EXTRACTOR_VERSION = '1.0.0';
export const NETWORK_FREE = true;

// ---------------------------------------------------------------------------------------------
// Utilidades de texto (reutilizadas de la herramienta de referencia SIAF-CMO)
const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const NUM_WORDS = {un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, ningun: 0, ninguno: 0, ninguna: 0};
const NUM = '(\\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|ningun|ninguno|ninguna)';
const toNumber = s => { if (s === undefined || s === null) return null; const k = String(s).trim(); if (k in NUM_WORDS) return NUM_WORDS[k]; const n = Number(k.replace(',', '.')); return Number.isFinite(n) ? n : null; };
const SENTENCE_SEP = /[.;\n]\s|[;\n]|\.$/g;
const CLAUSE_SEP = /[.;:,\n()]|\s(?:pero|aunque|sin embargo|mientras que|y)\s/g;
function lastBoundary(t, index, re) { let pos = 0; re.lastIndex = 0; let m; while ((m = re.exec(t)) && m.index < index) { pos = m.index + m[0].length; if (m[0].length === 0) re.lastIndex++; } return pos; }
function nextBoundary(t, index, re) { re.lastIndex = index; const m = re.exec(t); return m ? m.index : t.length; }
function contextOf(t, m) {
  const start = m.index, end = m.index + m[0].length;
  const sStart = lastBoundary(t, start, SENTENCE_SEP), sEnd = nextBoundary(t, end, SENTENCE_SEP);
  const cStart = Math.max(sStart, lastBoundary(t, start, CLAUSE_SEP));
  return {start, end, sStart, sEnd, sentence: t.slice(sStart, sEnd), before: t.slice(Math.max(cStart, start - 45), start), sentenceBefore: t.slice(Math.max(sStart, start - 80), start), after: t.slice(end, Math.min(sEnd, end + 40))};
}
const NEGATION_AFTER = /^\s*(descartad[oa]s?|negativ[oa]s?|ausentes?|excluid[oa]s?)\b/;
const NEGATION = /(?:^|[^a-z])(no|niega|sin|ni|nunca|descarta|descartad[oa]s?|se descarta|ausencia de|negativ[oa] para|libre de)\b(?!\s+se\s+descart)[^]*$/;
const UNCERTAIN = /(sospech|posible|probable|dudos|a descartar|no se (puede )?descart|sin descartar|pendiente de (confirmar|valorar|estudio|diagnostico)|en estudio|a valorar|compatible con|\?)/;
const FAMILY_NEAR = /(antecedentes? familiar|\baf\b|\b(madre|padre|herman[oa]s?|abuel[oa]s?|ti[oa]s?|prim[oa]s?|conyuge|pareja|marido|esposa?)\b)/;
const FAMILY_SENTENCE = /(antecedentes? familiares?|\baf\s*:)/;
// Temporalidad: suspendido / previo / antecedente (no actual).
const PAST = /(suspendid|retirad|discontinu|abandonad[oa] hace|previamente|anteriormente|hasta (el )?(ano )?(19|20)\d\d|en (19|20)\d\d|hace (\d+|un|una|dos|tres|cuatro|cinco|varios) anos|antecedente de|historia previa de|resuelt|en remision)/;

function polarityOf(ctx, rule) {
  if (rule.uncertain !== false && UNCERTAIN.test(ctx.sentence)) return 'review';
  if (rule.family !== false && (FAMILY_NEAR.test(ctx.before) || FAMILY_SENTENCE.test(ctx.sentenceBefore) || /^\s*\((madre|padre|herman|abuel)/.test(ctx.after))) return 'family';
  if (rule.negatable !== false && (NEGATION.test(ctx.before) || NEGATION_AFTER.test(ctx.after))) return rule.negated || 'review';
  if (rule.temporal !== false && PAST.test(ctx.sentence)) return 'past';
  return rule.on;
}

// ---------------------------------------------------------------------------------------------
// Diccionarios locales (detección; nunca puntúan por sí mismos). Pendientes de validación farmacéutica.
const PSY_TERMS = 'ansiedad|trastorno de ansiedad|depresion|depresivo|sindrome depresivo|estres psicologico( cronico)?|estres cronico|insomnio|trastornos? (del )?sueno|trastornos? sueno-vigilia|deterioro cognitivo|problemas? neuropsicologic[oa]s?|trastorno neuropsicologico|aislamiento social|tdah|trastorno bipolar|esquizofrenia|psicosis|trastorno obsesivo|trastorno de (la )?conducta';
const NONPSY_TERMS = '\\bhta\\b|hipertension arterial|diabetes( mellitus)?|\\bdm ?[12]?\\b|dislipemia|dislipidemia|hipercolesterolemia|obesidad|insuficiencia cardiaca|cardiopatia|fibrilacion auricular|enfermedad renal cronica|\\berc\\b|insuficiencia renal|hipotiroidismo|hipertiroidismo|osteoporosis|asma|\\bepoc\\b|artritis|epilepsia|migrana|hepatopatia|anemia|neoplasia|cancer';
// Tratamientos dirigidos/modificadores frecuentes en los cuatro grupos (diccionario local de apoyo a la detección).
const SPECIFIC_TX = 'tratamiento (especifico|modificador|dirigido)|terapia (enzimatica sustitutiva|de reemplazo enzimatico|genica|de chaperona|avanzada)|\\btes\\b|\\btre\\b|nusinersen|risdiplam|onasemnogen\\w*|eculizumab|ravulizumab|iptacopan|pegcetacoplan|danicopan|agalsidasa|migalastat|imiglucerasa|velaglucerasa|eliglustat|miglustat|alglucosidasa|avalglucosidasa|cipaglucosidasa|sapropterina|pegvaliasa|nitisinona|acido carglumico|fenilbutirato|benzoato sodico|trientina|penicilamina|acetato de zinc|odevixibat|maralixibat|acido obeticolico|acido ursodesoxicolico|ataluren|givinostat|vamorolona|tafamidis|patisiran|vutrisiran|inotersen|eplontersen';
const SYMPTOMATIC_TX = 'tratamiento (sintomatico|de soporte|paliativo)|manejo (sintomatico|de soporte)|sin tratamiento (especifico|modificador|dirigido)|no (existe|dispone de) tratamiento (especifico|modificador)';
const HIGH_COMPLEXITY = 'hiperpolifarmacia|dieta (terapeutica )?(estricta|hipoproteica|cetogenica|restringida)|restriccion proteica (estricta)?|formula (metabolica|especial|exenta)|nutricion enteral|gastrostomia|\\bpeg\\b|sonda nasogastrica|bomba de (infusion|insulina)|infusion domiciliaria|perfusion domiciliaria|administracion (intravenosa|subcutanea) domiciliaria|ventilacion mecanica domiciliaria|ajustes? frecuentes? de (dosis|tratamiento)';

// ---------------------------------------------------------------------------------------------
// Reglas por variable. R(re, on, rule, extra): on = id de opción propuesta si se afirma (o 'review'),
// negated = opción si se niega (por defecto revisión), uncertain/family/negatable/temporal = false desactivan
// comprobaciones; when(ctx, m, env) puede devolver {polarity|proposal, value, finding, rule} o null (no pertinente).
const R = (re, on, rule, extra = {}) => ({re, on, rule, ...extra});
const cue = (re, ctx) => re.test(ctx.sentence);

const RULES = {
  reproductive: [
    R(/\b(varon|hombre|nino|chico)\b/, 'no', 'Paciente varón: no procede (variable aplicable a mujeres)', {negatable: false, family: false, uncertain: false, temporal: false,
      when: ctx => /\b(paciente|varon|hombre|nino|chico)\b[^.]{0,20}\b(de )?\d{1,3}\s*(anos|a|meses)\b|^\s*(varon|hombre)\b/.test(ctx.sentence) ? {} : null}),
    R(/\b(test|prueba) de embarazo negativ[oa]\b/, 'review', 'Prueba de embarazo negativa: valore también lactancia y deseo gestacional', {negatable: false}),
    R(/\b(embarazos? previos?|gestaciones previas|g\d+p\d+)\b/, 'review', 'Antecedente obstétrico, no situación actual', {negatable: false, temporal: false}),
    R(/\b(recibe|con|alimentad[oa] con) lactancia materna\b/, 'review', 'Lactancia referida al lactante (no a la paciente): verificar', {negatable: false}),
    R(/\b(embarazada|gestante|embarazo en curso|semanas de gestacion|cursa embarazo|periodo de lactancia|lactancia materna|lactando|amamantando|da el pecho|deseo gestacional|deseo genesico|desea (quedarse )?embarazada|planifica(ndo|cion de)? (un )?embarazo|busqueda (activa )?de embarazo|deseo de embarazo)\b/, 'yes', 'Embarazo, lactancia o deseo gestacional documentado'),
  ],
  age: [
    R(/(?:\bedad\s*(?:de|:|=)?\s*(\d{1,3})\b|\b(?:varon|mujer|hombre|paciente|nino|nina|chico|chica|adolescente|lactante)\s*,?\s*(?:de\s+)?(\d{1,3})\s*(?:anos|a)\b|\b(\d{1,3})\s*anos\s+de\s+edad\b|\b(\d{1,3})\s*(?:anos|a)\s*,?\s*(?:varon|mujer|hombre)\b)/, 'set_age', 'Edad explícita', {negatable: false, family: false, uncertain: false, temporal: false,
      when: (ctx, m) => { const n = toNumber(m.slice(1).find(Boolean)); return n === null || n > 120 ? {polarity: 'review', rule: 'Edad fuera de rango plausible'} : {value: n, finding: `${n} años`}; }}),
    R(/\b(?:lactante|nino|nina|paciente|neonato)?\s*(?:de\s+)?(\d{1,2})\s*meses(?:\s+de\s+edad|\s+de\s+vida)?\b/, 'set_age', 'Edad en meses', {negatable: false, family: false, uncertain: false, temporal: false,
      when: (ctx, m) => { if (!/(lactante|nino|nina|neonato|edad|de vida|paciente)/.test(ctx.sentence) || /(hace|desde hace|durante|cada|ultimos?|tras)\s*$/.test(ctx.before)) return null; const months = toNumber(m[1]); return {value: Math.floor(months / 12), finding: `${months} meses (${Math.floor(months / 12)} años cumplidos)`}; }}),
    R(/\b(recien nacido|neonato)\b/, 'review', 'Neonato sin edad numérica: registre la edad', {negatable: false, family: false, uncertain: false, temporal: false})
  ],
  severity: [
    R(/\b(enfermedad|forma|fenotipo|presentacion|afectacion de la enfermedad|gravedad)\s*(clinica\s*)?(:\s*)?(leve)\b/, 'mild', 'Gravedad explícita: leve', {negated: 'review'}),
    R(/\b(enfermedad|forma|fenotipo|presentacion|gravedad)\s*(clinica\s*)?(:\s*)?(moderad[ao])\b/, 'moderate', 'Gravedad explícita: moderada', {negated: 'review'}),
    R(/\b(enfermedad|forma|fenotipo|presentacion|gravedad)\s*(clinica\s*)?(:\s*)?(grave|severa)\b/, 'severe', 'Gravedad explícita: grave', {negated: 'review'})
  ],
  progression: [
    R(/\b(enfermedad estable|clinicamente estable|estabilidad clinica|sin (signos de )?progresion|sin deterioro (clinico|funcional|organico)?)\b/, 'stable', 'Estabilidad documentada', {negatable: false}),
    R(/\b(progresion lenta|lentamente progresiva|lenta progresion|deterioro (lento|gradual|progresivo lento))\b/, 'slow', 'Progresión lenta documentada'),
    R(/\b(progresion rapida|rapidamente progresiva|rapida progresion|deterioro (rapido|acelerado))\b/, 'rapid', 'Progresión rápida documentada'),
    R(/\b(progresiva|progresion)\b/, 'review', 'Progresión mencionada sin especificar ritmo', {when: ctx => /(lenta|rapida|sin progresion|sin signos de progresion)/.test(ctx.sentence) ? null : {}})
  ],
  crises: [
    R(new RegExp(`\\b(sin|ningun[oa]?|ningunas?|no (ha )?(presentado|precisado|requerido))\\s+(nuevas?\\s+)?(crisis|descompensacion(es)?|ingresos?|episodios agudos|visitas a urgencias)`), 'no', 'Ausencia explícita de crisis o descompensaciones', {negatable: false,
      when: ctx => /(ultimo ano|ultimos (12|doce) meses|este ano|el ano pasado|desde hace (un|1) ano|en el ultimo ano)/.test(ctx.sentence) ? {} : {polarity: 'review', rule: 'Ausencia de crisis sin periodo explícito: verifique el último año'}}),
    R(new RegExp(`\\b${NUM}\\s+(ingresos?|hospitalizacion(es)?|descompensacion(es)?|crisis|episodios agudos|visitas a urgencias|urgencias)\\b`), 'yes', 'Episodios agudos cuantificados', {negatable: false,
      when: (ctx, m) => { const n = toNumber(m[1]); if (n === 0) return {proposal: 'no', finding: '0 episodios'}; return /(ultimo ano|ultimos (12|doce) meses|este ano|en el ultimo ano)/.test(ctx.sentence) ? {finding: `${n} episodio(s) en el último año`} : {polarity: 'review', finding: `${n} episodio(s)`, rule: 'Episodios sin periodo explícito: verifique si ocurrieron en el último año'}; }}),
    R(/\b(crisis (metabolica|hiperamoniemica|miastenica|hemolitica|aguda)|descompensacion(es)? (metabolica|hepatica|aguda)?|ingreso (urgente|en uci|hospitalario)|hiperamoniemia|brote( de shua| hemolitico)?|hospitalizad[oa])\b/, 'yes', 'Crisis o descompensación documentada', {
      when: ctx => /(ultimo ano|ultimos (12|doce) meses|este ano|hace (\d|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once) (meses|semanas)|reciente|actual)/.test(ctx.sentence) ? {} : {polarity: 'review', rule: 'Crisis sin periodo explícito: verifique si ocurrió en el último año'}})
  ],
  psychiatric: [
    R(/\b(sin (antecedentes|patologia|trastornos?|comorbilidad(es)?) psiquiatric[oa]s?|sin patologia (mental|psiquiatrica)|sin comorbilidad psiquiatrica)\b/, 'no', 'Ausencia explícita de comorbilidad psiquiátrica', {negatable: false}),
    R(new RegExp(`(${PSY_TERMS})`), 'review', 'Comorbilidad psiquiátrica mencionada: valore leve/controlada o alto impacto', {
      when: ctx => /(alto impacto|grave|severa|ingreso psiquiatrico|ideacion autolitica|intento autolitico|incapacitante)/.test(ctx.sentence) ? {proposal: 'high', polarity: 'high', rule: 'Comorbilidad psiquiátrica de alto impacto explícita'}
        : /(leve|controlad[oa]|estable)/.test(ctx.sentence) ? {proposal: 'mild', polarity: 'mild', rule: 'Comorbilidad psiquiátrica leve o controlada explícita'}
        : {rule: 'Comorbilidad psiquiátrica sin grado documentado: valore leve/controlada o alto impacto'}})
  ],
  nonPsychiatric: [
    R(/\b(sin (otras )?comorbilidades|sin otros antecedentes( medicos| personales)?( de interes)?|no (presenta|tiene) (otras )?comorbilidades)\b/, 'no', 'Ausencia explícita de comorbilidades', {negatable: false}),
    R(new RegExp(`(${NONPSY_TERMS})`), 'review', 'Comorbilidad no psiquiátrica mencionada', {negated: 'review',
      when: ctx => /(moderad[ao])/.test(ctx.sentence) ? {proposal: 'moderate', polarity: 'moderate', rule: 'Comorbilidad con afectación moderada explícita (verifique que no es manifestación propia de la enfermedad rara)'}
        : /(leve|controlad[oa])/.test(ctx.sentence) ? {proposal: 'mild', polarity: 'mild', rule: 'Comorbilidad leve o controlada explícita (verifique que no es manifestación propia de la enfermedad rara)'}
        : {rule: 'Comorbilidad sin grado documentado; verifique que no es manifestación propia de la enfermedad rara'}})
  ],
  careComplexity: [
    R(/\b(seguimiento (unicamente|solo|exclusivamente) (por|en) [a-z]+|una (unica|sola) especialidad)\b/, 'single', 'Seguimiento por una única especialidad', {negatable: false}),
    R(/\b(csur|centro de referencia|unidad de referencia|centro (nacional )?de referencia|ern)\b/, 'high', 'Atención en centro de referencia (CSUR u otro centro especializado)'),
    R(/\b(afectacion multisistemica|multisistemica|afectacion multiorganica|multiorganica)\b/, 'high', 'Afectación multisistémica'),
    R(/\b(seguimiento multidisciplinar|equipo multidisciplinar|varias especialidades|multiples especialidades|distintas especialidades)\b/, 'review', 'Seguimiento por varias especialidades: valore si hay afectación de más de un sistema (1) o multisistémica/CSUR (2)')
  ],
  modifyingTreatment: [
    R(new RegExp(`\\b(${SYMPTOMATIC_TX})\\b`), 'none', 'Manejo sintomático o de soporte sin tratamiento modificador', {negatable: false}),
    R(new RegExp(`\\b(${SPECIFIC_TX})\\b`), 'review', 'Tratamiento específico/dirigido mencionado', {
      when: (ctx, m, env) => env.followUpMonths === null ? {finding: m[1], rule: 'Tratamiento específico: indique la periodicidad de seguimiento (≥6 meses → 1; <6 meses o evaluaciones adicionales → 2)'}
        : env.followUpMonths < 6 ? {proposal: 'close', polarity: 'close', finding: `${m[1]} · revisiones cada ${env.followUpMonths} meses`, rule: 'Tratamiento específico con seguimiento <6 meses'}
        : {proposal: 'standard', polarity: 'standard', finding: `${m[1]} · revisiones cada ${env.followUpMonths} meses`, rule: 'Tratamiento específico con seguimiento ≥6 meses'}})
  ],
  therapeuticComplexity: [
    R(new RegExp(`\\b(${HIGH_COMPLEXITY})\\b`), 'high', 'Condición de tratamiento altamente complejo'),
    R(new RegExp(`\\b${NUM}\\s+(medicamentos|farmacos|principios activos)\\b`), 'review', 'Número de medicamentos', {negatable: false,
      when: (ctx, m) => { const n = toNumber(m[1]); if (n === null) return null; return n >= 10 ? {proposal: 'high', polarity: 'high', finding: `${n} medicamentos`, rule: 'Hiperpolifarmacia (≥10 medicamentos)'} : n >= 5 ? {proposal: 'moderate', polarity: 'moderate', finding: `${n} medicamentos`, rule: 'Polifarmacia (≥5 medicamentos)'} : {finding: `${n} medicamentos`, rule: '≤4 medicamentos: confirme estabilidad, ausencia de ajustes frecuentes, monitorización intensiva y dispositivos complejos'}; }}),
    R(/\b(polimedicad[oa]|polifarmacia)\b/, 'review', 'Polifarmacia mencionada sin número de medicamentos')
  ],
  interactions: [
    R(/\b(sin interacciones( relevantes| clinicamente relevantes)?|riesgo bajo de interacciones|no se detectan interacciones)\b/, 'low', 'Riesgo bajo / ausencia de interacciones relevantes', {negatable: false}),
    R(/\b(riesgo (alto|elevado) de interacciones|interaccion(es)? (clinicamente relevantes?|graves?|importantes?|relevantes?)|interaccion (farmacologica|medicamentosa) relevante)\b/, 'high', 'Riesgo alto de interacciones clínicamente relevantes'),
    R(/\binteraccion(es)?\b/, 'review', 'Interacción mencionada sin valoración de relevancia', {when: ctx => /(sin interacciones|riesgo bajo|alto|elevado|relevante|grave|importante|no se detectan)/.test(ctx.sentence) ? null : {}})
  ],
  adverseEffects: [
    R(/\b(sin (efectos adversos|reacciones adversas|\bram\b|toxicidad)|buena tolerancia|bien tolerad[oa]|tolera (bien|adecuadamente))\b/, 'none', 'Sin sospecha ni evidencia de efectos adversos', {negatable: false}),
    R(/\b((efectos?|reacci(on|ones)) advers[oa]s? (grave|graves|severa|severas|incapacitantes?)|\bram grave|toxicidad grave|anafilaxia|reaccion (infusional )?grave)\b/, 'severe', 'Efecto adverso grave', {uncertain: false}),
    R(/\b((efectos?|reacci(on|ones)) advers[oa]s? (leves?|moderad[oa]s?)|\bram (leve|moderada)|toxicidad (leve|moderada)|reaccion infusional (leve|moderada))\b/, 'mild', 'Efecto adverso leve o moderado', {uncertain: false}),
    R(/\b(efectos? advers[oa]s?|reacci(on|ones) advers[oa]s?|\bram\b|reaccion infusional|toxicidad)\b/, 'review', 'Efecto adverso mencionado sin gravedad', {uncertain: false,
      when: ctx => /(grave|severa|leve|moderad|sin efectos|sin reacciones|sin ram|sin toxicidad|bien tolerad|buena tolerancia)/.test(ctx.sentence) ? null : {}})
  ],
  adherence: [
    R(/\b(buena adherencia|adherencia (buena|adecuada|correcta|optima)|adherente al tratamiento|cumplimiento (adecuado|correcto|bueno))\b/, 'good', 'Buena adherencia documentada'),
    R(/\b(adherencia (suboptima|irregular|parcial|regular|mejorable)|olvidos (puntuales|ocasionales)|dificultades puntuales de cumplimiento)\b/, 'suboptimal', 'Adherencia subóptima o irregular documentada'),
    R(/\b(mala adherencia|baja adherencia|no adherente|incumplimiento (frecuente|terapeutico|del tratamiento)|abandono del tratamiento|no toma (la medicacion|el tratamiento))\b/, 'poor', 'Mala adherencia documentada'),
    R(/\b(eva de adherencia|escala visual analogica de adherencia|adhequart|\bmpr\b|\bpdc\b|registro de dispensacion)[^.;\n]{0,25}?(\d{1,3})\s*%?/, 'review', 'Medida cuantitativa de adherencia', {negatable: false,
      when: (ctx, m) => ({finding: `${m[1].toUpperCase()} ${m[2]}`, rule: 'Valor de adherencia: el documento no fija umbrales; clasifique según la valoración global'})})
  ],
  dependency: [
    R(/\b(independiente para (las )?(abvd|aivd|actividades (basicas|de la vida diaria))|autonom[oa] para (las )?(abvd|actividades))\b/, 'independent', 'Independiente para actividades básicas e instrumentales', {negated: 'review'}),
    R(/\b(dependencia (moderada|parcial)|requiere (ayuda|apoyo) parcial|ayuda parcial para)\b/, 'moderate', 'Dependencia moderada documentada'),
    R(/\b(dependencia (total|severa|grave)|gran dependiente|totalmente dependiente|requiere ayuda (continua|total)|encamad[oa])\b/, 'high', 'Alta dependencia documentada'),
    R(/\b(barthel|silla de ruedas|grado de dependencia)\b/, 'review', 'Dato funcional sin clasificación del modelo: el documento no fija equivalencias')
  ],
  qualityOfLife: [
    R(/\b(calidad de vida (conservada|buena|preservada|sin limitaciones)|buena calidad de vida)\b/, 'preserved', 'Calidad de vida conservada', {negatable: false}),
    R(/\b(calidad de vida (moderadamente afectada)|absentismo (escolar |laboral )?ocasional|reduccion de (rendimiento|jornada)|adaptaciones (escolares|laborales|curriculares))\b/, 'moderate', 'Calidad de vida moderadamente afectada'),
    R(/\b(calidad de vida (gravemente|muy|severamente) (afectada|deteriorada)|incapacidad (laboral )?permanente|no puede (trabajar|acudir al colegio|escolarizarse)|abandono (escolar|laboral))\b/, 'severe', 'Calidad de vida gravemente deteriorada'),
    R(/\b(calidad de vida (afectada|deteriorada|reducida|limitada)|eq-?5d|eq-?vas|pedsql)\b/, 'review', 'Afectación de calidad de vida sin grado o con escala sin equivalencia en el modelo')
  ],
  training: [
    R(/\b(barrera idiomatica|no habla (castellano|espanol)|desconoce el idioma|baja alfabetizacion|analfabet\w*|dificultades? (de|en la|para la) comprension|no comprende (el tratamiento|las pautas|la pauta))\b/, 'difficulties', 'Dificultades de comprensión o manejo del paciente/cuidador', {family: false}),
    R(/\b(comprende (bien |adecuadamente )?(el tratamiento|las pautas|la pauta)|maneja (correctamente|bien|adecuadamente) (el |la |los |las )?(tratamiento|medicacion|dispositivo|dispositivos|pauta)|cuidador(a)? (entrenad|formad|competente)\w*)\b/, 'adequate', 'Paciente/cuidador sin dificultades relevantes', {family: false})
  ],
  socioeconomic: [
    R(/\b(condiciones socioeconomicas (favorables|adecuadas)|nivel socioeconomico (adecuado|medio|alto|favorable))\b/, 'favorable', 'Condiciones socioeconómicas favorables', {family: false, negatable: false}),
    R(/\b(sin hogar|situacion de calle|indigencia|sin apoyo familiar|inestabilidad (economica|financiera)|condiciones socioeconomicas desfavorables|riesgo de exclusion social|no dispone de (nevera|frigorifico)|vivienda (precaria|insalubre))\b/, 'unfavorable', 'Condición socioeconómica desfavorable (definición p. 18)', {family: false}),
    R(/\b(dificultades economicas|desempleo|en paro|aislamiento social|vive sol[oa])\b/, 'review', 'Dato social: valore si compromete el mantenimiento o la conservación del tratamiento', {family: false})
  ],
  digitalSkills: [
    R(/\b(brecha digital|sin (acceso a )?internet|no (tiene|dispone de) (movil|smartphone|ordenador|internet)|no maneja (el movil|herramientas digitales|aplicaciones|el ordenador)|dificultades (con|para) (la tecnologia|herramientas digitales|el uso de aplicaciones))\b/, 'difficulties', 'Dificultades de acceso o manejo de herramientas digitales', {family: false, negatable: false}),
    R(/\b(maneja (bien )?(apps|aplicaciones|el portal|herramientas digitales|la videoconsulta)|competencias digitales (adecuadas|suficientes)|usa (la app|aplicaciones|el portal del paciente)|teleconsulta sin incidencias)\b/, 'sufficient', 'Acceso y capacidad suficientes para herramientas digitales', {family: false})
  ]
};

// Opciones ordenadas por puntuación: en complejidad terapéutica basta «alguna» condición (p. 16) → prevalece la mayor.
const MAX_WINS = new Set(['therapeuticComplexity']);

/** Periodicidad de seguimiento explícita en el texto («revisiones cada N meses»). */
function followUpMonths(t) {
  const m = new RegExp(`\\b(revision(es)?|seguimiento|control(es)?|consultas?|evaluacion(es)?)\\s+(clinic[oa]s?\\s+)?cada\\s+${NUM}\\s+(meses|semanas)\\b`).exec(t);
  if (!m) return null;
  const n = toNumber(m[6]);
  return n === null ? null : m[7] === 'semanas' ? n / 4 : n;
}

/** Enfermedad y situación diagnóstica: propuesta informativa (no puntúa). Solo sugerencias del propio documento. */
export function detectDisease(text) {
  const t = normalize(String(text || ''));
  const found = [];
  for (const name of DISEASE_SUGGESTIONS) {
    const n = normalize(name).replace(/^enfermedad de /, '(enfermedad de )?');
    const abbr = {'Atrofia muscular espinal': '|\\bame\\b', 'Distrofia muscular de Duchenne': '|\\bdmd\\b'}[name] || '';
    const re = new RegExp(`(${n}${abbr})`, 'g'); let m;
    while ((m = re.exec(t))) {
      const ctx = contextOf(t, m);
      if (FAMILY_NEAR.test(ctx.before) || FAMILY_SENTENCE.test(ctx.sentenceBefore)) continue;
      const negated = NEGATION.test(ctx.before) || NEGATION_AFTER.test(ctx.after);
      const diagnosis = negated ? 'excluded' : UNCERTAIN.test(ctx.sentence) ? 'suspected' : /(confirmad|diagnosticad|diagnostico (genetico|molecular)|estudio genetico (positivo|confirmatorio))/.test(ctx.sentence) ? 'confirmed' : '';
      found.push({name, diagnosis});
      break;
    }
  }
  return found.filter(f => f.diagnosis !== 'excluded');
}

export function analyzeText(text) {
  const source = String(text || '');
  const t = normalize(source);
  const display = source.length === t.length ? source : t;
  const env = {followUpMonths: followUpMonths(t)};
  const frag = ctx => {
    const sentence = display.slice(ctx.sStart, ctx.sEnd + 1).trim();
    if (sentence.length <= 220) return sentence;
    let a = Math.max(ctx.sStart, ctx.start - 90), b = Math.min(ctx.sEnd, ctx.end + 90);
    while (a > ctx.sStart && /\S/.test(display[a - 1])) a--; while (b < ctx.sEnd && /\S/.test(display[b])) b++;
    return `${a > ctx.sStart ? '… ' : ''}${display.slice(a, b).trim()}${b < ctx.sEnd ? ' …' : ''}`;
  };
  const items = VARIABLES.map(v => {
    const mentions = [], spans = [];
    for (const rule of RULES[v.id] || []) {
      const g = new RegExp(rule.re.source, 'g'); let m;
      while ((m = g.exec(t))) {
        if (m[0].length === 0) { g.lastIndex++; continue; }
        const s = m.index, e = s + m[0].length;
        if (spans.some(([a, b]) => s < b && e > a)) continue;
        const ctx = contextOf(t, m);
        let polarity = polarityOf(ctx, rule);
        let extra = {};
        if (rule.when && polarity !== 'family') {
          const w = rule.when(ctx, m, env);
          if (w === null) continue;
          extra = w || {};
          // La regla contextual solo modifica la propuesta si no hay negación, incertidumbre ni temporalidad previa.
          if (polarity === rule.on && w?.polarity) polarity = w.polarity;
        }
        spans.push([s, e]);
        if (polarity === 'past') extra = {...extra, rule: `${extra.rule || rule.rule} — referido a tratamiento suspendido, antecedente o periodo previo: verificar vigencia`};
        const firm = !['review', 'family', 'past'].includes(polarity);
        const proposal = firm ? (extra.proposal || polarity) : null;
        mentions.push({polarity: firm ? 'firm' : polarity === 'past' ? 'review' : polarity, proposal, value: extra.value ?? null, finding: extra.finding || '', rule: extra.rule || rule.rule, fragment: frag(ctx)});
      }
    }
    return finish(v, aggregate(v, mentions));
  });
  return {items, disease: detectDisease(source)};
}

const pointsOf = (v, id) => v.options?.find(o => o.id === id)?.points ?? 0;
function aggregate(v, mentions) {
  if (!mentions.length) return {status: 'no_mencionado'};
  const evidence = mentions.map(x => ({fragment: x.fragment, rule: x.rule, finding: x.finding}));
  let firm = mentions.filter(x => x.polarity === 'firm');
  if (MAX_WINS.has(v.id) && firm.length) { const top = Math.max(...firm.map(x => pointsOf(v, x.proposal))); firm = firm.filter(x => pointsOf(v, x.proposal) === top); }
  const keyOf = x => `${x.proposal}|${x.value ?? ''}`;
  const keys = [...new Set(firm.map(keyOf))];
  if (keys.length > 1) return {status: 'contradictorio', proposal: 'pending', finding: [...new Set(firm.map(x => x.finding || x.rule))].join(' / '), rule: 'Evidencias incompatibles en el texto: requiere revisión', evidence};
  if (firm.length) {
    const x = firm[0];
    const absent = v.kind === 'age' ? false : v.kind === 'info' ? x.proposal === 'sufficient' : v.kind === 'direct' ? x.proposal === 'no' : pointsOf(v, x.proposal) === 0;
    const review = mentions.some(y => y.polarity === 'review');
    return {status: absent ? 'ausencia_explicita' : 'detectado', proposal: x.proposal, value: x.value, finding: x.finding, rule: review ? `${x.rule} (hay otras menciones que requieren revisión)` : x.rule, evidence};
  }
  if (mentions.some(x => x.polarity === 'review')) { const x = mentions.find(y => y.polarity === 'review'); return {status: 'dudoso', proposal: 'pending', value: x.value, finding: x.finding, rule: x.rule, evidence}; }
  return {status: 'no_atribuible', proposal: 'pending', finding: '', rule: 'Mención referida a un familiar: no atribuible al paciente', evidence};
}

function finish(v, r) {
  const evidence = r.evidence || [];
  const proposal = r.proposal || 'pending';
  const provisionalPoints = v.kind === 'age' ? (r.value != null ? scoreVariable(v, {age: r.value}).points : 0) : proposal !== 'pending' && proposal !== 'set_age' ? scoreVariable(v, {values: {[v.id]: proposal}}).points : 0;
  return {variableId: v.id, status: r.status, proposal, value: r.value ?? null, finding: r.finding || '', rule: r.rule || 'Sin mención en el texto', fragment: evidence[0]?.fragment || '', evidence, provisionalPoints};
}

/** Convierte una propuesta CONFIRMADA en valores del formulario (para comparar vías manual y asistida). */
export function proposalToForm(item) {
  const v = variableById(item.variableId);
  if (v.kind === 'age') return parseAge(item.value) === null ? {} : {age: String(item.value)};
  return v.options.some(o => o.id === item.proposal) ? {values: {[v.id]: item.proposal}} : {};
}
