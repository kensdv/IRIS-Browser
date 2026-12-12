// Convert PNG to ICO format
// Run with: node build/generate-ico.js

const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const sizes = [16, 32, 48, 64, 128, 256];
const inputPng = path.join(__dirname, '../assets/branding/icons/icon-256x256.png');
const outputIco = path.join(__dirname, '../assets/branding/icons/icon-256x256.ico');

async function generateICO() {
  const buffers = [];

  for (const size of sizes) {
    try {
      const buffer = await sharp(inputPng)
        .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();

      buffers.push({
        size,
        buffer
      });
      console.log(`Generated ${size}x${size} PNG`);
    } catch (err) {
      console.error(`Error generating ${size}x${size}:`, err);
    }
  }

  // Simple ICO header and directory
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Image type (1 = ICO)
  header.writeUInt16LE(buffers.length, 4); // Number of images

  let offset = 6 + buffers.length * 16;
  const directory = Buffer.alloc(buffers.length * 16);

  buffers.forEach((item, i) => {
    const dirOffset = i * 16;
    directory.writeUInt8(item.size >= 256 ? 0 : item.size, dirOffset); // Width
    directory.writeUInt8(item.size >= 256 ? 0 : item.size, dirOffset + 1); // Height
    directory.writeUInt8(0, dirOffset + 2); // Color palette
    directory.writeUInt8(0, dirOffset + 3); // Reserved
    directory.writeUInt16LE(1, dirOffset + 4); // Color planes
    directory.writeUInt16LE(32, dirOffset + 6); // Bits per pixel
    directory.writeUInt32LE(item.buffer.length, dirOffset + 8); // Size of image data
    directory.writeUInt32LE(offset, dirOffset + 12); // Offset

    offset += item.buffer.length;
  });

  const ico = Buffer.concat([header, directory, ...buffers.map(b => b.buffer)]);
  fs.writeFileSync(outputIco, ico);
  console.log(`\nCreated ${outputIco}`);
}

generateICO().catch(console.error);
