# Validación — SIAF-CMO Enfermedades Raras 1.0.0 (18/12/2026)

Ejecutado en Node 22 y Chromium (Playwright) en el entorno de desarrollo. Resultados reales de la ejecución:

| Suite | Comando | Resultado |
|---|---|---|
| Unitarias + integración (46 pruebas) | `npm test` | 46/46 superadas |
| Build y auditoría estática (red, IA, `clear()`, consola, residuos respiratorios) | `npm run build` | OK |
| E2E Chromium (4 escenarios) | `npm run test:e2e` | 4/4 superadas |

## Motor clínico (`tests/clinical.test.js`)
Valores esperados transcritos a mano del documento (no generados por el motor): puntuación mínima (0 → P3) y máxima (42 → P1); cada opción de las 15 variables ordinales; tramos de edad con límites (0, 2, 3, 11, 12, 17, 18, 60, 61, 120); cortes 16/17/21/22 con casos completos; asignación directa con 0 y 42 puntos; variable informativa; datos incompletos y rango alcanzable; valores no admisibles; modificación al alza y a la baja; validación y recálculo; actuaciones acumulativas (23/39/54); prioridad final → catálogo; periodicidad única.

## Analizador (`tests/extractor.test.js`), historias ficticias
Negaciones, contradicciones, abreviaturas (HTA, ABVD, RAM, CSUR, DM2, TES), datos ausentes (el diagnóstico no genera propuestas), antecedentes familiares, tratamientos suspendidos, temporalidad de crisis, sospecha vs confirmado, valores numéricos (años, meses, n.º de medicamentos, periodicidad), prevalencia de la condición de alta complejidad, situación reproductiva, historia compleja. **Equivalencia manual/asistida**: los 3 casos sintéticos dan idéntica puntuación, subtotales y prioridad, coincidentes con el cálculo manual.

## Integración (`tests/integration.test.js`)
Claves de almacenamiento exclusivas y borrado sin afectar a otras claves del mismo origen; borrador; minimización (sin texto clínico ni fragmentos en casos/exportaciones); JSON con `modelId`/`schemaVersion` y rechazo de otros modelos, JSON malformados, versiones posteriores y ficheros grandes; saneamiento de valores hostiles; CSV con protección de fórmulas; informe bloqueado sin validar o tras cambios; coherencia TXT/PDF; informe provisional; descenso de prioridad registrado; CSP y ausencia de recursos externos.

## Interfaz (E2E, Chromium real)
Flujo manual completo; flujo asistido (aceptar, corregir, rechazar, confirmación masiva solo de propuestas explícitas, texto borrado); navegación hacia atrás; edición tras validar (invalida y recalcula); nueva evaluación; persistencia y recuperación de borrador tras recargar; exportación/importación JSON; rechazo de JSON respiratorio; PDF (cabecera `%PDF-`), TXT, CSV; copia al portapapeles; recuperar y borrar casos conservando otras claves; vista móvil (iPhone 13) sin desbordamiento; 0 errores de consola; 0 solicitudes externas; sin datos clínicos en consola ni URL.

## Inspección visual
Capturas revisadas manualmente (escritorio 1280×900 y móvil): pasos 1–7, tabla de revisión asistida y PDF generado. Identidad SIAF-CMO conservada (tipografía, tokens, cabecera, stepper, tarjetas); acento de submarca violeta solo en identidad.

## No ejecutado / limitaciones
- No probado en Safari, Firefox ni en GitHub Pages real (solo servidor local con la ruta `/cmoraras/`).
- Sin validación clínica con casos reales ni pretest; la concordancia del analizador se ha medido solo con textos ficticios.
- Impresión del navegador (`window.print`) no verificada en papel.
