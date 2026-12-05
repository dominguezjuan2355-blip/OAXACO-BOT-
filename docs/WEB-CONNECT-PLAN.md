# Plan: conexión web multiusuario de OAXACO BOT

## Estado
Esta rama contiene únicamente la primera interfaz visual. No solicita números, no genera códigos y no guarda credenciales. El formulario está deshabilitado intencionalmente hasta implementar el servidor seguro.

## Lo que existe hoy
- El proceso principal usa una única carpeta `OaxacoSessions`.
- `src/plugins/subbots.js` ya implementa sesiones adicionales bajo `SubBotSessions/<número>`, pero el alta actual está reservada al propietario mediante el comando privado `.addbot`.
- El servidor web no debe exponer directamente funciones internas de Baileys ni devolver códigos a visitantes no autenticados.

## Arquitectura necesaria antes de habilitar la vinculación pública
1. API HTTPS con autenticación de usuario, protección CSRF/origen, límites por IP y por cuenta, y expiración de solicitudes.
2. Flujo de verificación y consentimiento: la persona debe confirmar que controla el WhatsApp que está vinculando.
3. Generación del código únicamente para una solicitud autorizada, con respuesta de un solo uso y caducidad breve. No registrar códigos ni números completos en logs.
4. Sesiones aisladas por identificador aleatorio interno, nunca por un número recibido sin verificar. Cifrado de credenciales en reposo y claves fuera del repositorio.
5. Almacenamiento persistente y copias de seguridad protegidas; no depender del disco efímero de Codespaces.
6. Límites de sesiones, botón de desconexión y eliminación de credenciales por el titular.
7. Pruebas de concurrencia, reinicio, cierre de sesión, aislamiento entre usuarios y recuperación.

## Consideraciones
Baileys es una biblioteca no oficial para WhatsApp Web. La vinculación de cuentas personales mediante automatización puede dejar de funcionar o generar restricciones en WhatsApp. Para un servicio público/comercial hay que evaluar la plataforma oficial de WhatsApp Business Cloud API; esta no ofrece el mismo flujo de vinculación de cuentas personales por código.

## Próximo hito
Elegir un alojamiento con HTTPS y almacenamiento persistente, y definir cómo se autenticarán los usuarios antes de implementar el endpoint de vinculación. Nunca desplegar un endpoint público que permita solicitar códigos sin controles de acceso y abuso.
