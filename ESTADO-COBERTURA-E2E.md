# Estado de cobertura de pruebas E2E

**Revisión:** 9 de diciembre de 2026

**Alcance:** pruebas de navegador Playwright del frontend y comparación con los casos de uso conversados.

**Criterios implementados y verificados de forma focal al 9 de diciembre:** activación `REQ-AUT-002`–`REQ-AUT-003`, además de `REQ-EST-004`–`REQ-EST-009`, `REQ-RES-033` y condición operativa `REQ-DEP-012`–`REQ-DEP-016`. Para Estadías, las pruebas de componentes pasaron **77/77**, `StayService` HTTP **1/1** y Maven focal **47/47**. Playwright lista **104 E2E**; la suite global no se ejecutó completa. El vencimiento real y el cooldown inicial en Login y Activar cuenta tienen E2E focales aprobados.

## Resumen

No están automatizados todos los casos que definimos. El listado local `PLAYWRIGHT_LOCAL_STACK=true npx playwright test --list` confirma **104 pruebas en 9 archivos**: 16 de autenticación, 2 de marca, 2 de iconos, 78 de complejos, departamentos, reservas, estadías y huéspedes, 3 del tutorial avanzado, 2 del selector de ubicación del tutorial y 1 de jerarquía. El listado sin `PLAYWRIGHT_LOCAL_STACK` excluye los specs `*.local.spec.ts` y muestra 20 pruebas en 6 archivos. La última ejecución completa de `workflow.local.spec.ts` terminó **74/74 sin fallas ni skips** el 7-dic, antes de los cuatro casos nuevos añadidos desde entonces; después pasaron dirigidos los tres E2E de llegada anticipada, pero no se ejecutaron los dos nuevos casos de condición operativa. La suite completa de 78 casos y la global de 104 no se ejecutaron completas. Siguen pendientes otras funciones como cambios auditados de perfiles de inquilinos y las suites globales.

La línea base previa registrada es: frontend **98/98** con `npm test -- --watch=false --browsers=ChromeHeadless --code-coverage` (47,30% de sentencias, 41,00% de ramas, 45,78% de funciones y 49,73% de líneas); E2E **60/60** con `npm run test:e2e:local` en el stack efímero de Docker; backend Maven **59 aprobadas, 9 fallidas y 13 con error (81 en total)** con `mvn test`. Maven terminó en `BUILD FAILURE`: además de la conexión rechazada a PostgreSQL de prueba en `localhost:5433`, varios tests de reservas/estadías no preparan departamentos y reciben `EntityNotFoundException`; también hay expectativas por revisar en actualización de departamento y check-in de reservas desatendidas. Son hallazgos de tests/entorno pendientes de clasificación, no defectos de producto confirmados. `pom.xml` no configura JaCoCo, por lo que todavía no hay una medición de cobertura backend. El frontend reportó una advertencia de deprecación de Node y Maven una advertencia de Commons Logging; no impidieron esas suites verdes. No se conectó ni escribió en Neon y no se desplegó.

**Verificación dirigida previa a la ejecución global:** `ComplexesComponent.spec.ts`: **10/14**; `departments.spec.ts`: **11/15**; `auth.spec.ts`: **1/7**; las fallas son límites/feedback de requisitos aprobados. `auth-workflow.local.spec.ts`: **0/4**; fallan mensajes específicos, reenvío y aviso/vigencia. El enlace usado sí se rechaza; tras logout el refresh anterior responde `200`, y tras reset el access anterior responde `200` y el refresh anterior `500`, no `401`. Cuatro E2E de ubicación: **2 aprobados y 2 fallidos**; los casos incompletos enviaron un POST (`createRequests = 1`) en vez de bloquearse. `TenantsComponent`: **6/6 unitarias**; E2E con API simulada **1/1**, E2E real de estadía retroactiva **0/1**: el huésped no aparece en la búsqueda del owner. Maven dirigido (`ComplexRequestValidationTest`, `DepartmentRequestValidationTest`): **4 tests, 1 aprobado y 3 fallidos**; Bean Validation no rechaza coordenadas ausentes, habitación/precio/superficie cero ni precio con más de dos decimales. En esa verificación dirigida no se ejecutó ninguna suite global ni el conjunto unitario completo.

**Verificación focal repetida el 6 de diciembre de 2026:** `departments.spec.ts` **20/20**, `reservations.spec.ts` **28/28** (frontend **48/48**); `DepartmentServiceTest` **21/21**, `DepartmentRequestValidationTest` **6/6**, `ReservationServiceTest` **37/37** y `ReservationDepositTypeTest` **3/3** (backend **67/67**). Son suites focalizadas; no equivalen a ejecuciones globales.

**Verificación focal de check-in/check-out/pagos (7 de diciembre de 2026):** `stays.spec.ts` **37/37**, `StayServiceWorkflowTest` **37/37**, `StayPaymentRequestValidationTest` **2/2** y ejecución completa previa de `workflow.local.spec.ts` **74/74**. Se ejecutaron dirigidos los caminos de llegada con unidad libre **1/1**, estadía activa **1/1** y reserva horaria **1/1**; este último verifica navegación, bloqueo HTTP `409`, devolución acumulada y nueva confirmación. Incluye además la transición desde una hora antes, fallback 10:00, cierre normal/desatendido, pago durante atención, extensión incremental, mínimo actualizado y reemplazo de checkout preparado. El archivo lista ahora 78 casos; la suite completa no se repitió.

**Verificación focal de condición operativa (7 de diciembre de 2026):** pruebas frontend **99/99** y backend **104/104**, incluyendo Departamentos, Dashboard, Reservas, Estadías, política de condición y persistencia en los servicios. Playwright lista dos regresiones nuevas en `workflow.local.spec.ts`: daño mayor con reserva existente/check-in confirmado, y limpieza con alertas en ambas pantallas/«Marcar listo»; **no se ejecutaron**. La última ejecución completa integrada sigue siendo 74/74 previa a cuatro casos añadidos; por tanto, no se afirma cobertura E2E ejecutada para estos dos nuevos recorridos.

**Verificación focal de los casos reportados en esta revisión (7 de diciembre de 2026):** `stays.spec.ts` **46/46**, `reservations.spec.ts` **31/31**, `stay.service.spec.ts` **1/1**, `StayServiceWorkflowTest` **44/44** y `RetroactiveStayPaymentRequestValidationTest` **3/3**. Se añadieron controles de orden, modal de éxito y edición/persistencia del pago retroactivo, con rechazo comprobado para otro owner. Estas funciones tienen pruebas unitarias/HTTP, no E2E; Playwright mantiene **104 pruebas listadas**. La migración `add-retroactive-stay-payment.sql` se dejó para aplicación manual.

**Última ejecución global E2E local registrada:** **57/74 aprobadas y 17 fallidas** (`npm run test:e2e:local`, stack efímero; 4 de diciembre de 2026). Las fallas se agruparon en 10 de autenticación, 2 de validación de ubicación de complejos, 4 de check-in y 1 del historial de huéspedes retroactivos. En los cuatro casos de check-in, los snapshots muestran que el propio test intenta crear una reserva con check-in anterior a hoy; `AC-RES-001` la marca inválida y deshabilita «Crear reserva», por eso no se envía el POST que el fixture espera. Se clasifican como precondiciones E2E desactualizadas frente a una regla acordada, no como fallo de `REQ-RES-001`; se corregirán al trabajar el dominio de check-in/estadías en el Paso 4. Los dos casos de ubicación y el de historial, que fallaron en esa corrida, pasaron después en E2E dirigidos; no se repitió la suite global.

**Aclaración de vigencia para check-in/estadías (9 de diciembre de 2026):** el resultado del 4-dic es histórico y no demuestra por sí solo que los escenarios actuales sigan fallando. El código actual de `workflow.local.spec.ts` usa `createHistoricalReservation` para simular el día previo antes de crear reservas con check-in pasado y luego restablece la fecha base. La indicación anterior de ajustar fixtures refleja el seguimiento registrado tras aquella ejecución; el helper aparece en los recorridos actuales, pero la suite global no se ha repetido para confirmar si cubre exactamente los cuatro casos. Se mantiene pendiente esa verificación, sin retirar ni invalidar los escenarios actuales.

**Última ejecución integrada completa de reservas y dominios relacionados:** `npm run test:e2e:local -- e2e/workflow.local.spec.ts`, **74/74 aprobadas sin skips** (7 de diciembre de 2026), antes de añadir cuatro casos (dos de conflicto horario y dos de condición operativa). Después pasaron en ejecuciones dirigidas la unidad libre **1/1**, la estadía activa **1/1** y la reserva solapada con navegación, devolución y reintento **1/1**. El archivo ahora lista **78 casos** y no se repitió completo. La suite global de **104 pruebas** tampoco se ejecutó completa.

**Verificación dirigida previa de `REQ-RES-001`:** `ReservationsComponent` **15/15**, backend `ReservationServiceTest` **22/22** y E2E de fecha pasada **1/1**; el E2E de creación/listado de reserva válida junto con el rechazo de fecha pasada pasó **2/2** en su ejecución dirigida específica. La repetición focal del 6-dic se resume arriba; la regla usa la zona IANA del dispositivo enviada por frontend. No se modificó configuración de producción ni se accedió a Neon.

**Verificación focal de activación (9 de diciembre de 2026):** frontend unitario completo **170/170**; backend `ActivationWorkflowTest` **10/10** y `PasswordResetTest` **15/15**; `e2e/auth.spec.ts` **10/10**. En el stack local, expiración real con envío automático, rechazo del código anterior y activación del nuevo **1/1**; Login con cooldown inicial real **1/1**. El build pasó. Playwright lista **104 pruebas**; no se repitió la suite global (último resultado global conocido: **57/74**, del 4-dic). No se tocó `application-prod.yml`, no se ejecutó SQL, no se consultó Neon ni se desplegó.

**Reloj simulado E2E:** el perfil `e2e` reemplaza el reloj de negocio por uno controlable mediante una ruta autenticada; el helper fija el mismo instante en backend y Playwright con `America/Montevideo`, y lo restablece al terminar. El test de sincronización pasó **1/1** en el stack efímero. El perfil normal conserva `Clock.systemDefaultZone()` y no registra la ruta.

La suite Playwright contiene **104 pruebas en 9 archivos** (incluye 78 casos integrados de complejos, departamentos, reservas, estadías y huéspedes); el frontend cuenta con **13 archivos `*.spec.ts`**. El detalle de escenarios afirmados y sus límites se inventaría más abajo. El conjunto no se considera aún una puerta de calidad confiable mientras la suite global tenga fallas y los requisitos no estén trazados caso por caso.

**Última ejecución global de unitarias/backend informada:** frontend **103/111** (8 fallas en validaciones de complejos/departamentos); backend **74/86** (7 fallas y 5 errores). En Maven se reportaron pruebas de validación de departamentos/coordenadas, expectativas de señas/estadías y fallos de contexto por PostgreSQL de prueba no disponible en `localhost:5433`. No se repitieron estas suites globales en la validación dirigida de `REQ-RES-001`; sus resultados previos no deben confundirse con los pases dirigidos que aparecen arriba.

El borrador de requisitos y casos de uso para identidad, huéspedes, complejos y departamentos está en [`docs/requisitos/especificacion-producto.md`](docs/requisitos/especificacion-producto.md) y [`docs/requisitos/casos-de-uso.md`](docs/requisitos/casos-de-uso.md). El propietario confirmó el resumen como base para continuar; los criterios «Por validar» siguen abiertos y no son contrato de pruebas.

### Cómo leer el estado

- **Cubierto:** hay una prueba E2E que comprueba la acción y el resultado principal indicado.
- **Parcial:** hay una prueba relacionada, pero faltan variantes, aserciones o criterios conversados.
- **Pendiente:** no encontré una prueba E2E del comportamiento en el inventario actual.
- **A confirmar:** las conversaciones posteriores cambiaron o matizaron la regla; conviene decidir el criterio final antes de ampliar la prueba.

### Neon y correspondencia del backend (metadatos de solo lectura)

- El 1 de diciembre se verificó la conexión de producción con `application-prod.yml` en una transacción `READ ONLY`; solo se consultaron `information_schema` y catálogos. No se leyeron filas de huéspedes, reservas ni usuarios, y no se ejecutaron escrituras. La instancia informó PostgreSQL **18.7**.
- El esquema `public` contiene 11 tablas: `_user`, `_user_roles`, `classification`, `complexs`, `department`, `reservations`, `role`, `stay`, `stay_tenant`, `tenants` y `token`. Las relaciones conectan usuarios/complejos, complejos/departamentos, departamentos/reservas, reservas/estadías, huéspedes/estadías y clasificaciones/estadías.
- La inspección de Neon del 1-dic refleja el esquema anterior a las migraciones recientes. El código local añade `reservations.estado_departamento_aceptado`, `department.estado_operativo` y `stay.estado_departamento_al_ingreso`; `nido-sereno-main/src/main/resources/db/manual/add-department-operational-condition.sql` las agrega y configura los departamentos existentes como `GOOD`. La migración es manual, no se ejecutó en Neon y no se modificó `application-prod.yml`.
- En el código local, `stay` conserva condiciones separadas de entrada y salida; `stay_tenant` relaciona huéspedes con estadías. `StayService.updateStay` no contempla actualizar pagos durante una estadía en curso.
- `TenantController` solo expone consultas `GET` (incluida la búsqueda por documento); no hay endpoint de edición de perfil. Tampoco aparece una tabla pública de auditoría de cambios. La edición global y el historial de autor/fecha son capacidades pendientes, no solo E2E faltantes.
- Neon confirma unicidad de `tenants.document_number`, `tenants.email`, `(complexs.user_id, complexs.nombre)` y `stay.reservation_id`. El código deja de declarar único el email, pero en la base existente la restricción `tenants_email_key` seguirá activa hasta ejecutar el SQL manual `nido-sereno-main/src/main/resources/db/manual/allow-duplicate-tenant-emails.sql`; no se conectó ni ejecutó ese SQL en Neon.

## Pruebas que existen actualmente

### Autenticación — 15 pruebas

| Archivo | Qué comprueba |
|---|---|
| `e2e/auth.spec.ts` | Diez pruebas cubren navegación, validación de registro y activación vencida/reenvío en Login y Activar cuenta. Ejecución dirigida del 9-dic: **10/10**; los tres casos nuevos de activación usan APIs simuladas y comprueban la interfaz, no la integración con el backend. |
| `e2e/auth-workflow.local.spec.ts` | Cuatro tests: registro/activación/recuperación, login con email desconocido, cuenta pendiente con reenvío y recuperación de email inexistente. El flujo real de registro/activación/recuperación pasó **1/1** el 9-dic y comprueba email precargado y cooldown inicial real; los otros tres no se repitieron. La expiración real vía HTTP sigue pendiente. |
| `e2e/auth-refresh.local.spec.ts` | Espera el vencimiento del access token, dispara una petición protegida, verifica el refresh exitoso, la rotación de tokens y que la sesión no vuelva al login. |

### Marca — 2 pruebas

| Archivo | Qué comprueba |
|---|---|
| `e2e/branding.spec.ts` | Muestra el logo de Nido Sereno y verifica que la imagen se cargue. |
| `e2e/branding.spec.ts` | Comprueba que se publique el favicon PNG de marca en un formato indexable por Google. |

### Iconos — 2 pruebas

| Archivo | Qué comprueba |
|---|---|
| `e2e/icons.spec.ts` | Comprueba que la interfaz use iconos SVG locales en vez de emojis y que el sprite se cargue en el tutorial. |

### Complejos, departamentos, reservas, estadías y huéspedes — 78 pruebas

| Caso E2E | Qué comprueba |
|---|---|
| Separación Check-in / Estadías | Comprueba que las secciones reales tengan rutas y opciones activas distintas. |
| Autocompletar check-in e inquilinos | El botón superior rellena fecha/hora, pago recibido y comentarios sin modificar las fichas; cada botón de ficha, incluido Check-in Express, rellena únicamente a ese inquilino. El resumen también muestra la cantidad de personas reservada. |
| Reservas elegibles para check-in | Lista las pendientes/confirmadas con llegada desde ayer, además de las desatendidas no cargadas; excluye canceladas o con check-in realizado y confirma que el backend rechace un segundo check-in. |
| Confirmación manual de reserva | Para una reserva pendiente, permite cancelar el aviso de seña faltante sin cambios; al confirmar la marca «Confirmada» y permite registrar un pago parcial posterior sin perder ese estado. E2E dirigido aprobado **1/1**; no se ha repetido la suite global. |
| Seña mínima superior al total | Si el mínimo fijo excede el total, marca la modalidad en rojo, bloquea el envío y la API devuelve HTTP 400; E2E dirigido aprobado **1/1**. |
| Confirmación exitosa de check-in | Tras registrar un check-in aparece un diálogo accesible con opciones para continuar en Check-in o abrir Estadías; comprueba ambas acciones y que la estadía creada figure en la lista. |
| Ventana y carga retroactiva de check-in | Acepta hoy y ayer, marca y bloquea fechas futuras, y ante fechas anteriores a ayer muestra el modal de carga retroactiva; registra la llegada en una ruta separada vinculada a la reserva y deja la estadía en curso. |
| Llegada anticipada el mismo día (`REQ-EST-004`) | Al seleccionar o cambiar la hora, muestra alerta inline; bloquea si una estadía activa o reserva horaria no cancelada se solapa, y exige completar horas necesarias. Muestra primero la llegada programada más próxima y permite expandir bloqueos, abrir la reserva o cancelarla con su flujo contable. Tras resolver, revalida y exige confirmar el check-in otra vez. E2E dirigidos: unidad libre **1/1**, estadía activa **1/1**, reserva solapada con devolución y reintento **1/1**. |
| Reserva desatendida | Tras la fecha reservada y un día completo de margen muestra “Desatendida · No cargada”; una llegada puntual requiere la ruta retroactiva y, tras cargarla, permanece “Desatendida · Cargada”. El check-in normal permite continuar solo si la llegada real fue posterior a la reservada y se cargó hoy o ayer. |
| Crear complejo y elegir o escribir ubicación | Abre el mapa, confirma el punto y comprueba la dirección sugerida y persistida; el formulario permite revisar coordenadas; mide el layout escritorio/móvil y cancelar/confirmar; un caso admite dirección escrita manualmente junto con coordenadas confirmadas. E2E dirigido 5/5: nombre/dirección/punto son obligatorios, la API rechaza coordenadas nulas y acepta dirección manual más punto confirmado. |
| Nombre duplicado de complejo | Un `409` muestra un mensaje neutral y la sugerencia siguiente, sin exponer detalles internos sobre el alcance de validación; «Usar sugerencia» completa el formulario y ya no aparece el botón de reporte. |
| Crear y editar departamento | Crea una unidad con porcentaje sobre el total y monto fijo ARS independientes; comprueba su configuración, límites y servicios. Al crear, ambos campos empiezan vacíos; se exige configurar al menos uno y cero explícito es válido. E2E dirigido de feedback con campos vacíos/cero pasó 1/1; modalidad única en reservas pasó 1/1. Falta modalidad única al editar departamento. |
| Archivar departamento | Impide quitarlo mientras tiene una reserva activa; al cancelar la reserva lo archiva, lo oculta de listas/selectores, conserva la reserva histórica y rechaza nuevas reservas para ese departamento. |
| Pausar departamento | Con una reserva futura, muestra una advertencia con la reserva, pausa sin cancelarla, refleja el estado y limita selectores de nuevas reservas/check-in express; permite reactivar. E2E dirigido 1/1 confirma que el check-in de la reserva vigente se permite con aviso mientras la unidad permanece pausada. |
| Condición operativa y alerta por daño mayor | Dos casos nuevos recorren el check-out y la conservación de condición de entrada/salida; el resaltado en rojo de una reserva bajo `MAJOR_DAMAGE`; aceptación al check-in existente; alertas en Departamentos y Dashboard; y «Marcar listo» sin retirar pausa. Están incluidos en el listado Playwright, **no ejecutados**. |
| Crear reserva y recalcular fechas | Comprueba valores iniciales (hoy/mañana, una noche), total al elegir unidad, recálculo al cambiar fechas/noches y la fila de una reserva pendiente para dos personas. |
| Fecha mínima de reserva (`REQ-RES-001`) | Rechaza un check-in anterior al día local del dispositivo en la UI, muestra el campo en rojo y la explicación, mantiene deshabilitado el envío y comprueba que la API rechace la misma fecha con HTTP 400. La prueba E2E dirigida pasó; ver trazabilidad en [`docs/requisitos/matriz-trazabilidad.md`](docs/requisitos/matriz-trazabilidad.md). |
| Sincronización de reloj E2E | Fija y avanza el mismo instante en navegador y backend, comprueba ambos valores y restablece el reloj al final. Está limitado al perfil local `e2e`; prueba dirigida aprobada **1/1**. |
| Cancelar con y sin seña | Un solo diálogo confirma la cancelación y permite declarar el retorno adicional. El E2E prueba cancelar sin cambios, cancelar sin seña, declarar `$20.000` devueltos de `$64.000` recibidos y mostrar recibido/devuelto/neto mientras libera las fechas; dirigido aprobado **1/1**. |
| Editar duración | Permite cambiar noches, fechas, personas y vehículos; conserva el pago. Nombre/documento quedan bloqueados; el teléfono se reemplaza con confirmación y, al cancelar, vuelve al anterior sin perder otras ediciones. E2E dirigido aprobado 1/1; el pago se muestra de solo lectura y no se envía en el PUT. |
| Cambiar de departamento | Compara precio anterior/nuevo y prueba mínimo personalizado entre ambos; conserva precio anterior, acepta nuevo total y precio manual intermedio. Además cambia a modalidad única al editar y verifica tipo/mínimo en respuesta y tipo tras recargar. |
| Devolución por edición de precio | Al reducir el total por debajo del neto recibido, prueba el máximo, rechaza un excedente sin enviar PUT, acumula una devolución y un pago posterior, y suma otra devolución al cancelar; comprueba neto y persistencia. |
| Seña por porcentaje y monto fijo | Comprueba pago fijo único en varias noches, porcentaje sobre el total, mínimos cero que mantienen `PENDING`, modalidad única bloqueada y actualización del tipo al editar hacia un departamento de modalidad única. |
| Seña mínima superior al total | Si el mínimo fijo excede el total de la reserva, el formulario marca el selector en rojo, explica el límite y bloquea guardar; un envío directo a la API recibe HTTP 400. E2E dirigido aprobado **1/1**. |
| Check-in desde reserva para dos | Comprueba formularios iniciales, identidad de inquilinos distinta de la persona reservante, confirmación/cancelación al agregar o quitar formularios, envío de dos huéspedes y check-in en curso. El E2E de llegada con un huésped frente a dos reservados pasó **1/1** y verifica que se conserva cantidad/precio reservados. |
| Validaciones del check-in | Al intentar enviar sin reserva, resalta el campo y explica el error; permite el check-in sin email; solo permite fechas de hoy/ayer y muestra junto al campo el motivo del rechazo de fechas futuras. Las fechas anteriores a ayer requieren confirmar la carga retroactiva vinculada. |
| Check-out con pago completo | Cobra exactamente el saldo restante, verifica el request, finalización, estado completado y persistencia de clasificación; muestra el diálogo «Check-out finalizado» y vuelve a la lista de Estadías. |
| Check-out con deuda: `$40.000`, `$20.000` o `$0` | Tres variaciones sobre `$76.000` pendientes: saldo restante, advertencia, cancelación del modal en una variante, requisito de motivo según el comportamiento actual del test, y cierre como completada. |
| Check-in en otra fecha y con cantidad distinta (`REQ-EST-002`) | Al llegar un día después con una persona real frente a dos reservadas, permite cancelar el primer intento, exige motivo y verifica fecha, comentario y huésped enviado; la reserva sigue con dos personas y su precio original. E2E dirigido aprobado **1/1**. |
| Check-in un día antes | Comprueba el aviso, el incremento de una noche de `$240.000` a `$320.000`, motivo obligatorio y total actualizado. |
| Check-in más tarde el mismo día | Registra la hora real sin modal de diferencia de fecha ni justificación automática. |
| Check-out un día tarde | Suma una noche, recalcula el saldo, exige justificación y finaliza el checkout. |
| Check-in express el mismo día | Comprueba salida planeada a las `10:00`, rechazo de una hora de salida igual a la llegada, una noche de precio y dos inquilinos. La cantidad genera los formularios automáticamente; comprueba que el botón de autocompletado afecta solo la ficha seleccionada y que dos huéspedes pueden compartir email. Otro test valida cancelar o confirmar la eliminación de un formulario con datos. También prueba la recomendación de clasificación opcional. |
| Check-out anticipado | Exige justificar la fecha distinta; verifica conservar el precio reservado, recalcular con piso de una noche y volver al formulario sin enviar el `PATCH`. Los dos recorridos dirigidos pasaron **2/2**. |
| Pago adicional durante estadía (`REQ-EST-003`) | Permite cancelar sin cambios, rechaza exceder el saldo neto en UI/API y acumula pagos parciales hasta completar el total; la reserva puede quedar `COMPLETED` mientras la estadía permanece `IN_PROGRESS`. E2E dirigido aprobado **1/1**. |
| Pago y ajuste pendiente antes de clasificar (`REQ-EST-003`) | En un checkout tardío, persiste el pago y total recalculado antes del recordatorio; al cancelarlo, la estadía sigue `IN_PROGRESS`, mantiene la fecha planeada y el ajuste pendiente. Al reintentar, no suma la noche otra vez y finaliza con el total/pago ya guardados. E2E dirigido aprobado **1/1**. |
| Buscar huéspedes y ver clasificaciones | Con respuestas API simuladas, comprueba documento parcial, búsqueda por nombre, limpieza de filtros, puntaje/comentario/fecha y mensaje vacío de clasificaciones. No valida aislamiento real del backend. |
| Horarios y disponibilidad | Se cubren fechas sin horarios por defecto, no persistir sugerencias `13:00`/`10:00`, activar horarios, completar horas faltantes y cancelar si siguen incompletas; márgenes `≤2 h` rojo, `>2 h` y `<4 h` amarillo, `≥4 h` verde; bloqueo por solapamiento o estadía activa; liberar una reserva pendiente tras cancelarla; mostrar horarios guardados; aceptar salida posterior el mismo día y rechazar hora igual o anterior. E2E dirigidos: margen exacto de dos horas 1/1 y reserva de uso diurno/límites 2/2. |

### Departamentos: archivo, edición y servicios — unitarias dirigidas aprobadas; E2E parcial

- Los E2E existentes verifican que el backend bloquee el archivo si hay reservas pendientes/confirmadas o check-in sin check-out; cuando solo queda historial, archiva sin borrar relaciones, oculta la unidad de listas/selectores y no permite crear nuevas reservas con su ID.
- La interfaz muestra claramente el modo de edición, desplaza al formulario y enfoca el nombre en escritorio y móvil. Los campos numéricos de seña quitan el `0` al comenzar a escribir y lo restauran si se dejan vacíos.
- Las etiquetas WiFi, pileta y cochera aparecen como tags tanto en escritorio como en móvil.
- Los nuevos requisitos fijan nombre sensible a mayúsculas, una habitación entera por defecto/mínimo, precio positivo con hasta dos decimales y superficie positiva. Se implementaron validaciones de dos decimales para porcentaje/monto fijo, tope fijo ≤precio/noche, porcentaje ≤100%, campos de seña inicialmente vacíos y al menos una modalidad.
- En la repetición focal del 6 de diciembre, `departments.spec.ts` y `reservations.spec.ts`: **48/48**; Maven dirigido (`DepartmentServiceTest`, `DepartmentRequestValidationTest`, `ReservationServiceTest`, `ReservationDepositTypeTest`): **67/67**. E2E dirigidos previos del selector único y del formulario con modalidades vacías/cero: **1/1 cada uno**; falta el cambio a modalidad única al editar departamento. No se ejecutó el E2E global.

**Cobertura automatizada complementaria para ubicación:** `ComplexesComponent.spec.ts` pasó **14/14**, `ComplexRequestValidationTest` **2/2** y cinco E2E locales dirigidos pasaron **5/5**. La vieja `ComplexServiceTest.createComplexPersistsManualAddressWithoutCoordinates` llama directamente al servicio y no ejecuta `@Valid`, por lo que no es evidencia del contrato HTTP. `TutorialComponent` comprueba que quitar el punto deje coordenadas nulas en su flujo propio. `ReverseGeocodingService` cubre formato de calle/altura, fallback y caché.

**Nota sobre fixtures:** el `beforeAll` prepara la cuenta e inserta el complejo/departamento base mediante API. Hay pruebas separadas de creación por interfaz, pero no todos los escenarios recrean esas entidades por la pantalla.

### Ubicación de complejos — Regla acordada; verificación dirigida aprobada

- Regla acordada: se requieren una dirección escrita y coordenadas de un punto confirmado; la descripción es opcional. Si no hay sugerencia de geocodificación, se permite escribir la dirección manualmente y conservar el punto confirmado. La interfaz debe señalar en rojo y explicar cada dato de ubicación faltante.
- `locationRequiredValidator` ahora exige dirección real y coordenadas finitas; rechaza el marcador «Ubicación seleccionada en el mapa». `onCreate()` no inventa una dirección cuando falta, y la UI resalta y explica los datos incompletos.
- Los E2E dirigidos pasaron **5/5**: dirección sin punto, punto sin dirección y nombre faltante no permiten crear el complejo; la API rechaza coordenadas nulas y el camino de dirección manual más punto confirmado crea correctamente.
- `ComplexesComponent.spec.ts` pasó **14/14** y `ComplexRequestValidationTest` **2/2**, incluyendo rechazo de latitud/longitud ausentes y aceptación de dirección manual con ambas coordenadas.
- E2E anteriores que creaban solo con dirección ya no representan el requisito. El fixture de `beforeAll` se actualizó para incluir coordenadas; el caso de dirección manual ahora también confirma el punto.
- El selector sigue cubriendo confirmación/cancelación, coordenadas, geocodificación simulada, carga, viewport móvil y dirección editable. La disponibilidad real de Nominatim y del mapa público no se prueba contra Internet.

### Nombre de complejo duplicado — Cubierto

- Criterio de aceptación: el backend evita nombres repetidos entre los complejos del owner autenticado, ignorando mayúsculas y espacios externos.
- Si el nombre no está disponible, la API responde `409` con una sugerencia basada en los complejos del owner (por ejemplo, `Bosque 4` cuando ya están ocupados `Bosque 1`, `Bosque 2` y `Bosque 3`).
- El modal usa un mensaje neutral, permite aplicar la sugerencia y no muestra detalles del alcance interno de validación ni un botón de reporte.

### Tutorial avanzado — 3 pruebas

| Archivo | Qué comprueba |
|---|---|
| `e2e/tutorial-advanced.spec.ts` | Recorre las seis demostraciones interactivas; carga cuatro reservas y tres estadías ficticias en la memoria del tutorial y permite avanzar por hitos para observar estados y disponibilidad en el Dashboard; también valida la vista móvil de 390 px. |

### Selector de ubicación del tutorial — 2 pruebas

| Archivo | Qué comprueba |
|---|---|
| `e2e/tutorial-location.spec.ts` | Prueba el formulario y modal de mapa, la sugerencia editable, la presentación/revisión de coordenadas independientes de la dirección y su persistencia en los datos ficticios; el segundo caso quita el punto y guarda solo texto. Las respuestas de mapa y geocodificación están interceptadas por Playwright. |

### Jerarquía — 1 prueba

| Archivo | Qué comprueba |
|---|---|
| `e2e/tutorial-hierarchy.spec.ts` | Explica los estados de una estadía y cómo se relacionan con una reserva en la sección “Jerarquía” del tutorial. |

## Estado de los casos conversados por área

### Reservas: horarios y disponibilidad — Parcial / criterio actualizado

- El checkbox ofrece fechas sin horarios por defecto; al activarlo muestra los valores sugeridos `13:00` y `10:00`.
- La reserva de entrada y salida el mismo día cobra una noche; se rechaza si el check-out coincide con el check-in o es anterior.
- La revisión detecta conflictos con reservas pendientes y estadías en curso; bloquea horarios realmente superpuestos.
- El modal aparece al coincidir la salida y la entrada de reservas, incluso con margen suficiente; se comprueban confirmación y cancelación.
- El criterio acordado es rojo para `≤2 h`, amarillo para `>2 h` y `<4 h`, y verde para `≥4 h`; ningún margen corto positivo bloquea. La suite unitaria de reservas pasó **28/28**, y el E2E de exactamente dos horas pasó **1/1**.
- Si faltan horas, permite completar ambas reservas, guardar las horas anteriores y recalcular el margen; impide confirmar si siguen incompletas.
- El aviso de conflicto muestra estado, nombre y teléfono de la reserva pendiente, recomienda contactar al reservante y bloquea la confirmación; al cancelar esa reserva se libera la fecha para crear otra.
- “Mis reservas” muestra las horas planeadas cuando están guardadas.

La suite E2E local completa pasó **60/60** el 3 de diciembre, incluidos los casos de horarios y disponibilidad.

### Crear/cancelar reservas y horarios — cobertura parcial; inventario reconciliado

- La creación y lista de una reserva pendiente, cantidad de personas y seña `$0` están cubiertas.
- Los horarios también tienen cobertura E2E previa: la selección opcional ofrece `13:00`/`10:00` sin persistirlos por defecto; al coincidir fechas se completan las horas faltantes, se muestra el margen y se guardan los horarios enviados. Si siguen incompletas, se bloquea la confirmación; cancelar la revisión no envía la nueva reserva. Estos escenarios pasaron en `workflow.local.spec.ts` **74/74** el 7-dic; la suite no se repitió completa en esta revisión.
- Criterio confirmado el 7-dic: al completar la hora ausente, el owner también puede ajustar la hora ya guardada. La unitaria comprueba la precarga `13:00` con salida ausente. El E2E dirigido se actualizó para cambiar un check-in guardado de `13:00` a `12:00`, verificar el `PUT`/`GET` y crear la nueva reserva, pero está pendiente: el runner se detuvo antes de ejecutar pruebas porque `http://localhost:4201` ya estaba ocupado. La API rechaza requests con solo una hora, por lo que un registro parcialmente horario solo puede ser previo/histórico.
- La cancelación comprueba el diálogo, el importe abonado, conservar el estado/pagos al volver sin cambios y liberar las fechas para crear otra reserva.
- En esta revisión, `reservations.spec.ts` pasó **28/28** y `PLAYWRIGHT_LOCAL_STACK=true npx playwright test --list` enumeró **100 pruebas**; el listado no implica que la suite E2E se haya ejecutado.

### Edición de reservas — Parcial

Se cubren la edición de duración y las tres ramas de cambio de departamento/precio. Falta ampliar a:

- Verificar cada campo editable, el DNI/documento y la hora de reserva, además de todas las reglas de estados no permitidos.
- Caso concreto Cabaña 1 → Suite Familiar: aceptar `$300.000` y requerir `$16.000` adicionales para el mínimo de `$80.000`, o conservar `$240.000` y la política anterior; las dos ramas ya tienen E2E.
- La prueba de precio manual intermedio verifica elegir el mínimo y sobrescribir el estado recomendado; falta cubrir límites exactos en los extremos del intervalo.

### Huéspedes e historial — Parcial

- `TenantsComponent.spec.ts` pasa **6/6**: carga inicial, búsqueda por documento/nombre, limpiar filtros, consultar clasificaciones, cerrar el panel y manejar error de consulta.
- Un E2E dirigido con API simulada pasa **1/1**: documento parcial, búsqueda por nombre, restaurar la lista completa, puntaje/comentario/fecha y estado vacío.
- El E2E real de estadía retroactiva sin reserva falló antes de corregir `TenantRepository`; con `LEFT JOIN` a reserva y fallback al departamento de la estadía, la búsqueda por documento aparece en «Inquilinos» y pasó **1/1** (6-dic).
- `TenantRepositoryTest` pasó **1/1** y verifica búsquedas por estadía retroactiva y reserva normal, además del aislamiento por owner. Las clasificaciones con persistencia real siguen sin verificarse.
- El perfil global sigue siendo de solo lectura; la suplantación de identidad se difiere al dominio de check-in. No se piden pruebas de edición de perfil global ni de auditoría en este alcance.

### Check-in y express — Parcial

- Las diferencias de fecha, justificación, llegada anticipada un día y llegada real de ayer o de hoy están cubiertas; las horas y fechas futuras se bloquean en frontend y backend.
- Una llegada anterior a ayer abre el aviso “Esta estadía debe cargarse como retroactiva”; al continuar se crea una estadía en curso asociada a la reserva, incluso si el huésped llegó en la fecha reservada. La carga histórica independiente existente se mantiene sin vínculo.
- El email del inquilino es opcional y puede repetirse entre huéspedes distintos; al enviar un formulario inválido se resaltan los campos y se explica el motivo. El SQL para eliminar la restricción histórica de Neon se entrega, pero requiere aplicación manual antes de que producción acepte emails repetidos.
- `CheckInRequest` y `StayRequest` aplican `@CheckInDate`; los rechazos de validación registran método, ruta, estado y campo/motivo sin guardar cuerpos ni valores de email/DNI. No hay todavía una aserción automatizada específica sobre el contenido de los logs.
- El estado operativo se deriva de la fecha planeada y el momento de registro: tras el día de gracia pasa a “Desatendida · No cargada”; un check-in registrado después se refleja como “Desatendida · Cargada”, sin reemplazar el estado de pago.
- La llegada antes de la hora planeada en la misma fecha verifica la alerta inline, el rechazo HTTP `409` por estadía activa o reserva horaria, el link a la reserva, la devolución al cancelarla y la nueva confirmación. También se comprueban horarios faltantes sin sugerencias y la nota automática cuando queda libre. E2E dirigidos: unidad libre 1/1, estadía activa 1/1 y reserva horaria 1/1.
- En express, el cambio de cantidad ahora genera formularios automáticamente y una prueba verifica que cancelar conserva datos y confirmar elimina el último formulario.
- El bloqueo por reserva no cancelada sin check-in ya quedó acordado e implementado en `REQ-EST-004`; la consulta backend vuelve a verificarlo al guardar para cubrir cambios concurrentes.

### Pagos durante la estadía — Implementado para estadías reservadas en curso

- El owner ve recibido y saldo neto, puede cancelar, y registrar pagos positivos de hasta dos decimales sin superar el saldo; la UI muestra el saldo resultante y actualiza la fila.
- El E2E dirigido de pago adicional **1/1** comprueba cancelación, exceso rechazado en UI/API, dos pagos acumulados y la reserva `COMPLETED` mientras la estadía sigue abierta; el workflow también registra un pago en `REQUIRES_ATTENTION`.
- El E2E de checkout preparado **1/1** verifica pago y total tardío guardados antes de clasificar, cancelación sin `PATCH`, fecha planeada original, reintento y ausencia de doble recálculo.
- `StayServiceWorkflowTest` (37/37) cubre saldo neto, exceso, pagos, preparación pendiente, atención, extensión, conflictos de check-in y cierres; `StayPaymentRequestValidationTest` (2/2) valida importes y precisión.
- No se permiten pagos posteriores en estadías completadas ni en estadías sin reserva. La entidad `Stay` ahora persiste el total/base/fecha pendientes; `add-checkout-pending-fields.sql` está preparado para aplicación manual y no se ejecutó en Neon.

### Check-out y clasificación — Parcial / A confirmar

- Se prueban el pago total al salir, tres importes parciales/cero, clasificación guardada y la recomendación si falta puntuación o comentario por separado. Al finalizar aparece el diálogo accesible «Check-out finalizado» y el listado de Estadías queda visible al cerrarlo.
- La regla vigente confirmada es exigir una explicación para cerrar con saldo impago; el test valida que se pueda cancelar y que el check-out no termine sin esa explicación.
- La secuencia de pago/ajuste antes del recordatorio de clasificación está cubierta **1/1**: cancelar no emite `PATCH`, conserva pago y total, y reintentar finaliza con el total ajustado una sola vez.
- La clasificación se prueba sin comentario y sin puntuación en casos distintos; no hay una aserción específica para omitir ambos a la vez.

### Tutorial avanzado — Cubierto en sus ejemplos

- Las pruebas recorren las seis demostraciones y el nuevo itinerario temporal del Dashboard, además de medir el desbordamiento horizontal en móvil.
- El itinerario crea registros ficticios únicamente en la memoria del tutorial; no se envían al backend ni reemplazan las pruebas E2E contra la aplicación real.

### Estado operativo del departamento — Implementado; E2E nuevo pendiente

- El check-out actualiza la condición operativa a `GOOD`, `MINOR_DAMAGE`, `MAJOR_DAMAGE` o `CLEANING_REQUIRED`; la condición de entrada y la de salida quedan separadas en el historial de estadía. En los check-ins retroactivos la condición de entrada puede quedar desconocida y, si se informa, no altera la condición operativa actual.
- La política de reservas y check-in está implementada: daños menores/limpieza exigen aceptación al crear o mover una reserva; se guarda la condición aceptada y solo se vuelve a confirmar si cambió o no coincide. Daño mayor bloquea nuevas asignaciones, pero preserva reservas existentes, que pueden hacer check-in tras confirmación. Express sigue la política de nuevas asignaciones.
- «Marcar listo» pone la condición actual en `GOOD`, conserva la pausa manual y el historial de estadía, y avisa si la unidad sigue pausada. Las pruebas unitarias focales frontend **99/99** y backend **104/104** pasaron.
- Para cualquier condición distinta de `GOOD`, la alerta se muestra en Departamentos y Dashboard dentro de las cuatro horas anteriores al próximo check-in (referencia `13:00` si falta hora), prioriza la llegada próxima y permite expandir las demás; se retira al check-in o al marcar listo. Las reservas en `MAJOR_DAMAGE` se resaltan desde las 00:00 locales del día anterior hasta check-in o «Marcar listo».
- Los dos E2E nuevos de condición operativa están listados pero **no ejecutados**; la suite integrada completa de 78 y la suite global de 100 siguen pendientes. La migración manual para sus tres columnas no se aplicó. La migración `add-retroactive-stay-payment.sql` tampoco se aplicó.

### Atención del check-out y extensión — Implementado y verificado

- El backend muestra `REQUIRES_ATTENTION` una hora antes de la salida planeada, usando 10:00 local solo como referencia si no hay hora guardada; fechas reales de hoy/ayer cierran `COMPLETED` y anteriores a ayer cierran `UNATTENDED`.
- La extensión actualiza la reserva con noches adicionales a tarifa actual, recalcula mínimo/estado de pago, conserva hora/pagos/devoluciones y muestra la fecha previa. Un solapamiento devuelve `409` con instrucción de cancelar primero la reserva conflictiva.
- Si sustituye un checkout preparado, usa el total base, descarta solo la fecha/total pendientes y conserva pagos y devoluciones ya registradas.
- Verificación local actual: frontend `stays.spec.ts` 37/37, backend `StayServiceWorkflowTest` 37/37; la última ejecución completa previa de `workflow.local.spec.ts` fue 74/74, con tres caminos de llegada anticipada aprobados de forma dirigida después.

## Orden sugerido para completar la cobertura

1. **E2E dirigidos pendientes:** liberar `http://localhost:4201` y ejecutar los dos nuevos casos de condición operativa y el E2E actualizado de ajuste horario de `REQ-RES-011`; todavía no hay E2E para ordenamiento, modal retroactivo ni corrección de pago. Corregir cualquier regresión antes de marcar cobertura E2E.
2. **Huéspedes:** verificar filtros de nombre y clasificaciones contra la API real; el acceso por estadías retroactivas y el aislamiento por owner tienen cobertura backend/E2E dirigida. Mantener el perfil global de solo lectura y la suplantación diferida.
3. **Estabilización global:** ejecutar y clasificar las suites completas frontend, backend y los 100 E2E cuando se cierren las brechas de dominio restantes.

## Comando para ejecutar

Desde la carpeta del frontend, la suite E2E local completa se ejecuta con:

```bash
npm run test:e2e:local
```

Última verificación focal (7 de diciembre de 2026): en los casos reportados, componentes frontend **77/77**, cliente HTTP `StayService` **1/1** y Maven **47/47**; Playwright descubre **100 pruebas en 9 archivos** (78 integradas en `workflow.local.spec.ts`). La ejecución completa de workflow que pasó **74/74** es anterior a cuatro casos nuevos; no se ejecutaron esos cuatro casos en conjunto ni la suite global. Los tres recorridos de llegada anticipada pasaron dirigidos **1/1** cada uno. Los E2E de condición y ajuste horario siguen pendientes por el puerto ocupado; ordenamiento, modal retroactivo y corrección de pago no tienen E2E dedicado. No se repitieron las suites globales; la última línea base histórica sigue siendo frontend **103/111**, backend **74/86** y E2E **57/74** (17 fallas, del 4-dic). Las migraciones `add-checkout-pending-fields.sql`, `add-department-operational-condition.sql` y `add-retroactive-stay-payment.sql` son manuales y no se ejecutaron.