#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// 简单的 SVG 转 PNG 方案：使用 canvas 库
// 如果没有安装，运行: npm install canvas

try {
  const { createCanvas } = require('canvas');
  
  const sizes = [32, 64, 128, 256, 512, 1024];
  const srcDir = path.join(__dirname, '..', 'src-tauri', 'branding');
  const iconDir = path.join(__dirname, '..', 'src-tauri', 'icons');
  
  sizes.forEach(size => {
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');
    
    // 背景渐变
    const gradient = ctx.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, '#0f172a');
    gradient.addColorStop(1, '#1e293b');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    
    // 圆形背景
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.3)';
    ctx.lineWidth = size * 0.004;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.47, 0, Math.PI * 2);
    ctx.stroke();
    
    // 内圆
    ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.41, 0, Math.PI * 2);
    ctx.fill();
    
    // 终端符号 >
    ctx.strokeStyle = 'rgba(6, 182, 212, 1)';
    ctx.lineWidth = size * 0.02;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(size * 0.27, size * 0.31);
    ctx.lineTo(size * 0.35, size * 0.39);
    ctx.lineTo(size * 0.27, size * 0.47);
    ctx.stroke();
    
    // 终端符号 _
    ctx.beginPath();
    ctx.moveTo(size * 0.65, size * 0.57);
    ctx.lineTo(size * 0.73, size * 0.57);
    ctx.stroke();
    
    // X 符号
    ctx.lineWidth = size * 0.028;
    ctx.beginPath();
    ctx.moveTo(size * 0.3, size * 0.3);
    ctx.lineTo(size * 0.7, size * 0.7);
    ctx.stroke();
    
    ctx.beginPath();
    ctx.moveTo(size * 0.7, size * 0.3);
    ctx.lineTo(size * 0.3, size * 0.7);
    ctx.stroke();
    
    // 装饰点
    ctx.fillStyle = 'rgba(6, 182, 212, 0.6)';
    const dotRadius = size * 0.012;
    [
      [size * 0.2, size * 0.2],
      [size * 0.8, size * 0.2],
      [size * 0.2, size * 0.8],
      [size * 0.8, size * 0.8]
    ].forEach(([x, y]) => {
      ctx.beginPath();
      ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
      ctx.fill();
    });
    
    // 外圆环
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.8)';
    ctx.lineWidth = size * 0.003;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.47, 0, Math.PI * 2);
    ctx.stroke();
    
    // 保存
    const buffer = canvas.toBuffer('image/png');
    const filename = size === 1024 ? 'mshellx-icon-source-1024.png' : `icon-${size}.png`;
    const filepath = size === 1024 
      ? path.join(srcDir, filename)
      : path.join(iconDir, filename);
    
    fs.writeFileSync(filepath, buffer);
    console.log(`✓ Generated ${filename} (${size}x${size})`);
  });
  
  console.log('\n✓ All icons generated successfully!');
} catch (error) {
  console.error('Error:', error.message);
  console.error('\nTo use this script, install canvas:');
  console.error('  npm install canvas');
  process.exit(1);
}
