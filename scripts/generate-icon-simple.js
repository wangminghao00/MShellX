#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const https = require('https');

// 使用 cloudconvert API 或者本地 ImageMagick
// 这里用最简单的方式：调用系统命令

const { execSync } = require('child_process');

const srcDir = path.join(__dirname, '..', 'src-tauri', 'branding');
const iconDir = path.join(__dirname, '..', 'src-tauri', 'icons');
const svgFile = path.join(srcDir, 'mshellx-icon-source.svg');

// 检查 ImageMagick 是否安装
try {
  execSync('convert --version', { stdio: 'ignore' });
  console.log('✓ ImageMagick found');
  
  // 生成各种尺寸
  const sizes = [32, 64, 128, 256, 512, 1024];
  
  sizes.forEach(size => {
    const outputFile = size === 1024 
      ? path.join(srcDir, 'mshellx-icon-source-1024.png')
      : path.join(iconDir, `icon-${size}.png`);
    
    try {
      execSync(`convert -background none -size ${size}x${size} "${svgFile}" -resize ${size}x${size} "${outputFile}"`, {
        stdio: 'inherit'
      });
      console.log(`✓ Generated icon-${size}.png`);
    } catch (e) {
      console.error(`✗ Failed to generate icon-${size}.png`);
    }
  });
  
  console.log('\n✓ All icons generated successfully!');
} catch (e) {
  console.error('ImageMagick not found. Please install it:');
  console.error('  Windows: choco install imagemagick');
  console.error('  macOS: brew install imagemagick');
  console.error('  Linux: sudo apt install imagemagick');
  process.exit(1);
}
