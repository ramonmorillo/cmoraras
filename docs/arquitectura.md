# Arquitectura — SIAF-CMO Enfermedades Raras 1.0.0

Aplicación web estática (HTML, CSS, JavaScript en módulos ES) sin dependencias, sin backend, sin red y sin compilación obligatoria. Base tecnológica: **CMO Respiratorio 1.4.0** (repositorio `ramonmorillo/cmorespiratorio`, no modificado; se copiaron los archivos, sin su historial ni configuración Git).

## Módulos

| Archivo | Grupo | Origen | Papel |
|---|---|---|---|
| `src/cmo-ds/*` | A. Reutilizado directamente | CMO Design System 0.3.0 (copia fijada con hash SHA-256) | Tokens, componentes, flujo, firma de autor, informe `cmo-report/1`, PDF |
| `src/pdf.js` | A | Respiratorio | Adaptador al PDF del núcleo |
| `src/storage.js` | B. Adaptación menor | Respiratorio | Claves propias `siaf-cmo-raras-v1` / `-draft`; filtro por `modelId` |
| `src/workflow.js` | B | Respiratorio | Necesidades (paso 5) y estado de flujo |
| `src/assessment.js` | B | Respiratorio | Adaptador de informe → `cmo-report/1` |
| `src/report.js` | B | Respiratorio | Estructura única del informe |
| `src/app.js`, `index.html`, `src/styles.css` | B | Respiratorio | Flujo de 7 pasos, variables ordinales, cumplimentación, revisión con procedencia, CSP |
| `src/model/raras-model.js` | C. Sustitución clínica | Nuevo | **Única** fuente de variables, opciones, puntos, cortes, excepción, actuaciones y periodicidad |
| `src/clinical.js` | C | Nuevo (misma API) | Motor determinista, normalización, JSON y CSV |
| `src/extractor.js` | C (arquitectura reutilizada) | Utilidades de contexto/negación/familia/agregación de Respiratorio; reglas nuevas | Analizador local |

Flujo de datos: formulario → `normalizeCase()` → `calculate()` → `buildReport()` → (`reportToText`, `reportToPdf`, vista previa). Las tres salidas comparten estructura.

## Cómo actualizar el modelo clínico

1. Editar solo `src/model/raras-model.js` (opciones, puntos, `THRESHOLDS`, `ACTIONS`).
2. Actualizar a mano los valores esperados de `tests/clinical.test.js` **desde el documento** (no desde el motor).
3. Regenerar o revisar `docs/matriz-trazabilidad-clinica.md` y subir `MODEL.version` y `VERSION`.
4. `npm test && npm run build && npm run test:e2e`.

## Candidatos a núcleo común SIAF-CMO (futuro, sin crear todavía dependencias entre repositorios)

- Ya comunes: `src/cmo-ds/` (informe, PDF, flujo, firma, estilos).
- Generalizables con poco esfuerzo: `storage.js` (parametrizar claves), `assessment.js`, `report.js` (estructura), motor `calculate()` para variables ordinales + asignación directa + informativas, `actionCatalog()` acumulativo, normalización/exportación con `modelId` + `schemaVersion`, CSV con protección de fórmulas.
- Analizador: separar utilidades lingüísticas (`contextOf`, `polarityOf`, `aggregate`, temporalidad) de las reglas del modelo.
- Patrón de configuración: un único `src/model/<modelo>.js` declarativo por patología.
