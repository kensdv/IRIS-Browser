const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const sizes = [16, 32, 64, 128, 256, 512, 1024];
const sourcePng = path.join(__dirname, "../assets/branding/aura-logo.png");

/** Resize the mark and clip it to a rounded square with transparent corners. */
function roundedIcon(size) {
  const radius = Math.round(size * 0.22);
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<rect x="0" y="0" width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#fff"/>` +
      `</svg>`
  );
  return sharp(sourcePng)
    .resize(size, size, { fit: "cover" })
    .composite([{ input: mask, blend: "dest-in" }])
    .png();
}

async function generateIcons() {
  if (!fs.existsSync(sourcePng)) {
    throw new Error(`Missing logo source: ${sourcePng}`);
  }

  const outputDir = path.join(__dirname, "../assets/branding/icons");
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  for (const size of sizes) {
    const outputPath = path.join(outputDir, `icon-${size}x${size}.png`);
    await roundedIcon(size).toFile(outputPath);
    console.log(`Generated: ${outputPath}`);
  }

  // Keep the 1024px main PNG in sync with the canonical source.
  const mainPng = path.join(__dirname, "../assets/branding/aura-logo-1024.png");
  await roundedIcon(1024).toFile(mainPng);
  console.log(`Generated: ${mainPng}`);
}

generateIcons().catch((error) => {
  console.error(error);
  process.exit(1);
});
