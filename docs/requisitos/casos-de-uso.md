# Casos de uso — Nido Sereno

**Estado:** borrador colaborativo; falta revisión del propietario antes de usarlo como contrato de pruebas.  
**Versión:** 0.7 — 11 de diciembre de 2026

**Alcance de esta entrega:** identidad, huéspedes, complejos, departamentos —incluida la condición operativa—, ciclo parcial de reservas y casos de check-in con diferencia de huéspedes/llegada anticipada, pagos, atención de check-out vencido, extensión y administración de estadías retroactivas; también incluye el ordenamiento de los listados. Los demás flujos de estadías, paneles, administración y tutorial se agregarán en etapas posteriores.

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
- A3. Si el visitante ingresa un código vencido tras una hora, el sistema no activa la cuenta: invalida ese código, envía automáticamente uno nuevo sin aplicar la espera progresiva de reenvío y comunica que venció y fue reenviado. La verificación antiabuso sí se respeta; el envío automático cuenta para la progresión del próximo reenvío manual. Volver a enviar el mismo código vencido no genera otro correo. Un código incorrecto tampoco activa la cuenta; al quinto error dirigido a la misma cuenta dentro de cinco minutos se pausan las verificaciones de esa cuenta durante cinco minutos, sin importar el dispositivo o la red y sin invalidar el código vigente.
- A4. Si el proveedor confirma un fallo de envío, la cuenta se conserva desactivada, se informa el problema y se ofrece reenviar el código sujeto al cooldown progresivo normal. Si el proveedor aceptó el mensaje, se informa que la entrega puede tardar aproximadamente cinco minutos y no se presenta la demora como fallo.

**Postcondiciones**
- Éxito: existe una cuenta activada; el usuario vuelve al login y aún no tiene una sesión iniciada automáticamente.
- Error: un email duplicado no crea otra cuenta; ante un fallo confirmado de correo, la cuenta queda desactivada y puede recuperarse mediante reenvío. Un código inválido no activa la cuenta.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-AUT-001 | El registro público crea un owner y no asigna roles administrativos; exige nombre, apellido, email válido y una contraseña de al menos ocho caracteres sin requisitos de composición, con su confirmación coincidente. | Campos requeridos, formato de email, rol, mínimo, composición y confirmación acordados; validar asignación real del backend. |
| AC-AUT-002 | Un registro válido envía al correo un código numérico de seis dígitos, válido durante una hora desde su envío; informa que el mensaje puede tardar aproximadamente cinco minutos. La cuenta no puede iniciar sesión hasta que el código vigente se ingrese y quede activada. Cada reenvío invalida el código anterior. Al activar, el sistema confirma el resultado y vuelve al login sin iniciar sesión automáticamente. | `auth-workflow.local.spec.ts` valida registro, activación, cooldown real inicial y expiración/reemplazo por HTTP. `auth.spec.ts` cubre interfaz bajo APIs simuladas: 10/10. |
| AC-AUT-003 | Si el email pertenece a una cuenta pendiente, no se crea otra; se informa que está pendiente, se indica revisar correo/spam y se permite solicitar el reenvío desde Login o Activar cuenta. El botón permanece deshabilitado y muestra el tiempo restante según la espera progresiva. | `auth.spec.ts` comprueba ambas interfaces con API simulada; el flujo real de Login y Activar cuenta comprueba el cooldown inicial (1/1 cada uno). |
| AC-AUT-004 | Si se ingresa un código vencido, no activa la cuenta: invalida ese código, envía uno nuevo automáticamente sin esperar el cooldown progresivo, muestra el motivo y el tiempo para el próximo reenvío manual, y cuenta el envío para el siguiente escalón. La pausa antiabuso sigue bloqueando la verificación; repetir el código vencido no provoca otro envío. Cinco errores de una cuenta en cinco minutos pausan sus verificaciones durante cinco minutos. | `ActivationWorkflowTest` 10/10 cubre expiración, envío único, progresión 5/15/30/60, rechazo previo al cooldown y pausa antiabuso; `auth-workflow.local.spec.ts` verifica expiración real, código antiguo rechazado y nuevo aceptado **1/1**; `auth.spec.ts` comprueba el mensaje/contador con API simulada. |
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
- A2. Cuenta no activada: bloquea el acceso, informa que la cuenta está desactivada y que se revise el correo; ofrece solicitar el reenvío desde Login y Activar cuenta. El cooldown manual es de 5 minutos para el primer reenvío, 15 para el segundo, 30 para el tercero y 60 minutos desde el cuarto en adelante. Mientras espera, el botón está deshabilitado y muestra el tiempo restante.
- A3. Refresh inválido o vencido al ejecutar una acción: elimina los tokens y muestra un modal que informa que la sesión venció. El modal permanece hasta que el usuario pulsa «Ir al login»; entonces navega al login. No repite indefinidamente la petición protegida.

**Postcondiciones**
- Éxito: el owner queda autenticado con credenciales vigentes.
- Error de autenticación/refresh: no se conserva una sesión inválida.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-AUT-005 | Credenciales válidas llevan al dashboard y guardan access token, refresh token y usuario. | Por validar; login cubierto dentro de E2E de autenticación. |
| AC-AUT-006 | Email no registrado y contraseña incorrecta producen mensajes distintos; ninguno inicia sesión ni permite entrar a rutas protegidas. | Regla acordada; el E2E actual prueba contraseña incorrecta tras recuperarla, pero no diferencia el email inexistente ni verifica ambos mensajes. |
| AC-AUT-007 | Una cuenta no activada no inicia sesión, recibe el aviso de revisar el correo y puede solicitar el reenvío desde Login o Activar cuenta sujeto a un cooldown de 5, 15, 30 y luego 60 minutos; mientras espera, el botón está deshabilitado y muestra el tiempo restante. | `auth.spec.ts` verifica ambas interfaces con API simulada; `auth-workflow.local.spec.ts` verifica el cooldown inicial real en Login y Activar cuenta. La secuencia de servicio está cubierta por `ActivationWorkflowTest`; no se esperó en tiempo real para reenvíos posteriores. |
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
**Estado:** alcance de acceso aprobado; historial retroactivo y aislamiento por owner verificados; filtros de nombre y clasificaciones reales aún pendientes.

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
| AC-HUE-001 | La lista incluye huéspedes con estadías en complejos del owner autenticado, incluidas las retroactivas sin reserva, y excluye huéspedes sin vínculo con sus complejos. | `TenantRepositoryTest` 1/1 verifica estadía retroactiva, reserva normal y aislamiento por owner; E2E real de historial retroactivo 1/1 (6-dic). |
| AC-HUE-002 | Un fragmento parcial del documento filtra huéspedes cuyo documento contiene ese fragmento. | `TenantRepositoryTest` 1/1 verifica la consulta parcial; E2E real de historial 1/1 encuentra un huésped retroactivo usando un fragmento del documento. |
| AC-HUE-003 | Limpiar filtros elimina los criterios y vuelve a mostrar la lista completa de huéspedes permitidos para el owner. | Regla acordada; E2E de UI pasa con API simulada. |
| AC-HUE-004 | Ver clasificaciones presenta puntaje, comentario y fecha; si no existen clasificaciones, muestra un mensaje indicando que aún no hay ninguna. | Regla acordada; E2E de UI cubre clasificación y estado vacío con API simulada. |
| AC-HUE-005 | No se ofrece edición global del perfil; los cambios durante check-in se verifican en el caso futuro de suplantación. | Acordado / diferido. |
| AC-HUE-006 | Una palabra ingresada busca en nombre o apellido; dos palabras buscan la combinación de nombre y apellido. | `TenantRepositoryTest` 1/1 verifica término único en nombre/apellido y combinación; E2E de UI comprueba el nombre completo con API simulada. |

## UC-COM-01 — Crear y consultar complejos

**Actor principal:** owner.  
**Disparador:** crea un complejo o abre la lista de complejos.  
**Estado:** dirección escrita, punto confirmado y descripción opcional acordados; creación manual y validaciones de ambos datos verificadas en E2E local.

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
| AC-COM-001 | Un complejo con nombre, dirección y punto confirmado en el mapa se crea y aparece en la lista del owner, con o sin descripción. | E2E dirigido de dirección manual más punto confirmado 1/1; suite frontend completa 195/195. |
| AC-COM-002 | La dirección puede escribirse manualmente aunque no aparezca en sugerencias; las coordenadas del mapa deben confirmarse antes de persistirse y ninguno de los dos datos puede faltar. | `ComplexRequestValidationTest` 2/2 y E2E dirigido 5/5; incluye rechazo API 400 por coordenadas nulas. |
| AC-COM-003 | No se permite guardar un complejo con el mismo nombre que otro del mismo owner, aunque cambie el uso de mayúsculas o tenga espacios al inicio/final; los espacios internos se conservan y nombres con texto adicional, como «Costa Azul 2», son distintos. La interfaz sugiere un nombre disponible que puede aceptarse o editarse. | `ComplexServiceTest` comprueba el rechazo y la sugerencia al crear/editar; `ComplexesComponent.spec.ts` comprueba aceptar la sugerencia en edición. E2E de duplicados pendiente. |
| AC-COM-004 | El listado del owner autenticado contiene solo sus complejos y excluye complejos de otros owners. | Regla acordada; falta un E2E de aislamiento entre owners. |
| AC-COM-012 | Si falta el nombre, la dirección o el punto del mapa, el formulario marca el dato faltante en rojo, explica que es obligatorio y no crea el complejo. | E2E dirigido 3/3 verifica cada bloqueo y feedback rojo; los casos sin dirección/punto comprueban ausencia de POST. Suite frontend completa 195/195. |
| AC-COM-013 | Dos owners diferentes pueden crear complejos con el mismo nombre; la duplicidad se valida únicamente dentro de los complejos del owner que crea. | Regla acordada; falta verificar y automatizar el escenario. |
| AC-COM-014 | Si falta el nombre del complejo, el campo se marca en rojo, explica que es obligatorio y no crea el complejo. | E2E dirigido 1/1 verifica feedback rojo y ausencia de POST. |

## UC-COM-02 — Editar un complejo

**Actor principal:** owner del complejo.  
**Disparador:** selecciona editar en un complejo existente.  
**Estado:** implementado localmente; pruebas focales frontend y backend aprobadas, E2E del flujo pendiente.

**Precondiciones**
- El complejo existe y pertenece al owner autenticado.
- El complejo no está archivado.

**Flujo principal**
1. El owner abre el formulario de edición.
2. El sistema carga nombre, dirección, coordenadas y descripción actuales.
3. El owner modifica uno o más campos y guarda.
4. Mientras guarda, el frontend muestra un loader y bloquea envíos duplicados.
5. El sistema valida el nombre y exige que estén presentes tanto la dirección como las coordenadas confirmadas del mapa; actualiza el mismo complejo sin reemplazar sus departamentos ni sus relaciones y muestra un modal de éxito.
6. Al cerrar el modal, el owner vuelve a la lista de complejos.

**Alternativas y errores**
- Nombre duplicado dentro de los complejos del owner: rechaza el duplicado y ofrece una sugerencia disponible que el owner puede aceptar o editar.
- Complejo inexistente, archivado o perteneciente a otro owner.
- Cambio de coordenadas/dirección durante un error de geocodificación.
- Error de servidor/red al guardar: conserva los cambios, informa el fallo y permite reintentar.
- Si existen cambios sin guardar, cancelar muestra una confirmación con opciones para descartarlos y volver a la lista, o continuar editando.

**Postcondiciones**
- Éxito: campos editables actualizados; IDs y asociaciones de departamentos e historial permanecen.
- Error/cancelación: el estado persistido no cambia.

| Criterio | Resultado verificable | Estado |
|---|---|---|
| AC-COM-005 | Owner autorizado edita nombre, ubicación/dirección, coordenadas y descripción, incluso con reservas futuras o estadías en curso; departamentos, reservas y estadías conservan sus vínculos al mismo complejo. | Implementado; `ComplexServiceTest` comprueba la conservación de ID, propietario y departamentos, y que una edición no queda bloqueada por actividad. |
| AC-COM-006 | Si el nuevo nombre está duplicado dentro de los complejos del owner, no se guarda; se ofrece un nombre alternativo disponible que el owner puede aceptar o editar. | Implementado; `ComplexServiceTest` verifica sugerencia disponible y `ComplexesComponent.spec.ts` la aceptación durante la edición. |
| AC-COM-007 | Al guardar con éxito aparece un modal de confirmación y, al cerrarlo, el owner vuelve a la lista de complejos. | Implementado; `ComplexesComponent.spec.ts` verifica modal de éxito y cierre. |
| AC-COM-015 | Al editar, si falta la dirección o el punto del mapa, el dato faltante se marca en rojo y se explica que es obligatorio; no se guarda y el complejo conserva los valores anteriores. | Implementado; `ComplexesComponent.spec.ts` verifica que la edición inválida no envía la solicitud. |
| AC-COM-016 | Un owner no puede editar un complejo perteneciente a otro owner. | Implementado y probado en `ComplexServiceTest`; el servicio valida la propiedad antes de actualizar. |
| AC-COM-017 | Si hay cambios sin guardar y el owner cancela, aparece una confirmación; descartar vuelve a la lista sin persistir y continuar editando mantiene el formulario abierto. | Implementado y probado en `ComplexesComponent.spec.ts`. |
| AC-COM-018 | Durante el guardado, se muestra un loader y se impiden envíos duplicados hasta recibir respuesta. | Implementado y probado; el segundo envío se bloquea mientras la solicitud está pendiente. |
| AC-COM-019 | Si el servidor o la red impiden guardar, el formulario conserva los cambios, informa el error y permite reintentar; el complejo persistido no cambia. | Implementado y probado en `ComplexesComponent.spec.ts`. |

## UC-COM-03 — Archivar un complejo

**Actor principal:** owner del complejo.  
**Disparador:** selecciona archivar un complejo.  
**Estado:** implementado localmente; pruebas focales frontend y backend aprobadas, E2E del flujo pendiente.

**Precondiciones**
- El complejo existe y pertenece al owner autenticado.
- No tiene reservas activas ni estadías en curso.

**Flujo principal**
1. El owner solicita archivar el complejo y el servidor comprueba que no haya actividad vigente en sus departamentos.
2. Si la comprobación es satisfactoria, la interfaz informa cuántos departamentos también se archivarán y solicita confirmación explícita; si no hay departamentos, confirma el archivo del complejo.
3. Si confirma, el servidor vuelve a validar la actividad, archiva el complejo y los departamentos asociados, los quita de la operación diaria y conserva registros y relaciones históricas.
4. Si el owner no confirma el archivo conjunto, no se modifica ningún registro y la interfaz le permite editar el complejo manteniendo asociados los departamentos.

**Alternativas y errores**
- A1. Hay reserva activa o estadía en curso: bloquear archivo e informar el motivo.
- A2. El owner no acepta archivar los departamentos: no se archiva ni el complejo ni sus departamentos; se ofrece continuar en la edición del complejo.
- A3. El owner cancela la confirmación: no realizar cambios.
- A4. Complejo inexistente o de otro owner: rechazar la operación sin revelar datos ajenos.

**Postcondiciones**
- Confirmación conjunta: complejo y departamentos archivados, no seleccionables para nuevas operaciones; historial preservado.
- Conservación/cancelación: complejo y departamentos permanecen activos; el owner puede editar los datos del complejo.

| Criterio | Resultado verificable | Estado |
|---|---|---|
| AC-COM-008 | Archivo bloqueado ante reservas `PENDING`, `CONFIRMED` o `CHECKED_IN`, o ante una estadía con check-in real y sin checkout real. | Implementado; comprobado antes de la confirmación y revalidado en el archivo final; cubierto por `ComplexServiceTest`. |
| AC-COM-009 | Antes de archivar, se informa que el archivo incluye los departamentos asociados y se solicita confirmación explícita. | Implementado; la consulta previa devuelve la cantidad de departamentos y el diálogo permite confirmar o cancelar. |
| AC-COM-010 | Si confirma, complejo y departamentos quedan archivados sin borrar sus reservas, estadías ni relaciones históricas; no aparecen en nuevas operaciones. | Implementado; `ComplexServiceTest` verifica el archivo lógico conjunto y los listados operativos excluyen complejos/departamentos archivados. |
| AC-COM-011 | Si no confirma el archivo conjunto, no se archiva ningún registro y se ofrece editar nombre/ubicación/descripción del complejo manteniendo sus departamentos asociados. | Implementado y probado; la opción «No, editar complejo» abre el formulario sin ejecutar el archivo. |

## UC-DEP-01 — Crear y editar un departamento

**Actor principal:** owner.  
**Disparador:** guarda un nuevo departamento o edita uno propio.  
**Estado:** reglas principales de campos y límites de seña acordados; hay brechas de validación e historial por resolver.

**Precondiciones**
- El owner está autenticado y tiene un complejo propio.
- Para edición, el departamento existe, no está archivado y pertenece al owner.

**Flujo principal**
1. El owner ingresa o modifica datos del departamento, sus configuraciones de seña y selecciona un complejo.
2. El formulario inicia con una habitación. El sistema valida campos requeridos, nombre único por complejo y que el departamento tenga al menos una habitación.
3. El sistema guarda y actualiza la lista.

**Alternativas y errores**
- A1. No hay complejo: no se puede crear y se ofrece ir a la gestión de complejos.
- A2. Nombre duplicado en el complejo: rechazar y señalar el nombre.
- A3. El departamento tiene reservas activas o una estadía en curso: no se permite moverlo.
- A4. El departamento conserva solo reservas/estadías históricas: se permite moverlo, pero las operaciones anteriores siguen atribuidas al complejo donde ocurrieron.
- A5. Datos inválidos: mostrar errores junto a los campos afectados.
- A6. El monto fijo de seña supera el precio de una noche o el porcentaje supera el 100%: marcar el campo en rojo, explicar el máximo permitido y bloquear el guardado.
- A7. Ambos campos de modalidad de seña están vacíos: marcar la sección, explicar que debe configurarse al menos una modalidad y bloquear el guardado.

**Postcondiciones**
- Éxito: departamento asociado a un complejo propio, sin perder su identidad.
- Error: no se guarda una configuración parcial.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-DEP-001 | Crear requiere complejo, nombre y demás campos obligatorios, al menos una habitación, precio positivo de hasta dos decimales y superficie mayor que cero; el departamento aparece en la lista del owner. | Nombre, mínimos y precisión acordados; UI y E2E existentes por revisar. |
| AC-DEP-002 | No se permite guardar otro departamento con el mismo nombre dentro del complejo después de recortar espacios al inicio/final; diferencias de mayúsculas/minúsculas se consideran nombres distintos y los espacios internos se conservan. | Regla acordada; la implementación actual es más restrictiva e ignora mayúsculas; tests a revisar. |
| AC-DEP-003 | Editar carga valores actuales, muestra modo edición, permite cancelar y confirma éxito; sus cambios se reflejan. | Acordado en interacciones previas; E2E y unitarias existentes. |
| AC-DEP-004 | Solo se permite mover el departamento sin reservas activas ni estadía en curso; las relaciones históricas siguen atribuidas al complejo original. | Regla acordada; la implementación actual bloquea cualquier relación y no preserva la atribución original, por lo que requiere cambios antes de automatizar el criterio. |
| AC-DEP-011 | El campo inicia con una habitación; cero no es seleccionable. Si se ingresa un valor menor que uno, el campo se marca en rojo, explica el mínimo y no permite crear ni guardar el departamento. | Implementado; unitarias frontend y validación backend dirigidas pasan. |
| AC-DEP-012 | Un precio por noche igual a cero o negativo marca el campo en rojo, explica que debe ser mayor que cero y no permite crear ni guardar el departamento. | Implementado; validación frontend/backend probada en las suites dirigidas. |
| AC-DEP-013 | Una superficie igual a cero o negativa marca el campo en rojo, explica que debe ser mayor que cero y no permite crear ni guardar el departamento. | Implementado; validación frontend/backend probada en las suites dirigidas. |
| AC-DEP-014 | Una cantidad fraccionaria de habitaciones se rechaza; el campo se marca en rojo, explica que solo se aceptan enteros y no permite crear ni guardar. | Implementado; pruebas unitarias frontend y backend pasan. |
| AC-DEP-015 | Una superficie positiva con decimales, como 42,5 m², se acepta al crear y editar un departamento. | Validado en pruebas frontend/backend dirigidas. |
| AC-DEP-016 | Un precio con más de dos cifras decimales se marca en rojo, explica la precisión máxima y no permite crear ni guardar el departamento. | Implementado; pruebas frontend/backend dirigidas pasan. |
| AC-DEP-017 | Si falta el nombre del departamento, el campo se marca en rojo, explica que es obligatorio y no permite crear ni guardar. | Regla y feedback transversal aprobados; pruebas unitarias de campos requeridos pasan. |
| AC-DEP-018 | El monto fijo de seña no puede superar el precio de una noche; valor superior se marca en rojo, explica el máximo y bloquea crear/guardar en frontend y backend. | Unitarias frontend/backend dirigidas pasan: tope igual permitido y el primer valor superior rechazado. |
| AC-DEP-019 | El porcentaje de seña no puede superar 100%; valor superior se marca en rojo, explica el máximo y bloquea crear/guardar en frontend y backend. | Unitarias de componente y DTO verifican 100% permitido y 100,01% rechazado. |
| AC-DEP-020 | El porcentaje de seña acepta hasta dos decimales entre 0% y 100%, inclusive; más de dos decimales o más de 100% se marca en rojo, explica la regla y bloquea crear/guardar. | Pruebas frontend/backend dirigidas de dos decimales y rechazo de más precisión pasan. |
| AC-DEP-021 | El monto fijo de seña acepta hasta dos decimales y no puede superar el precio de una noche; más de dos decimales o un importe superior se marca en rojo, explica la regla y bloquea guardar. | Pruebas frontend/backend dirigidas de centavos y tope pasan. |
| AC-DEP-022 | Al crear un departamento ambos campos de seña están vacíos; un cero explícito activa la modalidad y es válido. Guardar sin configurar ninguna marca el error, explica que se requiere una modalidad y es rechazado en backend. | Unitarias frontend/backend aprobadas; E2E dirigido de feedback con campos vacíos y cero explícito 1/1. SQL manual para columna nullable generado; no ejecutado en Neon. |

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

## UC-DEP-04 — Registrar y resolver la condición operativa

**Actor principal:** owner.  
**Disparador:** registra un check-in o check-out, asigna una reserva a un departamento o prepara una unidad para otra llegada.  
**Estado:** reglas acordadas e implementadas; regresiones E2E añadidas, pendientes de ejecución.

**Precondiciones**
- El departamento pertenece al owner y no está archivado.
- Para el check-in, existe una reserva o se está usando el flujo Express.

**Flujo acordado**
1. Al check-out, el owner indica la condición resultante (`GOOD`, `MINOR_DAMAGE`, `MAJOR_DAMAGE` o `CLEANING_REQUIRED`). El sistema la guarda en la estadía y como condición operativa actual del departamento.
2. `GOOD` queda listo automáticamente, sin quitar una pausa manual. Las condiciones `MINOR_DAMAGE` y `CLEANING_REQUIRED` permiten nuevas reservas/asignaciones tras confirmación explícita y guardan la condición aceptada en la reserva. `MAJOR_DAMAGE` bloquea nuevas reservas y asignaciones hacia ese departamento; una reserva ya asignada allí puede seguir editándose mientras permanezca en la misma unidad.
3. En el check-in normal o Express, el owner especifica la condición en que entrega la unidad. Se guarda como línea base de la estadía y actualiza la condición operativa actual. La condición histórica de check-out no se sobrescribe. En un check-in retroactivo, el dato puede ser desconocido; si se registra, solo se conserva en la estadía y no cambia la condición operativa actual.
4. Si el departamento está en `MAJOR_DAMAGE`, una reserva existente puede completar el check-in solo tras confirmación explícita. Para `MINOR_DAMAGE` o `CLEANING_REQUIRED`, se muestra un aviso y no se repite la confirmación únicamente si la condición actual coincide con la que se aceptó en la reserva; sin aceptación previa o si cambió la condición, se solicita aceptar el estado actual.
5. Si la condición es distinta de `GOOD`, Departamentos y Dashboard muestran una alerta roja desde cuatro horas antes del próximo check-in. Cuando falta hora planeada, se usa `13:00` solo como referencia. Se muestra primero la reserva más próxima y, si hay otras, un contador que permite expandirlas. La alerta desaparece al registrar el check-in o al marcar listo.
6. Una reserva futura de un departamento en `MAJOR_DAMAGE` se resalta en rojo desde las 00:00 locales del día anterior al check-in hasta que se registre ese check-in o se marque listo el departamento.
7. Al pulsar «Marcar listo», el sistema cambia solo la condición actual a `GOOD`; conserva el estado histórico de la estadía y la pausa manual. Si la unidad sigue pausada, informa que debe reactivarse por separado.

**Alternativas y errores**
- A1. No se confirma una asignación a `MINOR_DAMAGE` o `CLEANING_REQUIRED`: no se crea ni cambia la reserva.
- A2. Se intenta crear o mover una reserva a `MAJOR_DAMAGE`: se bloquea la operación; la edición de una reserva que ya permanece en esa unidad sigue permitida.
- A3. La condición cambió o no coincide con la aceptación guardada al llegar: solicitar confirmación del estado actual antes de admitir el check-in.
- A4. El owner marca listo una unidad pausada: resolver la condición, mantener la pausa e informar que sigue sin aceptar nuevas reservas.

**Postcondiciones**
- La condición operativa representa el estado actual del departamento; las condiciones de entrega y salida permanecen como datos históricos separados de cada estadía.
- Una condición `GOOD` no reactiva por sí sola una pausa manual.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-DEP-023 | El check-out actualiza la condición operativa y conserva separadamente la condición de entrada/salida de la estadía. «Marcar listo» cambia solo el estado actual a `GOOD`, no altera el historial ni la pausa manual, y avisa si sigue pausado. | `DepartmentServiceTest`, `StayServiceWorkflowTest` y unitarias frontend incluidas en ejecuciones focales de backend 104/104 y frontend 99/99. La regresión E2E de esta transición está listada, aún no ejecutada. La migración manual añade las columnas necesarias y no se ha aplicado. |
| AC-DEP-024 | Crear o mover una reserva hacia `MINOR_DAMAGE`/`CLEANING_REQUIRED` requiere aceptación y la guarda; `MAJOR_DAMAGE` bloquea reservas nuevas y movimientos hacia la unidad, pero permite editar una reserva ya asignada allí. Express aplica la misma política. | Pruebas focales frontend/backend incluidas en 99/99 y 104/104. Los recorridos E2E nuevos están listados; no se ejecutaron. |
| AC-DEP-025 | El check-in normal/Express requiere registrar la condición de entrega y actualiza el estado actual; solo una carga retroactiva puede dejarla nula o guardarla únicamente como historial. En una reserva existente bajo `MAJOR_DAMAGE` se confirma; daños menores/limpieza solo vuelven a pedir aceptación si no coincide la condición aceptada y vigente. | Pruebas focales frontend/backend incluidas en 99/99 y 104/104. El E2E de daño mayor comprueba el historial de entrada/salida y la aceptación, pero está pendiente de ejecución. |
| AC-DEP-026 | Para toda condición no `GOOD`, la alerta aparece en Departamentos y Dashboard dentro de las cuatro horas anteriores al próximo check-in, con `13:00` como referencia si no hay hora; prioriza la llegada más próxima, permite expandir las demás y termina al check-in o al marcar listo. | Unitarias frontend incluidas en 99/99. El E2E añadido recorre ambas pantallas, el fallback y la retirada al marcar listo; está pendiente de ejecución. La retirada al check-in sigue sin aserción E2E específica. |
| AC-DEP-027 | Solo reservas de departamentos en `MAJOR_DAMAGE` se resaltan en rojo desde la medianoche local del día anterior hasta check-in o «Marcar listo». | Unitarias frontend incluidas en 99/99. E2E añadido para el resaltado y su fin tras check-in; pendiente de ejecución. |

## UC-RES-01 — Crear una reserva con fecha válida

**Actor principal:** owner.  
**Disparador:** envía el formulario de una reserva nueva.  
**Estado:** `REQ-RES-001` implementado y verificado; `REQ-RES-002`–`REQ-RES-032` acordados parcialmente; la cobertura está trazada y las brechas/pruebas pendientes se describen por criterio.

**Precondiciones**
- El owner está autenticado y selecciona un departamento propio disponible.
- La fecha de hoy se determina en la zona local del dispositivo del owner.

**Flujo principal**
1. El owner ingresa los datos requeridos y elige una fecha de check-in de hoy o posterior.
2. Completa la salida; si el check-in y check-out son el mismo día, indica horas y el check-out debe ser posterior al check-in. Esa reserva tiene precio de una noche completa.
3. Si el departamento tiene porcentaje y monto fijo configurados, el owner elige una modalidad. Si tiene solo una, el sistema la selecciona automáticamente y no permite cambiarla.
4. Envía el formulario y el sistema crea la reserva si las validaciones están satisfechas.

**Alternativas y errores**
- A1. Check-in anterior a la fecha local del dispositivo: marcar el campo de fecha en rojo, explicar que no se crean reservas con fechas pasadas y bloquear el envío; la llegada pasada se registra mediante el flujo de estadía retroactiva.
- A2. El departamento ya tiene una reserva pendiente de seña que se solapa con las fechas solicitadas: rechazar la nueva reserva y explicar el conflicto; la reserva pendiente también ocupa disponibilidad.
- A3. El horario del check-in solicitado se superpone con una ocupación existente: rechazar la reserva e informar que el departamento sigue ocupado. Si el check-in coincide exactamente con el horario de check-out anterior, no hay superposición y se calcula un margen de cero.
- A4. Check-in y check-out son el mismo día: aceptar solo si la hora de salida es posterior a la hora de llegada; calcular el total como una noche completa. Si las horas son iguales o la salida es anterior, marcar el error y explicar el motivo.
- A5. La seña mínima de la modalidad elegida supera el precio total de la reserva: marcar el campo/modalidad en rojo, explicar el límite e impedir crear o guardar la edición; la API también rechaza el valor.

**Postcondiciones**
- Éxito: la reserva queda creada para el departamento seleccionado.
- Error: no se persiste una reserva con check-in anterior a hoy.
- Error: no se crea ni edita una reserva si el mínimo de seña elegido supera su precio total.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-RES-001 | Una fecha de check-in anterior al día local del dispositivo se rechaza en frontend y backend; la UI marca la fecha en rojo, explica la regla y no envía la reserva. | `reservations.spec.ts` 28/28 y `ReservationServiceTest` 37/37; el E2E de fecha pasada pasó en la suite integrada del 6-dic, que terminó 61/64. |
| AC-RES-002 | Una reserva pendiente de completar la seña mínima bloquea las mismas fechas y departamento; al intentar crear otra reserva solapada, el sistema la rechaza y explica el conflicto. | `workflow.local.spec.ts` comprueba el estado «Pendiente», conflicto por solapamiento y liberación al cancelar; pasó en la ejecución integrada 61/64. |
| AC-RES-003 | Al cancelar una reserva pendiente o confirmada que aún no tiene check-in, el mismo departamento puede reservarse inmediatamente para fechas que se solapan con la reserva cancelada. | `workflow.local.spec.ts` cubre cancelación de ambas clases, descartar el diálogo y reservar las fechas liberadas; suite integrada 61/64. |
| AC-RES-005 | Si se selecciona «Monto fijo», una reserva de varias noches exige como seña mínima exactamente el monto configurado en el departamento, sin multiplicarlo por la cantidad de noches. | E2E de abonos usa explícitamente `FIXED_AMOUNT`, dos noches y mínimo `$64.000`; aprobado dentro de la suite integrada. |
| AC-RES-006 | Si se selecciona «Porcentaje», la seña mínima se calcula como el porcentaje configurado del precio total de todas las noches de la reserva. | E2E «PorcentajeVariasNoches» comprueba mínimo `$128.000` para dos noches; dirigido 1/1. |
| AC-RES-007 | Los importes de seña se acumulan entre pagos parciales; mientras el neto sea inferior al mínimo la reserva sigue pendiente, y cuando lo alcanza queda confirmada, salvo que el owner la confirme manualmente antes. | El E2E de abonos parciales verifica que la reserva cambia a confirmada al alcanzar `$64.000`; pasó dentro de la suite integrada. |
| AC-RES-008 | Al registrar un pago nuevo, el sistema rechaza el importe que elevaría el neto recibido (recibido menos devuelto) por encima del total vigente; el formulario explica el saldo máximo. Un excedente posterior a una edición se maneja por `AC-RES-012` sin reducir lo recibido automáticamente. | E2E de edición, devolución y pago posterior 1/1; comprueba el máximo de `$10.000`, el neto y el pago adicional. `ReservationServiceTest` 37/37. |
| AC-RES-010 | Sin superposición real, la UI muestra rojo para un margen de cero a dos horas, amarillo para más de dos y menos de cuatro, y verde para cuatro o más; todos esos márgenes permiten continuar. | Unitarias `reservations.spec.ts` 28/28 (6-dic) y E2E dirigido de exactamente dos horas 1/1; suite global histórica 57/74. |
| AC-RES-011 | Cuando las fechas de salida y llegada coinciden, el sistema solicita completar las horas ausentes y no permite confirmar hasta conocer ambas horas y calcular el margen. Las horas ya guardadas se precargan y el owner puede ajustarlas; al confirmar se actualiza el horario final de la reserva existente y se crea la nueva, mientras que cancelar no cambia ninguna reserva. | `reservations.spec.ts` 28/28 comprueba una respuesta histórica con check-in `13:00` y salida ausente; el E2E fue actualizado para cambiar el check-in guardado a `12:00`, comprobar el `PUT`/`GET` y crear la nueva reserva, pero no se pudo ejecutar porque el puerto `4201` ya estaba ocupado. Los escenarios anteriores de horarios incompletos/cancelación pasaron en `workflow.local.spec.ts` 74/74 (7-dic). La API sigue exigiendo ambas horas juntas en cada request. |
| AC-RES-015 | Si el check-in solicitado ocurre antes del check-out de una ocupación existente, la UI informa el solapamiento e impide crear la reserva; si coincide exactamente con el check-out, permite continuar con margen cero. | `reservations.spec.ts` (28/28) comprueba bloqueo por intervalo superpuesto y que la fecha contigua exacta puede continuar con margen cero. |
| AC-RES-016 | Una reserva el mismo día se acepta si el horario de check-out es posterior al check-in y se rechaza si es igual o anterior, con explicación visible del error. | Implementado; `reservations.spec.ts` 28/28 (6-dic) y E2E local de creación válida/límites 2/2. |
| AC-RES-017 | Una reserva válida de uso diurno tiene como precio total una noche completa al precio del departamento. | Implementado y verificado por E2E dirigido 1/1: una noche, precio completo y request de creación. |
| AC-RES-018 | Si el departamento tiene una sola modalidad de seña, la reserva la aplica automáticamente y deshabilita el selector; si tiene ambas, permite elegir entre ellas. | E2E comprueba ambas modalidades únicas en creación y la transición a porcentaje único al editar; tipo y mínimo se verifican en respuesta y recarga. Pasó en suite integrada; dirigido de edición 1/1. |
| AC-RES-019 | Si el porcentaje calculado produce fracciones menores a un centavo, la seña mínima se redondea hacia arriba a dos decimales; por ejemplo, `$33,3333…` se convierte en `$33,34`. | `reservations.spec.ts` 28/28 y `ReservationDepositTypeTest` 3/3 verifican `$33,34`. |
| AC-RES-020 | Si el mínimo de seña configurado es cero y la reserva se crea sin pagos, su estado inicial es «Pendiente». | E2E de modalidades únicas verifica que tanto porcentaje cero como monto fijo cero crean reservas pendientes; pasó dirigido 1/1. |
| AC-RES-023 | Si el mínimo de seña elegido supera el precio total de la reserva, el formulario marca el error, explica el límite y no envía; la API rechaza una solicitud equivalente. | Aprobado en frontend (28/28) y `ReservationServiceTest` (37/37, 6-dic); E2E dirigido 1/1. La suite global histórica no se repitió. |
| AC-RES-024 | Para fechas distintas, el precio total es precio por noche multiplicado por los días entre check-in y check-out; el día de salida no se cobra (por ejemplo, martes a jueves son dos noches). | E2E «DosNoches» comprueba salida dos días después y total `$160.000`; uso diurno separado aprobado 1/1. |

| Margen entre salida y llegada | Feedback visual | ¿Permite continuar? |
|---|---|---|
| Menor o igual a 2 horas | Rojo | Sí |
| Mayor a 2 y menor a 4 horas | Amarillo | Sí |
| Mayor o igual a 4 horas | Verde | Sí |

| Situación | Resultado |
|---|---|
| El nuevo check-in ocurre antes del check-out anterior | Solapamiento real: bloquear |
| El nuevo check-in coincide exactamente con el check-out anterior | Sin solapamiento; margen cero, rojo y permite continuar |

**Trazabilidad:** `REQ-RES-001` → `UC-RES-01` / `AC-RES-001` → `ReservationsComponent` (`reservations.ts`, `reservations.html`), `ReservationRequest.ownerTimeZone`, `ReservationController` / `ReservationService` (`POST /api/v1/reservations`) → `TC-RES-001-FE`, `TC-RES-001-BE`, `TC-RES-001-E2E` (detalle en [`matriz-trazabilidad.md`](matriz-trazabilidad.md)).

## UC-RES-02 — Cancelar una reserva

**Actor principal:** owner.

**Disparador:** solicita cancelar una reserva pendiente o confirmada antes del check-in.

**Estado:** cancelación permitida para reservas pendientes o confirmadas antes del check-in; registro contable de devolución acordado. Otros detalles de cancelación siguen pendientes.

**Flujo acordado**
1. El owner solicita cancelar una reserva pendiente o confirmada que todavía no tiene check-in.
2. El sistema pide confirmar la cancelación. Si el owner la descarta, no cambia reserva, pagos ni disponibilidad.
3. Si confirma y la reserva tiene una seña pagada, el sistema pregunta cuánto devolvió adicionalmente al huésped en esta cancelación, considerando las devoluciones ya registradas.
4. El owner indica un importe adicional entre cero y el saldo todavía no devuelto; el sistema lo acumula como información contable de la reserva.
5. El sistema cancela la reserva, libera inmediatamente las fechas del departamento y muestra el resumen contable actualizado: total recibido, total devuelto y neto.
6. La aplicación no procesa ni transfiere dinero; el importe declarado solo registra lo que ocurrió fuera del sistema.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-RES-004 | Al cancelar una reserva con seña pagada, el owner indica cuánto devolvió adicionalmente en esa cancelación; la aplicación lo acumula y presenta por separado total recibido, total devuelto y neto, sin iniciar una transferencia ni devolución automática. | E2E integrado encadena devolución de `$10.000` en edición, pago neto adicional y `$5.000` en cancelación; muestra `$15.000` devueltos. |
| AC-RES-009 | Cada devolución adicional admite cero o un monto parcial de hasta dos decimales; la suma de todas las devoluciones de la reserva no puede superar lo recibido. Si el nuevo importe excede el saldo aún no devuelto, el sistema explica el límite y no cancela ni guarda el dato inválido. | El E2E rechaza `$10.001` sobre máximo `$10.000` con explicación y sin `PUT`, luego verifica retornos acumulados y límites backend (`ReservationServiceTest` 37/37). |

## UC-RES-03 — Editar una reserva

**Actor principal:** owner.

**Disparador:** solicita editar fechas, departamento, duración o precio de una reserva antes del check-in.

**Estado:** edición, conservación de pagos, mínimo personalizado y devoluciones acumuladas están implementados; los criterios dirigidos del ciclo de reservas pasan, aunque la suite integrada conserva fallas en otros dominios.

**Flujo acordado para el excedente**
1. El owner edita fechas, duración, departamento, precio total, cantidades de personas/vehículos o teléfono del reservante antes del check-in. La fecha nueva de check-in debe ser hoy o posterior según la zona local del dispositivo. La reserva guarda al reservante; los huéspedes se registran durante el check-in. El importe ya recibido se muestra de solo lectura.
2. Si cambia el departamento, el sistema muestra el precio total anterior y el nuevo total calculado; el owner elige uno de esos totales o ingresa un precio manual dentro de su rango permitido.
3. Si ingresa un precio manual, debe quedar dentro del rango inclusivo entre el total anterior y el nuevo total calculado.
4. Al cambiar el departamento, el owner define para esa reserva un mínimo propio dentro del rango inclusivo entre el mínimo anterior configurado y el nuevo mínimo calculado, independientemente del precio total elegido y de cuál mínimo sea mayor; no cambia las configuraciones del departamento para futuras reservas. En una edición posterior, se usa como referencia la configuración vigente del departamento, no el mínimo manual anterior.
5. Si el precio total elegido queda por debajo del neto ya recibido, el sistema calcula el excedente y consulta cuánto devolvió adicionalmente el owner en esta edición.
6. El owner declara un importe entre cero y el menor valor entre el excedente y el saldo aún no devuelto; la aplicación suma la devolución nueva y conserva separado el total recibido, sin transferir dinero.
7. El sistema guarda la edición y determina el estado de pago usando el neto recibido menos lo devuelto.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-RES-012 | Si el nuevo precio total queda por debajo del neto recibido, la UI solicita declarar una devolución adicional entre cero y el menor valor entre excedente y saldo aún no devuelto; acumula el retorno y preserva por separado lo recibido, sin procesar dinero. | E2E integrado prueba máximo de retorno, rechaza exceso, conserva el formulario y verifica retorno, pagos y saldo neto; dirigido de devolución/pago 1/1. |
| AC-RES-013 | Después de registrar una devolución, la reserva se confirma o permanece pendiente según si el neto recibido (recibido menos devuelto) alcanza el mínimo correspondiente al nuevo precio. | E2E de devolución y pago posterior comprueba neto `$70.000` y estado confirmado. No es alcanzable que una devolución por excedente deje el neto bajo el mínimo: el retorno se limita al excedente y el mínimo no supera el total (`AC-RES-023`); la transición bajo mínimo se cubre en `AC-RES-022`. |
| AC-RES-014 | Al cambiar el departamento, el owner elige el precio anterior, el nuevo precio o un precio manual dentro del rango permitido; independientemente, define el mínimo de seña de esa reserva dentro del rango inclusivo entre el mínimo anterior y el mínimo calculado sobre el total completo del nuevo departamento. Si el nuevo departamento tiene una sola modalidad, la reserva adopta esa modalidad mientras el owner define el mínimo personalizado. Este valor no altera el departamento y una edición posterior vuelve a usar su configuración vigente. | E2E de los tres precios con mínimo personalizado 3/3; variante de modalidad única durante edición 1/1 verifica tipo y mínimo en respuesta y tipo tras recargar. |
| AC-RES-022 | Si una reserva confirmada se edita y su neto pagado queda por debajo del nuevo mínimo, vuelve a «Pendiente»; desde allí puede completarse la seña o confirmarse manualmente con la advertencia de `AC-RES-021`. | E2E de cambio a departamento con mínimo superior verifica transición a pendiente y confirmación al pagar el faltante. |
| AC-RES-025 | En edición, el nombre del reservante permanece de solo lectura y solo el teléfono puede cambiarse; el nuevo teléfono no puede quedar vacío. La UI advierte que el número anterior será reemplazado y exige confirmación; al cancelar esa advertencia restaura el teléfono anterior y conserva los demás cambios. | E2E dirigido de edición de duración pasó 1/1; comprobó aviso, restauración del número, preservación de duración y persistencia del número nuevo. |
| AC-RES-026 | Al cambiar de departamento, el precio manual debe quedar dentro del intervalo inclusivo entre el total anterior y el nuevo cálculo; los extremos se aceptan y cualquier valor inferior o superior se rechaza con explicación. | E2E dirigido 1/1 verifica feedback rojo y ausencia de `PUT` en ambos extremos inválidos; la API rechaza ambos con HTTP 400. |
| AC-RES-027 | Al iniciar la cancelación, la UI exige confirmación. Si el owner cancela el diálogo, no se cancela ni se modifican pagos o disponibilidad; si confirma, sigue el flujo contable y libera las fechas. | E2E integrado descarta la cancelación conservando pagos/estado y confirma cancelación con devolución; las fechas se pueden reservar de nuevo. |
| AC-RES-028 | Si una reserva de varias noches no tiene horarios seleccionados, check-in/check-out quedan sin hora; las sugerencias `13:00`/`10:00` no se envían ni guardan automáticamente. | E2E «no persiste los horarios sugeridos» comprueba horas ausentes en request y respuesta; la prueba de sugerencias activadas comprueba `13:00`/`10:00` en formulario. |
| AC-RES-029 | Si la fecha de check-in de una reserva es anterior al día local del owner, se bloquea toda edición; la UI mantiene «Editar» visible pero deshabilitado y explica el motivo. Durante la gracia indica que la fecha ya pasó; cuando el estado sea «Desatendida», la explicación nombra ese estado. La API rechaza cualquier actualización. | `reservations.spec.ts` (28/28) verifica botón deshabilitado, mensaje durante la gracia y aviso `UNATTENDED`; `ReservationServiceTest` (37/37) verifica el rechazo backend. E2E dirigido «bloquea editar el check-in a una fecha pasada y la API rechaza el cambio»: **1/1 aprobada** (6-dic), con feedback visual y respuesta HTTP 400. |
| AC-RES-030 | Al editar una reserva antes del check-in, el owner puede cambiar la cantidad de personas; el nuevo valor queda guardado en la reserva. | E2E de edición de duración verifica nuevo número de personas y persistencia en respuesta; dirigido 1/1. |
| AC-RES-031 | Al editar una reserva antes del check-in, el owner puede cambiar la cantidad de vehículos; el nuevo valor queda guardado en la reserva. | E2E de edición de duración verifica nuevo número de vehículos y persistencia en respuesta; dirigido 1/1. |
| AC-RES-032 | Al editar una reserva, el monto de seña ya recibido se muestra de solo lectura; el formulario no lo envía para modificar y el backend conserva el valor persistido. Pagos posteriores se anotan por «Señar». | Unitarias frontend 28/28 y `ReservationServiceTest` 37/37 (6-dic); E2E de edición 1/1 verifica campo read-only y persistencia del pago. |

## UC-RES-04 — Confirmar manualmente una reserva pendiente

**Actor principal:** owner.

**Disparador:** decide confirmar una reserva que sigue pendiente.

**Estado:** confirmación manual implementada y verificada con pruebas unitarias y E2E dirigidos; queda pendiente repetir la suite global.

**Precondiciones**
- La reserva está pendiente, no tiene check-in registrado y todavía no figura como «Desatendida»; puede estar dentro del día de gracia.

**Flujo acordado**
1. El owner solicita confirmar una reserva pendiente.
2. Si el neto pagado no alcanza el mínimo, el sistema muestra cuánto falta e informa que la confirmación se realizará sin completar la seña.
3. El owner confirma explícitamente la excepción.
4. El sistema cambia el estado de la reserva a «Confirmada» sin crear un pago ni transferir dinero.
5. Si después se registra un pago parcial, «Señar» sigue disponible mientras haya saldo; se actualiza el importe contable y la reserva se mantiene confirmada, aunque el total siga por debajo del mínimo.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-RES-021 | Una reserva pendiente puede confirmarse manualmente aunque su seña sea cero o inferior al mínimo, mientras no figure como «Desatendida» y no tenga check-in; también puede confirmarse durante el día de gracia. Antes de hacerlo, se informa el faltante y se exige confirmación explícita. La operación cambia el estado, no el importe pagado; «Señar» sigue disponible mientras haya saldo y pagos parciales posteriores no revierten la confirmación. | Implementado; unitarias frontend 28/28 y backend 37/37 (6-dic); E2E manual dirigido 1/1. |

## UC-RES-05 — Ordenar el listado de reservas

**Actor principal:** owner.

**Disparador:** selecciona un encabezado de datos o elige un criterio de orden en móvil.

**Estado:** criterio acordado e implementado; verificación focal frontend aprobada.

**Flujo acordado**
1. El owner puede ordenar por reservante, departamento, personas, DNI, check-in, check-out, estado, total o pagado neto; la columna Acciones no se ordena.
2. Tocar un encabezado ordena ascendentemente; volver a tocar el mismo encabezado invierte la dirección. Un criterio nuevo comienza ascendente.
3. En móvil, un selector elige el criterio y un control invierte la dirección; tarjetas y tabla muestran la misma secuencia.
4. El ordenamiento se aplica a la lista ya filtrada y no elimina los filtros activos.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-RES-033 | Cualquier columna de datos se puede ordenar ascendente/descendente; el orden numérico es numérico, no lexicográfico; filtros permanecen aplicados y el selector móvil modifica el mismo orden. | `reservations.spec.ts` comprueba orden numérico por total, alternancia de dirección y selector móvil; suite focal combinada de Reservas/Estadías 77/77. |

## UC-EST-01 — Finalizar una estadía con salida anticipada

**Actor principal:** owner.

**Disparador:** registra el check-out antes de la fecha planeada.

**Estado:** criterio de recálculo y retorno al formulario acordado; pruebas unitarias focales y E2E dirigidos aprobados.

**Flujo acordado**
1. El owner ingresa un check-out real anterior al día planeado y solicita continuar.
2. El sistema ofrece conservar el precio original, recalcularlo o volver al formulario. Si se recalcula, descuenta la tarifa por noche del departamento por cada día anticipado, pero el total no puede quedar por debajo del menor valor entre el total original y una noche.
3. Si el owner elige «Volver al formulario», el aviso se cierra, los datos del formulario permanecen y no se envía el check-out.
4. Si el owner elige una de las opciones de precio, el sistema solicita la justificación de la diferencia y continúa con las validaciones contables del check-out.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-EST-001 | Al recalcular una salida anticipada, el precio final es al menos `min(total reservado, precio por noche)`. «Volver al formulario» descarta la solicitud pendiente sin perder los campos ni enviar el check-out. | `stays.spec.ts` 37/37 y `StayServiceWorkflowTest` 37/37; `workflow.local.spec.ts` 74/74 en ejecución completa previa. |

## UC-EST-02 — Registrar un check-in con cantidad de huéspedes distinta

**Actor principal:** owner.

**Disparador:** durante el check-in de una reserva, la cantidad real de inquilinos no coincide con la cantidad reservada.

**Estado:** regla acordada el 6-dic; comportamiento implementado y verificado por E2E dirigido.

**Flujo acordado**
1. El sistema precarga tantos formularios de inquilino como personas reservadas.
2. Si el owner agrega o elimina un formulario, el sistema advierte la cantidad reservada y la cantidad propuesta; cancelar conserva los formularios y datos existentes.
3. Si el owner procede de todas formas, el sistema registra en la estadía los inquilinos reales ingresados, sin cambiar la cantidad de personas ni el precio total de la reserva.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-EST-002 | Con dos personas reservadas y una real, el check-in presenta la diferencia y pide confirmación; al continuar, la estadía contiene un inquilino y la reserva conserva las dos personas y su precio. Cancelar la advertencia no elimina ni altera los datos existentes. | E2E dirigido `workflow.local.spec.ts` 1/1; comprueba el request y la reserva persistida. |

## UC-EST-03 — Registrar un pago adicional durante una estadía

**Actor principal:** owner.

**Disparador:** recibe un importe adicional mientras la estadía sigue en curso.

**Estado:** regla acordada el 6-dic; verificada con pruebas unitarias, API y E2E local.

**Precondiciones**
- La estadía está abierta (`IN_PROGRESS` o `REQUIRES_ATTENTION`), vinculada a una reserva con precio total conocido.
- El saldo neto pendiente es mayor que cero.

**Flujo acordado**
1. El sistema muestra «Registrar pago» y presenta importe recibido y saldo neto pendiente.
2. El owner ingresa el importe recibido ahora. Debe ser mayor que cero, tener como máximo dos decimales y no superar el saldo pendiente.
3. Si cancela, el pago y los importes permanecen sin cambios.
4. Si confirma, el sistema acumula el importe en lo recibido, actualiza el saldo y conserva la estadía abierta en su estado operativo actual. Si el neto recibido alcanza el total, la reserva puede quedar `COMPLETED` sin cerrar la estadía.
5. El sistema no ofrece registrar pagos en estadías completadas, sin reserva o sin precio total conocido.
6. Si el pago se registra durante un checkout con precio recalculado, el sistema persiste también la fecha/precio de salida pendientes antes del recordatorio de clasificación, sin cambiar la fecha planeada ni cerrar la estadía. Cancelar ese recordatorio conserva pago y ajuste; al reintentar la misma fecha, se reutiliza el total pendiente.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-EST-003 | Un pago válido se suma al importe recibido; un exceso se rechaza sin modificarlo. Cancelar no persiste; varios pagos pueden completar el saldo. La estadía abierta conserva su estado operativo, incluso si es `REQUIRES_ATTENTION`; las retroactivas sin reserva y las completadas no admiten pagos. Si el checkout recalcula el precio, pago y ajuste pendiente sobreviven a cancelar clasificación y no se recalculan por segunda vez al reintentar. | `StayServiceWorkflowTest` 37/37, `StayPaymentRequestValidationTest` 2/2 y `workflow.local.spec.ts` 74/74 en ejecución completa previa, incluido pago durante `REQUIRES_ATTENTION`. La migración SQL manual sigue sin ejecutarse. |

## UC-EST-04 — Registrar una llegada anticipada en la misma fecha

**Actor principal:** owner.

**Disparador:** durante el check-in de una reserva, ingresa una hora real anterior a la hora planeada, pero en la misma fecha.

**Estado:** criterio acordado el 6-dic; verificado en frontend/backend/E2E local.

**Flujo acordado**
1. Al seleccionar la reserva o cambiar la hora real, el sistema comprueba el tramo completo desde la llegada real hasta el check-out planeado. Mientras calcula, muestra una alerta dentro del formulario y bloquea el envío si hay un conflicto o faltan horas necesarias.
2. Bloquean tanto una estadía activa como una reserva no cancelada cuyo horario se cruce con ese tramo; la hora de salida de la reserva en curso debe ser posterior al check-in real.
3. La alerta muestra primero la reserva con llegada planeada más próxima y un contador «y N más» que expande la lista. Permite navegar a una reserva específica o cancelarla desde el aviso mediante la confirmación y contabilidad habituales. Si ya tiene check-in real, no se ofrece cancelarla.
4. Si faltan horas planeadas necesarias, el sistema pide completarlas y no asume valores sugeridos. Después de editar o cancelar, revalida; el owner vuelve al formulario e ingresa nuevamente los datos.
5. Si el departamento está libre, el sistema advierte la hora real y planeada y permite cancelar o continuar. Cancelar conserva el formulario y no envía el check-in; continuar crea la estadía y añade una nota automática con ambas horas.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-EST-004 | La alerta inmediata bloquea una estadía activa, una reserva horaria solapada o datos horarios incompletos; muestra primero la llegada programada más próxima y permite expandir los demás bloqueos. Cancelar una reserva usa el flujo contable, revalida y no ejecuta el check-in hasta una nueva confirmación. Sin conflictos, el check-in anticipado genera la nota automática; cancelar conserva el formulario. | `stays.spec.ts` 37/37; `StayServiceWorkflowTest` 37/37; E2E de unidad libre 1/1, estadía activa 1/1 y reserva horaria/cancelación/devolución/reintento 1/1. El archivo `workflow.local.spec.ts` lista 78 casos; la última ejecución completa previa fue 74/74 y no se ha repetido completa. |

## UC-EST-05 — Atender y cerrar una estadía fuera de fecha

**Actor principal:** owner.

**Disparador:** se aproxima o ya pasó la hora planeada de check-out de una estadía en curso.

**Estado:** implementado y verificado localmente el 7-dic.

**Precondiciones**
- La estadía sigue en curso y está vinculada a una reserva con fecha de check-out planeada.

**Flujo acordado**
1. Antes de la hora de atención, la estadía se muestra como `IN_PROGRESS`.
2. Desde una hora antes del check-out planeado, el sistema muestra `REQUIRES_ATTENTION`. Si la reserva no tiene hora planeada, usa las 10:00 locales como referencia operativa, sin guardar esa hora en la reserva.
3. El owner registra la fecha/hora real de salida. No puede elegir una fecha futura; puede seleccionar hoy o cualquier fecha anterior.
4. Si la fecha local real es hoy o ayer, el cierre queda como `COMPLETED`. Si es anterior a ayer, el cierre se guarda con estado `UNATTENDED` para indicar que se registró fuera del día de gracia.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-EST-005 | Una estadía abierta pasa a `REQUIRES_ATTENTION` al alcanzar la hora planeada menos una hora (o las 09:00 locales cuando no hay hora guardada y se usa la referencia de 10:00). El check-out futuro se rechaza; una fecha real de hoy/ayer cierra como `COMPLETED`, y una fecha anterior a ayer cierra como `UNATTENDED`. | `StayServiceWorkflowTest` 37/37, `stays.spec.ts` 37/37 y `workflow.local.spec.ts` 74/74 en ejecución completa previa. |

## UC-EST-06 — Extender una estadía en curso

**Actor principal:** owner.

**Disparador:** acuerda con el huésped una fecha de salida posterior a la fecha planeada de su reserva.

**Estado:** implementado y verificado localmente el 7-dic.

**Precondiciones**
- La estadía está `IN_PROGRESS` o `REQUIRES_ATTENTION` y tiene una reserva asociada.
- La nueva fecha de check-out es posterior a la fecha planeada vigente.

**Flujo acordado**
1. El sistema recuerda la fecha planeada anterior y permite seleccionar una fecha posterior, conservando la hora planeada actual; si no existía, continúa sin persistir hora.
2. Antes de guardar, valida las noches añadidas contra las demás reservas del departamento. Si existe una reserva no cancelada que se solapa, informa que debe cancelarse antes y no modifica nada.
3. Al confirmar, suma al total vigente las noches añadidas multiplicadas por la tarifa actual por noche del departamento. Actualiza la fecha y el total de la misma reserva, conserva lo recibido y devuelto, y recalcula el mínimo usando la modalidad elegida y la configuración actual del departamento para el nuevo total.
4. Si hay un checkout preparado sin finalizar, descarta su fecha/total pendientes y calcula la extensión desde `checkoutPendingBaseTotal`; conserva el pago y la devolución ya registrados y limpia los campos del ajuste pendiente.
5. El sistema recalcula el estado de pago usando el neto recibido. Si el nuevo check-out queda en el futuro, el estado operativo vuelve a `IN_PROGRESS` y volverá a `REQUIRES_ATTENTION` una hora antes de esa nueva fecha/hora (o de la referencia local de 10:00 si no hay hora).

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-EST-006 | Extender una estadía en curso o que requiere atención actualiza la reserva asociada con el nuevo check-out y el total incremental, conserva hora, pagos y devoluciones, recalcula mínimo/estado de pago, recuerda la fecha anterior y bloquea sin cambios si otra reserva no cancelada ocupa las noches añadidas. Si reemplaza un checkout preparado, usa el total base y conserva pagos/devoluciones ya registrados, sin conservar el ajuste pendiente. | `StayServiceWorkflowTest` 37/37, `stays.spec.ts` 37/37 y `workflow.local.spec.ts` 74/74 en ejecución completa previa. |

## UC-EST-07 — Ordenar el listado de estadías

**Actor principal:** owner.

**Disparador:** selecciona un encabezado de datos o elige un criterio de orden en móvil.

**Estado:** criterio acordado e implementado; verificación focal frontend aprobada.

**Flujo acordado**
1. El owner puede ordenar por check-in (fecha real o planeada), check-out (fecha real o planeada), primer inquilino y pago neto.
2. Tocar el encabezado ordena ascendentemente; volver a tocarlo invierte la dirección. Un criterio nuevo comienza ascendente.
3. En móvil, un selector elige el criterio y un control invierte la dirección; tarjetas y tabla muestran la misma secuencia.
4. El ordenamiento conserva los filtros activos. Si una estadía no tiene importe de pago conocido, queda al final tanto en orden ascendente como descendente, sin tratarse como cero.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-EST-007 | Los cuatro criterios se ordenan ascendente/descendente; el check-out planeado ordena estadías abiertas; el pago se ordena por neto para reservas y por el monto retroactivo conocido, dejando datos desconocidos al final. Los filtros y selector móvil se conservan. | `stays.spec.ts` comprueba llegada, salida planeada, primer inquilino, pago neto y desconocido al final; suite focal combinada de Estadías/Reservas 77/77. |

## UC-EST-08 — Confirmar la carga de una estadía retroactiva

**Actor principal:** owner.

**Disparador:** guarda una estadía retroactiva.

**Estado:** criterio acordado e implementado; verificación focal frontend aprobada.

**Flujo acordado**
1. El owner completa los datos y envía la carga retroactiva.
2. Solo después de que la API confirme el guardado, el sistema reinicia el formulario, recarga la lista y muestra un modal indicando que se guardó correctamente.
3. El owner cierra el modal y continúa en la pantalla; un error de guardado no muestra confirmación de éxito.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-EST-008 | Un guardado exitoso abre un diálogo accesible con acción «Cerrar», mantiene el formulario reiniciado y la lista recargada; una respuesta fallida no abre el diálogo. | `stays.spec.ts` comprueba la confirmación posterior al guardado exitoso; suite focal combinada de Estadías/Reservas 77/77. |

## UC-EST-09 — Corregir el pago histórico de una estadía retroactiva

**Actor principal:** owner.

**Disparador:** detecta que el importe histórico recibido se cargó incorrectamente o no quedó registrado.

**Estado:** criterio acordado e implementado localmente; migración manual pendiente.

**Precondiciones**
- La estadía está cerrada y no tiene reserva asociada.
- La estadía pertenece a un departamento de un complejo del owner autenticado.

**Flujo acordado**
1. En la estadía retroactiva, el owner elige «Editar pago»; la acción no aparece en estadías abiertas ni vinculadas a reservas.
2. El formulario muestra el importe acumulado guardado o vacío si es desconocido, y permite reemplazarlo por un monto no negativo con hasta dos decimales.
3. Guardar corrige el acumulado contable; no representa un pago nuevo ni una transferencia. Como el total retroactivo no está persistido, la corrección no tiene un límite de saldo.
4. Los registros históricos existentes comienzan como desconocidos (`NULL`); no es posible reconstruir el importe que se perdió antes de esta capacidad, por lo que el owner puede ingresarlo manualmente.

| Criterio | Resultado verificable | Estado / evidencia actual |
|---|---|---|
| AC-EST-009 | El endpoint permite actualizar solo una estadía retroactiva cerrada del owner; persiste y devuelve el acumulado corregido, acepta cero y centavos, y rechaza negativos, más de dos decimales, estadías con reserva, abiertas o de otro owner. Los valores antiguos quedan nulos hasta su corrección manual. | Backend focal `StayServiceWorkflowTest` 44/44 + validación DTO 3/3; frontend componentes 77/77 y `StayService` HTTP 1/1. `add-retroactive-stay-payment.sql` está preparado, no ejecutado. |

## Pendientes de especificación y cobertura

1. Los criterios de reservas `REQ-RES-001`–`REQ-RES-033`, condición operativa `REQ-DEP-012`–`REQ-DEP-016` y estadías `REQ-EST-001`–`REQ-EST-009` están acordados. Los nuevos casos de ordenamiento, confirmación y corrección de pago tienen cobertura focal, pero no E2E; siguen pendientes el E2E de ajuste horario, los dos E2E de condición y las suites integradas/globales.
2. Verificar que el backend asigne solo rol Owner en el registro y aplique autorización por owner a cada recurso.
3. Alinear los estados exactos de reservas/estadías que bloquean movimientos y archivos con los casos de uso de esos dominios.
4. Registrar como brechas técnicas la edición/archivo de complejos, la validación de departamentos y el movimiento de departamentos con preservación de su complejo histórico; no alterar código funcional fuera de las correcciones expresamente autorizadas.
5. Mantener el flujo de suplantación de identidad para la etapa de check-in, como indicó el propietario.
6. Completar la matriz `REQ/UC/AC → componente/API → TC` para los dominios restantes y ejecutar las suites globales cuando se cierren las brechas. La migración `add-retroactive-stay-payment.sql` y las demás migraciones manuales deben aplicarse por el owner antes de desplegar; no se ejecutaron.