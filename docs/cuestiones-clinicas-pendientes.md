# Cuestiones clínicas y metodológicas

Detectadas al analizar el documento fuente (v1.0). Decisiones del responsable clínico (Dr. R. Morillo Verdugo, 18/12/2026).

| ID | Cuestión (dato objetivo) | Decisión | Implementación |
|---|---|---|---|
| CP-01 | Comorbilidades psiquiátricas «leves o controladas» (p. 14): la definición reproduce la de afectación orgánica de las comorbilidades no psiquiátricas. | Usar el texto literal, sin aviso de errata. | Texto literal en la definición operativa. |
| CP-02 | Tramos de edad (p. 12): «hasta 2 años» / «3–11» y «18–60» / «más de 60» dejan huecos entre enteros. | Años cumplidos. | `parseAge()` redondea hacia abajo; 2 → 4 p; 60 → 0 p; aviso si se introducen decimales. |
| CP-03 | Situación reproductiva: Tabla 1 dice «paciente»; p. 19 dice «mujeres». | Solo mujeres. | Opción «Sí: mujer embarazada…»; el analizador propone «No / no procede» en varones. |
| CP-04 | Modificación profesional: el documento solo contempla elevar el nivel (p. 20). | Elevar con justificación; descender permitido con justificación reforzada y aviso. | ≥12 caracteres para elevar; ≥40 para descender; aviso en informe. |
| CP-05 | No hay periodicidad de seguimiento por nivel; solo reestratificación (p. 20). | No inventar frecuencias. | Texto único de periodicidad para todos los niveles. |
| CP-06 | Ámbito: 4 grupos de enfermedades (pp. 7, 10). | Aviso sin bloqueo fuera de los grupos. | Aviso en paso 2 e informe. |
| CP-07 | Estado del documento: marca de agua de borrador, apartados «Casos clínicos» e «Implantación» vacíos, sin URL oficial verificada; Fig. 3 atribuida a la web MAPEX (enero 2020) pero con datos del pretest (n=167). | Construir la herramienta; revisar más adelante. | Cita sin enlace (`MODEL.sourceUrl` vacío). **Pendiente:** referencia bibliográfica definitiva y URL oficial. |

## Pendientes abiertos (no bloquean el uso para validación)

1. Referencia bibliográfica y URL definitivas (CP-07).
2. Diccionario local de tratamientos específicos del analizador (`SPECIFIC_TX` en `src/extractor.js`): revisión farmacéutica.
3. Revisión de los avisos legales por quien corresponda.
