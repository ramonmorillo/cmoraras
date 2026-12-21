// Adaptador SIAF-CMO Enfermedades Raras para el CMO Clinical Extractor (núcleo común, DS 0.4.0).
// Propone la opción de cada una de las 18 variables de src/model/raras-model.js (y la edad en años cumplidos).
// NO asigna puntos, cortes ni asignaciones directas: el único motor es calculate() (clinical.js, sin cambios).
// La ausencia de información NUNCA se propone como «No». Solo se aplican cortes que define el propio modelo
// (≥5 / ≥10 medicamentos; seguimiento <6 o ≥6 meses; último año). Grados sin criterio operativo → revisión [PENDIENTE].
// El diagnóstico de una enfermedad rara NUNCA genera por sí solo discapacidad, gravedad, complejidad ni necesidades sociales.
// Alcance de idioma: español (léxico del núcleo). El texto de familiares nunca se atribuye al paciente (lo gestiona el núcleo).
import {VARIABLES} from './clinical.js';
import {evidenceOf} from './cmo-ds/cmo-extractor-core.js';

export const ADAPTER_VERSION = '1.0.0';
const NUM_WORDS = {un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, ningun: 0, ninguno: 0, ninguna: 0, cero: 0};
const NUM = '(\\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|cero|ningun|ninguno|ninguna)';
const toNumber = s => { if (s == null) return null; const k = String(s).trim(); if (k in NUM_WORDS) return NUM_WORDS[k]; const n = Number(k.replace(',', '.')); return Number.isFinite(n) ? n : null; };
const sentenceText = (doc, i) => { const s = doc.sentenceAt(i); return doc.t.slice(s.start, s.end); };
const fn = f => (m, doc, opts) => f(m, doc, opts, sentenceText(doc, m.index));
const rev = (reason, value = null) => ({review: true, value, reason});
const ok = (value, reason) => ({value, reason});
const LAST_YEAR = /(ultimo ano|ultimos (?:12|doce) meses|este ano|el ano pasado|desde hace (?:un|1) ano)/;
const ACUTE_RECENT = /(ultimo ano|ultimos (?:12|doce) meses|este ano|hace (?:\d|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once) (?:meses|semanas)|reciente|actual)/;

const PSY_TERMS = 'ansiedad|trastorno de ansiedad|depresion|depresivo|sindrome depresivo|estres psicologico( cronico)?|estres cronico|insomnio|trastornos? (del )?sueno|trastornos? sueno-vigilia|deterioro cognitivo|problemas? neuropsicologic[oa]s?|trastorno neuropsicologico|aislamiento social|tdah|trastorno bipolar|esquizofrenia|psicosis|trastorno obsesivo|trastorno de (la )?conducta';
const NONPSY_TERMS = '\\bhta\\b|hipertension arterial|diabetes( mellitus)?|\\bdm ?[12]?\\b|dislipemia|dislipidemia|hipercolesterolemia|obesidad|insuficiencia cardiaca|cardiopatia|fibrilacion auricular|enfermedad renal cronica|\\berc\\b|insuficiencia renal|hipotiroidismo|hipertiroidismo|osteoporosis|asma|\\bepoc\\b|artritis|epilepsia|migrana|hepatopatia|anemia|neoplasia|cancer';
const SPECIFIC_TX = 'tratamiento (especifico|modificador|dirigido)|terapia (enzimatica sustitutiva|de reemplazo enzimatico|genica|de chaperona|avanzada)|\\btes\\b|\\btre\\b|nusinersen|risdiplam|onasemnogen\\w*|eculizumab|ravulizumab|iptacopan|pegcetacoplan|danicopan|agalsidasa|migalastat|imiglucerasa|velaglucerasa|eliglustat|miglustat|alglucosidasa|avalglucosidasa|cipaglucosidasa|sapropterina|pegvaliasa|nitisinona|acido carglumico|fenilbutirato|benzoato sodico|trientina|penicilamina|acetato de zinc|odevixibat|maralixibat|acido obeticolico|acido ursodesoxicolico|ataluren|givinostat|vamorolona|tafamidis|patisiran|vutrisiran|inotersen|eplontersen';
const HIGH_COMPLEXITY = 'hiperpolifarmacia|dieta (terapeutica )?(estricta|hipoproteica|cetogenica|restringida)|restriccion proteica (estricta)?|formula (metabolica|especial|exenta)|nutricion enteral|gastrostomia|\\bpeg\\b|sonda nasogastrica|bomba de (infusion|insulina)|infusion domiciliaria|perfusion domiciliaria|administracion (intravenosa|subcutanea) domiciliaria|ventilacion mecanica domiciliaria|ajustes? frecuentes? de (dosis|tratamiento)';

const SYMPTOMATIC_TX = 'tratamiento (sintomatico|de soporte|paliativo)|manejo (sintomatico|de soporte)|sin tratamiento (especifico|modificador|dirigido)|no (existe|dispone de) tratamiento (especifico|modificador)';

const AGE_UNIT = '(anos|ano|meses|mes|semanas|semana|dias)';
const AGE_RE = new RegExp('(?:\\b(?:nino|nina|lactante|paciente|adolescente|preescolar|escolar|menor|varon|mujer|hombre|adulto|adulta|recien nacido|neonato|bebe)(?:\\s+(?:varon|mujer|hombre))?\\s*,?\\s*(?:de|con)\\s+' + NUM + '\\s*' + AGE_UNIT + '(?!\\s*(?:de evolucion|de seguimiento|de tratamiento|desde|tras|despues|con (?:el )?diagnostico))|\\bedad\\s*(?:de|:|=)?\\s*' + NUM + '\\s*' + AGE_UNIT + '|\\b' + NUM + '\\s*' + AGE_UNIT + '\\s+de\\s+edad\\b|^\\s*' + NUM + '\\s*(anos|meses)\\s*[,.;]|\\b(?:varon|mujer|nino|nina|paciente)\\s*,\\s*' + NUM + '\\s*' + AGE_UNIT + '\\b(?!\\s*(?:de evolucion|desde)))');
function ageYears(m) {
  const g = m.slice(1).filter(x => x !== undefined); const n = toNumber(g[0]), u = g[1]; if (n === null) return null;
  const years = /mes/.test(u) ? n / 12 : /semana/.test(u) ? n / 52 : /dia/.test(u) ? n / 365 : n;
  return Math.floor(years + 1e-9);
}
const followUpMonths = t => {
  const m = new RegExp('\\b(?:revision(?:es)?|seguimiento|control(?:es)?|consultas?|evaluacion(?:es)?)\\s+(?:clinic[oa]s?\\s+)?cada\\s+' + NUM + '\\s+(meses|semanas)\\b').exec(t);
  if (!m) return null; const n = toNumber(m[1]); return n === null ? null : m[2] === 'semanas' ? n / 4 : n;
};
const HIGH_RE = new RegExp('\\b(?:' + HIGH_COMPLEXITY + ')\\b');
const SYMP_RE = new RegExp('\\b(?:' + SYMPTOMATIC_TX + ')\\b');

const RULES = {
  reproductive: [
    {id: 'reproductive.1', ignoreNegation: true, ignoreFamily: true, ignoreTemporal: true, description: 'Paciente varón: no procede (variable aplicable a mujeres)', re: /\b(?:varon|hombre)\b/,
      value: fn((m, doc, o, s) => /\b(?:paciente|varon|hombre)\b[^.]{0,20}\bde\s+\d{1,3}\s*(?:anos|a|meses)\b|^\s*(?:varon|hombre)\b/.test(s) && !/\b(?:hijo|hermano|padre|marido|esposo|pareja|abuelo|tio|primo)\b/.test(s) ? ok('no', 'Paciente varón: la variable no procede') : undefined)},
    {id: 'reproductive.2', description: 'Embarazo, lactancia o deseo gestacional inminente (asignación directa a Prioridad 1)', whenNegated: 'review', whenHistorical: 'review',
      re: /\b(?:embarazada|gestante|embarazo en curso|cursa embarazo|semanas de gestacion|periodo de lactancia|lactancia materna|lactando|amamantando|da el pecho)\b/, exclude: /\b(?:recibe|con|alimentad[oa] con) lactancia materna\b|\b(?:test|prueba) de embarazo negativ|\bembarazos? previos?\b/,
      value: fn((m, doc, o, s) => ok('yes', 'Embarazo o lactancia documentados (criterio de asignación directa del modelo)'))},
    {id: 'reproductive.3', description: 'Deseo gestacional: el modelo exige que sea inminente (próximo año)', whenNegated: 'review', re: /\b(?:deseo gestacional|deseo genesico|desea (?:quedarse )?embarazada|planifica(?:ndo|cion de)? (?:un )?embarazo|busqueda (?:activa )?de embarazo|deseo de embarazo)\b/,
      value: fn((m, doc, o, s) => /\b(?:inminente|proximo ano|proximos (?:12|doce|seis|6|tres|3) meses|este ano|a corto plazo|en breve|proximamente)\b/.test(s) ? ok('yes', 'Deseo gestacional inminente (próximo año)') : rev('Deseo gestacional sin plazo: el modelo exige que sea inminente (próximo año)', 'yes'))},
    {id: 'reproductive.4', ignoreNegation: true, description: 'Niega embarazo: valore también lactancia y deseo gestacional', re: /\b(?:no (?:esta )?(?:embarazada|gestante)|sin embarazo|(?:test|prueba) de embarazo negativ[oa])\b/,
      value: fn((m, doc, o, s) => /\b(?:ni|no|sin)\b[^.;]{0,20}\b(?:lactancia|lactando|amamantando)\b/.test(s) && /\b(?:ni|no|sin)\b[^.;]{0,25}\b(?:deseo|desea|planifica|busqueda)\b/.test(s) ? ok('no', 'Sin embarazo, lactancia ni deseo gestacional') : rev('Embarazo descartado: valore también lactancia y deseo gestacional inminente', 'no'))},
    {id: 'reproductive.5', ignoreNegation: true, description: 'Antecedente obstétrico / lactancia del lactante: no es la situación actual', re: /\b(?:embarazos? previos?|gestaciones previas|g\d+p\d+|(?:recibe|alimentad[oa] con) lactancia materna)\b/, ignoreTemporal: true, reviewOnly: true}],
  age: [{id: 'age.1', ignoreNegation: true, ignoreFamily: true, description: 'Edad explícita (años cumplidos)', re: AGE_RE, value: m => { const y = ageYears(m); if (y === null || y > 120) return rev('Edad fuera de rango plausible'); return ok(String(y), `${y} años cumplidos`); }},
    {id: 'age.2', ignoreNegation: true, ignoreFamily: true, ignoreTemporal: true, description: 'Neonato sin edad numérica', re: /\b(?:recien nacido|neonato)\b/, exclude: /\d+\s*(?:anos|meses|semanas|dias)/, reviewOnly: true}],
  severity: [
    {id: 'severity.1', description: 'Gravedad expresa: leve', whenNegated: 'review', re: /\b(?:enfermedad|forma|fenotipo|presentacion|gravedad)\s*(?:clinica\s*)?(?::\s*)?leve\b/, value: 'mild'},
    {id: 'severity.2', description: 'Gravedad expresa: moderada', whenNegated: 'review', re: /\b(?:enfermedad|forma|fenotipo|presentacion|gravedad)\s*(?:clinica\s*)?(?::\s*)?moderad[ao]\b/, value: 'moderate'},
    {id: 'severity.3', description: 'Gravedad expresa: grave', whenNegated: 'review', re: /\b(?:enfermedad|forma|fenotipo|presentacion|gravedad)\s*(?:clinica\s*)?(?::\s*)?(?:grave|severa)\b/, value: 'severe'}],
  progression: [
    {id: 'progression.1', ignoreNegation: true, description: 'Estabilidad documentada', re: /\b(?:enfermedad estable|clinicamente estable|estabilidad clinica|sin (?:signos de )?progresion|sin deterioro (?:clinico|funcional|organico)?)\b/, value: 'stable'},
    {id: 'progression.2', description: 'Progresión lenta', whenNegated: 'review', re: /\b(?:progresion lenta|lentamente progresiva|lenta progresion|deterioro (?:lento|gradual|progresivo lento))\b/, value: 'slow'},
    {id: 'progression.3', description: 'Progresión rápida', whenNegated: 'review', re: /\b(?:progresion rapida|rapidamente progresiva|rapida progresion|deterioro (?:rapido|acelerado))\b/, value: 'rapid'},
    {id: 'progression.4', ignoreNegation: true, description: 'Progresión mencionada sin ritmo', re: /\b(?:progresiva|progresion)\b/, exclude: /\b(?:lenta|rapida|sin (?:signos de )?progresion|lentamente|rapidamente)\b/, reviewOnly: true}],
  crises: [
    {id: 'crises.1', ignoreNegation: true, ignoreTemporal: true, description: 'Ausencia expresa de crisis (último año)', re: /\b(?:sin|ningun[oa]?|ningunas?|no (?:ha )?(?:presentado|precisado|requerido))\s+(?:nuevas?\s+)?(?:crisis|descompensacion(?:es)?|ingresos?|episodios agudos|visitas a urgencias)\b/,
      value: fn((m, doc, o, s) => LAST_YEAR.test(s) ? ok('no', 'Sin crisis en el último año') : rev('Ausencia de crisis sin periodo explícito: verifique el último año', 'no'))},
    {id: 'crises.2', ignoreNegation: true, ignoreTemporal: true, description: 'Episodios agudos cuantificados', re: new RegExp('\\b' + NUM + '\\s+(?:ingresos?|hospitalizacion(?:es)?|descompensacion(?:es)?|crisis|episodios agudos|visitas a urgencias|urgencias)\\b'),
      value: fn((m, doc, o, s) => { const n = toNumber(m[1]); if (n === null) return undefined; if (n === 0) return LAST_YEAR.test(s) ? ok('no', '0 episodios en el último año') : rev('0 episodios sin periodo explícito', 'no'); return LAST_YEAR.test(s) ? ok('yes', `${n} episodio(s) agudo(s) en el último año`) : rev(`${n} episodio(s) sin periodo explícito: verifique si ocurrieron en el último año`, 'yes'); })},
    {id: 'crises.3', description: 'Crisis o descompensación documentada', whenNegated: 'no', whenHistorical: 'review', re: /\b(?:crisis (?:metabolica|hiperamoniemica|miastenica|hemolitica|aguda)|descompensacion(?:es)? (?:metabolica|hepatica|aguda)?|ingreso (?:urgente|en uci|hospitalario)|hiperamoniemia|brote(?: de shua| hemolitico)?|hospitalizad[oa])\b/,
      exclude: new RegExp('\\b' + NUM + '\\s+(?:ingresos?|hospitalizacion(?:es)?|descompensacion(?:es)?|crisis|episodios agudos)\\b|\\b(?:sin|ningun[oa]?)\\s+(?:nuevas?\\s+)?(?:crisis|descompensacion|ingresos?)'),
      value: fn((m, doc, o, s) => ACUTE_RECENT.test(s) ? ok('yes', 'Crisis o descompensación reciente (último año)') : rev('Crisis sin periodo explícito: verifique si ocurrió en el último año', 'yes'))}],
  psychiatric: [
    {id: 'psychiatric.1', ignoreNegation: true, description: 'Ausencia expresa de comorbilidad psiquiátrica', re: /\b(?:sin (?:antecedentes|patologia|trastornos?|comorbilidad(?:es)?) psiquiatric[oa]s?|sin patologia (?:mental|psiquiatrica)|sin comorbilidad psiquiatrica)\b/, value: 'no'},
    {id: 'psychiatric.2', description: 'Comorbilidad psiquiátrica mencionada: el modelo clasifica leve/controlada o alto impacto', whenNegated: 'review', whenHistorical: 'review', re: new RegExp('\\b(?:' + PSY_TERMS + ')\\b'),
      value: fn((m, doc, o, s) => /(alto impacto|grave|severa|ingreso psiquiatrico|ideacion autolitica|intento autolitico|incapacitante)/.test(s) ? ok('high', 'Comorbilidad psiquiátrica de alto impacto explícita')
        : /(leve|controlad[oa]|estable)/.test(s) ? ok('mild', 'Comorbilidad psiquiátrica leve o controlada explícita')
        : rev('Comorbilidad psiquiátrica sin grado documentado: valore leve/controlada o alto impacto'))}],
  nonPsychiatric: [
    {id: 'nonPsychiatric.1', ignoreNegation: true, description: 'Ausencia expresa de comorbilidades', re: /\b(?:sin (?:otras )?comorbilidades|sin otros antecedentes(?: medicos| personales)?(?: de interes)?|no (?:presenta|tiene) (?:otras )?comorbilidades)\b/, value: 'no'},
    {id: 'nonPsychiatric.2', description: 'Comorbilidad no psiquiátrica (verifique que no es manifestación propia de la enfermedad rara)', whenNegated: 'review', whenHistorical: 'review', re: new RegExp('(?:' + NONPSY_TERMS + ')'),
      value: fn((m, doc, o, s) => /(moderad[ao])/.test(s) ? ok('moderate', 'Comorbilidad con afectación moderada explícita')
        : /(leve|controlad[oa])/.test(s) ? ok('mild', 'Comorbilidad leve o controlada explícita')
        : rev('Comorbilidad sin grado documentado; verifique que no es manifestación propia de la enfermedad rara'))}],
  careComplexity: [
    {id: 'careComplexity.1', ignoreNegation: true, description: 'Seguimiento por una única especialidad', re: /\b(?:seguimiento (?:unicamente|solo|exclusivamente) (?:por|en) [a-z]+|una (?:unica|sola) especialidad)\b/, value: 'single'},
    {id: 'careComplexity.2', description: 'Atención en centro de referencia (CSUR u otro centro especializado)', whenNegated: 'review', re: /\b(?:csur|centro de referencia|unidad de referencia|centro (?:nacional )?de referencia|ern)\b/, value: 'high'},
    {id: 'careComplexity.3', description: 'Afectación multisistémica', whenNegated: 'review', re: /\b(?:afectacion multisistemica|multisistemica|afectacion multiorganica|multiorganica)\b/, value: 'high'},
    {id: 'careComplexity.4', ignoreNegation: true, description: 'Varias especialidades: valore si hay afectación de más de un sistema (1) o multisistémica/CSUR (2)', re: /\b(?:seguimiento multidisciplinar|equipo multidisciplinar|varias especialidades|multiples especialidades|distintas especialidades)\b/, reviewOnly: true}],
  modifyingTreatment: [
    {id: 'modifyingTreatment.1', ignoreNegation: true, description: 'Manejo sintomático o de soporte sin tratamiento modificador', re: new RegExp('\\b(?:' + SYMPTOMATIC_TX + ')\\b'), value: 'none'},
    {id: 'modifyingTreatment.2', description: 'Tratamiento específico/dirigido (la periodicidad define 1 o 2 puntos)', whenNegated: 'review', whenHistorical: 'review', whenSuspended: 'review', whenPlanned: 'review', re: new RegExp('\\b(?:' + SPECIFIC_TX + ')\\b'),
      exclude: new RegExp('\\b(?:sin tratamiento (?:especifico|modificador|dirigido)|no (?:existe|dispone de) tratamiento (?:especifico|modificador))\\b'),
      value: fn((m, doc, o, s) => { if (SYMP_RE.test(doc.t)) return rev('Tratamiento específico y manejo sintomático en el mismo texto: confirmar'); const f = followUpMonths(doc.t);
        return f === null ? rev('Tratamiento específico: indique la periodicidad de seguimiento (≥6 meses → 1 punto; <6 meses o evaluaciones adicionales → 2)') : f < 6 ? ok('close', `Seguimiento cada ${f} meses (<6 meses)`) : ok('standard', `Seguimiento cada ${f} meses (≥6 meses)`); })}],
  therapeuticComplexity: [
    {id: 'therapeuticComplexity.1', description: 'Condición de tratamiento altamente complejo', whenNegated: 'review', re: HIGH_RE, exclude: /\bsin (?:dietas?|nutricion enteral|gastrostomia|sonda)\b/, value: 'high'},
    {id: 'therapeuticComplexity.2', ignoreNegation: true, ignoreTemporal: true, description: 'Número de medicamentos (cortes del modelo: ≥5 y ≥10)', re: new RegExp('\\b' + NUM + '\\s+(?:medicamentos|farmacos|principios activos)\\b'),
      value: fn((m, doc, o, s) => { const n = toNumber(m[1]); if (n === null) return undefined; if (n >= 10) return ok('high', `Hiperpolifarmacia (${n} medicamentos; corte del modelo: ≥10)`); if (HIGH_RE.test(doc.t)) return undefined;
        if (/\b(?:si precisa|a demanda|puntual(?:mente)?)\b/.test(s)) return rev(`${n} medicamentos con alguno a demanda: el modelo cuenta ≥5 medicamentos`, n >= 5 ? 'moderate' : null);
        if (n >= 5) return ok('moderate', `Polifarmacia (${n} medicamentos; corte del modelo: ≥5)`);
        return rev(`${n} medicamentos (≤4): confirme estabilidad, ausencia de ajustes frecuentes, monitorización intensiva y dispositivos complejos`); })},
    {id: 'therapeuticComplexity.3', description: 'Polifarmacia mencionada sin número', whenNegated: 'review', re: /\b(?:polimedicad[oa]|polifarmacia)\b/, value: rev('Polifarmacia mencionada sin número de medicamentos (≥5 → moderado; ≥10 → alto)')}],
  interactions: [
    {id: 'interactions.1', ignoreNegation: true, description: 'Riesgo bajo / sin interacciones relevantes (sigue requiriendo valoración profesional)', re: /\b(?:sin interacciones(?: relevantes| clinicamente relevantes)?|riesgo bajo de interacciones|no se detectan interacciones)\b/, value: 'low'},
    {id: 'interactions.2', ignoreNegation: true, description: 'Riesgo alto de interacciones clínicamente relevantes', re: /\b(?:riesgo (?:alto|elevado) de interacciones|interaccion(?:es)? (?:clinicamente relevantes?|graves?|importantes?|relevantes?)|interaccion (?:farmacologica|medicamentosa) relevante)\b/, value: 'high'},
    {id: 'interactions.3', ignoreNegation: true, description: 'Interacción mencionada sin valoración de relevancia', re: /\binteraccion(?:es)?\b/, exclude: /(sin interacciones|riesgo bajo|alto|elevado|relevante|grave|importante|no se detectan)/, reviewOnly: true}],
  adverseEffects: [
    {id: 'adverseEffects.1', ignoreNegation: true, description: 'Sin efectos adversos / buena tolerancia', re: /\b(?:sin (?:efectos adversos|reacciones adversas|ram|toxicidad)|buena tolerancia|bien tolerad[oa]|tolera (?:bien|adecuadamente))\b/, value: 'none'},
    {id: 'adverseEffects.2', ignoreNegation: true, description: 'Efecto adverso grave', re: /\b(?:(?:efectos?|reacci(?:on|ones)) advers[oa]s? (?:grave|graves|severa|severas|incapacitantes?)|ram grave|toxicidad grave|anafilaxia|reaccion (?:infusional )?grave)\b/, value: 'severe'},
    {id: 'adverseEffects.3', ignoreNegation: true, description: 'Efecto adverso leve o moderado', re: /\b(?:(?:efectos?|reacci(?:on|ones)) advers[oa]s? (?:leves?|moderad[oa]s?)|ram (?:leve|moderada)|toxicidad (?:leve|moderada)|reaccion infusional (?:leve|moderada))\b/, value: 'mild'},
    {id: 'adverseEffects.4', ignoreNegation: true, description: 'Efecto adverso mencionado sin gravedad', re: /\b(?:efectos? advers[oa]s?|reacci(?:on|ones) advers[oa]s?|ram|reaccion infusional|toxicidad)\b/, exclude: /(grave|severa|leve|moderad|sin efectos|sin reacciones|sin ram|sin toxicidad|bien tolerad|buena tolerancia)/, reviewOnly: true}],
  adherence: [
    {id: 'adherence.1', description: 'Buena adherencia', whenNegated: 'review', re: /\b(?:buena adherencia|adherencia (?:buena|adecuada|correcta|optima)|adherente al tratamiento|cumplimiento (?:adecuado|correcto|bueno))\b/, value: 'good'},
    {id: 'adherence.2', description: 'Adherencia subóptima o irregular', whenNegated: 'review', re: /\b(?:adherencia (?:suboptima|irregular|parcial|regular|mejorable)|olvidos (?:puntuales|ocasionales)|dificultades puntuales de cumplimiento)\b/, value: 'suboptimal'},
    {id: 'adherence.3', description: 'Mala adherencia', whenNegated: 'review', re: /\b(?:mala adherencia|baja adherencia|no adherente|incumplimiento (?:frecuente|terapeutico|del tratamiento)|abandono del tratamiento|no toma (?:la medicacion|el tratamiento))\b/, value: 'poor'},
    {id: 'adherence.4', ignoreNegation: true, description: 'Medida cuantitativa de adherencia: el modelo no fija umbrales [PENDIENTE]', re: /\b(?:eva de adherencia|escala visual analogica de adherencia|adhequart|mpr|pdc|registro de dispensacion)[^.;\n]{0,25}?\d{1,3}\s*%?/, reviewOnly: true}],
  dependency: [
    {id: 'dependency.1', description: 'Independiente para actividades básicas e instrumentales', whenNegated: 'review', re: /\b(?:independiente para (?:las )?(?:abvd|aivd|actividades (?:basicas|de la vida diaria))|autonom[oa] para (?:las )?(?:abvd|actividades))\b/, value: 'independent'},
    {id: 'dependency.2', description: 'Dependencia moderada', whenNegated: 'review', re: /\b(?:dependencia (?:moderada|parcial)|requiere (?:ayuda|apoyo) parcial|ayuda parcial para)\b/, value: 'moderate'},
    {id: 'dependency.3', description: 'Alta dependencia', whenNegated: 'review', re: /\b(?:dependencia (?:total|severa|grave)|gran dependiente|totalmente dependiente|requiere ayuda (?:continua|total)|encamad[oa])\b/, value: 'high'},
    {id: 'dependency.4', ignoreNegation: true, description: 'Dato funcional sin equivalencia en el modelo [PENDIENTE]', re: /\b(?:barthel|silla de ruedas|grado de dependencia)\b/, reviewOnly: true}],
  qualityOfLife: [
    {id: 'qualityOfLife.1', ignoreNegation: true, description: 'Calidad de vida conservada', re: /\b(?:calidad de vida (?:conservada|buena|preservada|sin limitaciones)|buena calidad de vida)\b/, value: 'preserved'},
    {id: 'qualityOfLife.2', description: 'Calidad de vida moderadamente afectada', whenNegated: 'review', re: /\b(?:calidad de vida moderadamente afectada|absentismo (?:escolar |laboral )?ocasional|reduccion de (?:rendimiento|jornada)|adaptaciones (?:escolares|laborales|curriculares))\b/, value: 'moderate'},
    {id: 'qualityOfLife.3', description: 'Calidad de vida gravemente deteriorada', whenNegated: 'review', re: /\b(?:calidad de vida (?:gravemente|muy|severamente) (?:afectada|deteriorada)|incapacidad (?:laboral )?permanente|no puede (?:trabajar|acudir al colegio|escolarizarse)|abandono (?:escolar|laboral))\b/, value: 'severe'},
    {id: 'qualityOfLife.4', ignoreNegation: true, description: 'Afectación sin grado o escala sin equivalencia en el modelo [PENDIENTE]', re: /\b(?:calidad de vida (?:afectada|deteriorada|reducida|limitada)|eq-?5d|eq-?vas|pedsql)\b/, reviewOnly: true}],
  training: [
    {id: 'training.1', ignoreFamily: true, description: 'Dificultades de comprensión o manejo (paciente/cuidador)', whenNegated: 'no', exclude: /\bno (?:habla|domina)\b/, re: /\b(?:barrera idiomatica|desconoce el idioma|baja alfabetizacion|analfabet\w*|dificultades? (?:de|en la|para la) comprension|no comprende (?:el tratamiento|las pautas|la pauta))\b/, value: 'difficulties'},
    {id: 'training.2', ignoreFamily: true, ignoreNegation: true, description: 'No habla el idioma', re: /\bno (?:habla|domina) (?:bien )?(?:el )?(?:castellano|espanol|idioma)\b/, value: 'difficulties'},
    {id: 'training.3', ignoreFamily: true, ignoreNegation: true, description: 'Sin dificultades relevantes', re: /\b(?:comprende (?:bien |adecuadamente )?(?:el tratamiento|las pautas|la pauta)|maneja (?:correctamente|bien|adecuadamente) (?:el |la |los |las )?(?:tratamiento|medicacion|dispositivo|dispositivos|pauta)|cuidador(?:a)? (?:entrenad|formad|competente)\w*)\b/, value: 'adequate'}],
  socioeconomic: [
    {id: 'socioeconomic.1', ignoreFamily: true, ignoreNegation: true, description: 'Condiciones socioeconómicas favorables', re: /\b(?:condiciones socioeconomicas (?:favorables|adecuadas)|nivel socioeconomico (?:adecuado|medio|alto|favorable))\b/, value: 'favorable'},
    {id: 'socioeconomic.2', ignoreFamily: true, description: 'Condición socioeconómica desfavorable (definición del modelo)', whenNegated: 'review', re: /\b(?:sin hogar|situacion de calle|indigencia|sin apoyo familiar|inestabilidad (?:economica|financiera)|condiciones socioeconomicas desfavorables|riesgo de exclusion social|no dispone de (?:nevera|frigorifico)|vivienda (?:precaria|insalubre))\b/, value: 'unfavorable'},
    {id: 'socioeconomic.3', ignoreFamily: true, ignoreNegation: true, description: 'Dato social: valore si compromete el mantenimiento o conservación del tratamiento', re: /\b(?:dificultades economicas|desempleo|en paro|aislamiento social|vive sol[oa])\b/, reviewOnly: true}],
  digitalSkills: [
    {id: 'digitalSkills.1', ignoreFamily: true, ignoreNegation: true, description: 'Dificultades de acceso o manejo de herramientas digitales', re: /\b(?:brecha digital|sin (?:acceso a )?internet|no (?:tiene|dispone de) (?:movil|smartphone|ordenador|internet)|no maneja (?:el movil|herramientas digitales|aplicaciones|el ordenador)|dificultades (?:con|para) (?:la tecnologia|herramientas digitales|el uso de aplicaciones))\b/, value: 'difficulties'},
    {id: 'digitalSkills.2', ignoreFamily: true, description: 'Acceso y capacidad suficientes', whenNegated: 'review', re: /\b(?:maneja (?:bien )?(?:apps|aplicaciones|el portal|herramientas digitales|la videoconsulta)|competencias digitales (?:adecuadas|suficientes)|usa (?:la app|aplicaciones|el portal del paciente)|teleconsulta sin incidencias)\b/, value: 'sufficient'}]
};

const MANUAL = new Set(['interactions']);
const DERIVABLE = new Set(['therapeuticComplexity']);
const IV = {
  reproductive: ['clinical', '¿Está embarazada, en lactancia o con deseo gestacional inminente (próximo año)?', 'Asigna Prioridad 1 directamente.'],
  age: ['other', 'Confirme la edad en años cumplidos.', 'Tramos: ≤2 años 4; 3–11 2; 12–17 3; 18–60 0; >60 1.'],
  severity: ['clinical', '¿Cómo clasifica la gravedad de la enfermedad (leve, moderada, grave)?', 'Puntúa 0–2.'],
  progression: ['clinical', '¿Cómo es el curso (estable, progresión lenta o rápida) en el último año?', 'Puntúa 0–3.'],
  crises: ['clinical', '¿Ha tenido crisis o descompensaciones con actuación urgente/hospitalización en el último año?', 'Puntúa 2.'],
  psychiatric: ['clinical', '¿Hay comorbilidad psiquiátrica y de qué grado (leve/controlada o alto impacto)?', 'Puntúa 0–2.'],
  nonPsychiatric: ['clinical', '¿Hay comorbilidades no psiquiátricas distintas de las manifestaciones de la enfermedad rara? ¿De qué grado?', 'Puntúa 0–2.'],
  careComplexity: ['clinical', '¿Cuántas especialidades/sistemas intervienen y se atiende en centro de referencia?', 'Puntúa 0–2.'],
  modifyingTreatment: ['pharmacotherapy', '¿Recibe tratamiento modificador? ¿Con seguimiento cada ≥6 meses o <6 meses?', 'Puntúa 0–2.'],
  therapeuticComplexity: ['pharmacotherapy', '¿Cuántos medicamentos toma y hay dieta estricta, dispositivos o ajustes frecuentes?', 'Puntúa 0, 2 o 4.'],
  interactions: ['pharmacotherapy', 'Valore el riesgo de interacciones clínicamente relevantes [PENDIENTE: listado no incorporado].', 'Juicio profesional; puntúa 0 o 2.'],
  adverseEffects: ['pharmacotherapy', '¿Hay sospecha o evidencia de efectos adversos? ¿De qué gravedad?', 'Puntúa 0, 1 o 3.'],
  adherence: ['adherence', 'Valore la adherencia (entrevista, dispensación, EVA de adherencia / AdheQuart).', 'Puntúa 0, 2 o 3.'],
  dependency: ['socialSupport', '¿Es independiente para las actividades básicas e instrumentales?', 'Puntúa 0, 2 o 3.'],
  qualityOfLife: ['clinical', '¿Cómo es su calidad de vida (conservada, moderadamente o gravemente afectada)?', 'Puntúa 0, 1 o 3.'],
  training: ['healthLiteracy', '¿Paciente/cuidador con dificultades de comprensión o manejo del tratamiento?', 'Puntúa 3.'],
  socioeconomic: ['socialSupport', '¿Condiciones socioeconómicas que comprometan mantener o conservar el tratamiento?', 'Puntúa 2.'],
  digitalSkills: ['socialSupport', '¿Tiene acceso y capacidad para herramientas digitales?', 'Variable informativa: no puntúa.']
};

export const variables = VARIABLES.map(v => ({id: v.id, label: v.label, dimension: v.dim, kind: v.kind === 'age' ? 'number' : 'choice',
  resolution: MANUAL.has(v.id) ? 'manual' : DERIVABLE.has(v.id) ? 'derivable' : 'extractable',
  interview: {category: IV[v.id][0], question: IV[v.id][1], why: IV[v.id][2]},
  windowMonths: ['crises', 'progression'].includes(v.id) ? 12 : undefined, rules: RULES[v.id] || []}));

export const adapter = {
  id: 'cmo-raras', name: 'SIAF-CMO Enfermedades Raras', version: ADAPTER_VERSION,
  vocabulary: ['embarazada', 'lactancia', 'gestacional', 'progresion', 'descompensacion', 'hospitalizacion', 'ansiedad', 'depresion', 'comorbilidades', 'multisistemica', 'adherencia', 'dependencia', 'interacciones', 'polimedicado', 'gastrostomia', 'sintomatico', 'neonato', 'lactante'],
  variables,
  derive() { return []; },
  fromMeds(meds, api) {
    const out = [], ev = e => evidenceOf(api.doc, e.start, e.end, null);
    const active = meds.entries.filter(e => e.status === 'active'), chronic = active.filter(e => e.regimen !== 'prn');
    const keys = new Set(chronic.map(e => (e.principles || []).slice().sort().join('+')));
    if (keys.size >= 5) out.push(api.derived('therapeuticComplexity', {rule: 'therapeuticComplexity.lista', value: keys.size >= 10 ? 'high' : 'moderate', evidence: ev(chronic[0]), reason: `${keys.size} principios activos con estado activo (${keys.size >= 10 ? '≥10: hiperpolifarmacia' : '≥5: polifarmacia'}) (derivado del listado; el modelo cuenta medicamentos).`, supporting: chronic.slice(0, 12).map(e => ({text: e.product, rule: 'principio activo'}))}));
    return out;
  },
  uncertainty: null
};

/** Incertidumbre con el motor ORIGINAL calculate(). Dominio: opciones del modelo; edad: un representante por tramo. */
// digitalSkills (informativa) no puntúa: está en el dominio solo para que el análisis la considere pendiente.
export function withCase(calculate) {
  const domain = {};
  for (const v of VARIABLES) { domain[v.id] = v.kind === 'age' ? ['1', '7', '15', '40', '70'] : v.options.map(o => o.id); }
  return {...adapter, uncertainty: {domain, levelOrder: ['P3', 'P2', 'P1'],
    evaluate: values => { const {age, ...rest} = values; const r = calculate({age: age === undefined ? undefined : String(age), values: rest}); return {score: r.total, level: r.calculatedPriority, automatic: r.automaticCauses.length > 0}; }}};
}
