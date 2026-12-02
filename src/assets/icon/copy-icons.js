const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, 'favicon.png');
const sizes = [72, 96, 128, 144, 152, 192, 384, 512];

sizes.forEach(size => {
  const dest = path.join(__dirname, `icon-${size}.png`);
  if (!fs.existsSync(dest)) {
    fs.copyFileSync(src, dest);
    console.log(`Creado placeholder: icon-${size}.png`);
  } else {
    console.log(`Ya existe: icon-${size}.png`);
  }
});
