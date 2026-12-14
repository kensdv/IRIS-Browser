const fs = require('fs');
const path = require('path');

const sourceDir = path.join(__dirname, '..', 'assets');
const destDir = path.join(__dirname, '..', 'dist', 'assets');

// Create destination directory if it doesn't exist
if (!fs.existsSync(destDir)) {
  fs.mkdirSync(destDir, { recursive: true });
}

// Copy branding assets
const brandingFiles = [
  'aura-logo.png',
  'aura-logo-1024.png',
  'iris-logo-full.svg',
  'iris-logo-icon.svg',
  'iris-logo-mono.svg',
  'iris-logo-1024.png'
];

for (const file of brandingFiles) {
  const src = path.join(sourceDir, 'branding', file);
  const dest = path.join(destDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    console.log(`Copied ${file}`);
  }
}

// Copy icons folder
const iconsSource = path.join(sourceDir, 'branding', 'icons');
const iconsDest = path.join(destDir, 'icons');
if (fs.existsSync(iconsSource)) {
  if (!fs.existsSync(iconsDest)) {
    fs.mkdirSync(iconsDest, { recursive: true });
  }
  const iconFiles = fs.readdirSync(iconsSource);
  for (const file of iconFiles) {
    fs.copyFileSync(path.join(iconsSource, file), path.join(iconsDest, file));
  }
  console.log('Copied icons');
}

// Copy fingerprint verifier HTML
const verifierSource = path.join(__dirname, '..', 'src', 'main', 'fingerprint', 'verifier.html');
const verifierDest = path.join(__dirname, '..', 'dist', 'verifier.html');
if (fs.existsSync(verifierSource)) {
  fs.copyFileSync(verifierSource, verifierDest);
  console.log('Copied verifier.html');
}

// Copy Chromium assets (capabilities manifest for patched binary)
const chromiumSource = path.join(sourceDir, 'chromium');
const chromiumDest = path.join(destDir, 'chromium');
if (fs.existsSync(chromiumSource)) {
  if (!fs.existsSync(chromiumDest)) {
    fs.mkdirSync(chromiumDest, { recursive: true });
  }
  const chromiumFiles = fs.readdirSync(chromiumSource);
  for (const file of chromiumFiles) {
    fs.copyFileSync(path.join(chromiumSource, file), path.join(chromiumDest, file));
  }
  console.log('Copied chromium assets');
}

console.log('Assets copied successfully');
