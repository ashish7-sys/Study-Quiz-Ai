import React, { useEffect, useRef } from "react";
import "./ProfileAvatar.css";

interface ProfileAvatarProps {
  name: string;
  size?: number;
  className?: string;
}

interface Palette {
  c1: string;
  c2: string;
  gem: string;
}

interface Identity {
  palette: Palette;
  seed: number;
  initial: string;
}

interface Sparkle {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  color: string;
}

const PALETTES: Palette[] = [
  { c1: "#00D0FF", c2: "#D91EFF", gem: "#8A2BFF" },
  { c1: "#FFB830", c2: "#FF2A6D", gem: "#FF4D8D" },
  { c1: "#00F5A8", c2: "#0077FF", gem: "#00D4FF" },
  { c1: "#FF4D32", c2: "#B800FF", gem: "#FF2E93" },
  { c1: "#6BE8FF", c2: "#3B5BFF", gem: "#6E7BFF" },
  { c1: "#FF6EC7", c2: "#7A2BFF", gem: "#D946EF" },
  { c1: "#B5FF4B", c2: "#00AFA5", gem: "#00E5B8" },
  { c1: "#FFE15A", c2: "#FF4D32", gem: "#FF7A2F" },
  { c1: "#00FFCB", c2: "#5B38FF", gem: "#4F6BFF" },
  { c1: "#FF4EEC", c2: "#FF9D36", gem: "#FF5C9E" },
  { c1: "#80E8FF", c2: "#8D30FF", gem: "#6C5CE7" },
  { c1: "#FF6A00", c2: "#D000FF", gem: "#E031A4" }
];

function getIdentity(name: string): Identity {
  const clean = (name || "").trim();
  let hash = 0;

  for (const char of clean.toUpperCase()) {
    hash = (hash * 31 + char.charCodeAt(0)) | 0;
  }

  const seed = hash >>> 0;
  const index = seed % PALETTES.length;
  const initial = Array.from(clean)[0]?.toUpperCase() || "?";

  return {
    palette: PALETTES[index],
    seed: seed || 424242,
    initial
  };
}

function createRng(seed: number): () => number {
  let s = seed || 123456;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

let cachedBrushedCanvas: HTMLCanvasElement | null = null;

function getBrushedMetalCanvas(): HTMLCanvasElement {
  if (cachedBrushedCanvas) return cachedBrushedCanvas;

  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return c;

  const rand = createRng(99117);
  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate((-36 * Math.PI) / 180);
  ctx.translate(-220, -220);

  for (let i = 0; i < 680; i++) {
    const y = rand() * 440;
    const x = rand() * 120;
    const len = 180 + rand() * 260;
    const bright = rand() > 0.47;
    ctx.strokeStyle = bright
      ? `rgba(255, 255, 255, ${0.06 + rand() * 0.16})`
      : `rgba(6, 10, 24, ${0.11 + rand() * 0.2})`;
    ctx.lineWidth = 0.55 + rand() * 1.05;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }
  ctx.restore();

  cachedBrushedCanvas = c;
  return c;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawFlare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  intensity = 1
) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  const halo = ctx.createRadialGradient(x, y, 0, x, y, size * 1.55);
  halo.addColorStop(0, `rgba(255, 255, 255, ${0.98 * intensity})`);
  halo.addColorStop(0.2, hexToRgba(color, 0.78 * intensity));
  halo.addColorStop(0.55, hexToRgba(color, 0.18 * intensity));
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, size * 1.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(255, 255, 255, ${0.96 * intensity})`;
  const drawSpike = (rx: number, ry: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y - ry);
    ctx.quadraticCurveTo(x + rx * 0.09, y - ry * 0.09, x + rx, y);
    ctx.quadraticCurveTo(x + rx * 0.09, y + ry * 0.09, x, y + ry);
    ctx.quadraticCurveTo(x - rx * 0.09, y + ry * 0.09, x - rx, y);
    ctx.quadraticCurveTo(x - rx * 0.09, y - ry * 0.09, x, y - ry);
    ctx.closePath();
    ctx.fill();
  };

  drawSpike(size * 1.45, size * 0.16);
  drawSpike(size * 0.16, size * 1.45);
  ctx.restore();
}

function drawPlasmaBolt(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  rand: () => number,
  width: number,
  jitter: number
) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const steps = 10;
  const pts: [number, number][] = [[x1, y1]];

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const bx = x1 + (x2 - x1) * t + (rand() - 0.5) * jitter;
    const by = y1 + (y2 - y1) * t + (rand() - 0.5) * jitter;
    pts.push([bx, by]);
  }
  pts.push([x2, y2]);

  ctx.strokeStyle = hexToRgba(color, 0.65);
  ctx.lineWidth = width * 2.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.filter = "blur(4px)";
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();

  ctx.filter = "none";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
  ctx.restore();
}

function drawFacetedGem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  gemColor: string,
  c1: string,
  c2: string
) {
  ctx.save();

  ctx.globalCompositeOperation = "lighter";
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, ry * 2.0);
  glow.addColorStop(0, hexToRgba(gemColor, 0.9));
  glow.addColorStop(0.45, hexToRgba(c2, 0.34));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, ry * 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";

  const bezelGrad = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
  bezelGrad.addColorStop(0, "#ffffff");
  bezelGrad.addColorStop(0.3, "#b2c6e6");
  bezelGrad.addColorStop(0.68, "#232c48");
  bezelGrad.addColorStop(1, "#edf4ff");

  ctx.beginPath();
  ctx.moveTo(cx, cy - ry * 1.3);
  ctx.lineTo(cx + rx * 1.3, cy);
  ctx.lineTo(cx, cy + ry * 1.3);
  ctx.lineTo(cx - rx * 1.3, cy);
  ctx.closePath();
  ctx.fillStyle = bezelGrad;
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = "#060914";
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, cy - ry * 1.04);
  ctx.lineTo(cx + rx * 1.04, cy);
  ctx.lineTo(cx, cy + ry * 1.04);
  ctx.lineTo(cx - rx * 1.04, cy);
  ctx.closePath();
  ctx.fillStyle = "#0e0320";
  ctx.fill();

  const irx = rx * 0.44;
  const iry = ry * 0.44;

  const facets: { pts: [number, number][]; fill: string }[] = [
    { pts: [[cx, cy - ry], [cx - rx, cy], [cx - irx, cy], [cx, cy - iry]], fill: "#f2e7ff" },
    { pts: [[cx, cy - ry], [cx + rx, cy], [cx + irx, cy], [cx, cy - iry]], fill: gemColor },
    { pts: [[cx - rx, cy], [cx, cy + ry], [cx, cy + iry], [cx - irx, cy]], fill: c1 },
    { pts: [[cx + rx, cy], [cx, cy + ry], [cx, cy + iry], [cx + irx, cy]], fill: "#210454" }
  ];

  facets.forEach((f) => {
    ctx.beginPath();
    ctx.moveTo(f.pts[0][0], f.pts[0][1]);
    for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = f.fill;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.38)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });

  const tableGrad = ctx.createLinearGradient(cx - irx, cy - iry, cx + irx, cy + iry);
  tableGrad.addColorStop(0, "#ffffff");
  tableGrad.addColorStop(0.32, gemColor);
  tableGrad.addColorStop(1, "#2b066e");
  ctx.beginPath();
  ctx.moveTo(cx, cy - iry);
  ctx.lineTo(cx + irx, cy);
  ctx.lineTo(cx, cy + iry);
  ctx.lineTo(cx - irx, cy);
  ctx.closePath();
  ctx.fillStyle = tableGrad;
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx - rx * 0.16, cy - ry * 0.22, Math.max(2, rx * 0.13), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawRoyalCrown(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  c1: string,
  c2: string,
  gemColor: string
) {
  const brushedCanvas = getBrushedMetalCanvas();
  ctx.save();

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.95)";
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#050712";
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 14, 170, 35, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const underGrad = ctx.createLinearGradient(cx - 172, baseY, cx + 172, baseY);
  underGrad.addColorStop(0, c1);
  underGrad.addColorStop(0.24, "#1a243d");
  underGrad.addColorStop(0.5, "#04060e");
  underGrad.addColorStop(0.76, "#2a1345");
  underGrad.addColorStop(1, c2);

  ctx.beginPath();
  ctx.ellipse(cx, baseY + 10, 168, 33, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#03050d";
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = underGrad;
  ctx.stroke();

  const crownMetal = ctx.createLinearGradient(cx - 234, baseY - 125, cx + 234, baseY - 125);
  crownMetal.addColorStop(0, c1);
  crownMetal.addColorStop(0.15, "#566e9e");
  crownMetal.addColorStop(0.34, "#deeaff");
  crownMetal.addColorStop(0.5, "#ffffff");
  crownMetal.addColorStop(0.66, "#8896ba");
  crownMetal.addColorStop(0.84, "#6c3f9e");
  crownMetal.addColorStop(1, c2);

  const drawFacetSpire = (
    tipX: number,
    tipY: number,
    baseLeftX: number,
    baseRightX: number,
    bY: number
  ) => {
    const midX = (baseLeftX + baseRightX) / 2;

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(baseLeftX, bY);
    ctx.lineTo(midX, bY);
    ctx.closePath();
    ctx.fillStyle = tipX <= cx ? "#eaf7ff" : "#decdf8";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(midX, bY);
    ctx.lineTo(baseRightX, bY);
    ctx.closePath();
    ctx.fillStyle = tipX >= cx ? "#3c1e66" : "#2c3b62";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(baseLeftX, bY);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(baseRightX, bY);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.4;
    ctx.stroke();
  };

  drawFacetSpire(cx - 92, baseY - 158, cx - 132, cx - 54, baseY - 56);
  drawFacetSpire(cx + 92, baseY - 158, cx + 54, cx + 132, baseY - 56);

  ctx.beginPath();
  ctx.moveTo(cx - 168, baseY + 6);
  ctx.lineTo(cx - 234, baseY - 156);
  ctx.quadraticCurveTo(cx - 172, baseY - 114, cx - 136, baseY - 166);
  ctx.quadraticCurveTo(cx - 100, baseY - 84, cx - 58, baseY - 126);
  ctx.lineTo(cx, baseY - 218);
  ctx.lineTo(cx + 58, baseY - 126);
  ctx.quadraticCurveTo(cx + 100, baseY - 84, cx + 136, baseY - 166);
  ctx.quadraticCurveTo(cx + 172, baseY - 114, cx + 234, baseY - 156);
  ctx.lineTo(cx + 168, baseY + 6);
  ctx.quadraticCurveTo(cx, baseY - 28, cx - 168, baseY + 6);
  ctx.closePath();

  ctx.fillStyle = crownMetal;
  ctx.fill();

  ctx.save();
  ctx.clip();
  const pat = ctx.createPattern(brushedCanvas, "repeat");
  if (pat) {
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = pat;
    ctx.fillRect(cx - 246, baseY - 230, 492, 256);
    ctx.globalAlpha = 1;
  }

  const bandShade = ctx.createLinearGradient(cx, baseY - 68, cx, baseY + 10);
  bandShade.addColorStop(0, "rgba(6, 10, 24, 0)");
  bandShade.addColorStop(0.5, "rgba(6, 10, 24, 0.42)");
  bandShade.addColorStop(1, "rgba(3, 5, 14, 0.78)");
  ctx.fillStyle = bandShade;
  ctx.fillRect(cx - 246, baseY - 68, 492, 88);
  ctx.restore();

  ctx.lineWidth = 3.2;
  ctx.strokeStyle = "#f5f9ff";
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, baseY - 218);
  ctx.lineTo(cx - 48, baseY - 140);
  ctx.lineTo(cx, baseY - 60);
  ctx.lineTo(cx + 48, baseY - 140);
  ctx.closePath();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
  ctx.lineWidth = 2.8;
  ctx.stroke();

  const drawBandTrim = (yOff: number, w: number, alpha: number) => {
    ctx.beginPath();
    ctx.moveTo(cx - 178, baseY + yOff);
    ctx.quadraticCurveTo(cx, baseY + yOff - 35, cx + 178, baseY + yOff);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  drawBandTrim(-52, 4.8, 0.9);
  drawBandTrim(-16, 5.8, 0.94);
  drawBandTrim(-32, 20, 0.14);

  [-136, -78, 78, 136].forEach((dx) => {
    const yCurve = baseY - 39 - (1 - Math.pow(dx / 178, 2)) * 16;
    ctx.fillStyle = "#e8f2ff";
    ctx.beginPath();
    ctx.arc(cx + dx, yCurve, 3.2, 0, Math.PI * 2);
    ctx.fill();
  });

  drawFacetedGem(ctx, cx, baseY - 108, 25, 38, gemColor, c1, c2);
  drawFacetedGem(ctx, cx - 110, baseY - 49, 10, 13.5, gemColor, c1, c2);
  drawFacetedGem(ctx, cx + 110, baseY - 49, 10, 13.5, gemColor, c1, c2);
  drawFacetedGem(ctx, cx - 158, baseY - 31, 7, 10, c1, c1, c2);
  drawFacetedGem(ctx, cx + 158, baseY - 31, 7, 10, c2, c1, c2);

  ctx.restore();
}

function renderStaticAvatar(identity: Identity): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const brushedCanvas = getBrushedMetalCanvas();
  const { c1, c2, gem } = identity.palette;
  const rand = createRng(identity.seed);

  const fx = 100, fy = 128, fw = 824, fh = 780, fr = 158;
  const ix = fx + 46, iy = fy + 44, iw = fw - 92, ih = fh - 90, ir = fr - 34;

  // 1. Soft dual-color ambient aura
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const leftAura = ctx.createRadialGradient(250, 520, 18, 250, 520, 240);
  leftAura.addColorStop(0, hexToRgba(c1, 0.36));
  leftAura.addColorStop(0.55, hexToRgba(c1, 0.1));
  leftAura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = leftAura;
  ctx.fillRect(0, 0, 1024, 1024);

  const rightAura = ctx.createRadialGradient(774, 520, 18, 774, 520, 240);
  rightAura.addColorStop(0, hexToRgba(c2, 0.38));
  rightAura.addColorStop(0.55, hexToRgba(c2, 0.1));
  rightAura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = rightAura;
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.restore();

  // 2. Outer crystal-plasma glass border with crackling lightning veins
  ctx.save();
  traceRoundedRect(ctx, fx, fy, fw, fh, fr);
  ctx.clip();

  const crystalBg = ctx.createLinearGradient(fx, fy, fx + fw, fy);
  crystalBg.addColorStop(0, hexToRgba(c1, 0.38));
  crystalBg.addColorStop(0.18, "#0b1a3d");
  crystalBg.addColorStop(0.5, "#060818");
  crystalBg.addColorStop(0.82, "#240a42");
  crystalBg.addColorStop(1, hexToRgba(c2, 0.42));
  ctx.fillStyle = crystalBg;
  ctx.fillRect(fx, fy, fw, fh);

  for (let i = 0; i < 6; i++) {
    const yStart = fy + 80 + i * 115;
    drawPlasmaBolt(ctx, fx + 8 + rand() * 24, yStart, fx + 34 + rand() * 14, yStart + 95, c1, rand, 1.9, 26);
    drawPlasmaBolt(ctx, fx + fw - 8 - rand() * 24, yStart, fx + fw - 34 - rand() * 14, yStart + 95, c2, rand, 1.9, 26);
  }
  drawPlasmaBolt(ctx, fx + 22, fy + 165, fx + 170, fy + 22, c1, rand, 2.2, 22);
  drawPlasmaBolt(ctx, fx + fw - 22, fy + 165, fx + fw - 170, fy + 22, c2, rand, 2.2, 22);
  drawPlasmaBolt(ctx, fx + 24, fy + fh - 165, fx + 185, fy + fh - 22, c1, rand, 2.2, 22);
  drawPlasmaBolt(ctx, fx + fw - 24, fy + fh - 165, fx + fw - 185, fy + fh - 22, c2, rand, 2.2, 22);
  ctx.restore();

  // 3. Deep cosmic nebula interior
  ctx.save();
  traceRoundedRect(ctx, ix, iy, iw, ih, ir);
  ctx.clip();

  const bgGrad = ctx.createRadialGradient(512, 495, 45, 512, 520, 520);
  bgGrad.addColorStop(0, "#0a1130");
  bgGrad.addColorStop(0.55, "#030512");
  bgGrad.addColorStop(1, "#010207");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(ix, iy, iw, ih);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const clouds = [
    { x: 265, y: 540, r: 280, col: c1, a: 0.48 },
    { x: 350, y: 385, r: 205, col: c1, a: 0.3 },
    { x: 765, y: 530, r: 295, col: c2, a: 0.5 },
    { x: 690, y: 710, r: 240, col: c2, a: 0.38 },
    { x: 512, y: 795, r: 215, col: c1, a: 0.34 },
    { x: 735, y: 320, r: 215, col: c2, a: 0.36 }
  ];
  clouds.forEach((cl) => {
    const g = ctx.createRadialGradient(cl.x, cl.y, 0, cl.x, cl.y, cl.r);
    g.addColorStop(0, hexToRgba(cl.col, cl.a));
    g.addColorStop(0.42, hexToRgba(cl.col, cl.a * 0.36));
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cl.x - cl.r, cl.y - cl.r, cl.r * 2, cl.r * 2);
  });

  ctx.filter = "blur(20px)";
  for (let i = 0; i < 22; i++) {
    const isLeft = i % 2 === 0;
    const sx = isLeft ? 175 + rand() * 300 : 540 + rand() * 300;
    const sy = 230 + rand() * 560;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(
      sx + (rand() - 0.5) * 210, sy - 80 - rand() * 110,
      sx + (rand() - 0.5) * 220, sy + 80 + rand() * 110,
      sx + (rand() - 0.5) * 260, sy + (rand() - 0.5) * 190
    );
    ctx.strokeStyle = hexToRgba(isLeft ? c1 : c2, 0.18 + rand() * 0.16);
    ctx.lineWidth = 24 + rand() * 36;
    ctx.lineCap = "round";
    ctx.stroke();
  }
  ctx.filter = "none";

  ctx.save();
  ctx.translate(512, 520);
  ctx.rotate(-0.28);
  ctx.strokeStyle = hexToRgba(c1, 0.5);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 295, 240, 0, Math.PI * 0.7, Math.PI * 1.56);
  ctx.stroke();

  ctx.strokeStyle = hexToRgba(c2, 0.54);
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.ellipse(10, 6, 312, 255, 0.18, -Math.PI * 0.44, Math.PI * 0.38);
  ctx.stroke();
  ctx.restore();

  for (let i = 0; i < 300; i++) {
    const sx = ix + rand() * iw;
    const sy = iy + rand() * ih;
    const sr = 0.5 + rand() * 2.0;
    ctx.fillStyle = rand() > 0.25 ? "#ffffff" : (sx < 512 ? c1 : c2);
    ctx.globalAlpha = 0.2 + rand() * 0.8;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // 4. Back energy plume behind letter
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const backSwirl = ctx.createLinearGradient(200, 420, 850, 560);
  backSwirl.addColorStop(0, hexToRgba(c1, 0.08));
  backSwirl.addColorStop(0.28, hexToRgba(c1, 0.78));
  backSwirl.addColorStop(0.66, hexToRgba(c2, 0.88));
  backSwirl.addColorStop(1, hexToRgba(c2, 0.06));

  ctx.filter = "blur(7px)";
  ctx.strokeStyle = backSwirl;
  ctx.lineWidth = 24;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(215, 650);
  ctx.bezierCurveTo(160, 525, 305, 395, 502, 426);
  ctx.bezierCurveTo(695, 456, 848, 365, 742, 256);
  ctx.stroke();

  const rightVeil = ctx.createLinearGradient(640, 235, 855, 615);
  rightVeil.addColorStop(0, hexToRgba(c2, 0.06));
  rightVeil.addColorStop(0.48, hexToRgba(c2, 0.72));
  rightVeil.addColorStop(1, hexToRgba(c2, 0.04));
  ctx.strokeStyle = rightVeil;
  ctx.lineWidth = 38;
  ctx.beginPath();
  ctx.moveTo(715, 240);
  ctx.bezierCurveTo(868, 315, 862, 515, 720, 622);
  ctx.stroke();

  ctx.filter = "none";
  ctx.strokeStyle = hexToRgba(c2, 0.65);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(718, 260);
  ctx.bezierCurveTo(845, 330, 840, 485, 735, 575);
  ctx.stroke();
  ctx.restore();

  // 5. Hero forged brushed-titanium 3D chiseled initial letter
  const letter = identity.initial;
  const letterX = 512;
  const letterY = 550;
  const fontSpec = `900 570px "Cinzel", "Georgia", "Times New Roman", serif`;

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.font = fontSpec;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.96)";
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 26;
  ctx.fillStyle = "#03050e";
  ctx.fillText(letter, letterX, letterY);
  ctx.restore();

  const extrudeGrad = ctx.createLinearGradient(220, 290, 804, 765);
  extrudeGrad.addColorStop(0, c1);
  extrudeGrad.addColorStop(0.22, "#121c3c");
  extrudeGrad.addColorStop(0.5, "#090d1f");
  extrudeGrad.addColorStop(0.78, "#2b1054");
  extrudeGrad.addColorStop(1, c2);

  for (let d = 28; d >= 1; d--) {
    ctx.fillStyle = d > 20 ? "#060814" : extrudeGrad;
    ctx.fillText(letter, letterX, letterY + d * 1.12);
  }

  const bevelGrad = ctx.createLinearGradient(210, 290, 814, 760);
  bevelGrad.addColorStop(0, c1);
  bevelGrad.addColorStop(0.18, "#c2f2ff");
  bevelGrad.addColorStop(0.48, "#ffffff");
  bevelGrad.addColorStop(0.78, "#ebbfff");
  bevelGrad.addColorStop(1, c2);

  ctx.lineJoin = "miter";
  ctx.miterLimit = 3;
  ctx.lineWidth = 22;
  ctx.strokeStyle = bevelGrad;
  ctx.strokeText(letter, letterX, letterY);

  ctx.lineWidth = 7.5;
  ctx.strokeStyle = "rgba(6, 9, 22, 0.85)";
  ctx.strokeText(letter, letterX, letterY);

  const letterBuf = document.createElement("canvas");
  letterBuf.width = 1024;
  letterBuf.height = 1024;
  const lctx = letterBuf.getContext("2d");

  if (lctx) {
    lctx.font = fontSpec;
    lctx.textAlign = "center";
    lctx.textBaseline = "middle";

    const metalGrad = lctx.createLinearGradient(270, 260, 745, 785);
    metalGrad.addColorStop(0, "#313e63");
    metalGrad.addColorStop(0.18, "#b8cff6");
    metalGrad.addColorStop(0.37, "#ffffff");
    metalGrad.addColorStop(0.52, "#637294");
    metalGrad.addColorStop(0.72, "#cedcf8");
    metalGrad.addColorStop(0.88, "#454e73");
    metalGrad.addColorStop(1, "#202542");

    lctx.fillStyle = metalGrad;
    lctx.fillText(letter, letterX, letterY);

    lctx.globalCompositeOperation = "source-atop";

    const pattern = lctx.createPattern(brushedCanvas, "repeat");
    if (pattern) {
      lctx.fillStyle = pattern;
      lctx.fillRect(0, 0, 1024, 1024);
    }

    const leftRim = lctx.createLinearGradient(225, 520, 450, 520);
    leftRim.addColorStop(0, hexToRgba(c1, 0.96));
    leftRim.addColorStop(0.34, hexToRgba(c1, 0.28));
    leftRim.addColorStop(1, "rgba(0,0,0,0)");
    lctx.fillStyle = leftRim;
    lctx.fillRect(0, 0, 1024, 1024);

    const rightRim = lctx.createLinearGradient(799, 520, 574, 520);
    rightRim.addColorStop(0, hexToRgba(c2, 0.96));
    rightRim.addColorStop(0.34, hexToRgba(c2, 0.3));
    rightRim.addColorStop(1, "rgba(0,0,0,0)");
    lctx.fillStyle = rightRim;
    lctx.fillRect(0, 0, 1024, 1024);

    const sheen = lctx.createRadialGradient(524, 345, 16, 524, 345, 245);
    sheen.addColorStop(0, "rgba(255,255,255,0.96)");
    sheen.addColorStop(0.4, "rgba(255,255,255,0.24)");
    sheen.addColorStop(1, "rgba(255,255,255,0)");
    lctx.fillStyle = sheen;
    lctx.fillRect(0, 0, 1024, 1024);

    ctx.drawImage(letterBuf, 0, 0);
  }
  ctx.restore();

  // 6. Front sweeping silk-chrome energy ribbon
  ctx.save();

  ctx.save();
  ctx.strokeStyle = "rgba(2, 3, 12, 0.88)";
  ctx.lineWidth = 48;
  ctx.lineCap = "round";
  ctx.filter = "blur(12px)";
  ctx.beginPath();
  ctx.moveTo(222, 650);
  ctx.bezierCurveTo(356, 570, 558, 526, 756, 434);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const auraGrad = ctx.createLinearGradient(195, 640, 805, 335);
  auraGrad.addColorStop(0, hexToRgba(c1, 0.72));
  auraGrad.addColorStop(0.48, hexToRgba(c1, 0.88));
  auraGrad.addColorStop(0.8, hexToRgba(c2, 0.92));
  auraGrad.addColorStop(1, hexToRgba(c2, 0.16));
  ctx.strokeStyle = auraGrad;
  ctx.lineWidth = 36;
  ctx.lineCap = "round";
  ctx.filter = "blur(14px)";
  ctx.beginPath();
  ctx.moveTo(206, 636);
  ctx.bezierCurveTo(345, 552, 562, 504, 752, 416);
  ctx.bezierCurveTo(806, 390, 812, 342, 754, 312);
  ctx.stroke();
  ctx.restore();

  const ribbonGrad = ctx.createLinearGradient(200, 635, 808, 348);
  ribbonGrad.addColorStop(0, "#0b1e44");
  ribbonGrad.addColorStop(0.15, c1);
  ribbonGrad.addColorStop(0.36, "#e6fbff");
  ribbonGrad.addColorStop(0.55, "#1972d4");
  ribbonGrad.addColorStop(0.75, "#5922cc");
  ribbonGrad.addColorStop(0.92, c2);
  ribbonGrad.addColorStop(1, "#270659");

  ctx.beginPath();
  ctx.moveTo(198, 634);
  ctx.bezierCurveTo(324, 544, 548, 476, 728, 392);
  ctx.bezierCurveTo(786, 365, 796, 336, 752, 306);
  ctx.bezierCurveTo(824, 342, 822, 412, 742, 456);
  ctx.bezierCurveTo(566, 542, 366, 562, 214, 648);
  ctx.quadraticCurveTo(188, 646, 198, 634);
  ctx.closePath();
  ctx.fillStyle = ribbonGrad;
  ctx.fill();

  ctx.save();
  ctx.clip();
  const pat2 = ctx.createPattern(brushedCanvas, "repeat");
  if (pat2) {
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = pat2;
    ctx.fillRect(150, 270, 720, 420);
    ctx.globalAlpha = 1;
  }

  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(208, 630);
  ctx.bezierCurveTo(328, 546, 548, 480, 728, 398);
  ctx.bezierCurveTo(776, 376, 790, 346, 758, 316);
  ctx.stroke();

  ctx.strokeStyle = hexToRgba(c1, 0.9);
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(240, 624);
  ctx.bezierCurveTo(372, 554, 568, 508, 742, 430);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(232, 644);
  ctx.bezierCurveTo(395, 528, 590, 495, 766, 386);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
  ctx.restore();

  // 7. Outer crystal-glass neon frame edge
  ctx.save();
  const rimGrad = ctx.createLinearGradient(fx, fy, fx + fw, fy);
  rimGrad.addColorStop(0, c1);
  rimGrad.addColorStop(0.22, "#b5f6ff");
  rimGrad.addColorStop(0.5, "#6b78a8");
  rimGrad.addColorStop(0.78, "#f6beff");
  rimGrad.addColorStop(1, c2);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  traceRoundedRect(ctx, fx, fy, fw, fh, fr);
  ctx.lineWidth = 26;
  ctx.strokeStyle = rimGrad;
  ctx.filter = "blur(13px)";
  ctx.globalAlpha = 0.72;
  ctx.stroke();
  ctx.restore();

  traceRoundedRect(ctx, fx, fy, fw, fh, fr);
  ctx.lineWidth = 11;
  ctx.strokeStyle = rimGrad;
  ctx.stroke();

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  traceRoundedRect(ctx, fx + 4, fy + 4, fw - 8, fh - 8, fr - 4);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // 8. Inner sculpted silver armor frame with bottom V-notch
  ctx.save();
  const traceArmorFrame = (c: CanvasRenderingContext2D) => {
    c.beginPath();
    c.moveTo(ix + ir, iy);
    c.lineTo(ix + iw - ir, iy);
    c.quadraticCurveTo(ix + iw, iy, ix + iw, iy + ir);
    c.lineTo(ix + iw, iy + ih - ir);
    c.quadraticCurveTo(ix + iw, iy + ih - 12, ix + iw - ir * 0.76, iy + ih - 8);
    c.lineTo(644, iy + ih - 8);
    c.lineTo(598, iy + ih + 26);
    c.lineTo(548, iy + ih + 26);
    c.lineTo(512, iy + ih - 22);
    c.lineTo(476, iy + ih + 26);
    c.lineTo(426, iy + ih + 26);
    c.lineTo(380, iy + ih - 8);
    c.lineTo(ix + ir * 0.76, iy + ih - 8);
    c.quadraticCurveTo(ix, iy + ih - 12, ix, iy + ih - ir);
    c.lineTo(ix, iy + ir);
    c.quadraticCurveTo(ix, iy, ix + ir, iy);
    c.closePath();
  };

  const armorGrad = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
  armorGrad.addColorStop(0, "#88ecff");
  armorGrad.addColorStop(0.2, "#e8f1ff");
  armorGrad.addColorStop(0.48, "#4c5a80");
  armorGrad.addColorStop(0.76, "#eccdff");
  armorGrad.addColorStop(1, c2);

  traceArmorFrame(ctx);
  ctx.lineWidth = 22;
  ctx.strokeStyle = "rgba(3, 5, 14, 0.92)";
  ctx.stroke();

  traceArmorFrame(ctx);
  ctx.lineWidth = 13.5;
  ctx.strokeStyle = armorGrad;
  ctx.stroke();

  traceArmorFrame(ctx);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
  ctx.stroke();
  ctx.restore();

  // 9. Bottom center faceted diamond crest
  drawFacetedGem(ctx, 512, 858, 28, 41, gem, c1, c2);

  // 10. Royal sculpted 3D Gothic crown
  drawRoyalCrown(ctx, 512, 250, c1, c2, gem);

  // 11. Specular 4-point lens flares
  drawFlare(ctx, 294, 304, 24, c1, 0.92);
  drawFlare(ctx, 738, 332, 26, c2, 0.95);
  drawFlare(ctx, 212, 590, 32, c1, 0.95);
  drawFlare(ctx, 690, 412, 24, "#ffffff", 0.96);
  drawFlare(ctx, 512, 34, 28, "#ffffff", 0.9);
  drawFlare(ctx, 215, 904, 28, c1, 0.92);
  drawFlare(ctx, 809, 904, 28, c2, 0.92);

  return canvas;
}

export default function ProfileAvatar({
  name,
  size = 120,
  className = ""
}: ProfileAvatarProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const identity = getIdentity(name);
    let baseLayer = renderStaticAvatar(identity);
    let cancelled = false;
    let rafId = 0;

    const rand = createRng(identity.seed + 77);
    const sparkles: Sparkle[] = Array.from({ length: 24 }, () => ({
      x: 175 + rand() * 674,
      y: 205 + rand() * 620,
      r: 1.4 + rand() * 2.6,
      phase: rand() * Math.PI * 2,
      speed: 1.3 + rand() * 2.2,
      color: rand() > 0.5 ? identity.palette.c1 : identity.palette.c2
    }));

    const drawFrame = (timeSec: number) => {
      ctx.clearRect(0, 0, 1024, 1024);
      ctx.drawImage(baseLayer, 0, 0);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const sp of sparkles) {
        const pulse = 0.22 + 0.78 * (0.5 + 0.5 * Math.sin(timeSec * sp.speed + sp.phase));
        ctx.fillStyle = hexToRgba(sp.color, pulse * 0.52);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r * 2.0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(255, 255, 255, ${pulse * 0.9})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }

      const glint = 0.65 + 0.35 * Math.sin(timeSec * 2.4);
      drawFlare(ctx, 512, 142, 16 * glint, identity.palette.gem, 0.7 * glint);
      drawFlare(ctx, 512, 858, 14 * glint, identity.palette.gem, 0.65 * glint);
      ctx.restore();
    };

    drawFrame(0);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (cancelled) return;
        baseLayer = renderStaticAvatar(identity);
        drawFrame(0);
      });
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (!reducedMotion) {
      const start = performance.now();
      const tick = (now: number) => {
        if (cancelled) return;
        drawFrame((now - start) / 1000);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [name]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = wrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const rotY = (nx - 0.5) * 14;
    const rotX = (0.5 - ny) * 14;
    el.style.transform = `perspective(700px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(1.03)`;
  };

  const handlePointerLeave = () => {
    if (wrapperRef.current) {
      wrapperRef.current.style.transform = "";
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={`royal-avatar ${className}`}
      style={{ width: size, height: size }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label={`Profile avatar for ${name}`}
    >
      <canvas
        ref={canvasRef}
        className="royal-avatar-canvas"
        width={1024}
        height={1024}
      />
    </div>
  );
}
