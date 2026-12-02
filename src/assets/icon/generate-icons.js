/**
 * INSTRUCCIONES PARA GENERAR ICONOS PWA
 * ======================================
 * 
 * Tienes dos opciones fáciles:
 * 
 * OPCIÓN A — Online (más fácil):
 * 1. Ve a https://realfavicongenerator.net
 * 2. Sube tu logo/imagen del restaurante
 * 3. Descarga el paquete de iconos
 * 4. Copia los archivos .png a: src/assets/icon/
 *    Renómbralos como: icon-72.png, icon-96.png, icon-128.png,
 *    icon-144.png, icon-152.png, icon-192.png, icon-384.png, icon-512.png
 * 
 * OPCIÓN B — Con Sharp (Node.js), ejecuta en tu terminal:
 *   npm install sharp --save-dev
 *   node src/assets/icon/generate-icons.js
 * 
 * POR AHORA: La app usa favicon.png como fallback para todos los tamaños.
 * Los iconos grandes (192, 512) son los MÁS IMPORTANTES para la instalación PWA.
 */

const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const INPUT = path.join(__dirname, 'favicon.png');
const OUTPUT_DIR = __dirname;

const sizes = [96, 192, 512];

(async () => {
  for (const size of sizes) {
    const output = path.join(OUTPUT_DIR, `icon-${size}.png`);
    await sharp(INPUT)
      .resize(size, size, { fit: 'contain', background: { r: 15, g: 23, b: 42, alpha: 1 } })
      .png()
      .toFile(output);
    console.log(`✅ Generado: icon-${size}.png`);
  }
  console.log('🎉 Todos los iconos PWA generados en src/assets/icon/');
})();

