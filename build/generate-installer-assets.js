// Generate basic BMP images for the installer
// Run with: node build/generate-installer-assets.js

const fs = require('fs');
const path = require('path');

// BMP file header (14 bytes)
const BMP_HEADER = Buffer.from([
  0x42, 0x4D, // "BM" signature
  0x00, 0x00, 0x00, 0x00, // File size (will be updated)
  0x00, 0x00, 0x00, 0x00, // Reserved
  0x36, 0x00, 0x00, 0x00  // Offset to pixel data
]);

// DIB header (40 bytes - BITMAPINFOHEADER)
function createDIBHeader(width, height) {
  const buffer = Buffer.alloc(40);
  buffer.writeUInt32LE(40, 0); // Header size
  buffer.writeInt32LE(width, 4); // Width
  buffer.writeInt32LE(height, 8); // Height (positive = bottom-up)
  buffer.writeUInt16LE(1, 12); // Planes
  buffer.writeUInt16LE(24, 14); // Bits per pixel (24-bit RGB)
  buffer.writeUInt32LE(0, 16); // Compression (BI_RGB)
  buffer.writeUInt32LE(0, 20); // Image size (0 for BI_RGB)
  buffer.writeInt32LE(2835, 24); // X pixels per meter (72 DPI)
  buffer.writeInt32LE(2835, 28); // Y pixels per meter (72 DPI)
  buffer.writeUInt32LE(0, 32); // Colors used
  buffer.writeUInt32LE(0, 36); // Important colors
  return buffer;
}

// Fill with burgundy color (#4A0E1A) = R=74, G=14, B=26
function createBurgundyPixelData(width, height) {
  const rowSize = Math.ceil((width * 24) / 32) * 4; // Padded to 4 bytes
  const pixelData = Buffer.alloc(rowSize * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = y * rowSize + x * 3;
      pixelData[offset] = 26;     // B
      pixelData[offset + 1] = 14; // G
      pixelData[offset + 2] = 74; // R
    }
  }
  return pixelData;
}

function createBMP(width, height, filename) {
  const dibHeader = createDIBHeader(width, height);
  const pixelData = createBurgundyPixelData(width, height);
  const fileSize = 14 + 40 + pixelData.length;

  const header = Buffer.from(BMP_HEADER);
  header.writeUInt32LE(fileSize, 2);

  const bmp = Buffer.concat([header, dibHeader, pixelData]);
  fs.writeFileSync(filename, bmp);
  console.log(`Created ${filename} (${width}x${height})`);
}

// Create installer assets
const installerDir = path.join(__dirname, '../assets/installer');

if (!fs.existsSync(installerDir)) {
  fs.mkdirSync(installerDir, { recursive: true });
}

// Header image: 150x57 pixels
createBMP(150, 57, path.join(installerDir, 'installer-header.bmp'));

// Sidebar image: 164x314 pixels
createBMP(164, 314, path.join(installerDir, 'installer-sidebar.bmp'));

console.log('\nNote: These are placeholder burgundy-colored BMP files.');
console.log('Replace them with actual branded images for production.');
console.log('\nRequirements:');
console.log('- installer-header.bmp: 150x57 pixels, 24-bit BMP');
console.log('- installer-sidebar.bmp: 164x314 pixels, 24-bit BMP');
