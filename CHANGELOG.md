# Changelog

## 1.0.0 — diciembre de 2026

Primera versión de SIAF-CMO Enfermedades Raras.

- Modelo CMO de enfermedades raras v1.0: 18 variables (1 de asignación directa a Prioridad 1, 16 ponderadas incluida la edad, 1 informativa), puntuación máxima 42, cortes P1 ≥22, P2 17–21, P3 ≤16, actuaciones acumulativas por nivel (Tablas 5–7).
- Decisiones clínicas CP-01 a CP-07 aplicadas (ver `docs/cuestiones-clinicas-pendientes.md`).
- Flujo en 7 pasos con modo manual y asistido; resultado provisional/definitivo; ajuste profesional con motivo y justificación (justificación reforzada y aviso al bajar prioridad); invalidación de la validación al editar.
- Extractor local determinista (negación, temporalidad, antecedentes familiares, incertidumbre, contradicciones, valores numéricos) sin red ni IA externa.
- Informe: copiar para HCE, PDF, impresión, TXT, JSON (exportar/importar con validación de modelo y esquema), CSV con protección frente a fórmulas.
- Reutiliza CMO Design System 0.3.0 y el núcleo de informe de la herramienta de referencia SIAF-CMO.
