# Estado de cobertura de pruebas E2E

**Revisión:** 3 de diciembre de 2026

**Alcance:** pruebas de navegador Playwright del frontend y comparación con los casos de uso conversados.

## Resumen

No están automatizados todos los casos que definimos. Playwright lista **60 pruebas en 9 archivos**: 3 de autenticación, 2 de marca/imagen, 2 de iconos, 47 de complejos, departamentos, reservas y estadías, 3 del tutorial avanzado, 2 del selector de ubicación del tutorial y 1 de jerarquía. La ubicación se elige desde un modal, se confirma explícitamente y tiene pruebas de alineación en escritorio, carga de dirección y viewport móvil; el formulario del tutorial replica esta interacción con solicitudes de mapa simuladas. En esta iteración se cubren también el diálogo de actualización de departamento, el autocompletado por ficha en Check-in Express y el uso de un email compartido por huéspedes distintos. Siguen pendientes funciones como cambios auditados de perfiles de inquilinos, pagos durante la estadía y alertas operativas.

La lista se obtuvo con `PLAYWRIGHT_LOCAL_STACK=true npx playwright test --list`; sigue teniendo **60 pruebas en 9 archivos**. La suite E2E local completa había pasado **60/60** antes de estos cambios; en esta iteración los dos flujos afectados pasaron **2/2** en el stack efímero de Docker. Las pruebas unitarias dirigidas de `DepartmentsComponent` y `StaysComponent` pasaron **32/32**, `TenantEmailMappingTest` **1/1** y `npm run build` finalizó correctamente. No se repitieron las suites E2E ni unitarias completas ni se recalculó la cobertura; el último resultado global previo del frontend era **96/96**, con **46,78% statements, 39,77% branches, 45,19% functions y 49,12% lines**. La suite Maven completa anterior registró **78 pruebas: 57 pasaron, 8 fallaron y 13 dieron error**; se anotaron problemas de PostgreSQL en `localhost:5433`, mocks sin departamentos, mensajes de validación y reglas de check-in para reservas desatendidas. No se repitió la suite Maven completa en esta iteración. No se tocó Neon ni producción.

### Cómo leer el estado

- **Cubierto:** hay una prueba E2E que comprueba la acción y el resultado principal indicado.
- **Parcial:** hay una prueba relacionada, pero faltan variantes, aserciones o criterios conversados.
- **Pendiente:** no encontré una prueba E2E del comportamiento en el inventario actual.
- **A confirmar:** las conversaciones posteriores cambiaron o matizaron la regla; conviene decidir el criterio final antes de ampliar la prueba.

### Neon y correspondencia del backend (metadatos de solo lectura)

- El 1 de diciembre se verificó la conexión de producción con `application-prod.yml` en una transacción `READ ONLY`; solo se consultaron `information_schema` y catálogos. No se leyeron filas de huéspedes, reservas ni usuarios, y no se ejecutaron escrituras. La instancia informó PostgreSQL **18.7**.
- El esquema `public` contiene 11 tablas: `_user`, `_user_roles`, `classification`, `complexs`, `department`, `reservations`, `role`, `stay`, `stay_tenant`, `tenants` y `token`. Las relaciones conectan usuarios/complejos, complejos/departamentos, departamentos/reservas, reservas/estadías, huéspedes/estadías y clasificaciones/estadías.
- `reservations` persiste fechas, horarios previstos, total, estado y el importe pagado acumulado en `monto_senia`. Los pagos de check-in y check-out actualizan ese acumulado; no existe una tabla de movimientos que audite cada pago individual.
- `stay` registra fechas reales, comentarios, estado y condición del departamento; `stay_tenant` relaciona huéspedes con estadías. `StayService.updateStay` no contempla actualizar pagos durante una estadía en curso.
- `TenantController` solo expone consultas `GET` (incluida la búsqueda por documento); no hay endpoint de edición de perfil. Tampoco aparece una tabla pública de auditoría de cambios. La edición global y el historial de autor/fecha son capacidades pendientes, no solo E2E faltantes.
- Neon confirma unicidad de `tenants.document_number`, `tenants.email`, `(complexs.user_id, complexs.nombre)` y `stay.reservation_id`. El código deja de declarar único el email, pero en la base existente la restricción `tenants_email_key` seguirá activa hasta ejecutar el SQL manual `nido-sereno-main/src/main/resources/db/manual/allow-duplicate-tenant-emails.sql`; no se conectó ni ejecutó ese SQL en Neon.

## Pruebas que existen actualmente

### Autenticación — 3 pruebas

| Archivo | Qué comprueba |
|---|---|
| `e2e/auth.spec.ts` | Abre el login y navega al formulario de registro. No envía el formulario. |
| `e2e/auth-workflow.local.spec.ts` | Registra una cuenta, recibe y usa el código de activación de MailDev, inicia sesión, rechaza un email duplicado, solicita recuperación, cambia la contraseña y comprueba que la anterior ya no sirve y la nueva sí. |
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

### Complejos, departamentos, reservas y estadías — 47 pruebas

| Caso E2E | Qué comprueba |
|---|---|
| Separación Check-in / Estadías | Comprueba que las secciones reales tengan rutas y opciones activas distintas. |
| Autocompletar check-in e inquilinos | El botón superior rellena fecha/hora, pago recibido y comentarios sin modificar las fichas; cada botón de ficha, incluido Check-in Express, rellena únicamente a ese inquilino. El resumen también muestra la cantidad de personas reservada. |
| Reservas elegibles para check-in | Lista las pendientes/confirmadas con llegada desde ayer, además de las desatendidas no cargadas; excluye canceladas o con check-in realizado y confirma que el backend rechace un segundo check-in. |
| Confirmación exitosa de check-in | Tras registrar un check-in aparece un diálogo accesible con opciones para continuar en Check-in o abrir Estadías; comprueba ambas acciones y que la estadía creada figure en la lista. |
| Ventana y carga retroactiva de check-in | Acepta hoy y ayer, marca y bloquea fechas futuras, y ante fechas anteriores a ayer muestra el modal de carga retroactiva; registra la llegada en una ruta separada vinculada a la reserva y deja la estadía en curso. |
| Reserva desatendida | Tras la fecha reservada y un día completo de margen muestra “Desatendida · No cargada”; una llegada puntual requiere la ruta retroactiva y, tras cargarla, permanece “Desatendida · Cargada”. El check-in normal permite continuar solo si la llegada real fue posterior a la reservada y se cargó hoy o ayer. |
| Crear complejo y elegir o escribir ubicación | Abre el mapa desde el botón junto a la dirección, confirma el punto y comprueba la dirección sugerida y persistida; el formulario identifica el punto adjunto y permite reabrir el mapa para revisar sus coordenadas; mide la alineación de los campos en escritorio y bloquea nuevas selecciones/envío mientras carga la dirección; en móvil mide el modal, verifica cancelar sin persistir y confirmar; otro caso crea el complejo con dirección manual y sin coordenadas. |
| Nombre duplicado de complejo | Un `409` muestra un mensaje neutral y la sugerencia siguiente, sin exponer detalles internos sobre el alcance de validación; «Usar sugerencia» completa el formulario y ya no aparece el botón de reporte. |
| Crear y editar departamento | Crea una unidad con porcentaje sobre el total y monto fijo ARS independientes; comprueba el equivalente porcentual del monto fijo por noche, el límite de monto fijo, servicios WiFi/pileta/cochera, la entrada numérica directa, el modo de edición y el diálogo accesible de actualización exitosa. |
| Archivar departamento | Impide quitarlo mientras tiene una reserva activa; al cancelar la reserva lo archiva, lo oculta de listas/selectores, conserva la reserva histórica y rechaza nuevas reservas para ese departamento. |
| Pausar departamento | Con una reserva futura, muestra una advertencia con la reserva, pausa sin cancelarla, refleja el estado y limita selectores de nuevas reservas/check-in express; permite reactivar. |
| Crear reserva y recalcular fechas | Comprueba valores iniciales (hoy/mañana, una noche), total al elegir unidad, recálculo al cambiar fechas/noches y la fila de una reserva pendiente para dos personas. |
| Cancelar con y sin seña | Usa un modal propio; muestra el importe pagado, conserva el historial sin devolución y permite volver sin cambios. Para `$0`, presenta una confirmación simple; otro caso comprueba que las fechas se liberan para una reserva nueva. |
| Editar duración | Permite cambiar las noches, recalcula fechas y total, conserva pagos y bloquea la edición del nombre/teléfono del reservante; el ancla lleva al formulario y muestra el modo de edición. Al guardar, comprueba el loader y el diálogo de éxito. |
| Cambiar de departamento | Compara el importe anterior con el recálculo, prueba conservar el precio, aceptar el nuevo total y elegir un precio manual intermedio con mínimo y estado. |
| Seña por porcentaje y monto fijo | Comprueba que un pago bajo mantiene Pendiente y que el abono exacto confirma la reserva con cada umbral; el request identifica la modalidad elegida. También verifica la selección al crear una reserva. |
| Check-in desde reserva para dos | Comprueba dos formularios iniciales, identidad de inquilinos distinta de la persona reservante, confirmación/cancelación al agregar o quitar formularios, envío de dos huéspedes y check-in en curso. |
| Validaciones del check-in | Al intentar enviar sin reserva, resalta el campo y explica el error; permite el check-in sin email; solo permite fechas de hoy/ayer y muestra junto al campo el motivo del rechazo de fechas futuras. Las fechas anteriores a ayer requieren confirmar la carga retroactiva vinculada. |
| Check-out con pago completo | Cobra exactamente el saldo restante, verifica el request, finalización, estado completado y persistencia de clasificación; muestra el diálogo «Check-out finalizado» y vuelve a la lista de Estadías. |
| Check-out con deuda: `$40.000`, `$20.000` o `$0` | Tres variaciones sobre `$76.000` pendientes: saldo restante, advertencia, cancelación del modal en una variante, requisito de motivo según el comportamiento actual del test, y cierre como completada. |
| Check-in en otra fecha | Al llegar un día después, permite cancelar el primer intento, exige motivo y verifica la fecha/comentario enviados. |
| Check-in un día antes | Comprueba el aviso, el incremento de una noche de `$240.000` a `$320.000`, motivo obligatorio y total actualizado. |
| Check-in más tarde el mismo día | Registra la hora real sin modal de diferencia de fecha ni justificación automática. |
| Check-out un día tarde | Suma una noche, recalcula el saldo, exige justificación y finaliza el checkout. |
| Check-in express el mismo día | Comprueba salida planeada a las `10:00`, rechazo de una hora de salida igual a la llegada, una noche de precio y dos inquilinos. La cantidad genera los formularios automáticamente; comprueba que el botón de autocompletado afecta solo la ficha seleccionada y que dos huéspedes pueden compartir email. Otro test valida cancelar o confirmar la eliminación de un formulario con datos. También prueba la recomendación de clasificación opcional. |
| Check-out anticipado | Exige motivo por la fecha distinta, conserva el precio reservado y finaliza la estadía. |
| Horarios y disponibilidad | Nueve pruebas: fechas sin horarios por defecto y horas sugeridas al activarlos; completar horas faltantes y cancelar si siguen incompletas; márgenes verde de 4 horas, amarillo de 2 y rojo menor a 2; bloqueo por solapamiento o estadía activa; liberar una reserva pendiente tras cancelarla; mostrar horarios guardados; aceptar la salida posterior en el mismo día y rechazar la hora igual o anterior. |

### Departamentos: archivo, edición, entrada numérica y servicios — E2E verificado

- El backend bloquea el archivo si hay reservas pendientes/confirmadas o check-in sin check-out; cuando solo queda historial, archiva sin borrar relaciones, oculta la unidad de listas/selectores y no permite crear nuevas reservas con su ID.
- La interfaz muestra claramente el modo de edición, desplaza al formulario y enfoca el nombre en escritorio y móvil. Los campos numéricos de seña quitan el `0` al comenzar a escribir y lo restauran si se dejan vacíos.
- Las etiquetas WiFi, pileta y cochera aparecen como tags tanto en escritorio como en móvil.
- En esta iteración, las pruebas dirigidas de `DepartmentsComponent` y `StaysComponent` pasaron **32/32**; los E2E afectados de edición y Express, **2/2**; `npm run build` también finalizó correctamente.

**Cobertura automatizada complementaria para ubicación (no suma al total E2E):** las pruebas de `ComplexesComponent` cubren validación, dirección manual sin coordenadas, selección provisional, cancelación sin cambios, loader y bloqueo durante geocodificación, preservación de correcciones manuales, quitar el punto sin borrar el texto, rechazo de geolocalización y envío de coordenadas. `TutorialComponent` comprueba que quitar el punto deje ambas coordenadas nulas al guardar. `ReverseGeocodingService` comprueba el formato de la calle/altura, el fallback al nombre del lugar y la caché. `ComplexServiceTest` verifica la persistencia tanto de coordenadas como de una dirección sin coordenadas.

**Nota sobre fixtures:** el `beforeAll` prepara la cuenta e inserta el complejo/departamento base mediante API. Hay pruebas separadas de creación por interfaz, pero no todos los escenarios recrean esas entidades por la pantalla.

### Crear complejos y seleccionar o escribir ubicación — Cubierto

- Se puede escribir una dirección sin elegir coordenadas, o abrir el mapa con el botón junto al campo, ajustar un punto y confirmarlo; cancelar o cerrar el modal descarta el punto provisional. Si hay coordenadas guardadas, la interfaz indica que el punto está adjunto, muestra latitud/longitud y permite reabrir el mapa para revisarlo o quitarlo sin borrar la dirección. Sin punto, indica que se guardará solo el texto; en escritorio los campos de nombre, ubicación y descripción quedan alineados.
- El diálogo se ajusta al viewport móvil y pide geolocalización solo al abrir el mapa; si el permiso no está disponible, se puede elegir el punto manualmente.
- Al elegir un punto, la aplicación intenta completar calle, altura y localidad con geocodificación inversa de OpenStreetMap. Mientras carga, muestra un indicador y bloquea otro cambio de ubicación y el envío; la sugerencia es editable y, si falla o no hay dirección disponible, se guarda el punto con una etiqueta descriptiva. Cambiar el texto no mueve ni quita el punto.
- Los E2E simulan la respuesta de geocodificación y comprueban confirmación, cancelación, layout móvil, dirección sugerida, revisión de las coordenadas guardadas, quitar el punto conservando el texto y creación solo con texto; el backend conserva las coordenadas nulas en este último caso.
- Si la persona modifica el texto mientras se obtiene la sugerencia, la respuesta tardía no sobrescribe su edición. Se consulta al confirmar el punto y la caché en memoria evita repetir solicitudes de coordenadas ya consultadas.
- La geocodificación depende de la cobertura y disponibilidad del servicio público Nominatim; las pruebas no dependen de su red ni calidad real. El permiso de geolocalización se prueba a nivel unitario; el E2E no cubre rechazo real del navegador ni selección mediante controles de accesibilidad.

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

### Reservas: horarios y disponibilidad — Cubierto

- El checkbox ofrece fechas sin horarios por defecto; al activarlo muestra los valores sugeridos `13:00` y `10:00`.
- La reserva de entrada y salida el mismo día cobra una noche; se rechaza si el check-out coincide con el check-in o es anterior.
- La revisión detecta conflictos con reservas pendientes y estadías en curso; bloquea horarios realmente superpuestos.
- El modal aparece al coincidir la salida y la entrada de reservas, incluso con margen suficiente; se comprueban confirmación y cancelación.
- El margen de preparación muestra verde desde 4 horas, amarillo desde 2 y menos de 4, y rojo por debajo de 2; los márgenes cortos no bloquean la decisión.
- Si faltan horas, permite completar ambas reservas, guardar las horas anteriores y recalcular el margen; impide confirmar si siguen incompletas.
- El aviso de conflicto muestra estado, nombre y teléfono de la reserva pendiente, recomienda contactar al reservante y bloquea la confirmación; al cancelar esa reserva se libera la fecha para crear otra.
- “Mis reservas” muestra las horas planeadas cuando están guardadas.

La suite E2E local completa pasó **60/60** el 3 de diciembre, incluidos los casos de horarios y disponibilidad.

### Crear/cancelar reservas — Parcial

- La creación y lista de una reserva pendiente, cantidad de personas y seña `$0` están cubiertas; la tabla de opciones de horarios todavía no.
- La cancelación ya comprueba el modal propio, el importe abonado, el antecedente conservado y la opción de volver sin cambios.
- Se verifica que una reserva cancelada libera las fechas para que otra reserva pueda crearse.

### Edición de reservas — Parcial

Se cubren la edición de duración y las tres ramas de cambio de departamento/precio. Falta ampliar a:

- Verificar cada campo editable, el DNI/documento y la hora de reserva, además de todas las reglas de estados no permitidos.
- Caso concreto Cabaña 1 → Suite Familiar: aceptar `$300.000` y requerir `$16.000` adicionales para el mínimo de `$80.000`, o conservar `$240.000` y la política anterior; las dos ramas ya tienen E2E.
- La prueba de precio manual intermedio verifica elegir el mínimo y sobrescribir el estado recomendado; falta cubrir límites exactos en los extremos del intervalo.

### Inquilinos y datos personales — Pendiente

- Búsqueda/autocompletado por DNI y uso de los datos existentes.
- Edición del perfil encontrado, modal inmediato, verificación del DNI físico y cambio de persona cuando el DNI no coincide.
- Actualización del perfil global sin alterar datos históricos de estadías anteriores.
- Historial de modificaciones con propietario y fecha.

### Check-in y express — Parcial

- Las diferencias de fecha, justificación, llegada anticipada un día y llegada real de ayer o de hoy están cubiertas; las horas y fechas futuras se bloquean en frontend y backend.
- Una llegada anterior a ayer abre el aviso “Esta estadía debe cargarse como retroactiva”; al continuar se crea una estadía en curso asociada a la reserva, incluso si el huésped llegó en la fecha reservada. La carga histórica independiente existente se mantiene sin vínculo.
- El email del inquilino es opcional y puede repetirse entre huéspedes distintos; al enviar un formulario inválido se resaltan los campos y se explica el motivo. El SQL para eliminar la restricción histórica de Neon se entrega, pero requiere aplicación manual antes de que producción acepte emails repetidos.
- `CheckInRequest` y `StayRequest` aplican `@CheckInDate`; los rechazos de validación registran método, ruta, estado y campo/motivo sin guardar cuerpos ni valores de email/DNI. No hay todavía una aserción automatizada específica sobre el contenido de los logs.
- El estado operativo se deriva de la fecha planeada y el momento de registro: tras el día de gracia pasa a “Desatendida · No cargada”; un check-in registrado después se refleja como “Desatendida · Cargada”, sin reemplazar el estado de pago.
- No se prueba una llegada antes de la hora planeada pero en la misma fecha, la comprobación de que el departamento está libre, el aviso y su nota automática.
- En express, el cambio de cantidad ahora genera formularios automáticamente y una prueba verifica que cancelar conserva datos y confirmar elimina el último formulario.
- No se cubre aún el bloqueo por conflicto de horario con una reserva existente.

### Pagos durante la estadía — Pendiente

No hay prueba de editar el total acumulado pagado durante una estadía en curso, precargar el importe existente, mostrar el resumen anterior/nuevo/saldo, cancelar y volver al formulario, guardar el cambio ni actualizar el estado de pago manteniendo el huésped “Alojado”. Tampoco se prueba el caso acordado de que el pago se conserve si luego se cancela la recomendación de clasificación en el flujo de check-out.

### Check-out y clasificación — Parcial / A confirmar

- Se prueban el pago total al salir, tres importes parciales/cero, clasificación guardada y la recomendación si falta puntuación o comentario por separado. Al finalizar aparece el diálogo accesible «Check-out finalizado» y el listado de Estadías queda visible al cerrarlo.
- La regla vigente confirmada es exigir una explicación para cerrar con saldo impago; el test valida que se pueda cancelar y que el check-out no termine sin esa explicación.
- No se comprueba la secuencia combinada acordada de deuda/pago primero y recomendación de clasificación después, conservando el pago si se cancela la segunda confirmación.
- La clasificación se prueba sin comentario y sin puntuación en casos distintos; no hay una aserción específica para omitir ambos a la vez.

### Tutorial avanzado — Cubierto en sus ejemplos

- Las pruebas recorren las seis demostraciones y el nuevo itinerario temporal del Dashboard, además de medir el desbordamiento horizontal en móvil.
- El itinerario crea registros ficticios únicamente en la memoria del tutorial; no se envían al backend ni reemplazan las pruebas E2E contra la aplicación real.

### Estado operativo del departamento — Parcial / Pendiente

- La pausa manual y reactivación tienen cobertura; también se comprueba que la unidad pausada no aparezca habilitada para nuevas reservas ni para check-in express.
- La prueba de pausa muestra la reserva existente en el aviso, pero no confirma un acceso directo para abrirla ni que su check-in siga permitido mientras está pausada.
- No se prueban los estados al checkout (`Bueno`, `Daño menor`, `Daño mayor`, `Limpieza requerida`), el recordatorio al crear una reserva ni que daño menor permita continuar con aviso.
- No se prueba la alerta roja persistente cuatro horas antes para departamentos no listos, ni cuándo se elimina.
- No se prueba “Marcar listo”: poner estado actual en `Bueno`, reactivar nuevas reservas y preservar el historial de la estadía anterior.

### Funciones conversadas que aún no son un E2E de una capacidad disponible — Pendiente

- Extender una estadía alojada, recalcular el precio y conservar los pagos existentes.
- Actualizar la salida prevista de una estadía en curso y verificar conflictos con reservas siguientes.

Estas funciones se conversaron y el alcance actual incluye desarrollarlas junto con sus E2E; todavía no están disponibles en la interfaz, por lo que siguen pendientes y deberán trabajarse por partes.

## Orden sugerido para completar la cobertura

1. **Crear/cancelar reservas:** aclarar y cubrir la tabla de opciones de horarios mencionada entre los criterios pendientes.
2. **Estado operativo del departamento:** condición de check-out, recordatorio, alerta de cuatro horas y “Marcar listo”.
3. **Inquilinos:** edición verificada por DNI, perfil global e historial de autor/fecha.
4. **Llegada anticipada por horas y check-in con departamento pausado:** verificar los criterios ya conversados.
5. **Pagos durante la estadía y extensión:** implementar las acciones y probar pagos, cancelación, saldo y cambios de fechas.

## Comando para ejecutar

Desde la carpeta del frontend, la suite E2E local completa se ejecuta con:

```bash
npm run test:e2e:local
```

Última verificación local: el 2 de diciembre `workflow.local.spec.ts` completa **47/47**; tras el último ajuste se repitieron los tres E2E de fecha retroactiva/futura/ayer (**3/3**); `StaysComponent` **19/19**; `CheckInDateValidatorTest` **2/2**; `ReservationAttendanceTest` **4/4**; `npm run build` y los chequeos de formato de los cambios pasaron. Playwright lista **60 pruebas en 9 archivos**. La suite E2E global no se ejecutó. La suite Maven completa anterior registró 7 fallas y 10 errores relacionados con PostgreSQL local no disponible y mocks de departamento incompletos; no se repitió.