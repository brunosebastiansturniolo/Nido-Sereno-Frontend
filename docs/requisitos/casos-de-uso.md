# Casos de uso — Nido Sereno

**Estado:** borrador colaborativo; falta revisión del propietario antes de usarlo como contrato de pruebas.  
**Versión:** 0.1 — 4 de diciembre de 2026  
**Alcance de esta entrega:** identidad, huéspedes, complejos y departamentos. Los dominios restantes se agregarán en las etapas siguientes.

Los criterios `AC-*` son propuestas verificables derivadas de reglas acordadas y del comportamiento observado. Los marcados como «Por validar» se mantienen fuera del contrato de pruebas hasta su aprobación. Las capacidades no implementadas se identifican como brechas, no como pruebas faltantes que puedan pasar sin funcionalidad.

## UC-AUT-01 — Crear y activar una cuenta

**Actor principal:** visitante / solicitante de cuenta.  
**Disparador:** selecciona «Registrarse».  
**Estado:** reglas principales acordadas; falta revisar validaciones y evidencia de implementación.

**Precondiciones**
- Dispone de un email válido y acceso a su buzón.

**Flujo principal**
1. El visitante ingresa nombre, apellido, email, contraseña y confirmación.
2. El sistema valida los campos y que ambas contraseñas coincidan.
3. El sistema registra la cuenta y envía al correo un código numérico de seis dígitos, válido durante una hora desde su envío.
4. El visitante introduce el código recibido.
5. El sistema activa la cuenta, confirma el resultado y dirige al usuario al login para que inicie sesión con sus credenciales.

**Alternativas y errores**
- A1. El email ya pertenece a una cuenta pendiente: no se crea otra; se informa que la cuenta está pendiente, se indica revisar el correo y spam, y se dirige al login para solicitar un nuevo código sujeto al cooldown.
- A2. El email ya pertenece a una cuenta activada: no se crea otra; se informa que ya está registrado y se ofrecen opciones para ir al login o recuperar la contraseña.
- A3. Código vencido tras una hora o sustituido por un reenvío: no activa la cuenta. Un código incorrecto tampoco activa la cuenta; se muestra un error y los errores no invalidan el código por cantidad. Al quinto error dirigido a la misma cuenta dentro de cinco minutos, se pausan las verificaciones de esa cuenta durante cinco minutos, sin importar el dispositivo o la red y sin invalidar el código.
- A4. Si el proveedor confirma un fallo de envío, la cuenta se conserva desactivada, se informa el problema y se ofrece reenviar el código sujeto al cooldown progresivo normal. Si el proveedor aceptó el mensaje, se informa que la entrega puede tardar aproximadamente cinco minutos y no se presenta la demora como fallo.

**Postcondiciones**
- Éxito: existe una cuenta activada; el usuario vuelve al login y aún no tiene una sesión iniciada automáticamente.
- Error: un email duplicado no crea otra cuenta; ante un fallo confirmado de correo, la cuenta queda desactivada y puede recuperarse mediante reenvío. Un código inválido no activa la cuenta.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-AUT-001 | El registro público crea un owner y no asigna roles administrativos; exige nombre, apellido, email válido y una contraseña de al menos ocho caracteres sin requisitos de composición, con su confirmación coincidente. | Campos requeridos, formato de email, rol, mínimo, composición y confirmación acordados; validar asignación real del backend. |
| AC-AUT-002 | Un registro válido envía al correo un código numérico de seis dígitos, válido durante una hora desde su envío; informa que el mensaje puede tardar aproximadamente cinco minutos. La cuenta no puede iniciar sesión hasta que el código vigente se ingrese y quede activada. Cada reenvío invalida el código anterior. Al activar, el sistema confirma el resultado y vuelve al login sin iniciar sesión automáticamente. | Reglas de activación y emails duplicados acordadas; falta verificar y ampliar el E2E existente en `e2e/auth-workflow.local.spec.ts`. |
| AC-AUT-003 | Si el email pertenece a una cuenta pendiente, no se crea otra; se informa que la cuenta está pendiente, se indica revisar correo/spam y se dirige al login para solicitar un código sujeto al cooldown. | Regla acordada; no hay escenario automatizado identificado para este caso. |
| AC-AUT-004 | Un código vencido tras una hora o invalidado por un reenvío anterior no activa la cuenta; un código incorrecto muestra error y no invalida el código por cantidad. Al quinto error de la misma cuenta dentro de cinco minutos, la verificación de esa cuenta se pausa cinco minutos y luego puede reintentarse con el mismo código vigente, independientemente del dispositivo o la red. | Regla acordada; sin automatización identificada. |
| AC-AUT-013 | Si el proveedor confirma un fallo al enviar el correo, la cuenta permanece desactivada, se informa el problema y se ofrece reenviar el código sujeto al cooldown progresivo normal. | Regla acordada; sin automatización identificada. |
| AC-AUT-014 | Si el email pertenece a una cuenta ya activada, el sistema no crea otra cuenta; informa que el email ya está registrado y ofrece login o recuperación de contraseña. | Regla acordada; el E2E actual comprueba respuesta `409` y mensaje genérico, por lo que falta verificar el nuevo texto y las opciones de salida. |
| AC-AUT-017 | Si la confirmación de contraseña no coincide con la contraseña, el campo se marca en rojo, se explica que los valores deben coincidir y no se crea una cuenta. | Regla y feedback acordados; falta verificar y automatizar el escenario. |
| AC-AUT-018 | Si falta el nombre, el formulario lo marca en rojo, explica que es obligatorio y no envía el registro. | Regla acordada; falta verificar feedback visual y automatizar el escenario. |
| AC-AUT-019 | Si falta el apellido, el campo se marca en rojo, se explica que es obligatorio y no se crea una cuenta. | Regla y feedback acordados; falta verificar y automatizar el escenario. |
| AC-AUT-020 | Si falta el email, el campo se marca en rojo, se explica que es obligatorio y no se envía el registro. | Regla y feedback acordados; falta verificar y automatizar el escenario. |
| AC-AUT-021 | Si el email no tiene formato válido, el campo se marca en rojo, se explica el error y no se envía el registro. | Regla y feedback acordados; falta verificar y automatizar el escenario. |
| AC-AUT-022 | Si la contraseña tiene menos de ocho caracteres, el campo se marca en rojo, se explica el mínimo y no se envía el registro. | Regla y feedback acordados; falta verificar y automatizar el escenario. |

## UC-AUT-02 — Iniciar sesión y renovar sesión

**Actor principal:** owner con cuenta activada.  
**Disparador:** envía email y contraseña, o realiza una acción protegida con el access token vencido.  
**Estado:** feedback de credenciales incorrectas acordado; renovación y su fallo por revisar.

**Precondiciones**
- Para autenticación: existe una cuenta activada.
- Para renovación: existe una sesión con access token vencido y refresh token vigente.

**Flujo principal**
1. El owner introduce email y contraseña.
2. El sistema valida credenciales y guarda los tokens recibidos.
3. El owner accede a una ruta protegida.
4. Si vence el access token, el cliente solicita refresh; el backend emite un access token y un refresh token nuevos, invalida el refresh anterior y el cliente reintenta la petición protegida sin perder la sesión.

**Alternativas y errores**
- A1. Email no registrado: informa que no existe una cuenta con ese email. Email registrado con contraseña incorrecta: informa que la contraseña es incorrecta. En ambos casos no autentica al usuario.
- A2. Cuenta no activada: bloquea el acceso, informa que la cuenta está desactivada y que se revise el correo; ofrece reenviar el mensaje. El cooldown es de 5 minutos para el primer reenvío, 15 para el segundo, 30 para el tercero y 60 minutos desde el cuarto en adelante. Mientras espera, el botón está deshabilitado y muestra el tiempo restante.
- A3. Refresh inválido o vencido al ejecutar una acción: elimina los tokens y muestra un modal que informa que la sesión venció. El modal permanece hasta que el usuario pulsa «Ir al login»; entonces navega al login. No repite indefinidamente la petición protegida.

**Postcondiciones**
- Éxito: el owner queda autenticado con credenciales vigentes.
- Error de autenticación/refresh: no se conserva una sesión inválida.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-AUT-005 | Credenciales válidas llevan al dashboard y guardan access token, refresh token y usuario. | Por validar; login cubierto dentro de E2E de autenticación. |
| AC-AUT-006 | Email no registrado y contraseña incorrecta producen mensajes distintos; ninguno inicia sesión ni permite entrar a rutas protegidas. | Regla acordada; el E2E actual prueba contraseña incorrecta tras recuperarla, pero no diferencia el email inexistente ni verifica ambos mensajes. |
| AC-AUT-007 | Una cuenta no activada no inicia sesión, recibe el aviso de revisar el correo y puede solicitar el reenvío sujeto a un cooldown de 5, 15, 30 y luego 60 minutos; mientras espera, el botón está deshabilitado y muestra el tiempo restante. | Regla acordada; falta verificar implementación y automatizar el intento de login y los reenvíos. |
| AC-AUT-008 | Access token expirado se renueva, se rota el refresh token, el refresh anterior queda inválido y se completa la petición protegida. | Regla acordada; `e2e/auth-refresh.local.spec.ts` cubre el camino de renovación; falta verificar el rechazo del token anterior. |
| AC-AUT-009 | Si una acción requiere refresh y este es rechazado, se eliminan los tokens y aparece el modal de sesión vencida; la aplicación navega al login solo después de que el usuario pulse «Ir al login», sin un bucle de reintentos. | Regla acordada; falta automatizar el escenario y comprobar el modal y su acción. |

## UC-AUT-03 — Recuperar contraseña

**Actor principal:** visitante que no puede iniciar sesión.  
**Disparador:** solicita recuperar contraseña.  
**Estado:** reglas principales acordadas; implementación y cobertura por verificar.

**Precondiciones**
- El visitante puede indicar el email asociado a su cuenta.

**Flujo principal**
1. El visitante solicita un enlace de recuperación.
2. Si el email está registrado, el sistema envía un enlace, confirma el envío e informa que el correo puede tardar aproximadamente cinco minutos; si no está registrado, informa que no existe una cuenta con ese email.
3. El visitante abre el enlace dentro de la hora posterior a su envío y establece una nueva contraseña de al menos 8 caracteres.
4. El sistema acepta el token una única vez y confirma la actualización.
5. El sistema invalida las sesiones abiertas; el visitante inicia sesión con la nueva contraseña.

**Alternativas y errores**
- A1. Email inexistente: informar que no hay una cuenta registrada con ese email y no enviar un enlace.
- A2. Cuenta no activada: informa que está desactivada, indica revisar el correo/spam y dirige al login para solicitar un nuevo código sujeto al cooldown; no envía un enlace de recuperación.
- A3. Enlace ausente, inválido, vencido o ya usado: no cambiar la contraseña; explicar que el enlace ya no sirve y ofrecer iniciar una nueva solicitud de recuperación.
- A4. Contraseña menor a ocho caracteres: marcar el campo en rojo y explicar el mínimo. Confirmación distinta: marcar el campo de confirmación en rojo y explicar que deben coincidir. En ambos casos no enviar el cambio ni modificar la contraseña actual.

**Postcondiciones**
- Éxito: la contraseña nueva autentica y la anterior deja de hacerlo.
- Error: la contraseña permanece sin cambios.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-AUT-010 | Un email inexistente recibe un mensaje explícito de que no hay una cuenta registrada; no se envía un enlace. Un email registrado recibe confirmación de envío y aviso de que puede tardar aproximadamente cinco minutos. | Decisión acordada; la respuesta revela si el email tiene cuenta. Falta verificar ambos resultados en E2E. |
| AC-AUT-011 | El enlace, válido durante una hora desde su envío y de un solo uso, permite establecer una contraseña de al menos ocho caracteres sin requisitos de composición, con confirmación coincidente; la nueva sirve y la anterior no. | Vigencia, uso único, mínimo, composición y confirmación acordados; el E2E local confirma que el enlace usado es rechazado. La interfaz aún anuncia 30 minutos. |
| AC-AUT-012 | Un enlace ausente, inválido, vencido o ya usado no cambia la contraseña; la interfaz explica que el enlace ya no sirve y permite iniciar una nueva solicitud. | Regla acordada; sin automatización identificada. |
| AC-AUT-015 | Si la cuenta está pendiente de activación, no se envía enlace de recuperación; se informa que está desactivada y se orienta a revisar el correo o solicitar un nuevo código desde login. | Regla acordada; falta verificar y automatizar el escenario. |
| AC-AUT-016 | Si la confirmación no coincide con la nueva contraseña, el campo se marca en rojo, se explica el error, el cambio no se envía y la contraseña anterior permanece válida. | Regla y feedback acordados; falta verificar y automatizar el escenario. |
| AC-AUT-023 | Si la contraseña nueva tiene menos de ocho caracteres, el campo se marca en rojo, se explica el mínimo y el cambio no se envía. | Regla y feedback acordados; falta verificar y automatizar el escenario. |
| AC-AUT-024 | Al cambiar la contraseña correctamente, se invalidan todas las sesiones abiertas y el usuario debe iniciar sesión con la nueva contraseña. | Regla acordada; el E2E actual conserva un access token antiguo válido (200) y el refresh token devuelve 500 en vez de ser invalidado. |

## UC-AUT-04 — Cerrar sesión

**Actor principal:** owner autenticado.  
**Disparador:** selecciona «Cerrar sesión».  
**Estado:** éxito y falla de revocación acordados; backend de logout no está conectado al frontend.

**Precondiciones**
- El owner tiene una sesión iniciada.

**Flujo principal**
1. El owner selecciona «Cerrar sesión».
2. El sistema solicita al backend revocar el refresh token de la sesión actual.
3. El frontend elimina las credenciales locales y los datos de sesión.
4. El sistema dirige al login y ya no permite acceder a rutas protegidas sin autenticación.

**Alternativas y errores**
- A1. La revocación en backend falla: se mantienen las credenciales y la sesión local, se informa que el cierre no se completó y se permite reintentar; el usuario no es enviado al login.

**Postcondiciones**
- Éxito: la sesión actual no puede renovarse y el cliente queda en login.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-AUT-025 | Cerrar sesión revoca el refresh token actual, elimina las credenciales y los datos locales de sesión, y lleva al login; una ruta protegida requiere autenticarse de nuevo. | Regla acordada; el E2E elimina localmente, pero el refresh anterior aún responde 200, por lo que la revocación no está implementada. |
| AC-AUT-026 | Si falla la revocación del refresh token, la aplicación conserva las credenciales y la sesión local, informa que el cierre no se completó y permite reintentar sin navegar al login. | Regla acordada; falta verificar y automatizar el escenario. |

## UC-HUE-01 — Consultar y buscar huéspedes del owner

**Actor principal:** owner.  
**Disparador:** abre «Inquilinos» o ejecuta una búsqueda.  
**Estado:** acceso de solo lectura acordado; detalle de filtros por validar.

**Precondiciones**
- El owner está autenticado.
- Para que un huésped aparezca, tuvo al menos una estadía en un complejo del owner.

**Flujo principal**
1. El sistema lista los huéspedes asociados a estadías del owner.
2. El owner puede buscar por documento o por nombre/apellido.
3. El owner puede abrir el historial de clasificaciones de un huésped.

**Alternativas y errores**
- A1. Sin resultados: informar que no se encontraron huéspedes con los filtros o que aún no hay historial.
- A2. Un huésped de otro owner, sin estadía asociada, no debe exponerse por ID, documento ni búsqueda contextual.
- A3. El owner no edita el perfil desde esta pantalla. La edición durante check-in pertenece al caso de uso de suplantación, diferido a la etapa de estadías.

**Postcondiciones**
- La consulta no modifica datos del huésped ni su historial.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-HUE-001 | La lista incluye huéspedes con estadías en complejos del owner autenticado, incluidas las retroactivas sin reserva, y excluye huéspedes sin vínculo con sus complejos. | Regla acordada; E2E real falla porque el query backend exige una reserva asociada para encontrar al huésped de una estadía retroactiva. |
| AC-HUE-002 | Un fragmento parcial del documento filtra huéspedes cuyo documento contiene ese fragmento. | Regla acordada; E2E de UI pasa con API simulada. |
| AC-HUE-003 | Limpiar filtros elimina los criterios y vuelve a mostrar la lista completa de huéspedes permitidos para el owner. | Regla acordada; E2E de UI pasa con API simulada. |
| AC-HUE-004 | Ver clasificaciones presenta puntaje, comentario y fecha; si no existen clasificaciones, muestra un mensaje indicando que aún no hay ninguna. | Regla acordada; E2E de UI cubre clasificación y estado vacío con API simulada. |
| AC-HUE-005 | No se ofrece edición global del perfil; los cambios durante check-in se verifican en el caso futuro de suplantación. | Acordado / diferido. |
| AC-HUE-006 | Una palabra ingresada busca en nombre o apellido; dos palabras buscan la combinación de nombre y apellido. | Regla acordada; E2E de UI comprueba búsqueda por nombre completo con API simulada. |

## UC-COM-01 — Crear y consultar complejos

**Actor principal:** owner.  
**Disparador:** crea un complejo o abre la lista de complejos.  
**Estado:** ubicación obligatoria y descripción opcional acordadas; otros detalles del flujo por validar.

**Precondiciones**
- El owner está autenticado.
- El complejo tiene nombre, dirección escrita y coordenadas de un punto confirmado en el mapa.

**Flujo principal**
1. El owner ingresa el nombre y la dirección, y selecciona y confirma un punto del mapa.
2. Puede agregar una descripción opcional y editar la dirección sugerida.
3. El sistema guarda el complejo asociado al owner.
4. El owner ve sus complejos en la lista.

**Alternativas y errores**
- A1. Si falta el nombre, la dirección o el punto del mapa: el formulario no se envía, marca en rojo el dato faltante y explica que es obligatorio.
- A2. Nombre duplicado para el mismo owner, ignorando mayúsculas/minúsculas y espacios al inicio/final: se rechaza. Los espacios internos se conservan; agregar texto, como «2», crea un nombre distinto. Se sugiere un nombre alternativo disponible que el owner puede aceptar o editar.
- A3. Si la dirección no aparece en las sugerencias, el owner puede conservarla escrita manualmente y elegir el punto en el mapa; ambos datos siguen siendo obligatorios.
- A4. El nombre ya existe bajo otro owner: se permite crear el complejo, ya que la unicidad se aplica por propietario.

**Postcondiciones**
- Éxito: complejo persistido y visible para su owner.
- Error: no se crea un registro parcial ni se asocian coordenadas no confirmadas.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-COM-001 | Un complejo con nombre, dirección y punto confirmado en el mapa se crea y aparece en la lista del owner, con o sin descripción. | Ubicación obligatoria y descripción opcional acordadas; E2E integrado crea complejos desde interfaz, falta comprobar ambos datos en todos los caminos. |
| AC-COM-002 | La dirección puede escribirse manualmente aunque no aparezca en sugerencias; las coordenadas del mapa deben confirmarse antes de persistirse y ninguno de los dos datos puede faltar. | Regla acordada; E2E nuevos reproducen que el frontend envía solicitudes incompletas y `ComplexRequestValidationTest` detecta que el backend acepta coordenadas ausentes. |
| AC-COM-003 | No se permite guardar un complejo con el mismo nombre que otro del mismo owner, aunque cambie el uso de mayúsculas o tenga espacios al inicio/final; los espacios internos se conservan y nombres con texto adicional, como «Costa Azul 2», son distintos. La interfaz sugiere un nombre disponible que puede aceptarse o editarse. | Regla y sugerencia acordadas; falta verificar el valor propuesto y que el owner pueda aceptarlo o editarlo. |
| AC-COM-004 | El listado del owner autenticado contiene solo sus complejos y excluye complejos de otros owners. | Regla acordada; falta un E2E de aislamiento entre owners. |
| AC-COM-012 | Si falta la dirección o el punto del mapa, el formulario marca el dato faltante en rojo, explica que es obligatorio y no crea el complejo. | Regla y feedback acordados; falta verificar y automatizar ambos escenarios. |
| AC-COM-013 | Dos owners diferentes pueden crear complejos con el mismo nombre; la duplicidad se valida únicamente dentro de los complejos del owner que crea. | Regla acordada; falta verificar y automatizar el escenario. |
| AC-COM-014 | Si falta el nombre del complejo, el campo se marca en rojo, explica que es obligatorio y no crea el complejo. | Regla y feedback acordados; falta verificar y automatizar el escenario. |

## UC-COM-02 — Editar un complejo

**Actor principal:** owner del complejo.  
**Disparador:** selecciona editar en un complejo existente.  
**Estado:** brecha de producto; decisión aprobada, comportamiento pendiente de diseño e implementación.

**Precondiciones**
- El complejo existe y pertenece al owner autenticado.
- El complejo no está archivado.

**Flujo principal propuesto**
1. El owner abre el formulario de edición.
2. El sistema carga nombre, dirección, coordenadas y descripción actuales.
3. El owner modifica uno o más campos y guarda.
4. Mientras guarda, el frontend muestra un loader y bloquea envíos duplicados.
5. El sistema valida el nombre y exige que estén presentes tanto la dirección como las coordenadas del mapa; conserva los vínculos asociados y muestra un modal de éxito.
6. Al cerrar el modal, el owner vuelve a la lista de complejos.

**Alternativas y errores por definir**
- Nombre duplicado dentro de los complejos del owner: rechaza el duplicado y ofrece una sugerencia disponible que el owner puede aceptar o editar.
- Complejo inexistente, archivado o perteneciente a otro owner.
- Cambio de coordenadas/dirección durante un error de geocodificación.
- Error de servidor/red al guardar: conserva los cambios, informa el fallo y permite reintentar.
- Si existen cambios sin guardar, cancelar muestra una confirmación con opciones para descartarlos y volver a la lista, o continuar editando.

**Postcondiciones propuestas**
- Éxito: campos editables actualizados; IDs y asociaciones de departamentos e historial permanecen.
- Error/cancelación: el estado persistido no cambia.

| Criterio | Resultado verificable | Estado |
|---|---|---|
| AC-COM-005 | Owner autorizado edita nombre, ubicación/dirección, coordenadas y descripción, incluso con reservas futuras o estadías en curso; departamentos, reservas y estadías conservan sus vínculos al mismo complejo. | Regla acordada; pendiente de implementación y revisión de alternativos. |
| AC-COM-006 | Si el nuevo nombre está duplicado dentro de los complejos del owner, no se guarda; se ofrece un nombre alternativo disponible que el owner puede aceptar o editar. | Regla acordada; falta verificar y automatizar la sugerencia durante edición. |
| AC-COM-007 | Al guardar con éxito aparece un modal de confirmación y, al cerrarlo, el owner vuelve a la lista de complejos. | Experiencia de éxito acordada; pendiente de implementación y automatización. |
| AC-COM-015 | Al editar, si falta la dirección o el punto del mapa, el dato faltante se marca en rojo y se explica que es obligatorio; no se guarda y el complejo conserva los valores anteriores. | Regla y feedback acordados; falta verificar y automatizar el escenario. |
| AC-COM-016 | Un owner no puede editar un complejo perteneciente a otro owner. | Regla de propiedad observada; falta confirmar y automatizar el escenario. |
| AC-COM-017 | Si hay cambios sin guardar y el owner cancela, aparece una confirmación; descartar vuelve a la lista sin persistir y continuar editando mantiene el formulario abierto. | Regla acordada; falta implementar y automatizar ambas opciones. |
| AC-COM-018 | Durante el guardado, se muestra un loader y se impiden envíos duplicados hasta recibir respuesta. | Regla acordada; falta implementar y automatizar el escenario. |
| AC-COM-019 | Si el servidor o la red impiden guardar, el formulario conserva los cambios, informa el error y permite reintentar; el complejo persistido no cambia. | Regla acordada; falta implementar y automatizar el escenario. |

## UC-COM-03 — Archivar un complejo

**Actor principal:** owner del complejo.  
**Disparador:** selecciona archivar un complejo.  
**Estado:** brecha de producto; comportamiento base acordado.

**Precondiciones**
- El complejo existe y pertenece al owner autenticado.
- No tiene reservas activas ni estadías en curso.

**Flujo principal propuesto**
1. El sistema comprueba que no haya actividad vigente.
2. Si el complejo tiene departamentos asociados, el sistema explica que también se archivarán y pregunta si el owner quiere continuar con el archivo conjunto; si no tiene departamentos, solicita confirmar el archivo del complejo.
3. Si confirma, el sistema archiva el complejo y, cuando corresponda, sus departamentos; los quita de la operación diaria y conserva registros y relaciones históricas.
4. Si el owner no quiere archivar los departamentos, el archivo se cancela y la interfaz lo guía a editar el complejo para cambiar sus propios datos, manteniendo asociados los departamentos.

**Alternativas y errores**
- A1. Hay reserva activa o estadía en curso: bloquear archivo e informar el motivo.
- A2. El owner no acepta archivar los departamentos: no se archiva ni el complejo ni sus departamentos; se ofrece continuar en la edición del complejo.
- A3. El owner cancela la confirmación: no realizar cambios.
- A4. Complejo inexistente o de otro owner: rechazar la operación sin revelar datos ajenos.

**Postcondiciones propuestas**
- Confirmación conjunta: complejo y departamentos archivados, no seleccionables para nuevas operaciones; historial preservado.
- Conservación/cancelación: complejo y departamentos permanecen activos; el owner puede editar los datos del complejo.

| Criterio | Resultado verificable | Estado |
|---|---|---|
| AC-COM-008 | Archivo bloqueado ante cualquier reserva activa o estadía en curso. | Acordado; la definición de estados exactos se alineará con los casos de reservas/estadías. |
| AC-COM-009 | Antes de archivar, se informa que el archivo incluye los departamentos asociados y se solicita confirmación explícita. | Acordado; brecha de producto. |
| AC-COM-010 | Si confirma, complejo y departamentos quedan archivados sin borrar sus reservas, estadías ni relaciones históricas; no aparecen en nuevas operaciones. | Acordado; brecha de producto. |
| AC-COM-011 | Si no confirma el archivo conjunto, no se archiva ningún registro y se ofrece editar nombre/ubicación/descripción del complejo manteniendo sus departamentos asociados. | Acordado; brecha de producto. |

## UC-DEP-01 — Crear y editar un departamento

**Actor principal:** owner.  
**Disparador:** guarda un nuevo departamento o edita uno propio.  
**Estado:** reglas principales de campos acordadas; hay brechas de validación e historial por resolver, y señas quedan para el dominio de reservas.

**Precondiciones**
- El owner está autenticado y tiene un complejo propio.
- Para edición, el departamento existe, no está archivado y pertenece al owner.

**Flujo principal**
1. El owner ingresa o modifica datos del departamento y selecciona un complejo.
2. El formulario inicia con una habitación. El sistema valida campos requeridos, nombre único por complejo y que el departamento tenga al menos una habitación.
3. El sistema guarda y actualiza la lista.

**Alternativas y errores**
- A1. No hay complejo: no se puede crear y se ofrece ir a la gestión de complejos.
- A2. Nombre duplicado en el complejo: rechazar y señalar el nombre.
- A3. El departamento tiene reservas activas o una estadía en curso: no se permite moverlo.
- A4. El departamento conserva solo reservas/estadías históricas: se permite moverlo, pero las operaciones anteriores siguen atribuidas al complejo donde ocurrieron.
- A5. Datos inválidos: mostrar errores junto a los campos afectados.

**Postcondiciones**
- Éxito: departamento asociado a un complejo propio, sin perder su identidad.
- Error: no se guarda una configuración parcial.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-DEP-001 | Crear requiere complejo, nombre y demás campos obligatorios, al menos una habitación, precio positivo de hasta dos decimales y superficie mayor que cero; el departamento aparece en la lista del owner. | Nombre, mínimos y precisión acordados; UI y E2E existentes por revisar. |
| AC-DEP-002 | No se permite guardar otro departamento con el mismo nombre dentro del complejo después de recortar espacios al inicio/final; diferencias de mayúsculas/minúsculas se consideran nombres distintos y los espacios internos se conservan. | Regla acordada; la implementación actual es más restrictiva e ignora mayúsculas; tests a revisar. |
| AC-DEP-003 | Editar carga valores actuales, muestra modo edición, permite cancelar y confirma éxito; sus cambios se reflejan. | Acordado en interacciones previas; E2E y unitarias existentes. |
| AC-DEP-004 | Solo se permite mover el departamento sin reservas activas ni estadía en curso; las relaciones históricas siguen atribuidas al complejo original. | Regla acordada; la implementación actual bloquea cualquier relación y no preserva la atribución original, por lo que requiere cambios antes de automatizar el criterio. |
| AC-DEP-011 | El campo inicia con una habitación; cero no es seleccionable. Si se ingresa un valor menor que uno, el campo se marca en rojo, explica el mínimo y no permite crear ni guardar el departamento. | Regla, valor inicial y feedback acordados; backend/frontend actuales solo validan presencia, falta implementar/verificar el mínimo. |
| AC-DEP-012 | Un precio por noche igual a cero o negativo marca el campo en rojo, explica que debe ser mayor que cero y no permite crear ni guardar el departamento. | Regla y feedback acordados; el frontend aplica límite, el backend no, y falta probar ambos niveles. |
| AC-DEP-013 | Una superficie igual a cero o negativa marca el campo en rojo, explica que debe ser mayor que cero y no permite crear ni guardar el departamento. | Regla y feedback acordados; UI y backend actuales solo verifican presencia, falta implementar/verificar el mínimo. |
| AC-DEP-014 | Una cantidad fraccionaria de habitaciones se rechaza; el campo se marca en rojo, explica que solo se aceptan enteros y no permite crear ni guardar. | Regla y feedback acordados; falta verificar y automatizar el escenario. |
| AC-DEP-015 | Una superficie positiva con decimales, como 42,5 m², se acepta al crear y editar un departamento. | Regla acordada; falta verificar que frontend/backend preserven decimales. |
| AC-DEP-016 | Un precio con más de dos cifras decimales se marca en rojo, explica la precisión máxima y no permite crear ni guardar el departamento. | Regla y feedback acordados; falta verificar y automatizar el escenario. |
| AC-DEP-017 | Si falta el nombre del departamento, el campo se marca en rojo, explica que es obligatorio y no permite crear ni guardar. | Regla acordada; feedback transversal acordado; falta verificar y automatizar el escenario. |

## UC-DEP-02 — Pausar y reactivar un departamento

**Actor principal:** owner.  
**Disparador:** pausa o reactiva un departamento.  
**Estado:** regla acordada y comportamiento implementado.

**Precondiciones**
- El departamento pertenece al owner y no está archivado.
- Para pausar, no hay una estadía activa que ocupe el departamento.

**Flujo principal**
1. El owner solicita pausar el departamento.
2. El sistema informa cuántas reservas futuras vigentes hay y pide confirmación.
3. Si confirma, el sistema impide nuevas reservas para el departamento, conserva y señala las ya registradas.
4. El owner puede reactivarlo posteriormente.

**Alternativas y errores**
- A1. Hay estadía activa: no pausar y explicar que está ocupado.
- A2. El owner cancela: mantener el estado actual.
- A3. Error del servidor: mostrar el motivo y conservar el estado anterior.

**Postcondiciones**
- Pausado: no disponible para nuevas reservas, sin cancelar reservas existentes.
- Reactivado: vuelve a estar disponible según sus demás condiciones.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-DEP-005 | Advertencia identifica reservas futuras antes de pausar y cancelar conserva el estado. | Acordado; E2E existente. |
| AC-DEP-006 | Pausa bloquea nuevas operaciones, no elimina reservas futuras y no se permite con estadía activa. | Acordado; E2E/API debe asegurar casos de bloqueo. |
| AC-DEP-007 | Reactivar recupera disponibilidad y no altera el historial. | Acordado; E2E existente. |

## UC-DEP-03 — Archivar un departamento

**Actor principal:** owner.  
**Disparador:** solicita quitar un departamento de la operación diaria.  
**Estado:** regla acordada y comportamiento implementado.

**Precondiciones**
- El departamento pertenece al owner y no está archivado.
- No existen reservas pendientes/confirmadas, check-in sin completar ni estadía en curso.

**Flujo principal**
1. El owner solicita archivar.
2. El sistema rechaza la operación si hay actividad vigente.
3. Si no la hay, archiva sin borrar reservas, huéspedes ni relaciones históricas.
4. El departamento desaparece de listas y selectores para nuevas operaciones.

**Alternativas y errores**
- A1. Una reserva activa o estadía en curso impide archivar; informar qué condición falta.
- A2. Cancelar la operación conserva el departamento.
- A3. No se encuentra el departamento o pertenece a otro owner: rechazar.

**Postcondiciones**
- Éxito: departamento no disponible para nuevas operaciones e historial intacto.
- Error/cancelación: departamento permanece operativo sin modificación.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-DEP-008 | Reservas activas o estadía en curso bloquean el archivo. | Acordado; E2E de reserva activa y servicio backend. |
| AC-DEP-009 | Solo historial permite archivar; historial queda consultable y el ID archivado no admite nuevas reservas. | Acordado; E2E existente. |
| AC-DEP-010 | Departamento archivado deja de aparecer en lista/selectores operativos. | Acordado; E2E existente. |

## UC-RES-01 — Crear una reserva con fecha válida

**Actor principal:** owner.  
**Disparador:** envía el formulario de una reserva nueva.  
**Estado:** regla de fecha de check-in acordada; otros límites y reglas del ciclo de reserva quedan por especificar.

**Precondiciones**
- El owner está autenticado y selecciona un departamento propio disponible.
- La fecha de hoy se determina en la zona local del dispositivo del owner.

**Flujo principal**
1. El owner ingresa los datos requeridos y elige una fecha de check-in de hoy o posterior.
2. Completa la salida y demás datos de la reserva según las reglas pendientes de este dominio.
3. Envía el formulario y el sistema crea la reserva si las validaciones están satisfechas.

**Alternativas y errores**
- A1. Check-in anterior a la fecha local del dispositivo: marcar el campo de fecha en rojo, explicar que no se crean reservas con fechas pasadas y bloquear el envío; la llegada pasada se registra mediante el flujo de estadía retroactiva.

**Postcondiciones**
- Éxito: la reserva queda creada para el departamento seleccionado.
- Error: no se persiste una reserva con check-in anterior a hoy.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-RES-001 | Una fecha de check-in anterior al día local del dispositivo se rechaza en frontend y backend; la UI marca la fecha en rojo, explica la regla y no envía la reserva. | Regla acordada; falta especificar cómo el backend recibe la zona del dispositivo antes de automatizar el criterio de servidor. |

## Pendientes antes de crear pruebas de contrato

1. Revisar y aprobar el borrador completo de identidad, huéspedes, complejos y departamentos; las decisiones ya conversadas aún no se consideran contrato hasta esa revisión.
2. Verificar que el backend asigne solo rol Owner en el registro y aplique autorización por owner a cada recurso.
3. Alinear los estados exactos de reservas/estadías que bloquean movimientos y archivos con los casos de uso de esos dominios.
4. Registrar como brechas técnicas la edición/archivo de complejos, la validación de departamentos y el movimiento de departamentos con preservación de su complejo histórico; no alterar código funcional sin autorización.
5. Mantener el flujo de suplantación de identidad para la etapa de check-in, como indicó el propietario.
6. Completar la matriz `REQ/UC/AC → componente/API → TC` después de acordar los dominios restantes.