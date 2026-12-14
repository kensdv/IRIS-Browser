// Generate installer BMP assets with IRIS branding.
// Run with: node build/generate-branded-installer-assets.js
//
// sharp no longer writes BMP, so we composite with sharp, read raw RGB pixels,
// and encode a standard 24-bit bottom-up BMP ourselves.

const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const logoPath = path.join(__dirname, '../assets/branding/aura-logo.png');
const logoPngFallback = path.join(__dirname, '../assets/branding/aura-logo-1024.png');
const installerDir = path.join(__dirname, '../assets/installer');

// Deep teal/slate background taken from the Aura mark (#0E1C22).
const bgColor = { r: 14, g: 28, b: 34 };

function encodeBMP(rgb, width, height) {
  const rowSize = Math.ceil((width * 3) / 4) * 4; // padded to 4 bytes
  const pixelDataSize = rowSize * height;
  const fileSize = 14 + 40 + pixelDataSize;
  const bmp = Buffer.alloc(fileSize);

  // BITMAPFILEHEADER
  bmp.write('BM', 0, 'ascii');
  bmp.writeUInt32LE(fileSize, 2);
  bmp.writeUInt32LE(0, 6);
  bmp.writeUInt32LE(14 + 40, 10);

  // BITMAPINFOHEADER
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(width, 18);
  bmp.writeInt32LE(height, 22); // positive = bottom-up
  bmp.writeUInt16LE(1, 26); // planes
  bmp.writeUInt16LE(24, 28); // bits per pixel
  bmp.writeUInt32LE(0, 30); // BI_RGB
  bmp.writeUInt32LE(pixelDataSize, 34);
  bmp.writeInt32LE(2835, 38); // 72 DPI
  bmp.writeInt32LE(2835, 42);
  bmp.writeUInt32LE(0, 46);
  bmp.writeUInt32LE(0, 50);

  // Pixel data: BMP stores BGR, rows bottom-up.
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 3;
    const dstRow = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const s = srcRow + x * 3;
      const d = dstRow + x * 3;
      bmp[d] = rgb[s + 2]; // B
      bmp[d + 1] = rgb[s + 1]; // G
      bmp[d + 2] = rgb[s]; // R
    }
  }
  return bmp;
}

async function buildBMP({ width, height, logoSize, logoLeft, logoTop, filename }) {
  const background = sharp({
    create: { width, height, channels: 3, background: bgColor }
  });

  const composites = [];
  const source = fs.existsSync(logoPath) ? logoPath : logoPngFallback;
  if (fs.existsSync(source)) {
    try {
      const radius = Math.round(logoSize * 0.22);
      const mask = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${logoSize}" height="${logoSize}">` +
          `<rect x="0" y="0" width="${logoSize}" height="${logoSize}" rx="${radius}" ry="${radius}" fill="#fff"/>` +
          `</svg>`
      );
      const logo = await sharp(source)
        .resize(logoSize, logoSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .composite([{ input: mask, blend: 'dest-in' }])
        .png()
        .toBuffer();
      composites.push({ input: logo, left: logoLeft, top: logoTop });
    } catch (err) {
      console.log(`Could not prepare logo for ${filename}:`, err.message);
    }
  }

  const { data } = await background
    .composite(composites)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const bmp = encodeBMP(data, width, height);
  fs.writeFileSync(path.join(installerDir, filename), bmp);
  console.log(`Created ${filename} (${width}x${height}) with ${composites.length} logo layer(s)`);
}

async function main() {
  if (!fs.existsSync(installerDir)) {
    fs.mkdirSync(installerDir, { recursive: true });
  }

  await buildBMP({
    width: 150,
    height: 57,
    logoSize: 40,
    logoLeft: 105,
    logoTop: 8,
    filename: 'installer-header.bmp'
  });

  await buildBMP({
    width: 164,
    height: 314,
    logoSize: 80,
    logoLeft: 42,
    logoTop: 117,
    filename: 'installer-sidebar.bmp'
  });

  console.log('\nInstaller assets generated with IRIS branding.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
