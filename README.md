# Fondo Ubuntu

Sistema contable y app para un fondo de ahorro familiar. Aquí solo está el código: los datos viven en una hoja de cálculo privada de Google.

- **App** (`docs/`): página instalable en iPhone y Android, publicada con GitHub Pages. Cada asociado entra con su celular y su PIN, consulta lo suyo y reporta pagos con comprobante. El tesorero verifica, registra, crea préstamos y carga el extracto del banco.
- **Sistema** (`apps-script/`): proyecto de Apps Script vinculado a la hoja de cálculo. Calcula ahorros, préstamos, multas y utilidades; lee comprobantes y extractos con el OCR de Google; crea los planes de pago en PDF y guarda respaldos.

## Cómo funciona

1. Las hojas de entrada (`MOVIMIENTOS`, `PRESTAMOS`, `PLAN_CUOTAS`, `BANCO`, …) son la única fuente de datos.
2. `Motor.gs` calcula todo a partir de ellas. No lee ni escribe hojas, así que se puede probar en Node.
3. La app habla con `doPost` en `Api.gs`. Cada acción declara quién puede usarla.
4. Al cargar un extracto, cada línea del banco se cruza con su movimiento. Lo que no se pueda cruzar queda por clasificar hasta que el saldo cuadre.

Los PIN se guardan como resumen con sal y clave secreta en las propiedades del script, no en la hoja. Los comprobantes quedan privados en Drive.

## Probar en el computador

```
node pruebas/prueba.js       # recorre la API con un fondo inventado
node pruebas/emulador.js     # abre la app en http://localhost:8787
```

Para entrar al emulador, define los PIN de prueba: `PINES='{"ANA":"481062"}' node pruebas/emulador.js` y usa el celular `3000000001`.

## Instalar

1. Crea una hoja de cálculo y abre Extensiones → Apps Script. Copia los archivos de `apps-script/`.
2. Ejecuta `instalar` y autoriza los permisos.
3. Implementa el proyecto como aplicación web: ejecutar como tú, acceso para cualquier persona.
4. Pega la dirección que termina en `/exec` en `docs/config.js` y publica `docs/` con GitHub Pages.
5. En la hoja, usa el menú del fondo (o Extensiones → Macros) para darle un PIN a cada persona.

La fuente [Gabarito](https://github.com/naipefoundry/gabarito) se distribuye con licencia OFL (`docs/fuentes/LICENCIA-OFL.txt`).
