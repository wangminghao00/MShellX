#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const srcDir = path.join(__dirname, '..', 'src-tauri', 'branding');
const iconDir = path.join(__dirname, '..', 'src-tauri', 'icons');
const svgFile = path.join(srcDir, 'mshellx-icon-source.svg');

console.log('🔄 Regenerating icons from SVG...\n');

try {
  // 使用 Tauri CLI 生成图标
  console.log('📦 Running: pnpm tauri icon');
  execSync(`pnpm tauri icon "${svgFile}" -o "${iconDir}"`, {
    cwd: path.join(__dirname, '..'),
    stdio: 'inherit'
  });
  
  console.log('\n✅ Icons regenerated successfully!');
  console.log(`📁 Icons location: ${iconDir}`);
  
  // 验证关键图标文件
  const requiredIcons = [
    'icon.png',
    'icon.ico',
    'icon.icns',
    '32x32.png',
    '128x128.png',
    '128x128@2x.png'
  ];
  
  console.log('\n📋 Verifying icon files:');
  requiredIcons.forEach(icon => {
    const iconPath = path.join(iconDir, icon);
    if (fs.existsSync(iconPath)) {
      const stats = fs.statSync(iconPath);
      console.log(`  ✅ ${icon} (${(stats.size / 1024).toFixed(1)}KB)`);
    } else {
      console.log(`  ❌ ${icon} (missing)`);
    }
  });
  
} catch (error) {
  console.error('❌ Error regenerating icons:');
  console.error(error.message);
  console.error('\n💡 Make sure you have:');
  console.error('  1. ImageMagick installed (convert command)');
  console.error('  2. Tauri CLI installed (pnpm tauri)');
  console.error('  3. Valid SVG file at:', svgFile);
  process.exit(1);
}
