# Especificación del producto — Nido Sereno

**Estado:** borrador colaborativo; los requisitos marcados «Por validar» no son todavía contrato de pruebas.  
**Versión:** 0.1 — 4 de diciembre de 2026  
**Marco:** prácticas de IEEE 830 e ISO/IEC/IEEE 29148:2018; documento vivo y acotado al producto existente.

## 1. Propósito y alcance

Esta especificación transforma las necesidades conversadas en requisitos verificables y trazables. Se completará por dominios: este borrador cubre identidad, huéspedes, complejos y departamentos; reservas, estadías, pagos, paneles, administración y tutorial se incorporarán en las etapas posteriores del plan.

El alcance de esta etapa es describir el comportamiento observado y las decisiones acordadas, identificar brechas y dejar explícitas las preguntas abiertas. No autoriza cambios funcionales. Las pruebas nuevas de requisitos se crearán una vez que el propietario del producto revise y apruebe los criterios.

### 1.1 Convenciones de estado

- **Acordado:** decisión explícita del propietario del producto en esta conversación o contexto previo.
- **Por validar:** comportamiento inferido del código o de pruebas actuales que aún debe confirmarse como regla de negocio.
- **Brecha:** capacidad acordada que no existe actualmente en la aplicación.
- **Diferido:** tema reconocido, pero reservado para una etapa posterior del plan.

Una implementación existente no convierte por sí sola una regla en requisito aprobado. Los IDs `REQ-*`, `UC-*` y `AC-*` son estables; se conservarán al ampliar el documento.

## 2. Contexto y actores

Nido Sereno es una aplicación web para que propietarios administren complejos, departamentos, reservas y estadías. El frontend Angular consume una API Spring Boot; la API persiste las operaciones y envía correos de activación/recuperación. El mapa y la geocodificación de complejos dependen de servicios externos.

| Actor | Participación |
|---|---|
| Visitante / solicitante de cuenta | Inicia el registro, activa la cuenta y puede recuperar su contraseña. |
| Owner | Gestiona sus complejos, departamentos y la información histórica de huéspedes que se alojaron en sus complejos. |
| Superadministrador | Actor administrativo con rutas y permisos propios; sus operaciones quedan fuera de esta etapa salvo que afecten una regla transversal. |
| Inquilino / huésped | Persona cuyos datos se registran durante una estadía; no es un usuario autenticado de esta aplicación según el alcance observado. |
| Servicio de correo | Entrega códigos de activación y enlaces de recuperación. |
| OpenStreetMap / Nominatim | Provee mosaicos y sugerencias de geocodificación para la ubicación del complejo. |

### 2.1 Límites de acceso observados

- El owner solo debe consultar y modificar recursos de su propiedad; el backend valida la propiedad del complejo/departamento y limita la consulta de huéspedes a estadías relacionadas con sus complejos.
- El superadministrador tiene operaciones específicas; no se asume que pueda ejecutar los flujos de owner salvo que se acuerde explícitamente.
- El huésped no inicia sesión ni administra su perfil desde la pantalla «Inquilinos».

## 3. Requisitos funcionales

### 3.1 Identidad y acceso

| ID | Requisito | Estado | Evidencia actual / observación |
|---|---|---|---|
| REQ-AUT-001 | El registro público creará exclusivamente cuentas de owner con nombre y apellido obligatorios, email obligatorio y válido, y contraseña de al menos ocho caracteres, ingresada dos veces con valores coincidentes y sin requisitos adicionales de mayúsculas, números o símbolos. Si falta el nombre, apellido o email, el email tiene formato inválido, la contraseña tiene menos de ocho caracteres o la confirmación no coincide, el frontend marcará el campo correspondiente en rojo y explicará el error. Si el email ya corresponde a una cuenta pendiente de activación, no creará otra: informará que la cuenta está pendiente, indicará revisar el correo y spam, y dirigirá al login para solicitar un nuevo código sujeto al cooldown. Si corresponde a una cuenta activada, informará que el email ya está registrado y ofrecerá ir al login o recuperar la contraseña. | Reglas de campos, feedback, formato de email, rol, contraseñas y mensajes para emails existentes acordadas; verificar asignación del rol | El propietario confirmó los campos de registro y sus validaciones visuales, el registro público solo para owners, mínimo de ocho caracteres sin reglas de composición, y los mensajes para emails existentes. Validar asignación de rol en backend. |
| REQ-AUT-002 | El sistema enviará al email un código numérico de seis dígitos, válido durante una hora desde su envío, y exigirá activar la cuenta antes de permitir iniciar sesión. Cada reenvío invalidará inmediatamente el código anterior. Un código incorrecto no activará la cuenta ni la invalidará por cantidad de errores; al quinto error dirigido a la misma cuenta dentro de cinco minutos se pausarán las verificaciones de esa cuenta durante cinco minutos, sin importar el dispositivo o la red. Si el proveedor acepta el envío, la interfaz avisará que el correo puede tardar aproximadamente cinco minutos; una demora normal no se considerará fallo. Al activar correctamente, el sistema confirmará la activación y dirigirá al usuario al login, sin iniciar sesión automáticamente. | Acordado | `activate.ts`; el E2E de registro lee el correo de MailDev y activa la cuenta. No prueba código incorrecto, vencido ni sustituido por un reenvío. |
| REQ-AUT-003 | Una cuenta no activada no podrá iniciar sesión; la interfaz indicará que está desactivada y que se revise el correo, y ofrecerá reenviar el mensaje. El cooldown será de 5 minutos para el primer reenvío, 15 para el segundo, 30 para el tercero y 60 minutos desde el cuarto en adelante. Durante la espera, el botón de reenvío estará deshabilitado y mostrará el tiempo restante. | Acordado; discrepancia de implementación | El login informa que la cuenta no está activada, pero no ofrece reenvío ni muestra el cooldown; el E2E nuevo falla al buscar el control. |
| REQ-AUT-004 | El owner podrá iniciar sesión con email y contraseña. Si el email no está registrado, la interfaz lo indicará; si el email existe pero la contraseña no coincide, informará que la contraseña es incorrecta. Un access token vencido podrá renovarse sin perder la sesión; cada renovación exitosa emitirá un refresh token nuevo e invalidará el anterior. Si el refresh token vence o es rechazado durante una acción, se eliminarán los tokens y se mostrará un modal de sesión vencida que permanecerá hasta que el usuario pulse «Ir al login»; luego se navegará al login sin repetir indefinidamente la solicitud. | Reglas de login, rotación y sesión vencida acordadas; discrepancia de implementación | `LoginComponent` muestra el mismo mensaje para email inexistente y contraseña errónea (código 304). Después de recuperar, el access token previo responde `200` y el refresh previo responde `500`; `auth.service.ts` cierra la sesión local sin el modal requerido. `e2e/auth-refresh.local.spec.ts` cubre solo refresh exitoso. |
| REQ-AUT-005 | Una cuenta activada podrá recuperar la contraseña mediante un enlace enviado por email, válido durante una hora desde su envío y de un solo uso. La contraseña nueva tendrá al menos ocho caracteres, sin requisitos adicionales de mayúsculas, números o símbolos, y deberá ingresarse dos veces con valores coincidentes. Si la contraseña es más corta o la confirmación no coincide, el frontend marcará el campo correspondiente en rojo y explicará el error, sin cambiar la contraseña. Una cuenta pendiente de activación no recibirá un enlace de recuperación: se informará que está desactivada y se orientará a revisar el correo o solicitar un nuevo código desde login. Un enlace inválido, vencido o ya usado no cambiará la contraseña; se explicará que el enlace ya no sirve y se ofrecerá iniciar otra solicitud. Al cambiar correctamente la contraseña, se invalidarán todas las sesiones abiertas y se requerirá iniciar sesión con la nueva contraseña. | Reglas de recuperación acordadas; discrepancia de implementación | `reset-password.html` informa actualmente una vigencia de 30 minutos, no una hora. En el E2E dirigido se confirma rechazo al reutilizar el enlace, pero no se invalida el access token anterior. Los campos inválidos no reciben el feedback visual acordado. |
| REQ-AUT-006 | Al solicitar recuperación, si el email no corresponde a una cuenta, la interfaz lo indicará explícitamente; si corresponde a una cuenta, confirmará que se enviaron instrucciones y avisará que el correo puede tardar aproximadamente cinco minutos. | Mensaje y aviso de demora acordados; discrepancia de implementación | `forgot-password.html` muestra hoy la misma respuesta neutral y no anuncia la demora. El E2E dirigido falla al pedir una respuesta específica para un email inexistente. |
| REQ-AUT-007 | Al cerrar sesión, el sistema revocará en el backend el refresh token de la sesión actual, eliminará las credenciales locales y dejará protegidas las rutas autenticadas. Si la revocación falla, conservará la sesión local, informará el problema y permitirá reintentar. | Regla de éxito y falla acordadas; discrepancia de implementación | `AuthService.logout()` solo elimina credenciales locales; el refresh token anterior todavía renueva la sesión (respuesta 200) en el E2E. No hay endpoint de revocación conectado desde el frontend. |

### 3.2 Huéspedes e historial

| ID | Requisito | Estado | Evidencia actual / observación |
|---|---|---|---|
| REQ-HUE-001 | El owner solo verá huéspedes que hayan estado alojados en complejos de su propiedad, incluidas estadías retroactivas sin reserva. | Acordado; discrepancia de implementación | `TenantRepository.findAllDistinctByOwnerIdAndFilter` enlaza obligatoriamente `stay` con `reservations`; un E2E retroactivo confirmó que omite el huésped aunque la estadía pertenezca a un departamento del owner. |
| REQ-HUE-002 | El owner podrá consultar el historial de huéspedes y filtrar por documento o nombre/apellido según las reglas acordadas. | Acordado | `TenantsComponent.spec.ts` y un E2E con API simulada cubren la UI; falta validar búsqueda/aislamiento contra la API real. |
| REQ-HUE-003 | La búsqueda por documento permitirá coincidencia parcial. | Acordado | Un E2E con API simulada comprueba que el fragmento se envía y filtra en UI; falta prueba real del query backend. |
| REQ-HUE-004 | El owner podrá consultar las clasificaciones históricas asociadas a un huésped; cada clasificación mostrará puntaje, comentario y fecha. Si aún no hay clasificaciones, la interfaz mostrará un estado vacío explicativo. | Acordado | E2E de UI con API simulada cubre datos y estado vacío; la consulta real de clasificación no se verificó. |
| REQ-HUE-005 | El perfil global de un huésped será de solo lectura desde el historial del owner. El owner solo editará sus datos en el flujo de check-in mediante el proceso denominado «suplantación de identidad». | Acordado / diferido | Confirmado por el propietario. El flujo de suplantación se especificará en el dominio de check-in; no se diseñan aquí sus reglas ni efectos sobre el perfil global. |
| REQ-HUE-006 | La búsqueda por nombre/apellido permitirá buscar una palabra en nombre o apellido y combinar nombre y apellido cuando se ingresen ambos. | Acordado | E2E con API simulada verifica búsqueda por nombre completo; falta validar la interpretación de términos en el backend. |
| REQ-HUE-007 | Al limpiar los filtros, el sistema quitará los criterios y volverá a mostrar la lista completa de huéspedes permitidos para el owner. | Acordado | `TenantsComponent.spec.ts` y E2E con API simulada cubren el restablecimiento; falta verificar la consulta contra la API real. |

### 3.3 Complejos

| ID | Requisito | Estado | Evidencia actual / observación |
|---|---|---|---|
| REQ-COM-001 | El owner podrá crear complejos con nombre obligatorio, dirección escrita y coordenadas de un punto confirmado en el mapa; dirección y coordenadas también son obligatorias, mientras que la descripción es opcional. Las sugerencias de geocodificación no son obligatorias: se admite una dirección ingresada manualmente si se confirma un punto. Si falta el nombre, la dirección o el punto del mapa, el frontend marcará el dato faltante en rojo y explicará que es obligatorio. | Regla y feedback acordados; validación backend incompleta | `ComplexController.create` usa `@Valid`, pero `ComplexRequest` no exige latitud/longitud; el test `ComplexRequestValidationTest` falla en ambas coordenadas ausentes. El frontend también acepta una ubicación parcial. |
| REQ-COM-002 | El nombre de un complejo será único entre los complejos del mismo owner, sin distinguir mayúsculas/minúsculas; owners distintos sí pueden usar el mismo nombre. Se recortarán los espacios al inicio y final del nombre, conservando los espacios internos; agregar texto como «2» genera un nombre distinto. Ante un duplicado, la interfaz sugerirá un nombre alternativo disponible que el owner podrá aceptar o editar antes de guardar. | Acordado | `ComplexService`; E2E del nombre duplicado y sugerencia. Falta verificar la aceptación/edición de la sugerencia y el valor guardado normalizado. |
| REQ-COM-003 | El owner podrá listar únicamente sus propios complejos. | Acordado | `GET /complexs/myComplexs`; listado en `complexes.html`. Falta una prueba específica de aislamiento entre owners. |
| REQ-COM-004 | El owner podrá editar nombre, dirección, coordenadas y descripción del mismo complejo incluso si tiene reservas futuras o una estadía en curso. Dirección y coordenadas seguirán siendo obligatorias; si falta alguna, el frontend marcará el dato en rojo y explicará que es obligatorio. Ante nombre duplicado en otro complejo del mismo owner, se sugerirá un nombre alternativo disponible que podrá aceptar o editar antes de guardar. La edición conservará el complejo como la misma entidad y sus departamentos, reservas y estadías asociados; no los reasignará ni creará otra entidad. Durante el guardado se mostrará un loader y se impedirá enviar otra solicitud. Al guardar con éxito, se mostrará un modal de confirmación y, al cerrarlo, se volverá a la lista. Si el guardado falla, se conservarán los cambios en el formulario y se informará el error para permitir reintentar. Si el owner cancela con cambios sin guardar, se confirmará el descarte antes de volver a la lista o continuar editando. | Reglas de edición acordadas / brecha | Decisión explícita del propietario. No existe actualmente acción de edición ni endpoint de actualización de complejo. |
| REQ-COM-005 | El owner podrá archivar un complejo solo si no tiene reservas activas ni estadías en curso. Antes de confirmar, el sistema preguntará si también quiere archivar los departamentos asociados; si elige no hacerlo, cancelará el archivo y lo guiará a editar el complejo. | Acordado / brecha | Decisión explícita del propietario. El archivo conjunto debe conservar los registros y relaciones históricas. No existe actualmente acción de archivo ni estado archivado para complejos. |

### 3.4 Departamentos

| ID | Requisito | Estado | Evidencia actual / observación |
|---|---|---|---|
| REQ-DEP-001 | El owner podrá crear y editar departamentos asociados a un complejo propio, con nombre obligatorio, una cantidad entera de habitaciones desde uno, precio por noche mayor que cero y con hasta dos decimales, superficie mayor que cero (puede incluir decimales), servicios y configuración de seña. El formulario comenzará con una habitación; cero no será una opción válida. Si falta el nombre, habitaciones, precio o superficie no cumplen sus mínimos o precisión, o el número de habitaciones no es entero, el frontend marcará el campo en rojo y explicará la regla. | Nombre obligatorio, mínimos, precisión de precio, entero de habitaciones, decimales de superficie y feedback acordados; otros campos por validar y señas para el dominio de reservas | `DepartmentRequest` solo exige presencia en habitaciones/precio/superficie; `DepartmentRequestValidationTest` (3 pruebas) confirmó que permite cero y más de dos decimales. `DepartmentsComponent` no inicia en una habitación, acepta nombres solo por capitalización como duplicados y no marca los mínimos acordados. Las señas se especificarán en el dominio de reservas. |
| REQ-DEP-002 | El nombre de un departamento será único dentro de su complejo; los nombres distinguen mayúsculas/minúsculas, se recortan espacios al inicio/final y se conservan los internos. | Unicidad, sensibilidad a mayúsculas y recorte acordados | `DepartmentService` y `DepartmentsComponent` comparan nombres ignorando mayúsculas y recortando espacios externos; el frontend bloquea variantes que el requisito considera distintas por capitalización. |
| REQ-DEP-003 | El owner podrá mover un departamento a otro complejo propio si no tiene reservas activas ni una estadía en curso. Las reservas y estadías históricas deben conservar la atribución al complejo donde ocurrieron. | Regla acordada / brecha de implementación | `DepartmentService.updateDepartment` actualmente bloquea el movimiento ante cualquier relación. Reservas/estadías refieren al departamento, no guardan una asociación histórica independiente con el complejo; se requiere preservar esa atribución. |
| REQ-DEP-004 | El owner podrá pausar un departamento para impedir nuevas reservas, sin cancelar las reservas ya registradas; no podrá pausarlo mientras esté ocupado por una estadía en curso. | Acordado | La UI advierte sobre reservas futuras; la API bloquea departamento ocupado. La pausa y reactivación conservan las reservas existentes. |
| REQ-DEP-005 | El owner podrá archivar un departamento si no tiene reservas activas ni estadía en curso; al archivarlo se preservarán relaciones históricas y dejará de aparecer en listas y selectores operativos. | Acordado | Regla acordada en conversaciones previas; `DepartmentService` bloquea estados `PENDING`, `CONFIRMED`, `CHECKED_IN` y estadía activa, y archiva sin borrar historial. |
| REQ-DEP-006 | La lista de departamentos mostrará las prestaciones configuradas (incluidas WiFi, pileta y cochera) de forma comprensible en escritorio y móvil. | Acordado | UI y E2E actual verifican tags de prestaciones. |

### 3.5 Reservas

| ID | Requisito | Estado | Evidencia actual / observación |
|---|---|---|---|
| REQ-RES-001 | La fecha de check-in de una reserva nueva debe ser la fecha local del dispositivo del owner o posterior. Una llegada pasada no se registra como reserva; corresponde al flujo de estadía retroactiva. | Regla acordada; sincronización de zona frontend/backend por definir | `reservations.html` no establece fecha mínima y `ReservationService.validateReservationDates` solo valida el orden de las fechas, no rechaza check-in pasado. `LocalDate.now()` del backend puede usar una zona distinta a la del dispositivo. |

## 4. Requisitos transversales verificables

| ID | Requisito | Estado |
|---|---|---|
| REQ-TR-001 | El acceso a datos se limitará al owner autenticado, salvo operaciones explícitas de superadministrador. | Por validar; revisar por endpoint y caso de autorización. |
| REQ-TR-002 | Todo fallo debe comunicarse con una explicación visible y comprensible. Si el error corresponde a un campo, el frontend lo marcará en rojo y explicará qué corregir; si no corresponde a un campo, mostrará la causa conocida y cómo continuar, sin fallos silenciosos. | Acordado | Regla transversal confirmada por el propietario; los criterios por flujo precisan la evidencia y el feedback asociado. |
| REQ-TR-003 | Si no hay sugerencias de geocodificación, el owner podrá conservar la dirección escrita y elegir un punto del mapa. Si no se puede confirmar un punto, no se guardará una ubicación incompleta y se explicará el error. | Fallback de dirección manual acordado; fallo total del mapa por verificar | Los E2E simulan Nominatim y las pruebas unitarias cubren fallos; falta evidencia de interfaz para la pérdida total del mapa. |

## 5. Brechas y decisiones aún abiertas

- **Brechas confirmadas:** editar/archivar complejos; editar el perfil global de huéspedes (fuera de alcance por decisión del owner); pruebas específicas de búsqueda y clasificaciones desde «Inquilinos».
- **Diferido:** especificar la suplantación de identidad dentro del check-in, incluyendo qué campos puede corregir y el efecto sobre los datos históricos.
- **Acordado, pendiente de implementación:** el archivo del complejo ofrece archivar también sus departamentos; si el owner elige conservarlos, no se archiva el complejo y se lo guía a editar sus datos. Los departamentos no se reasignan ni quedan activos bajo un complejo archivado.
- **Por validar:** verificar asignación exclusiva del rol Owner en el registro y autorización por recurso/owner en los endpoints; definir los estados exactos que bloquean movimientos/archivo al especificar reservas y estadías. La respuesta ante pérdida total del mapa también requiere verificación.
- **Brechas de implementación:** editar/archivar complejos y mover un departamento con solo historial preservando la atribución al complejo original; el modelo actual no conserva esa asociación histórica al moverlo.
- La matriz `REQ/UC/AC → componente/API → TC` se completará después de acordar los dominios y consolidar el inventario de pruebas.

## 6. Referencias de implementación revisadas

Frontend: `src/app/auth/`, `src/app/services/auth.service.ts`, `src/app/features/tenants/`, `src/app/features/complexes/`, `src/app/features/departments/`, `src/app/app.routes.ts`.  
Backend: `TenantController`/`TenantService`, `ComplexController`/`ComplexService`, `DepartmentController`/`DepartmentService` y DTOs de esos dominios.  
Pruebas: `e2e/auth-workflow.local.spec.ts`, `e2e/auth-refresh.local.spec.ts`, `e2e/workflow.local.spec.ts`, pruebas Jasmine de complejos/departamentos y pruebas backend de servicios correspondientes.