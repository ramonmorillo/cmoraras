# Evaluación del CMO Clinical Extractor en SIAF-CMO Enfermedades Raras (diciembre de 2026)

> Servicio de Farmacia · Hospital Universitario de Valme · Consultas Externas · Creado por Ramón Morillo · diciembre 2026

> **Aviso.** Banco **sintético** redactado por el equipo de desarrollo (36 casos ficticios; ninguna historia real). Mide la mecánica del extractor, **no** su validez clínica. La validación clínica con casos reales anonimizados y revisión por farmacéuticos de hospital sigue **[PENDIENTE]**. Modelo: «Adaptación del Modelo de Atención Farmacéutica CMO al Paciente con Enfermedades Raras», v1.0 (Morillo Verdugo R, Climente Martí M, coords.; Proyecto MAPEX, SEFH).

## Alcance y garantías
- Se añade `src/extractor-adapter.js` (18 variables del modelo, declarativo) sobre el núcleo común DS 0.4.0 (`src/cmo-ds/`).
- **No se modifican** `src/clinical.js` (pesos, cortes ≥22 / 17–21 / ≤16, asignación directa de Prioridad 1 por situación reproductiva), `src/model/raras-model.js` ni `src/extractor.js` (extractor anterior, conservado como línea base): los tres siguen fijados por hash (`tests/fixtures/clinical.sha256.json`). Antes de este trabajo no existía ese control; se creó con los ficheros sin modificar (la línea `VERSION` de `clinical.js` se normaliza).
- Toda extracción es una **propuesta pendiente de validación profesional**; solo lo verde con evidencia explícita es confirmable en bloque. Interacciones (manual) nunca es verde; las derivadas (recuento de medicamentos desde un listado) nunca superan el ámbar.
- Local, sin red ni almacenamiento persistente; la fecha de referencia se pasa como parámetro (2026-12-21). `dist/` no se ha regenerado (paso de publicación).
- Solo se aplican los cortes que define el modelo (≥5 y ≥10 medicamentos; seguimiento <6 / ≥6 meses; último año). Grados sin criterio operativo en el modelo (p. ej. «afectación» de la calidad de vida sin grado, escalas EQ-5D, Barthel, EVA de adherencia) quedan en revisión **[PENDIENTE]**.
- Principio del modelo conservado: el diagnóstico de una enfermedad rara no genera por sí solo gravedad, dependencia, complejidad ni necesidades sociales (prueba específica en `tests/extractor-adapter.test.js`).
- **Situación reproductiva** (asigna Prioridad 1): solo es firme «Sí» con embarazo/lactancia documentados de la paciente o deseo gestacional con plazo inminente (próximo año); el deseo sin plazo, los familiares y los antecedentes obstétricos quedan en revisión. «No» firme para varones y para la negación conjunta de embarazo, lactancia y deseo.

## Cobertura por variable
| Resolución | Variables |
|---|---|
| Extraíble (verde si es explícito) | situación reproductiva, edad (años cumplidos), gravedad, progresión, crisis (con periodo), comorbilidad psiquiátrica y no psiquiátrica (con grado), complejidad asistencial, tratamiento modificador, efectos adversos, adherencia (categoría expresa), dependencia, calidad de vida, formación/comprensión, situación socioeconómica, competencias digitales |
| Derivable | complejidad terapéutica (recuento de medicamentos o listado; el listado queda en ámbar) |
| Manual / entrevista (nunca verde) | interacciones clínicamente relevantes (listado externo no incorporado **[PENDIENTE]**) |

## Resultados (`npm run eval:extractor`)
| Conjunto | Versión | Sensibilidad | VPP | F1 | FN | FP | Firmes correctas/esperadas | Firmes indebidas | Valor erróneo | Errores puntuación | Prioridad sobreestimada | ms/caso |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Dev (12) | extractor anterior (analyzeText) | 100,0 % (18/18) | 100,0 % | 100.0 | 0 | 0 | 16/16 | 0 | 0 | 0 | 0 | 1.83 |
| Dev (12) | CMO Clinical Extractor | 100,0 % (18/18) | 100,0 % | 100.0 | 0 | 0 | 16/16 | 0 | 0 | 0 | 0 | 5.24 |
| Eval (24) | extractor anterior (analyzeText) | 92,0 % (46/50) | 97,9 % | 94.8 | 4 | 1 | 34/38 | 2 | 0 | 2 | 1 | 0.29 |
| Eval (24) | CMO Clinical Extractor | 92,0 % (46/50) | 100,0 % | 95.8 | 4 | 0 | 33/38 | 0 | 0 | 0 | 0 | 1.12 |
| Total (36) | extractor anterior (analyzeText) | 94,1 % (64/68) | 98,5 % | 96.2 | 4 | 1 | 50/54 | 2 | 0 | 2 | 1 | 0.20 |
| Total (36) | CMO Clinical Extractor | 94,1 % (64/68) | 100,0 % | 97.0 | 4 | 0 | 49/54 | 0 | 0 | 0 | 0 | 0.93 |

Definiciones: la referencia codifica cada variable como opción del modelo, `review` (dudoso, derivado, manual, grado sin criterio operativo, solo familiar) o sin información. «Firme» = verde con valor. Sensibilidad = detecciones (firmes o en revisión) sobre lo que la referencia contiene; VPP = detecciones con información en la referencia; «firmes indebidas» = propuesta firme donde la referencia exige revisión o no hay dato; «errores de puntuación» = puntos distintos de los de la referencia con el motor original `calculate()`.

## Lectura (interpretación, no validación)
- **Dato objetivo.** El extractor anterior ya era conservador (arquitectura de referencia SIAF-CMO): sensibilidad igual en el banco (94,1 %), pero con 2 propuestas firmes indebidas (E07: deseo gestacional sin plazo propuesto como «Sí», que asignaría Prioridad 1 sin criterio; E18: interacciones propuestas como firmes pese a ser una variable de juicio profesional), 1 detección sin información (E08: lactancia del lactante) y 1 sobreestimación de prioridad. El nuevo extractor: 0 firmes indebidas, 0 errores de valor, 0 errores de puntuación, 0 sobreestimaciones y VPP 100 %.
- **Interpretación.** La mejora medida es de **seguridad** (menos firmes indebidas), no de cobertura. Con 12+24 casos redactados por el mismo equipo, la diferencia de 2 firmes indebidas no permite estimar tasas ni intervalos.
- **Falsos negativos residuales (4):** E24 (texto en inglés, fuera de alcance: edad, gravedad y adherencia) y E09 («enfermedad no grave»: la regla de gravedad exige adyacencia y no reconoce la negación intercalada; queda sin propuesta, no hay propuesta errónea). No se ha ajustado el adaptador a E09 por pertenecer al conjunto de evaluación.
- **Tiempo:** el extractor nuevo es más lento por caso (≈1 ms frente a ≈0,3 ms; ≈7 ms el primer caso por calentamiento), irrelevante para uso interactivo.

## Correcciones posteriores a la primera ejecución
Ninguna: el adaptador se escribió y se ejecutó una vez sobre el banco completo y no se ajustó tras ver resultados. (Se corrigió solo el *mapeo del extractor anterior* en `scripts/eval-extractor.js`, que inicialmente comparaba su propuesta con un formato erróneo y lo penalizaba injustamente; la comparación publicada es la corregida.)

## Limitaciones y pendientes
- Banco sintético y pequeño; sesgo del autor (mismo equipo redacta casos y reglas). **[PENDIENTE]** validación con casos reales anonimizados y farmacéuticos revisores.
- Solo español. Diccionarios de fármacos y términos de comorbilidad **[PENDIENTE: revisión por farmacéutico de hospital]**; la lista de tratamientos específicos (`SPECIFIC_TX`) se heredó del extractor anterior y no es exhaustiva para el conjunto de enfermedades raras.
- La comorbilidad no psiquiátrica puede ser manifestación propia de la enfermedad rara; el extractor no puede distinguirlo y el profesional debe confirmarlo (se indica en la propuesta).
- **Hallazgo del núcleo (pendiente de decisión):** el alcance de la negación se extiende a través de enumeraciones con comas («sin inhibidores, en profilaxis…»). Las reglas con `whenNegated: 'no'` de este adaptador se limitan a ausencias expresas y de frase corta, pero no está auditado en todo el ecosistema.
- El análisis de incertidumbre usa el algoritmo ORIGINAL (`calculate`) y devuelve `reliable:false` con muchas variables pendientes; está documentado como no fiable en ese caso.
- **Integración visual:** desde diciembre de 2026 usa el panel común del CMO Design System (`src/cmo-ds/cmo-extractor-panel.js/.css`, DS 0.4.0), sin panel propio ni puente local (`extractor-bridge.js` retirado): tabla por dimensión, confirmar / corregir / rechazar / deshacer / limpiar, confirmación en bloque solo de lo explícito, evidencia localizada, pregunta sugerida, incertidumbre con el algoritmo original (`withCase(calculate)`) y entrevista local. La enfermedad mencionada en el texto (informativa, no puntúa) se mantiene como aviso propio con «Usar como enfermedad rara principal». Cambios de presentación respecto al panel anterior: la mención no atribuible al paciente (p. ej. antecedente familiar) se muestra como ○ con su motivo en lugar de ⚠; al deshacer, el selector vuelve a «Pendiente». No cambia ninguna regla ni puntuación.
- Corregido durante la integración: el análisis de incertidumbre devolvía «no fiable» por no declarar `digitalSkills` (variable informativa) en el dominio; ahora se declara y no puntúa. Y un defecto previo de estilo: el recuadro de resumen vacío era visible antes de analizar (`display:flex` anulaba `hidden`).
- Cambio de comportamiento respecto al panel anterior: «Interacciones» ya no se propone como firme (es de juicio profesional); el profesional la selecciona y acepta.
- Pendiente en las demás herramientas: replicar esta integración (cada una tiene su propia interfaz).

## Usabilidad del panel (medición técnica, diciembre de 2026)
`scripts/usability-panel.mjs` (Playwright; texto sintético; 4 anchos). Medición técnica, **no** una prueba con usuarios.
- Con el panel propio anterior: casilla de revisión de 13 px (< 24 px, WCAG 2.2 AA 2.5.8) y foco perdido al `<body>` en 16 de 16 aceptaciones por teclado (corregido en su momento, commit `cdb6b22`).
- Tras migrar al componente común (que ya incorpora esas correcciones): 18 de 18 filas decididas por teclado, 0 pérdidas de foco, 0 controles < 24 px, sin desbordamiento horizontal, contraste mínimo de estado 5,92:1, sin errores JS ni peticiones externas. 54 de 61 controles anteriores medían < 44 px de alto (referencia, no requisito AA); el componente común mantiene esa limitación `[PENDIENTE]`.
- Nota: el arnés cuenta las pulsaciones con otro método que en la medición anterior (ahora recorre con Tab hasta la siguiente acción «Aceptar»), por lo que los recuentos de pulsaciones no son comparables entre ambas mediciones.
