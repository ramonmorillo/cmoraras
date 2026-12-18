# SIAF-CMO Enfermedades Raras

**CMO Enfermedades Raras** · Metodología CMO · MAPEX-SEFH · versión 1.0.0 (diciembre de 2026)

Herramienta web estática de apoyo a la estratificación y la atención farmacéutica del paciente con enfermedades raras, basada en el modelo CMO de la SEFH. Apoyo a la decisión profesional: no diagnóstica, no prescriptiva, no producto sanitario certificado (ver `LEGAL_NOTICE.md`).

- **Modelo (autoría científica):** Morillo Verdugo R, Climente Martí M (coords.). *Adaptación del Modelo de Atención Farmacéutica CMO al Paciente con Enfermedades Raras.* Versión 1.0. Proyecto MAPEX, SEFH; 2026.
- **Desarrollo digital:** Dr. Ramón Morillo Verdugo · https://ramonmorillo.es
- Implementación independiente: no implica aval ni validación de la SEFH.

## Qué incluye

- Flujo en 7 pasos: Inicio, Historia clínica (manual o asistida), Revisión, Estratificación, Necesidades, Intervenciones, Informe.
- 18 variables del modelo con texto literal, puntuación y página de origen; cortes P1 ≥22, P2 17–21, P3 ≤16; asignación directa a P1 por situación reproductiva; actuaciones acumulativas por nivel.
- Análisis asistido local y determinista: propone, nunca incorpora sin confirmación; la ausencia de dato queda como «sin dato».
- Informe para HCE, PDF, impresión, TXT, JSON, CSV; guardado local de casos.
- Sin backend, sin red, sin analítica, sin dependencias de ejecución (ver `PRIVACY.md`).

## Ejecución local

Las rutas son relativas y la página declara `<base href="/cmoraras/">`, por lo que debe servirse bajo `/cmoraras/`. Por ejemplo, desde la carpeta padre del repositorio (si la carpeta se llama `cmoraras`):

```bash
python3 -m http.server 8080
# abrir http://localhost:8080/cmoraras/
```

No funciona abriendo `index.html` con `file://` (módulos ES y CSP).

## Pruebas

Requisitos: Node.js 22. Sin dependencias que instalar para las pruebas unitarias.

```bash
npm test            # unitarias e integración (node --test)
npm run build       # comprobaciones estáticas (red/IA, .clear(), console, residuos) y copia a dist/
npm run test:e2e    # Playwright + Chromium (se omite si Playwright no está disponible)
```

Las pruebas usan exclusivamente historias clínicas ficticias (`tests/fixtures/cases.js`, `docs/casos-sinteticos.md`).

## Actualizar el modelo clínico

1. Edite **solo** `src/model/raras-model.js` (variables, opciones, puntos, cortes, actuaciones), con página de origen en cada cambio.
2. Actualice las tablas transcritas a mano en `tests/clinical.test.js` (las pruebas comparan el modelo con la transcripción del documento) y, si procede, las reglas de `src/extractor.js`.
3. Regenere/revise `docs/matriz-trazabilidad-clinica.md`, anote el cambio en `CHANGELOG.md` y suba `version` del modelo. Si cambia la estructura del caso, incremente `CASE_SCHEMA_VERSION` en `src/clinical.js`.
4. Ejecute `npm test && npm run build && npm run test:e2e`.

El diseño (`src/cmo-ds/`, CMO Design System 0.3.0) está fijado por hash y no debe editarse en este repositorio.

## Publicación (GitHub Pages)

1. Fusionar en `main` (la CI ejecuta pruebas, build y E2E).
2. En *Settings → Pages*: *Deploy from a branch*, rama `main`, carpeta `/ (root)`.
3. Con el dominio personalizado de la cuenta, la herramienta queda en `https://ramonmorillo.es/cmoraras/`.

`dist/` es un artefacto local de comprobación y no se versiona. El PDF original del modelo **no** se incluye en el repositorio.

## Documentación

- `docs/matriz-trazabilidad-clinica.md` — variable a variable: definición, respuestas, puntos, página, implementación y prueba.
- `docs/cuestiones-clinicas-pendientes.md` — decisiones CP-01 a CP-07 y cuestiones abiertas.
- `docs/arquitectura.md` — componentes reutilizados/adaptados/sustituidos y flujo de datos.
- `docs/validacion.md` — pruebas ejecutadas, cobertura y limitaciones.
- `docs/casos-sinteticos.md` — casos de demostración ficticios.
