# Privacidad y tratamiento de datos — SIAF-CMO Enfermedades Raras 1.0.0

Este documento describe el funcionamiento técnico; no sustituye la evaluación de protección de datos ni la autorización del centro.

## Qué hace la aplicación con los datos

- **Sin transmisión de datos:** aplicación estática, sin backend, sin autenticación, sin analítica, sin telemetría, sin cookies y sin IA externa. La Content Security Policy declara `connect-src 'none'`; las pruebas E2E verifican que no se realizan peticiones a otros orígenes.
- **localStorage (persistente)**, clave exclusiva `siaf-cmo-raras-v1`: casos guardados con «Guardar caso» o al validar la estratificación. Permanecen hasta que se borran desde la aplicación o se limpia el navegador. **No están cifrados.**
- **sessionStorage (temporal)**, clave `siaf-cmo-raras-v1-draft`: borrador de la evaluación en curso; se elimina al cerrar la pestaña o con «Nueva evaluación».
- **Borrado:** «Borrar caso» y «Borrar todos los casos» eliminan solo las claves de esta herramienta; nunca se vacía el almacenamiento completo del origen.
- **Texto clínico pegado en el análisis asistido:** se procesa en memoria, en el navegador, y se borra del campo tras el análisis. **No se guarda** en casos, borradores, exportaciones ni consola. Del análisis solo se conserva la trazabilidad mínima de las variables confirmadas (origen, decisión, regla y fecha), sin fragmentos de texto.
- **Ficheros exportados (PDF, TXT, CSV, JSON):** quedan en la carpeta de descargas del equipo; su custodia corresponde al profesional. El CSV neutraliza fórmulas (celdas que empiezan por `=`, `+`, `-`, `@`, tabulador o retorno).
- **Importación JSON:** se valida tamaño, estructura, identificador de modelo (`cmo-eerr`) y versión de esquema; se rechazan ficheros de otros modelos CMO o de versiones posteriores, y se descartan campos no reconocidos.
- **URL y consola:** no contienen datos clínicos.

## Limitación importante

La separación de claves de almacenamiento evita interferencias con otras herramientas, pero **no es un aislamiento de seguridad**: cualquier aplicación publicada en el mismo origen (por ejemplo, otras herramientas bajo `ramonmorillo.es`) podría técnicamente leer este almacenamiento.

## Equipos compartidos

Cualquier persona con acceso al mismo perfil de navegador puede ver los casos guardados. Use identificadores seudonimizados, no escriba datos identificativos en campos de texto libre y borre los casos al terminar.
