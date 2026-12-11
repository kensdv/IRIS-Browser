const fs = require("fs");
const path = require("path");

const sourceDir = path.join(__dirname, "../assets");
const targetDir = path.join(__dirname, "../dist/assets");

function copyRecursiveSync(src, dest) {
  const exists = fs.existsSync(src);
  const stats = exists && fs.statSync(src);
  const isDirectory = exists && stats.isDirectory();
  if (isDirectory) {
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest, { recursive: true });
    }
    fs.readdirSync(src).forEach((childItemName) => {
      copyRecursiveSync(path.join(src, childItemName), path.join(dest, childItemName));
    });
  } else {
    fs.copyFileSync(src, dest);
  }
}

if (fs.existsSync(sourceDir)) {
  copyRecursiveSync(sourceDir, targetDir);
  console.log("Assets copied to dist/assets");
} else {
  console.log("Source assets directory not found");
}
