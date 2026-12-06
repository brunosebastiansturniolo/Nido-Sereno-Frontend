---
sessionId: session-261201-133017-1u28
---

# Requirements

### Objetivo
Rearmar de forma colaborativa la especificación funcional y la cobertura automatizada de Nido Sereno, usando prácticas de IEEE 830 y una estructura alineada con ISO/IEC/IEEE 29148:2018. El resultado debe permitir rastrear cada necesidad acordada hasta sus criterios de aceptación, casos de uso, componentes y pruebas.

### Alcance incluido
- Inventariar y especificar los flujos de autenticación, complejos, departamentos, reservas, señas, disponibilidad, inquilinos, check-in, estadías, pagos, check-out, clasificación, paneles, administración y tutorial.
- Para cada flujo acordado, documentar actores, disparador, precondiciones, flujo principal y alternativos, errores, reglas de negocio, postcondiciones y criterios de aceptación verificables.
- Revisar y reconstruir las pruebas unitarias, backend y E2E por requisito, mejorando su independencia, aserciones y confiabilidad; medir cobertura frontend y backend.
- Marcar explícitamente las capacidades inexistentes, reglas aún no acordadas, pruebas fallidas y escenarios no automatizados.

### Límites
- No cambiar el comportamiento del producto sin revisar el hallazgo con el propietario y recibir su aprobación explícita para la corrección propuesta.
- Se autoriza analizar y corregir brechas funcionales en cualquier dominio cuando contradigan requisitos acordados, pero antes de cada cambio se debe presentar el comportamiento observado, el criterio aplicable y la corrección propuesta para revisarlos juntos. `REQ-RES-001` ya fue aprobado e implementado; esta autorización no permite resolver por suposición reglas todavía abiertas.
- No modificar configuraciones de producción, escribir en Neon ni desplegar. Se permite, con autorización explícita del propietario, una inspección de solo lectura de metadatos del esquema de Neon; no consultar filas de negocio ni exponer/guardar credenciales.
- Se permiten cambios en documentación, pruebas automatizadas y configuración exclusiva de testing/cobertura. Un defecto hallado se registra y se añade una prueba de regresión cuando sea viable, pero no se corrige sin autorización aparte.

# Technical Design

### Implementación actual relevante
- El frontend está organizado bajo `src/app/features/` (por ejemplo, `complexes`, `departments`, `reservations`, `stays`, `tenants`, `dashboard`, `admin-dashboard` y `tutorial`) con pruebas Jasmine/Karma en archivos `*.spec.ts`; `package.json` define `npm test`, `npm run test:e2e` y `npm run test:e2e:local`.
- Los E2E usan Playwright y el stack local aislado descrito en `playwright.config.ts`, `e2e/run-local.mjs` y `../nido-sereno-main/docker-compose.e2e.yml`. `e2e/workflow.local.spec.ts` contiene el flujo integrado principal; fixtures compartidos y preparación por API deben evaluarse para reducir acoplamiento y falsos verdes.
- El backend Spring Boot concentra pruebas en `nido-sereno-main/src/test/java/.../service`, `model`, `dto` y `validation`; `pom.xml` incluye JUnit/Spring Test, pero no configura JaCoCo actualmente.
- `ESTADO-COBERTURA-E2E.md` es un inventario útil, aunque mezcla cobertura, capacidades pendientes y resultados de distintas ejecuciones; no existe todavía una especificación de requisitos ni una matriz de trazabilidad.

### Estructura documental propuesta
- `docs/requisitos/especificacion-producto.md`: alcance, actores, contexto, requisitos funcionales/no funcionales, supuestos y decisiones pendientes, con identificadores estables `REQ-*`.
- `docs/requisitos/casos-de-uso.md`: casos `UC-*` con precondiciones, flujo principal, alternativas/errores, postcondiciones y criterios `AC-*`; usar tablas de transición/decisión para fechas, pagos y estados.
- `docs/requisitos/matriz-trazabilidad.md`: relación `REQ/UC/AC → componente o endpoint → prueba TC-* → última ejecución/estado`, incluyendo cobertura parcial, fallida, no automatizada o bloqueada.
- Mantener `ESTADO-COBERTURA-E2E.md` como resumen operativo enlazado a la especificación, no como sustituto de los requisitos.

### Estrategia de pruebas
Definir los casos primero y escoger el nivel que aporte evidencia: unitarias/componentes para reglas y feedback frontend; pruebas de servicio/validación e integración de persistencia/API para backend; Playwright en el stack efímero para los recorridos completos y los resultados visibles. Revisar la creación y aislamiento de fixtures, comprobar tanto resultado como errores/estado/persistencia, y separar defectos del producto de fallas de infraestructura o tests frágiles. Establecer primero una línea base de cobertura; acordar cualquier umbral solo después de conocerla.

# Validation

### Evidencia de aceptación
- Cada regla aceptada tiene un identificador, precondiciones, acción, resultado esperado observable y al menos un caso de prueba trazable, o una razón explícita por la que aún no se automatiza.
- Las pruebas distinguen éxito, validaciones de negocio, estados límite, persistencia y feedback de interfaz cuando corresponda; una prueba verde no se considera prueba de requisitos que no aserta.
- Las capacidades no implementadas se registran como brechas de producto y no se disfrazan como cobertura pendiente que pueda pasar sin funcionalidad.
- Registrar resultados por suite y ejecución: aprobadas, fallidas, errores de entorno, omitidas y cobertura disponible. No declarar el conjunto confiable hasta resolver o aceptar explícitamente las fallas de la línea base.
- Ejecutar pruebas de comportamiento solo contra el entorno local/E2E aislado. La inspección de Neon autorizada se limita a metadatos del esquema; no requiere leer datos de negocio, escribir ni desplegar.

# Delivery Steps

### ✓ Step 1: Establecer línea base e inventario de cobertura
Queda documentado qué pruebas existen hoy, qué comportamiento afirman comprobar y qué resultados se pueden reproducir localmente.
- Revisar `ESTADO-COBERTURA-E2E.md`, los specs de `src/app/features/`, `e2e/` y `nido-sereno-main/src/test/java/`.
- Ejecutar las suites frontend, backend y E2E local disponibles y clasificar fallos de producto, infraestructura, flakiness y aserciones insuficientes.
- Registrar comandos, conteos, cobertura disponible y limitaciones; no cambiar código funcional ni usar credenciales/servicios de producción.

### ✓ Step 2: Especificar identidad, huéspedes y gestión de complejos
Los requisitos y casos de uso de acceso, perfiles de huéspedes, complejos y departamentos quedan definidos y revisados contigo antes de usarlos como contrato de pruebas.
- Acordar actores, flujos normales, alternativos y errores para registro, activación, sesión/refresh, recuperación, búsqueda de huésped, mapa, edición, archivo y estado operativo del departamento.
- Documentar precondiciones, postcondiciones, criterios verificables y decisiones abiertas con IDs estables en `docs/requisitos/`.
- Revisar/añadir pruebas en los specs frontend y backend correspondientes y E2E de dominio; si revelan defectos funcionales, dejarlos registrados sin modificar la aplicación.

### ✓ Step 3: Especificar y probar el ciclo de reservas
Crear, editar, cancelar, disponibilidad, horarios y modalidades de seña quedan expresados como reglas inequívocas y vinculados a pruebas automatizadas.
- Definir límites de fechas/horarios, solapamientos, reservas pendientes/confirmadas/canceladas, edición permitida, importes, mínimos y conservación de pagos mediante casos y tablas de decisión.
- Trazar cada criterio a los componentes `reservations`, servicios/controladores/repositorios backend y pruebas unitarias, de servicio e E2E.
- Reemplazar o ampliar pruebas que solo comprueben el camino feliz, cuidando que las fechas y datos sean deterministas.
- Para `REQ-RES-001`, validar la fecha mínima con el calendario local del dispositivo y transmitir al backend la zona necesaria para aplicar la misma regla. Si aparecen otros defectos del ciclo de reservas, contrastar evidencia y requisito con el propietario antes de cambiar el comportamiento; alinear los tests/fixtures con las precondiciones aprobadas.

### * Step 4: Especificar y probar check-in, estadías y check-out
El ciclo de llegada y salida, incluidos estados desatendidos y cargas retroactivas, queda documentado como transiciones verificables y cubierto por pruebas trazables.
- Acordar y documentar fechas de llegada/registro, gracia, estados cargada/no cargada, justificaciones, pagos, cambios durante estadía, conflictos, checkout y clasificación.
- Usar tablas de transición/decisión para combinaciones de fecha planeada/real, fecha de carga, saldo y estado operativo.
- Actualizar pruebas de `stays`, `StayServiceTest`, `StayServiceWorkflowTest`, validadores y E2E relacionados; preservar cualquier fallo real como regresión reportada, no como cambio funcional.

###   Step 5: Completar dominios de soporte y trazabilidad
La especificación cubre los módulos restantes y la matriz vincula requisitos, criterios, implementación y pruebas en ambos repositorios.
- Revisar paneles, administración y tutorial, además de requisitos transversales verificables como errores, accesibilidad y seguridad, sin inventar reglas no confirmadas.
- Completar `especificacion-producto.md`, `casos-de-uso.md` y `matriz-trazabilidad.md`, incluyendo requisitos pendientes, capacidades no existentes y estados de prueba.
- Actualizar `ESTADO-COBERTURA-E2E.md` como resumen enlazado; incorporar medición backend con JaCoCo solo como configuración de testing y reportar porcentajes sin imponer umbrales arbitrarios.

###   Step 6: Rearmar y estabilizar las suites por requisito
Las suites frontend, backend y E2E reflejan los criterios aprobados por dominio y producen resultados reproducibles sin alterar el comportamiento de Nido Sereno.
- Organizar o refactorizar specs de Playwright para que los casos tengan precondiciones y datos aislados; conservar el stack local de `e2e/run-local.mjs` y `docker-compose.e2e.yml`.
- Completar la cobertura unitaria/de componente y backend de las reglas acordadas, y E2E de los recorridos críticos con aserciones de UI, respuesta y persistencia apropiadas.
- Ejecutar las suites locales completas, comparar la cobertura con la línea base y actualizar la matriz con resultados y brechas que sigan abiertas.