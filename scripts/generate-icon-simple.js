#!/usr/bin/env node

async function main() {
  const path = await import("node:path");
  const { execSync } = await import("node:child_process");

  const srcDir = path.join(__dirname, "..", "src-tauri", "branding");
  const iconDir = path.join(__dirname, "..", "src-tauri", "icons");
  const svgFile = path.join(srcDir, "mshellx-icon-source.svg");
  const sizes = [32, 64, 128, 256, 512, 1024];

  try {
    execSync("convert --version", { stdio: "ignore" });
    console.log("ImageMagick found");

    for (const size of sizes) {
      const outputFile =
        size === 1024
          ? path.join(srcDir, "mshellx-icon-source-1024.png")
          : path.join(iconDir, `icon-${size}.png`);

      try {
        execSync(
          `convert -background none -size ${size}x${size} "${svgFile}" -resize ${size}x${size} "${outputFile}"`,
          { stdio: "inherit" },
        );
        console.log(`Generated icon-${size}.png`);
      } catch {
        console.error(`Failed to generate icon-${size}.png`);
      }
    }

    console.log("\nAll icons generated successfully.");
  } catch {
    console.error("ImageMagick not found. Please install it:");
    console.error("  Windows: choco install imagemagick");
    console.error("  macOS: brew install imagemagick");
    console.error("  Linux: sudo apt install imagemagick");
    process.exit(1);
  }
}

void main();
