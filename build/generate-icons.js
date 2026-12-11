const fs = require("fs");
const path = require("path");
const svg2img = require("svg2img");

const sizes = [16, 32, 64, 128, 256, 512, 1024];
const iconSvg = fs.readFileSync(
  path.join(__dirname, "../assets/branding/iris-logo-icon.svg"),
  "utf-8"
);

async function generateIcons() {
  const outputDir = path.join(__dirname, "../assets/branding/icons");
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  for (const size of sizes) {
    await new Promise((resolve, reject) => {
      svg2img(iconSvg, { width: size, height: size }, (error, buffer) => {
        if (error) {
          reject(error);
          return;
        }
        const outputPath = path.join(outputDir, `icon-${size}x${size}.png`);
        fs.writeFileSync(outputPath, buffer);
        console.log(`Generated: ${outputPath}`);
        resolve();
      });
    });
  }

  // Also generate 1024px main PNG
  await new Promise((resolve, reject) => {
    svg2img(iconSvg, { width: 1024, height: 1024 }, (error, buffer) => {
      if (error) {
        reject(error);
        return;
      }
      const outputPath = path.join(__dirname, "../assets/branding/iris-logo-1024.png");
      fs.writeFileSync(outputPath, buffer);
      console.log(`Generated: ${outputPath}`);
      resolve();
    });
  });

  console.log("All icons generated successfully!");
}

generateIcons().catch(console.error);
