# Buena Suerte — sistema personal de rifas

Aplicación web local para publicar rifas, recibir solicitudes de reserva y llevar el control de pagos y números.

## Iniciar

1. Instala Node.js 20 o posterior si aún no está instalado.
2. Ejecuta `Iniciar Rifas.bat` o abre una terminal en esta carpeta y ejecuta `node server.js`.
3. Abre `http://127.0.0.1:4173`.
4. La primera vez, pulsa **Acceso administrador** y crea tu usuario y una contraseña única de al menos 12 caracteres.

Los datos se guardan en `data.json`, junto al servidor. La aplicación no usa una base de datos externa ni envía información a terceros. Guarda una copia de `data.json` como respaldo. Si olvidas la contraseña, el archivo guarda un hash scrypt, no la contraseña original; restablécela solo después de respaldar el archivo.

## Funciones

- Página pública adaptable a móvil con rifas activas, premios, precios, fecha y avance de números ocupados.
- Selección de hasta 20 números disponibles y solicitud de reserva con nombre y teléfono.
- Panel privado con resumen, bandeja de reservas, participantes, números vendidos y recaudación registrada.
- Confirmación de pagos o liberación de los números de una reserva desde una sola acción.
- Crear y cerrar rifas; generar entre 10 y 1000 números por rifa.
- Sorteo aleatorio con `crypto.randomInt`, habilitado al cerrar la rifa y resolver todas las reservas; elige entre números vendidos, guarda el resultado y lo publica sin exponer el nombre del ganador.
- Cambiar cada número entre disponible, reservado y vendido; las reservas públicas quedan pendientes hasta que registres el pago.
- Buscar un número o elegir uno al azar al reservar; el resumen muestra los números elegidos y el total.
- Números con el ancho correcto según el tamaño de la rifa (00–99, 000–999).
- Enlace directo a WhatsApp del participante en la bandeja de reservas.
- Eliminar rifas vacías o ya sorteadas.
- Descargar un respaldo JSON de las rifas y sus registros desde el panel.
- Validación de teléfono y fecha del sorteo, y límite de 10 solicitudes de reserva cada 10 minutos por conexión.
- Sesiones de administrador con cookie HttpOnly, SameSite Strict, protección CSRF, límite de intentos de acceso y contraseña almacenada como hash scrypt.

## Alcance de privacidad

El servidor escucha solo en `127.0.0.1`, así que la web solo funciona en esta laptop. No es una web pública hospedada ni incluye pagos en línea, notificaciones, sorteo automático ni verificación externa del ganador. No cambies el host a `0.0.0.0` ni publiques el puerto directamente en Internet. Para compartirla públicamente hace falta alojamiento con HTTPS y una base de datos adecuada.

El archivo `data.json` se crea al iniciar y está excluido de Git porque contiene el hash de acceso y los datos de contacto de participantes. Los respaldos descargados contienen información personal: consérvalos en un lugar privado y elimina las copias que ya no necesites.

La persona que solicita un número verá una confirmación de que el administrador coordinará el pago. Revisa los datos de la reserva y confirma el pago por tu cuenta antes de marcar el número como vendido.
