#!/usr/bin/env node

async function main() {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { execSync } = await import("node:child_process");

  const rootDir = path.join(__dirname, "..");
  const srcDir = path.join(rootDir, "src-tauri", "branding");
  const iconDir = path.join(rootDir, "src-tauri", "icons");
  const svgFile = path.join(srcDir, "mshellx-icon-source.svg");
  const requiredIcons = [
    "icon.png",
    "icon.ico",
    "icon.icns",
    "32x32.png",
    "128x128.png",
    "128x128@2x.png",
  ];

  console.log("Regenerating icons from SVG...\n");
  console.log("Running: pnpm tauri icon");
  execSync(`pnpm tauri icon "${svgFile}" -o "${iconDir}"`, {
    cwd: rootDir,
    stdio: "inherit",
  });

  console.log("\nIcons regenerated successfully.");
  console.log(`Icons location: ${iconDir}`);
  console.log("\nVerifying icon files:");

  for (const icon of requiredIcons) {
    const iconPath = path.join(iconDir, icon);
    if (fs.existsSync(iconPath)) {
      const stats = fs.statSync(iconPath);
      console.log(`  OK ${icon} (${(stats.size / 1024).toFixed(1)}KB)`);
    } else {
      console.log(`  MISSING ${icon}`);
    }
  }
}

void main().catch((error) => {
  console.error("Error regenerating icons:");
  console.error(error instanceof Error ? error.message : String(error));
  console.error("\nMake sure you have:");
  console.error("  1. ImageMagick installed (convert command)");
  console.error("  2. Tauri CLI installed (pnpm tauri)");
  console.error("  3. Valid SVG file at:", "src-tauri/branding/mshellx-icon-source.svg");
  process.exit(1);
});
