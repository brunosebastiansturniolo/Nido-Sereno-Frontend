---
sessionId: session-261206-152156-f4xb
---

# Requisitos

### Alcance y objetivo
Desglosar el flujo de autenticación cubierto por `e2e/auth-workflow.local.spec.ts`, incluyendo registro/activación, login, cuenta pendiente, registro duplicado, logout, recuperación y cambio de contraseña, invalidación de sesiones y nuevo login. Trazar cada escenario con comportamiento actual, criterio documentado, expectativa E2E, mensaje/acción visible, brecha y evidencia. Antes de cambiar textos que no estén literalmente definidos en los requisitos, presentar el contraste y obtener aprobación del owner; una regex o frase del test no se considera por sí sola copia de producto aprobada.

### Comportamiento esperado
- Cubrir las salidas visibles de los cuatro casos en `auth-workflow.local.spec.ts`: registro/activación y duplicado; login con email inexistente, contraseña incorrecta y cuenta pendiente; recuperación con email registrado/no registrado; reset inválido, corto, no coincidente, exitoso y enlace usado; logout y renovación/revocación de tokens.
- Aplicar los resultados funcionales ya definidos en `casos-de-uso.md` (`AC-AUT-005`–`012`, `015`–`016`, `023`–`026`): distinguir causas de login, ofrecer reenvío de código con cooldown progresivo a cuentas pendientes, informar demora de correo, usar enlace de una hora y un solo uso, validar los campos, y conservar/inutilizar sesiones según corresponda.
- Para cada estado, registrar por separado el mensaje, su ubicación, botones/enlaces y estado habilitado/deshabilitado. Mantener como aprobada solo la semántica documentada; la redacción exacta y cualquier comportamiento visual adicional quedan pendientes de aprobación explícita cuando no estén especificados.
- Cambiar contraseña invalida las sesiones existentes; el token anterior no autoriza requests ni refresh, el enlace no se reutiliza y la contraseña nueva permite login.
- Logout revoca el refresh token actual antes de limpiar credenciales locales; si la revocación falla, conserva la sesión y permite reintentar (`AC-AUT-025`/`026`).

### Fuera de alcance
No ampliar a los fallos de autenticación de `e2e/auth.spec.ts` que no formen parte de los criterios de este flujo; se registran como trabajo separado. No inventar ni cambiar redacción de mensajes no aprobada, ni tratar automáticamente el texto actual de un test como requisito de producto. No tocar `application-prod.yml`, conectarse/escribir en Neon, ejecutar SQL ni desplegar. La modificación local preexistente de `e2e/workflow.local.spec.ts` se conserva.

# Diseño técnico

### Implementación actual revisada
- `src/app/services/auth.service.ts` usa `HttpClient` para `register`, `login`, `requestPasswordReset`, `resetPassword` y `refreshToken`; `logout()` solo borra `localStorage`.
- `ForgotPasswordComponent`/`forgot-password.html` muestran un mensaje genérico incluso cuando el correo no existe y éxito sin informar los cinco minutos en el texto actual.
- `ResetPasswordComponent` valida mínimo y coincidencia al enviar; `reset-password.html` anuncia 30 minutos, usa validación HTML básica y no refleja en rojo/ayuda los errores acordados por campo.
- `LoginComponent` traduce 303 a «Tu cuenta aún no está activada. Activala antes de iniciar sesión.» y 304 a «El email o la contraseña son incorrectos.»; otros errores muestran un mensaje genérico. `login.html` muestra validación textual de email/contraseña, botón de carga y enlaces a activación/recuperación/registro, pero no ofrece reenvío de código desde la respuesta de cuenta pendiente.
- `auth-workflow.local.spec.ts` además comprueba los resultados visibles del registro duplicado, email inexistente en login, cuenta pendiente y reenvío, recuperación para email registrado/no registrado, aviso de cinco minutos, vigencia de una hora, errores de contraseña/reset, enlace reutilizado, logout, tokens anteriores, contraseña vieja y nuevo login. Algunas aserciones usan regex y `expect.soft`; estas expresan expectativas E2E, no necesariamente copia aprobada.
- `auth-refresh.local.spec.ts` cubre la renovación exitosa que debe seguir funcionando. Los requisitos `UC-AUT-02`/`03` describen semántica y tiempos, pero no fijan todas las frases literales ni estilos visuales.

### Decisión de sesiones
Usar versión de autenticación por usuario: incluirla en los JWT y compararla durante la autenticación de requests; cambiar contraseña incrementa la versión para invalidar access y refresh existentes. Logout revoca en servidor únicamente el refresh token de esa sesión, sin invalidar las otras sesiones del mismo usuario.

### Cambios propuestos
- Añadir a la matriz un inventario por escenario que contraste estado/código actual, resultado definido por requisitos, expectativa literal/regex del E2E, feedback visual y cobertura. Distinguir defecto, diferencia de expectativa y decisión de producto pendiente.
- No cambiar mensajes o controles cuyo texto/efecto no esté acordado hasta presentar el inventario al owner y recibir aprobación; después actualizar requisitos/casos/matriz con la redacción y acciones elegidas.
- Ajustar `ForgotPasswordComponent`, `forgot-password.html`, `ResetPasswordComponent`, `reset-password.html` y `LoginComponent` solo conforme a resultados y feedback aprobados; mantener solicitudes inválidas sin cambios de contraseña.
- En el backend Spring Boot, ajustar los endpoints ya consumidos por `AuthService` (`/auth/forgot-password`, `/auth/reset-password`, `/auth/refresh-token`) y el filtro/servicio de autenticación para expiración, respuestas controladas y versión de usuario. Conectar un endpoint de logout que revoque el refresh actual.
- Agregar el dato persistido de versión si el modelo actual no ofrece uno; entregar cualquier SQL requerido como migración manual, sin ejecutarlo.

### Riesgos
La respuesta explícita de email inexistente permite inferir si hay una cuenta, pero es el criterio de producto documentado y no se reemplazará por un mensaje genérico sin nueva decisión. Verificar el coste de consultar versión en requests autenticados y preservar la rotación exitosa de refresh.

# Validación

### Escenarios automatizables
- Contrastar escenario por escenario mensajes, contenido, ubicación, botones, cooldown/contador y estilos observados frente al caso de uso y la aserción E2E; exigir aprobación para copy o feedback no definido literalmente.
- Frontend: registro exitoso/duplicado, login válido/inexistente/contraseña incorrecta/cuenta pendiente, feedback de reenvío, recuperación registrada/no registrada, reset corto/no coincidente/inválido/usado/exitoso; comprobar estados y que las entradas inválidas no llaman al API.
- Backend: expiración de una hora, token de recuperación de un solo uso, rechazo de credenciales antiguas, revocación de refresh al logout, invalidación inmediata de access/refresh por cambio de versión y respuestas 401 en lugar de 500.
- E2E del flujo principal: leer emails con MailDev, restablecer contraseña, verificar access/refresh antiguos, rechazar reutilización del enlace, rechazar contraseña anterior y permitir la nueva.
- E2E de logout: revocar refresh; cubrir fallo de revocación conservando tokens y sesión local. Repetir `auth-refresh.local.spec.ts` para asegurar que la rotación válida continúa.
- Sustituir `expect.soft` ambiguos por aserciones específicas donde el resultado forma parte de los criterios aprobados y registrar conteos/resultados reales en la matriz.

### Restricciones
No ejecutar E2E contra servicios externos, ni SQL, acceso a Neon o despliegue; usar exclusivamente el stack local E2E y respetar cualquier proceso local preexistente.

# Delivery Steps

###   Step 1: Inventariar criterios y mensajes de autenticación
La matriz separa cada escenario de prueba, el comportamiento actual, el requisito aprobado, la expectativa E2E y las decisiones de copy/feedback aún no aprobadas.

- Trazar registro/activación, duplicado, los tres resultados de login, reenvío de código/cooldown, recuperación registrada/no registrada, reset y sus errores, logout, renovación e invalidación de tokens en `docs/requisitos/matriz-trazabilidad.md`.
- Revisar `auth-workflow.local.spec.ts`, `auth-refresh.local.spec.ts`, `AuthService`, `LoginComponent`, `ForgotPasswordComponent` y `ResetPasswordComponent` contra `especificacion-producto.md` y `casos-de-uso.md`.
- Por cada caso, anotar texto actual y esperado, componente, CTA/estado visual, endpoint/código HTTP y evidencia; etiquetar qué es criterio aprobado y qué es solo assertion del test.
- Presentar al owner las diferencias de texto o comportamiento sin criterio literal y no modificarlas hasta recibir aprobación; conservar la modificación preexistente en `workflow.local.spec.ts`.

###   Step 2: Implementar mensajes y validaciones aprobados
Los componentes de autenticación muestran exactamente el feedback aprobado para cada resultado y bloquean solicitudes inválidas.

- Implementar en `LoginComponent` la diferenciación acordada de email inexistente, contraseña incorrecta y cuenta pendiente; añadir reenvío/cooldown solo según el contrato aprobado.
- Alinear `ForgotPasswordComponent` y su plantilla para emails registrados, inexistentes y cuentas pendientes, incluido el aviso de demora de cinco minutos.
- Alinear la expiración informada y aplicada del enlace a una hora y mantener su uso único.
- Completar en `ResetPasswordComponent`/`reset-password.html` el feedback visual/textual aprobado para mínimo, confirmación distinta y enlaces inválidos/usados.
- Añadir pruebas frontend focales para todos los estados, mensajes y CTA acordados, y comprobar que las entradas inválidas no generan requests.

###   Step 3: Implementar revocación de sesión por versión de usuario
Cambiar contraseña invalida inmediatamente tokens ya emitidos y logout revoca el refresh actual antes de borrar la sesión local.

- Actualizar los JWT y la validación del backend para llevar y comparar la versión de autenticación del usuario.
- Incrementar la versión al restablecer contraseña; rechazar access y refresh tokens de versiones previas con respuesta controlada 401.
- Añadir/conectar logout para revocar el refresh actual; el frontend limpia credenciales y navega solo tras éxito, y conserva la sesión si la revocación falla.
- Añadir pruebas backend de invalidación total, revocación individual y fallo de logout; preparar una migración manual si se requiere persistir la versión, sin ejecutarla.

###   Step 4: Verificar el flujo E2E y cerrar trazabilidad
El flujo completo acredita el comportamiento de extremo a extremo y la matriz refleja resultados reales de regresión.

- Ajustar `auth-workflow.local.spec.ts` para comprobar cada resultado acordado de registro, logout, recuperación, reset, rechazo de tokens/enlace usados y login nuevo; evitar aserciones blandas que oculten fallas de contrato.
- Añadir el E2E de fallo de revocación de logout y verificar que la sesión local se conserva; repetir `auth-refresh.local.spec.ts` para la rotación exitosa.
- Ejecutar pruebas focales frontend/backend y E2E local de autenticación; actualizar `docs/requisitos/*`, `ESTADO-COBERTURA-E2E.md` y la matriz con resultados observados.
- No ejecutar suites globales no acordadas, SQL, operaciones en Neon ni despliegues.