# OAXACO BOT 🌵

Bot de WhatsApp con temática de Oaxaca y anime.

## Requisitos

- Node.js 22 o superior.
- Una cuenta de WhatsApp para vincular el bot.
- El bot debe ser administrador del grupo para ejecutar acciones de moderación.

## Preparación

1. Instala las dependencias con `npm install`.
2. Copia `.env.example` a `.env`.
3. En `.env`, configura `BOT_NUMBER` con tu número en formato internacional, solo dígitos y sin el signo +.
4. Configura `BOT_OWNER` en `.env` con tu número personal de WhatsApp en formato internacional, solo dígitos (no es el número del bot).\n5. Ejecuta `npm run check` para revisar sintaxis.
6. Ejecuta `npm start`.
7. Si aparece el código de vinculación, introdúcelo en WhatsApp desde **Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono**.

No compartas el código de vinculación ni la carpeta `OaxacoSessions`.

## Comandos principales

- General: `.menu`, `.ping`, `.uptime`, `.id`, `.userinfo`, `.getpp`.
- Imágenes y stickers: `.pin` / `.img` / `.imagen` buscan imágenes en Pinterest y envían hasta 5 resultados agrupados en un solo álbum de WhatsApp cuando hay al menos dos imágenes. `.sticker`, `.toimg`, `.sa`.
- Audio y video: `.play` / `.audio` buscan canciones y comparten enlaces oficiales o grabaciones abiertas; `.play2` / `.video` busca videos libres. `.ytmp3` y `.ytmp4` descargan enlaces de YouTube solo cuando el video declara licencia Creative Commons, con límites de 15 minutos y tamaño.
- Redes sociales: `.tiktok` / `.tt`, `.instagram` / `.ig` / `.reel` y `.facebook` / `.fb` / `.fbdl` procesan enlaces públicos compatibles y envían el medio al chat. `.play2` / `.video` buscan y envían videos MP4/WebM de licencia abierta desde Wikimedia Commons; también aceptan enlaces directos autorizados.
- Subbots: `.addbot 521XXXXXXXXXX` vincula un número secundario por código; `.subbots` muestra todos y su estado; `.botprimario 1` elige el subbot principal o `.botprimario main` devuelve el rol a OAXACO BOT. Requiere configurar `BOT_OWNER` en `.env`.
- Diversión: `.top [1-10] categoría`, `.topg`, `.topguapos`, `.topguapas`, `.topcrush`, `.topmemes`, `.8ball`, `.moneda`, `.dado`, `.elegir`, `.chiste`, `.meme`, `.ppt`, `.trivia`, `.responder`, `.adivina`, `.acertijo`, `.solucion`, `.cineemoji`, `.cine`, `.verdadfalso`, `.vf`, `.reto`, `.ship`, `.parejas`, `.kiss`, `.love`, `.hug`, `.happy`, `.dance`, `.wave`, `.pat`, `.highfive`, `.choca` y más reacciones anime.
- Grupo: `.infogrupo`, `.admins`, `.linkgrupo`, `.encuesta`, `.setname`, `.setdesc`, `.cerrar`, `.abrir`, `.promote`, `.demote`, `.kick`, `.mute`, `.unmute`, `.warn`, `.warnings`, `.delwarn`, `.resetwarn`, `.antilink on/off`, `.del`.

## Notas importantes

- `.play` / `.audio` comparten enlaces de servicios oficiales para escuchar la canción completa cuando esté disponible y envía como máximo una grabación completa de licencia abierta si existe; de lo contrario, comparte enlaces oficiales. `.play2` / `.video` busca videos MP4/WebM de licencia abierta en Wikimedia Commons y envía el archivo cuando hay un resultado compatible; también admite enlaces directos autorizados. Los enlaces directos se validan por extensión, tipo y tamaño.
- La IA conversacional está pendiente de integrar un proveedor verificado y compatible; el comando `.ia` informa ese estado y no envía mensajes a servicios externos.
- `.pin` / `.img` / `.imagen` buscan imágenes en Pinterest y envían hasta 5 resultados agrupados en un álbum cuando hay al menos dos; también aceptan enlaces directos de imagen.
- `.mute` es una moderación del bot: elimina mensajes de la persona silenciada mientras el bot está conectado.
- `.sa` sin video genera un efecto de sonido. Al responder a un video, intenta crear un sticker animado con el audio del video (máximo 25 segundos). El sticker con audio usa un formato no oficial de WhatsApp y puede no ser compatible con todos los clientes.
- Los módulos heredados de `modules/` son archivos de referencia y no todos están conectados al manejador principal.
- La revisión automática de GitHub comprueba sintaxis e instalación de dependencias; no sustituye una prueba real de WhatsApp.

## Seguridad

- Nunca subas `.env`, códigos de vinculación ni archivos de sesión.
- No compartas la carpeta `OaxacoSessions`.
- No uses los comandos de moderación sin autorización del grupo.
