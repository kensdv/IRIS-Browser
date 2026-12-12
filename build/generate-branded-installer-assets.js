// Generate installer BMP assets with IRIS branding
// Run with: node build/generate-branded-installer-assets.js

const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const logoPath = path.join(__dirname, '../assets/branding/iris-logo-mono.svg');
const installerDir = path.join(__dirname, '../assets/installer');

// Dark burgundy/purple background
const bgColor = { r: 74, g: 14, b: 26 }; // #4A0E1A

async function createHeaderBMP() {
  // Header: 150x57 pixels
  const width = 150;
  const height = 57;

  // Create solid background
  const background = sharp({
    create: {
      width,
      height,
      channels: 3,
      background: bgColor
    }
  });

  let finalImage = background;

  // Try to add logo if SVG exists
  if (fs.existsSync(logoPath)) {
    try {
      const logo = await sharp(logoPath)
        .resize(40, 40, { fit: 'contain' })
        .toBuffer();

      finalImage = await background
        .composite([{ input: logo, left: 105, top: 8 }]);
    } catch (err) {
      console.log('Could not add logo to header:', err.message);
    }
  }

  // Convert to BMP
  const headerBMP = await finalImage
    .toFormat('bmp')
    .toBuffer();

  fs.writeFileSync(path.join(installerDir, 'installer-header.bmp'), headerBMP);
  console.log('Created installer-header.bmp (150x57)');
}

async function createSidebarBMP() {
  // Sidebar: 164x314 pixels
  const width = 164;
  const height = 314;

  // Create solid background
  const background = sharp({
    create: {
      width,
      height,
      channels: 3,
      background: bgColor
    }
  });

  let finalImage = background;

  // Try to add logo if SVG exists
  if (fs.existsSync(logoPath)) {
    try {
      const logo = await sharp(logoPath)
        .resize(80, 80, { fit: 'contain' })
        .toBuffer();

      finalImage = await background
        .composite([{ input: logo, left: 42, top: 117 }]);
    } catch (err) {
      console.log('Could not add logo to sidebar:', err.message);
    }
  }

  // Convert to BMP
  const sidebarBMP = await finalImage
    .toFormat('bmp')
    .toBuffer();

  fs.writeFileSync(path.join(installerDir, 'installer-sidebar.bmp'), sidebarBMP);
  console.log('Created installer-sidebar.bmp (164x314)');
}

async function main() {
  if (!fs.existsSync(installerDir)) {
    fs.mkdirSync(installerDir, { recursive: true });
  }

  await createHeaderBMP();
  await createSidebarBMP();

  console.log('\nInstaller assets generated with IRIS branding.');
}

main().catch(console.error);
