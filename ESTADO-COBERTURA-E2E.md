# Estado de cobertura de pruebas E2E

**Revisión:** 1 de diciembre de 2026

**Alcance:** pruebas de navegador Playwright del frontend y comparación con los casos de uso conversados.

## Resumen

No están automatizados todos los casos que definimos. Playwright lista **48 pruebas en 9 archivos**: 3 de autenticación, 2 de marca/imagen, 2 de iconos, 35 de complejos, departamentos, reservas y estadías, 3 del tutorial avanzado, 2 del selector de ubicación del tutorial y 1 de jerarquía. La ubicación se elige desde un modal, se confirma explícitamente y tiene pruebas de alineación en escritorio, carga de dirección y viewport móvil; el formulario del tutorial replica esta interacción con solicitudes de mapa simuladas en la prueba. También se hace visible si el punto está adjunto, permite revisarlo o quitarlo conservando solo el texto. Siguen pendientes funciones como cambios auditados de perfiles de inquilinos, pagos durante la estadía y alertas operativas.

La lista se obtuvo con `PLAYWRIGHT_LOCAL_STACK=true npx playwright test --list` desde `Nido-Sereno`; listar pruebas no implica que todas se hayan ejecutado. La última suite local E2E completa registrada tuvo **37/37 aprobadas** el 29 de noviembre. Para el selector real de ubicación pasaron tres E2E dirigidos (**3/3**) y las pruebas unitarias dirigidas de `ComplexesComponent` (**9/9**). En el cambio de nombres por owner pasaron `ComplexServiceTest` (**4/4**), las pruebas de `ComplexesComponent` (**12/12**), el E2E del modal (**1/1**) y el build de producción; antes del arreglo, la prueba de regresión falló al reproducir el rechazo global. En el ajuste actual del mensaje neutral volvieron a pasar `ComplexServiceTest` (**4/4**), las pruebas de `ComplexesComponent` (**12/12**) y el E2E del modal (**1/1**). La suite backend completa (**69/69**) se había ejecutado antes de estos cambios. Playwright descubre ahora **48 pruebas**; no se repitieron la suite E2E completa ni todas las pruebas unitarias del frontend.

### Cómo leer el estado

- **Cubierto:** hay una prueba E2E que comprueba la acción y el resultado principal indicado.
- **Parcial:** hay una prueba relacionada, pero faltan variantes, aserciones o criterios conversados.
- **Pendiente:** no encontré una prueba E2E del comportamiento en el inventario actual.
- **A confirmar:** las conversaciones posteriores cambiaron o matizaron la regla; conviene decidir el criterio final antes de ampliar la prueba.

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

### Complejos, departamentos, reservas y estadías — 35 pruebas

| Caso E2E | Qué comprueba |
|---|---|
| Separación Check-in / Estadías | Comprueba que las secciones reales tengan rutas y opciones activas distintas. |
| Crear complejo y elegir o escribir ubicación | Abre el mapa desde el botón junto a la dirección, confirma el punto y comprueba la dirección sugerida y persistida; el formulario identifica el punto adjunto y permite reabrir el mapa para revisar sus coordenadas; mide la alineación de los campos en escritorio y bloquea nuevas selecciones/envío mientras carga la dirección; en móvil mide el modal, verifica cancelar sin persistir y confirmar; otro caso crea el complejo con dirección manual y sin coordenadas. |
| Nombre duplicado de complejo | Un `409` muestra un mensaje neutral y la sugerencia siguiente, sin exponer detalles internos sobre el alcance de validación; «Usar sugerencia» completa el formulario y ya no aparece el botón de reporte. |
| Crear y editar departamento | Crea una unidad desde la interfaz, comprueba el cálculo del mínimo de seña y asociación al complejo; modifica cocina y verifica la respuesta/listado. |
| Pausar departamento | Con una reserva futura, muestra una advertencia con la reserva, pausa sin cancelarla, refleja el estado y limita selectores de nuevas reservas/check-in express; permite reactivar. |
| Crear reserva y recalcular fechas | Comprueba valores iniciales (hoy/mañana, una noche), total al elegir unidad, recálculo al cambiar fechas/noches y la fila de una reserva pendiente para dos personas. |
| Cancelar con y sin seña | Usa un modal propio; muestra el importe pagado, conserva el historial sin devolución y permite volver sin cambios. Para `$0`, presenta una confirmación simple; otro caso comprueba que las fechas se liberan para una reserva nueva. |
| Editar duración | Permite cambiar las noches, recalcula fechas y total, conserva pagos y bloquea la edición del nombre/teléfono del reservante. |
| Cambiar de departamento | Compara el importe anterior con el recálculo, prueba conservar el precio, aceptar el nuevo total y elegir un precio manual intermedio con mínimo y estado. |
| Registrar seña en abonos | Comprueba que cancelar el diálogo no altera el importe, que un abono parcial mantiene el estado pendiente y que al alcanzar el mínimo pasa a confirmada. |
| Check-in desde reserva para dos | Comprueba dos formularios iniciales, identidad de inquilinos distinta de la persona reservante, confirmación/cancelación al agregar o quitar formularios, envío de dos huéspedes y check-in en curso. |
| Check-out con pago completo | Cobra exactamente el saldo restante, verifica el request, finalización, estado completado y persistencia de clasificación. |
| Check-out con deuda: `$40.000`, `$20.000` o `$0` | Tres variaciones sobre `$76.000` pendientes: saldo restante, advertencia, cancelación del modal en una variante, requisito de motivo según el comportamiento actual del test, y cierre como completada. |
| Check-in en otra fecha | Al llegar un día después, permite cancelar el primer intento, exige motivo y verifica la fecha/comentario enviados. |
| Check-in un día antes | Comprueba el aviso, el incremento de una noche de `$240.000` a `$320.000`, motivo obligatorio y total actualizado. |
| Check-in más tarde el mismo día | Registra la hora real sin modal de diferencia de fecha ni justificación automática. |
| Check-out un día tarde | Suma una noche, recalcula el saldo, exige justificación y finaliza el checkout. |
| Check-in express el mismo día | Comprueba salida planeada a las `10:00`, rechazo de una hora de salida igual a la llegada, una noche de precio y dos inquilinos. La cantidad genera los formularios automáticamente; otro test valida cancelar o confirmar la eliminación de un formulario con datos. También prueba la recomendación de clasificación opcional. |
| Check-out anticipado | Exige motivo por la fecha distinta, conserva el precio reservado y finaliza la estadía. |
| Horarios y disponibilidad | Seis pruebas: completa horarios faltantes, muestra el margen verde de 4 horas, amarillo de 2 horas y rojo debajo de 2, bloquea solapamientos y estadías activas, y crea una reserva del mismo día por una noche completa. |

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

## Casos conversados que todavía faltan o tienen cobertura parcial

### Reservas: horarios y disponibilidad — Parcial

- Checkbox para elegir solo fechas o fecha y hora; horarios propuestos de llegada `13:00` y salida `10:00`.
- Reserva de entrada y salida el mismo día con horarios obligatorios, salida posterior a la entrada y cobro de una noche completa.
- Invalidar check-out a la misma hora o antes del check-in cuando ambas fechas son el mismo día.
- Validar conflictos con otras reservas y estadías en curso; bloquear horarios realmente superpuestos.
- Modal al coincidir en el día de salida/entrada, incluso con margen suficiente; confirmar o cancelar explícitamente.
- Cálculo y colores del margen de preparación: verde desde 4 horas, amarillo desde 2 y menos de 4, rojo por debajo de 2; permitir continuar si solo el margen es corto.
- Si faltan horas, completar rápidamente las dos reservas, guardar las horas de la reserva anterior, recalcular el mismo modal y bloquear si no se completa o si los horarios se pisan.
- Reserva pendiente bloqueando disponibilidad hasta cancelación, con estado/nombre/teléfono del reservante en el aviso y recomendación de contactarlo.
- Mostrar horas en “Mis reservas” cuando existan.

Ya hay cobertura E2E para completar horarios faltantes, guardar horarios en ambas reservas, calcular los tres tonos del margen, bloquear un solapamiento real y bloquear una estadía en curso. Falta comprobar cancelar el modal de disponibilidad y bloquear cuando los horarios faltantes quedan incompletos.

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

- Las diferencias de fecha, justificación, llegada anticipada un día y llegada tardía el mismo día están cubiertas.
- No se prueba una llegada antes de la hora planeada pero en la misma fecha, la comprobación de que el departamento está libre, el aviso y su nota automática.
- En express, el cambio de cantidad ahora genera formularios automáticamente y una prueba verifica que cancelar conserva datos y confirmar elimina el último formulario.
- No se cubre aún el bloqueo por conflicto de horario con una reserva existente.

### Pagos durante la estadía — Pendiente

No hay prueba de editar el total acumulado pagado durante una estadía en curso, precargar el importe existente, mostrar el resumen anterior/nuevo/saldo, cancelar y volver al formulario, guardar el cambio ni actualizar el estado de pago manteniendo el huésped “Alojado”. Tampoco se prueba el caso acordado de que el pago se conserve si luego se cancela la recomendación de clasificación en el flujo de check-out.

### Check-out y clasificación — Parcial / A confirmar

- Se prueban el pago total al salir, tres importes parciales/cero, clasificación guardada y la recomendación si falta puntuación o comentario por separado.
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

1. **Disponibilidad por fechas/horas:** reservas pendientes, datos del aviso de conflicto y ramas de cancelar/completar horarios.
2. **Estado operativo del departamento:** condición de check-out, recordatorio, alerta de cuatro horas y “Marcar listo”.
3. **Inquilinos:** edición verificada por DNI, perfil global e historial de autor/fecha.
4. **Llegada anticipada por horas y check-in con departamento pausado:** verificar los criterios ya conversados.
5. **Pagos durante la estadía y extensión:** implementar las acciones y probar pagos, cancelación, saldo y cambios de fechas.

## Comando para ejecutar

Desde la carpeta del frontend, la suite E2E local completa se ejecuta con:

```bash
npm run test:e2e:local
```

Última ejecución completa registrada: 29 de noviembre de 2026, 37/37 E2E locales aprobadas. Ejecuciones dirigidas previas del 1 de diciembre: selector real de ubicación 3/3, E2E de creación/revisión del punto 1/1, pruebas Angular de complejos 9/9 y luego 12/12, selector de ubicación del tutorial 2/2, pruebas de `ComplexesComponent` y `TutorialComponent` 26/26, y suite backend completa 69/69 con PostgreSQL E2E. En el cambio de nombres por owner, la prueba de regresión falló antes del arreglo y luego `ComplexServiceTest` pasó 4/4; `ComplexesComponent` pasó 12/12; el E2E del modal pasó 1/1 y `npm run build` finalizó correctamente. Para el ajuste del mensaje neutral volvieron a pasar `ComplexServiceTest` 4/4, `ComplexesComponent` 12/12 y el E2E del modal 1/1; no se repitieron la suite backend completa ni la suite E2E completa.