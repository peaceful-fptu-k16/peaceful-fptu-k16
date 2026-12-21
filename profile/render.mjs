import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const FONT_DIR = path.join(ROOT_DIR, 'node_modules', '@fontsource', 'jetbrains-mono', 'files');

const FONT_REGULAR_PATH = path.join(FONT_DIR, 'jetbrains-mono-latin-400-normal.woff2');
const FONT_BOLD_PATH = path.join(FONT_DIR, 'jetbrains-mono-latin-700-normal.woff2');

// Build slug -> simple-icon lookup map once
const ICONS_BY_SLUG = new Map();
for (const val of Object.values(simpleIcons)) {
  if (val && typeof val === 'object' && val.slug && val.path) {
    ICONS_BY_SLUG.set(val.slug, val);
  }
}

// Crisp 5x7 pixel font for header shortName (uppercase, digits, punctuation)
const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['111', '010', '010', '010', '010', '010', '111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['010', '110', '010', '010', '010', '010', '111'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '.': ['00', '00', '00', '00', '00', '11', '11'],
  '-': ['000', '000', '000', '111', '000', '000', '000'],
  '_': ['0000', '0000', '0000', '0000', '0000', '0000', '1111'],
  ' ': ['00', '00', '00', '00', '00', '00', '00'],
};

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shortHash(text) {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 7);
}

function detRand(seed) {
  let x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  let idx = 0;

  while (idx < words.length) {
    const w = words[idx];
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxChars) {
      cur = next;
      idx += 1;
    } else if (!cur) {
      lines.push(w.slice(0, maxChars));
      idx += 1;
      if (lines.length === maxLines) break;
    } else {
      lines.push(cur);
      cur = '';
      if (lines.length === maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) {
    lines.push(cur);
  }
  if (idx < words.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] =
      last.length > maxChars - 1 ? `${last.slice(0, maxChars - 1).trimEnd()}…` : `${last}…`;
  }
  return lines;
}

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function formatMonthYear(iso) {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function formatNumber(n) {
  if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
  return String(n ?? 0);
}

function buildSampleData(login) {
  const weeks = [];
  const start = new Date('2025-12-21T00:00:00Z');
  for (let w = 0; w < 53; w += 1) {
    const week = [];
    for (let d = 0; d < 7; d += 1) {
      const dt = new Date(start.getTime() + (w * 7 + d) * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const inStreak = w === 41 || (w === 42 && d < 3);
      const r = detRand(w * 7 + d + 13);
      const level = inStreak ? 3 + ((w + d) % 2) : r > 0.65 ? Math.ceil((r - 0.65) * 10) : 0;
      const clamped = Math.min(4, Math.max(0, level));
      week.push({ date: iso, count: clamped * 2, level: clamped });
    }
    weeks.push(week);
  }
  return {
    source: 'sample',
    isSample: true,
    login,
    stats: { commits: 142, prs: 14, issues: 9, stars: 18, repos: 24, followers: 12 },
    languages: [
      { name: 'Python', color: '#3572A5', percent: 48.0, cells: 48 },
      { name: 'TypeScript', color: '#3178C6', percent: 26.0, cells: 26 },
      { name: 'JavaScript', color: '#F1E05A', percent: 12.0, cells: 12 },
      { name: 'HTML', color: '#E34C26', percent: 7.0, cells: 7 },
      { name: 'CSS', color: '#663399', percent: 4.0, cells: 4 },
      { name: 'Other', color: '#6E7681', percent: 3.0, cells: 3 },
    ],
    streak: {
      totalContributions: 312,
      current: { count: 4, start: '2026-12-18', end: '2026-12-21' },
      longest: { count: 10, start: '2026-10-04', end: '2026-10-13' },
      rangeStart: '2025-12-21',
      rangeEnd: '2026-12-21',
      weeks,
    },
  };
}

function getIconPath(slug) {
  const icon = ICONS_BY_SLUG.get(slug);
  if (icon) return icon.path;
  // Clean geometric fallback icon (terminal brackets)
  return 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm2 3v8h12V8H6zm2.5 1.5L11 12l-2.5 2.5-1.1-1.1L8.8 12l-1.4-1.4 1.1-1.1zm3.5 3.5h4v1.5h-4V13z';
}

// Generate 40x40 grid levels (0..6) for dark & light modes from cropped portrait or Pixel Monogram
async function buildAvatarMatrix(config) {
  const SIZE = 40;
  const avatarCfg = config.avatar ?? { mode: 'monogram', monogram: 'TB' };

  if (avatarCfg.mode === 'image') {
    const candidates = [avatarCfg.imagePath, avatarCfg.fallbackImagePath].filter(Boolean);
    let imgFull = null;
    for (const rel of candidates) {
      const candidate = path.resolve(ROOT_DIR, rel);
      try {
        await fs.access(candidate);
        imgFull = candidate;
        break;
      } catch {
        // try next
      }
    }

    if (imgFull) {
      const { data, info } = await sharp(imgFull)
        .resize(SIZE, SIZE, { fit: 'cover', position: avatarCfg.crop || 'center' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const channels = info.channels; // 4 (RGBA)
      const fgPixels = [];
      const rawPixels = [];

      for (let i = 0; i < SIZE * SIZE; i += 1) {
        const r = data[i * channels];
        const g = data[i * channels + 1];
        const b = data[i * channels + 2];
        const a = data[i * channels + 3];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        // Transparent or pure white background -> empty cell (0)
        const isBg = a < 100 || (a >= 250 && lum > 246 && r > 244 && g > 244 && b > 244);
        rawPixels.push({ lum, isBg });
        if (!isBg) fgPixels.push(lum);
      }

      // Percentile contrast stretch over foreground pixels so hair/glasses/face/shirt span 1..6 cleanly
      fgPixels.sort((x, y) => x - y);
      const pLow = fgPixels[Math.floor(fgPixels.length * 0.04)] ?? 20;
      const pHigh = fgPixels[Math.floor(fgPixels.length * 0.96)] ?? 235;
      const span = Math.max(1, pHigh - pLow);

      const dark = [];
      const light = [];
      for (let row = 0; row < SIZE; row += 1) {
        const dRow = [];
        const lRow = [];
        for (let col = 0; col < SIZE; col += 1) {
          const px = rawPixels[row * SIZE + col];
          if (px.isBg) {
            dRow.push(0);
            lRow.push(0);
          } else {
            const t = Math.min(1, Math.max(0, (px.lum - pLow) / span));
            // Dark mode: positive luminance (dark hair/glasses = deep emerald 1..2, face = bright 4..6)
            dRow.push(Math.min(6, Math.max(1, Math.round(1 + t * 5))));
            // Light mode: halftone print (dark hair/glasses = deep emerald 6, face = light/mid 2..4)
            lRow.push(Math.min(6, Math.max(1, Math.round(6 - t * 5))));
          }
        }
        dark.push(dRow);
        light.push(lRow);
      }
      return { dark, light };
    }
  }

  // Sculpted 40x40 geometric Pixel Monogram for "TB" (or generic fallback)
  const isT = (r, c) => {
    // Top crossbar: rows 10..13, cols 6..18
    if (r >= 10 && r <= 13 && c >= 6 && c <= 18) return true;
    // Vertical stem: rows 14..29, cols 10..14
    if (r >= 14 && r <= 29 && c >= 10 && c <= 14) return true;
    return false;
  };

  const isB = (r, c) => {
    // Left vertical spine: rows 10..29, cols 21..24
    if (r >= 10 && r <= 29 && c >= 21 && c <= 24) return true;
    // Top horizontal bar: rows 10..12, cols 25..31
    if (r >= 10 && r <= 12 && c >= 25 && c <= 31) return true;
    // Upper right bowl: rows 11..18, cols 29..32 (chamfer outer corners)
    if (r >= 11 && r <= 18 && c >= 29 && c <= 32) {
      if ((r === 11 && c === 32) || (r === 18 && c === 32)) return false;
      return true;
    }
    // Middle crossbar: rows 18..20, cols 25..30
    if (r >= 18 && r <= 20 && c >= 25 && c <= 30) return true;
    // Lower right bowl: rows 20..28, cols 30..33 (slightly wider for typographic balance)
    if (r >= 20 && r <= 28 && c >= 30 && c <= 33) {
      if ((r === 20 && c === 33) || (r === 28 && c === 33)) return false;
      return true;
    }
    // Bottom horizontal bar: rows 27..29, cols 25..32
    if (r >= 27 && r <= 29 && c >= 25 && c <= 32) {
      if (r === 29 && c === 32) return false;
      return true;
    }
    return false;
  };

  const isLetter = (r, c) => isT(r, c) || isB(r, c);

  const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      // Subtle contribution-graph background texture
      const noise = detRand(r * 41 + c * 17 + 5);
      if (noise > 0.84) grid[r][c] = 1;

      // Outer rounded frame at ring 1
      const onBorder =
        (r === 1 && c >= 3 && c <= 36) ||
        (r === 38 && c >= 3 && c <= 36) ||
        (c === 1 && r >= 3 && r <= 36) ||
        (c === 38 && r >= 3 && r <= 36) ||
        (r === 2 && (c === 2 || c === 37)) ||
        (r === 37 && (c === 2 || c === 37));
      if (onBorder) grid[r][c] = 2;

      // Glowing corner brackets
      const isCornerBracket =
        (r === 1 && ((c >= 3 && c <= 8) || (c >= 31 && c <= 36))) ||
        (r === 38 && ((c >= 3 && c <= 8) || (c >= 31 && c <= 36))) ||
        (c === 1 && ((r >= 3 && r <= 8) || (r >= 31 && r <= 36))) ||
        (c === 38 && ((r >= 3 && r <= 8) || (r >= 31 && r <= 36))) ||
        ((r === 2 || r === 37) && (c === 2 || c === 37));
      if (isCornerBracket) grid[r][c] = 5;

      // Subtle inner matrix ticks
      if ((r === 5 || r === 34) && c >= 6 && c <= 33 && c % 3 === 0) {
        grid[r][c] = 2;
      }
    }
  }

  // Drop shadow pass (offset +1, +1)
  for (let r = 0; r < SIZE - 1; r += 1) {
    for (let c = 0; c < SIZE - 1; c += 1) {
      if (isLetter(r, c) && !isLetter(r + 1, c + 1)) {
        grid[r + 1][c + 1] = 2;
      }
    }
  }

  // Sculpted letter pass with specular highlight on top-left and shadow bevel on bottom-right
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (!isLetter(r, c)) continue;
      const topOpen = !isLetter(r - 1, c);
      const leftOpen = !isLetter(r, c - 1);
      const botOpen = !isLetter(r + 1, c);
      const rightOpen = !isLetter(r, c + 1);

      if (topOpen && leftOpen) {
        grid[r][c] = 6;
      } else if (topOpen || leftOpen) {
        grid[r][c] = 6;
      } else if (botOpen || rightOpen) {
        grid[r][c] = 4;
      } else {
        grid[r][c] = 5;
      }
    }
  }

  // Small signature emerald accent dot at bottom-right inside frame
  for (let r = 32; r <= 34; r += 1) {
    for (let c = 32; c <= 34; c += 1) {
      grid[r][c] = r === 33 && c === 33 ? 6 : 4;
    }
  }

  return { dark: grid, light: grid };
}

// Build 5x7 pixel font matrix for shortName
function buildPixelNameMatrix(shortName) {
  const clean = String(shortName || 'T. BINH').toUpperCase().slice(0, 8);
  const glyphs = [...clean].map((ch) => PIXEL_FONT_5X7[ch] ?? PIXEL_FONT_5X7[' ']);
  const rows = Array.from({ length: 7 }, () => []);

  glyphs.forEach((glyph, gIdx) => {
    for (let r = 0; r < 7; r += 1) {
      for (const bit of glyph[r]) {
        rows[r].push(bit === '1' ? 1 : 0);
      }
      if (gIdx < glyphs.length - 1) {
        rows[r].push(0); // 1-col spacing between glyphs
      }
    }
  });

  const textWidth = rows[0].length;
  const totalCols = Math.max(38, textWidth + 4);
  const totalRows = 9;
  const padLeft = Math.floor((totalCols - textWidth) / 2);
  const padTop = 1;

  const matrix = Array.from({ length: totalRows }, () => Array(totalCols).fill(0));
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < textWidth; c += 1) {
      matrix[r + padTop][c + padLeft] = rows[r][c];
    }
  }
  return { matrix, totalCols, totalRows };
}

// Subset JetBrains Mono (400 & 700) to only characters used in the SVG
async function embedFonts(svgBody, fontBuffers) {
  // Collect plain text characters from SVG text nodes
  const stripped = svgBody
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  const uniqueChars = [...new Set(`${stripped} 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.-_`)].join('');

  const [regSub, boldSub] = await Promise.all([
    subsetFont(fontBuffers.regular, uniqueChars, { targetFormat: 'woff2' }),
    subsetFont(fontBuffers.bold, uniqueChars, { targetFormat: 'woff2' }),
  ]);

  return `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  src: url(data:font/woff2;base64,${regSub.toString('base64')}) format('woff2');
}
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 700;
  src: url(data:font/woff2;base64,${boldSub.toString('base64')}) format('woff2');
}
`;
}

function wrapSvg({ width, height, title, css, body, fontCss }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">
  <title>${escXml(title)}</title>
  <style>
    ${fontCss}
    text {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    ${css}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
    }
  </style>
  ${body}
</svg>
`;
}

function cardFrame(width, height, p) {
  return `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${p.bg}" stroke="${p.border}" stroke-width="1.5" />`;
}

function terminalHeader(cmd, rightLabel, width, p, rightAccent = false) {
  return `
    <g>
      <text x="42" y="42" font-size="15" font-weight="700" fill="${p.accent}">$</text>
      <text x="58" y="42" font-size="15" font-weight="700" fill="${p.text}">${escXml(cmd)}</text>
      ${
        rightLabel
          ? `<text x="${width - 42}" y="42" text-anchor="end" font-size="12.5" font-weight="${rightAccent ? '700' : '400'}" fill="${rightAccent ? p.accent : p.subtle}">${escXml(rightLabel)}</text>`
          : ''
      }
      <line x1="42" y1="58" x2="${width - 42}" y2="58" stroke="${p.border}" stroke-width="1" />
    </g>
  `;
}

// ============================================================================
// 1. HEADER CARD (1280 x 420)
// ============================================================================
function renderHeaderCard(config, p, mode, avatarGrid) {
  const width = 1280;
  const height = 420;
  const shades = p.shades;
  const avatarShades = p.avatarShades;

  // Left 40x40 pixel avatar / monogram
  const cell = 7;
  const pitch = 8.5;
  const startX = 42;
  const startY = 40;
  const avatarRects = [];
  for (let r = 0; r < 40; r += 1) {
    for (let c = 0; c < 40; c += 1) {
      const shadeIdx = avatarGrid[r][c];
      const fill = avatarShades[shadeIdx];
      const band = Math.min(15, Math.floor((r + c) / 5));
      const x = (startX + c * pitch).toFixed(1);
      const y = (startY + r * pitch).toFixed(1);
      avatarRects.push(
        `<rect class="av b${band}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.6" fill="${fill}" />`
      );
    }
  }

  // Right 5x7 pixel font name inside contribution backdrop (auto-fits up to 8 letters cleanly)
  const { matrix, totalCols, totalRows } = buildPixelNameMatrix(config.shortName);
  const availWidth = 1238 - 426; // 812px
  const namePitch = Math.min(18.8, Number((availWidth / totalCols).toFixed(2)));
  const nameCell = Number((namePitch * 0.82).toFixed(2));
  const gridHeight = totalRows * namePitch;
  const nameStartX = 426;
  const nameStartY = Number((106 + Math.max(0, (170 - gridHeight) / 2)).toFixed(1));
  const nameRects = [];
  const colBands = 16;

  for (let r = 0; r < totalRows; r += 1) {
    for (let c = 0; c < totalCols; c += 1) {
      const isLit = matrix[r][c] === 1;
      const x = (nameStartX + c * namePitch).toFixed(1);
      const y = (nameStartY + r * namePitch).toFixed(1);
      const band = Math.min(colBands - 1, Math.floor((c / totalCols) * colBands));
      if (isLit) {
        nameRects.push(
          `<rect class="nl c${band}" x="${x}" y="${y}" width="${nameCell}" height="${nameCell}" rx="3" fill="${shades[4]}" />`
        );
      } else {
        const bgRand = detRand(r * 37 + c * 19 + 9);
        const bgCls = bgRand > 0.7 ? 'nb2' : bgRand > 0.4 ? 'nb1' : 'nb0';
        nameRects.push(
          `<rect class="nb ${bgCls}" x="${x}" y="${y}" width="${nameCell}" height="${nameCell}" rx="3" fill="${shades[0]}" />`
        );
      }
    }
  }

  // Keyframes for 16 diagonal bands (avatar) + 16 column bands (pixel name) + sheen
  const bandCss = [];
  for (let i = 0; i < 16; i += 1) {
    const t0 = (2 + i * 1.35).toFixed(2);
    const t1 = (4.5 + i * 1.35).toFixed(2);
    bandCss.push(`
      .b${i} { animation: av-b${i} 12s ease-out infinite; }
      @keyframes av-b${i} {
        0%, ${t0}% { opacity: 0.08; }
        ${t1}%, 91% { opacity: 1; }
        96%, 100% { opacity: 0.14; }
      }
    `);

    const n0 = (4 + i * 1.45).toFixed(2);
    const n1 = (7 + i * 1.45).toFixed(2);
    const s0 = (38 + i * 1.1).toFixed(2);
    const s1 = (41 + i * 1.1).toFixed(2);
    const s2 = (45 + i * 1.1).toFixed(2);
    const sheenColor = mode === 'dark' ? '#9CF5AC' : '#114B24';
    bandCss.push(`
      .c${i} { animation: nl-c${i} 12s ease-in-out infinite; }
      @keyframes nl-c${i} {
        0%, ${n0}% { fill: ${shades[0]}; opacity: 0.45; }
        ${n1}%, ${s0}% { fill: ${shades[4]}; opacity: 1; }
        ${s1}% { fill: ${sheenColor}; opacity: 1; }
        ${s2}%, 91% { fill: ${shades[4]}; opacity: 1; }
        96%, 100% { fill: ${shades[0]}; opacity: 0.45; }
      }
    `);
  }

  const css = `
    .pulse-dot { animation: dot-pulse 2.4s ease-in-out infinite; }
    @keyframes dot-pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.35; }
    }
    .nb1 { animation: bg-cal1 12s ease-in-out infinite; }
    .nb2 { animation: bg-cal2 12s ease-in-out infinite; }
    @keyframes bg-cal1 {
      0%, 6% { fill: ${shades[1]}; }
      24%, 91% { fill: ${shades[0]}; }
      96%, 100% { fill: ${shades[1]}; }
    }
    @keyframes bg-cal2 {
      0%, 8% { fill: ${shades[2]}; }
      26%, 91% { fill: ${shades[0]}; }
      96%, 100% { fill: ${shades[2]}; }
    }
    .meta-in { animation: meta-fade 12s ease-out infinite; }
    @keyframes meta-fade {
      0%, 10% { opacity: 0.15; transform: translateY(5px); }
      22%, 91% { opacity: 1; transform: translateY(0); }
      96%, 100% { opacity: 0.15; transform: translateY(3px); }
    }
    ${bandCss.join('\n')}
  `;

  // Small contribution scale legend bottom-right
  const legendSwatches = shades
    .map(
      (col, idx) =>
        `<rect x="${1126 + idx * 14}" y="346" width="10" height="10" rx="2" fill="${col}" />`
    )
    .join('');

  const body = `
    ${cardFrame(width, height, p)}
    <g>${avatarRects.join('')}</g>

    <g>
      <circle class="pulse-dot" cx="433" cy="71" r="4.5" fill="${p.accent}" />
      <text x="447" y="76" font-size="13.5" font-weight="400" fill="${p.muted}">online · @${escXml(config.githubUsername)} · ${escXml(config.displayName)}</text>
      <text x="1238" y="76" text-anchor="end" font-size="12" fill="${p.subtle}">github-emerald</text>
    </g>

    <g>${nameRects.join('')}</g>

    <g class="meta-in">
      <text x="426" y="318" font-size="20" font-weight="700" fill="${p.text}">${escXml(config.role)}</text>
      <text x="426" y="356" font-size="14.5" font-weight="400" fill="${p.muted}">${escXml(config.location)}</text>
      <text x="1116" y="355" text-anchor="end" font-size="11.5" fill="${p.subtle}">Less</text>
      ${legendSwatches}
      <text x="1202" y="355" font-size="11.5" fill="${p.subtle}">More</text>
    </g>
  `;

  return { width, height, title: `${config.displayName} — GitHub Profile Header`, css, body };
}

// ============================================================================
// 2. ABOUT CARD (1280 x 304) — $ git log --graph
// ============================================================================
function renderAboutCard(config, p) {
  const width = 1280;
  const height = 304;
  const commits = (config.about ?? []).slice(0, 4);
  const rowYs = [104, 154, 204, 254];
  const lineLen = rowYs[commits.length - 1] - rowYs[0];

  const rowsXml = commits
    .map((c, idx) => {
      const y = rowYs[idx];
      const hash = shortHash(`${idx}:${c.message}`);
      const nodeColor = idx === 0 ? p.accent : p.shades[Math.max(1, 3 - idx)];
      const hasRef = Boolean(c.ref);
      const refText = hasRef ? `(${c.ref})` : '';
      const msgX = hasRef ? 298 : 162;
      const maxMsgChars = hasRef ? 96 : 112;
      const msg = c.message.length > maxMsgChars ? `${c.message.slice(0, maxMsgChars - 1)}…` : c.message;

      return `
        <g class="c-row r${idx}">
          <rect x="52" y="${y - 10}" width="12" height="12" rx="3" fill="${nodeColor}" stroke="${p.bg}" stroke-width="2" />
          <text x="82" y="${y}" font-size="14" font-weight="700" fill="${p.accent}">${hash}</text>
          ${
            hasRef
              ? `<rect x="156" y="${y - 16}" width="130" height="22" rx="6" fill="${p.surface}" stroke="${p.accentSoft}" stroke-width="1" />
                 <text x="221" y="${y - 1}" text-anchor="middle" font-size="12" font-weight="700" fill="${p.accent}">${escXml(refText)}</text>`
              : ''
          }
          <text x="${msgX}" y="${y}" font-size="14.5" font-weight="${idx === 0 ? '700' : '400'}" fill="${idx === 0 ? p.text : p.muted}">${escXml(msg)}</text>
          <text x="${width - 42}" y="${y}" text-anchor="end" font-size="13" fill="${p.subtle}">${escXml(c.date)}</text>
        </g>
      `;
    })
    .join('');

  const rowCss = commits
    .map((_, idx) => {
      const t0 = (3 + idx * 4.0).toFixed(1);
      const t1 = (8 + idx * 4.0).toFixed(1);
      return `
        .r${idx} { animation: row-in-${idx} 12s ease-out infinite; }
        @keyframes row-in-${idx} {
          0%, ${t0}% { opacity: 0.12; transform: translateX(-8px); }
          ${t1}%, 91% { opacity: 1; transform: translateX(0); }
          96%, 100% { opacity: 0.12; transform: translateX(-4px); }
        }
      `;
    })
    .join('\n');

  const css = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: draw-branch 12s ease-out infinite;
    }
    @keyframes draw-branch {
      0%, 3% { stroke-dashoffset: ${lineLen}; }
      22%, 91% { stroke-dashoffset: 0; }
      96%, 100% { stroke-dashoffset: ${lineLen}; }
    }
    ${rowCss}
  `;

  const body = `
    ${cardFrame(width, height, p)}
    ${terminalHeader('git log --graph --oneline -n 4', 'branch: main', width, p, true)}
    <line class="branch-line" x1="58" y1="${rowYs[0]}" x2="58" y2="${rowYs[commits.length - 1]}" stroke="${p.shades[2]}" stroke-width="2.5" stroke-linecap="round" />
    ${rowsXml}
  `;

  return { width, height, title: 'About — git log graph', css, body };
}

// ============================================================================
// 3. STACK CARD (1280 x 314) — $ ls stack/
// ============================================================================
function renderStackCard(config, p) {
  const width = 1280;
  const height = 314;
  const items = (config.stack ?? []).slice(0, 16);
  const cols = 8;
  const tileW = 136;
  const tileH = 98;
  const gap = 14;
  const startX = 42;
  const startY = 76;

  const tilesXml = items
    .map((item, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = startX + c * (tileW + gap);
      const y = startY + r * (tileH + gap);
      const iconPath = getIconPath(item.slug);
      const iconScale = 1.24; // 24 * 1.24 ≈ 30px
      const iconX = x + (tileW - 24 * iconScale) / 2;
      const iconY = y + 18;
      const shade = p.shades[2 + ((idx + r) % 3)];

      return `
        <g class="st t${idx}" style="transform-origin: ${x + tileW / 2}px ${y + tileH / 2}px;">
          <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${p.surface}" stroke="${p.border}" stroke-width="1.2" />
          <rect x="${x + tileW - 14}" y="${y + 10}" width="5" height="5" rx="1.2" fill="${shade}" />
          <g transform="translate(${iconX.toFixed(1)}, ${iconY.toFixed(1)}) scale(${iconScale})">
            <path d="${iconPath}" fill="${p.text}" stroke="${p.text}" stroke-width="0.25" />
          </g>
          <text x="${x + tileW / 2}" y="${y + 78}" text-anchor="middle" font-size="12.5" font-weight="400" fill="${p.muted}">${escXml(item.name)}</text>
        </g>
      `;
    })
    .join('');

  const tileCss = items
    .map((_, idx) => {
      const t0 = (2 + idx * 1.1).toFixed(2);
      const t1 = (5.5 + idx * 1.1).toFixed(2);
      return `
        .t${idx} { animation: tile-flip-${idx} 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
        @keyframes tile-flip-${idx} {
          0%, ${t0}% { opacity: 0.15; transform: scaleY(0.35) translateY(6px); }
          ${t1}%, 91% { opacity: 1; transform: scaleY(1) translateY(0); }
          96%, 100% { opacity: 0.15; transform: scaleY(0.35) translateY(4px); }
        }
      `;
    })
    .join('\n');

  const body = `
    ${cardFrame(width, height, p)}
    ${terminalHeader('ls stack/', `${items.length} tools`, width, p)}
    ${tilesXml}
  `;

  return { width, height, title: 'Tech Stack — ls stack/', css: tileCss, body };
}

// ============================================================================
// 4. STATS CARD (630 x 324) — $ git stats
// ============================================================================
function renderStatsCard(data, p) {
  const width = 630;
  const height = 324;
  const stats = data.stats ?? { commits: 0, prs: 0, issues: 0, stars: 0, repos: 0 };
  const metrics = [
    { key: 'commits', label: 'commits', value: stats.commits ?? 0 },
    { key: 'prs', label: 'PRs', value: stats.prs ?? 0 },
    { key: 'issues', label: 'issues', value: stats.issues ?? 0 },
    { key: 'stars', label: 'stars', value: stats.stars ?? 0 },
    { key: 'repos', label: 'repos', value: stats.repos ?? 0 },
  ];

  const maxBlocks = 10;
  const blockW = 58;
  const blockH = 11.5;
  const pitchY = 15.5;
  const baseY = 264;
  const centers = [91, 203, 315, 427, 539];

  const colsXml = [];
  const blockCss = [];

  metrics.forEach((m, colIdx) => {
    const cx = centers[colIdx];
    const x = cx - blockW / 2;
    // Logarithmic scale: 0 -> 0 blocks, 1 -> 1, 10 -> 4, 50 -> 6, 100 -> 8, 500+ -> 10
    const filled =
      m.value <= 0 ? 0 : Math.min(maxBlocks, Math.max(1, Math.round(Math.log10(m.value + 1) * 3.7)));

    // Subtle empty grid slots for architectural continuity
    for (let slot = 0; slot < maxBlocks; slot += 1) {
      const y = baseY - (slot + 1) * pitchY;
      colsXml.push(
        `<rect x="${x}" y="${y.toFixed(1)}" width="${blockW}" height="${blockH}" rx="3" fill="${p.shades[0]}" opacity="0.55" />`
      );
    }

    // Filled emerald blocks dropping into place
    for (let b = 0; b < filled; b += 1) {
      const y = baseY - (b + 1) * pitchY;
      const shadeIdx = Math.min(4, 1 + Math.floor((b / Math.max(1, filled - 1)) * 3));
      const fill = filled === 1 ? p.shades[3] : p.shades[shadeIdx];
      const cls = `sb-${colIdx}-${b}`;
      const t0 = (3 + colIdx * 3.2 + b * 1.1).toFixed(2);
      const t1 = (7 + colIdx * 3.2 + b * 1.1).toFixed(2);

      colsXml.push(
        `<rect class="${cls}" x="${x}" y="${y.toFixed(1)}" width="${blockW}" height="${blockH}" rx="3" fill="${fill}" />`
      );
      blockCss.push(`
        .${cls} { animation: drop-${colIdx}-${b} 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
        @keyframes drop-${colIdx}-${b} {
          0%, ${t0}% { opacity: 0; transform: translateY(-20px); }
          ${t1}%, 91% { opacity: 1; transform: translateY(0); }
          96%, 100% { opacity: 0; transform: translateY(-8px); }
        }
      `);
    }

    const valY = filled > 0 ? baseY - filled * pitchY - 12 : baseY - 14;
    const valCls = `sv-${colIdx}`;
    const vt0 = (10 + colIdx * 3.2).toFixed(1);
    const vt1 = (15 + colIdx * 3.2).toFixed(1);
    blockCss.push(`
      .${valCls} { animation: val-in-${colIdx} 12s ease-out infinite; }
      @keyframes val-in-${colIdx} {
        0%, ${vt0}% { opacity: 0.15; }
        ${vt1}%, 91% { opacity: 1; }
        96%, 100% { opacity: 0.15; }
      }
    `);

    colsXml.push(`
      <text class="${valCls}" x="${cx}" y="${valY.toFixed(1)}" text-anchor="middle" font-size="18" font-weight="700" fill="${filled > 0 ? p.text : p.subtle}">${formatNumber(m.value)}</text>
      <text x="${cx}" y="290" text-anchor="middle" font-size="13" fill="${p.muted}">${escXml(m.label)}</text>
    `);
  });

  const rightLabel = data.isSample ? 'Sample data' : 'log scale · 1y';
  const body = `
    ${cardFrame(width, height, p)}
    ${terminalHeader('git stats', rightLabel, width, p, data.isSample)}
    <line x1="42" y1="${baseY + 4}" x2="${width - 42}" y2="${baseY + 4}" stroke="${p.border}" stroke-width="1.2" />
    ${colsXml.join('')}
  `;

  return { width, height, title: 'GitHub Stats — git stats', css: blockCss.join('\n'), body };
}

// ============================================================================
// 5. LANGUAGES CARD (630 x 324) — $ cloc --languages
// ============================================================================
function renderLanguagesCard(data, p) {
  const width = 630;
  const height = 324;
  const langs = data.languages ?? [];
  const palette = p.langPalette;

  // Map 100 cells (10x10)
  const cellColors = [];
  langs.forEach((lang, idx) => {
    const color = palette[idx % palette.length];
    for (let k = 0; k < lang.cells; k += 1) {
      cellColors.push(color);
    }
  });
  while (cellColors.length < 100) {
    cellColors.push(p.shades[0]);
  }

  const startX = 42;
  const startY = 82;
  const cell = 17;
  const pitch = 20;
  const gridRects = [];

  for (let i = 0; i < 100; i += 1) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = startX + c * pitch;
    const y = startY + r * pitch;
    const wave = Math.floor(i / 5); // 20 waves
    gridRects.push(
      `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${p.shades[0]}" />` +
      `<rect class="lw${wave}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${cellColors[i]}" />`
    );
  }

  const waveCss = [];
  for (let w = 0; w < 20; w += 1) {
    const t0 = (2 + w * 0.95).toFixed(2);
    const t1 = (5 + w * 0.95).toFixed(2);
    waveCss.push(`
      .lw${w} { animation: lang-w${w} 12s ease-out infinite; }
      @keyframes lang-w${w} {
        0%, ${t0}% { opacity: 0; }
        ${t1}%, 91% { opacity: 1; }
        96%, 100% { opacity: 0; }
      }
    `);
  }

  const legendXml = langs
    .slice(0, 6)
    .map((lang, idx) => {
      const y = 104 + idx * 32;
      const color = palette[idx % palette.length];
      return `
        <g class="lg-row lgr${idx}">
          <rect x="278" y="${y - 12}" width="14" height="14" rx="3.5" fill="${color}" />
          <text x="304" y="${y}" font-size="14" font-weight="400" fill="${p.text}">${escXml(lang.name)}</text>
          <text x="588" y="${y}" text-anchor="end" font-size="14" font-weight="700" fill="${idx === 0 ? p.accent : p.muted}">${lang.percent.toFixed(1)}%</text>
        </g>
      `;
    })
    .join('');

  const legendCss = langs
    .slice(0, 6)
    .map((_, idx) => {
      const t0 = (5 + idx * 2.6).toFixed(1);
      const t1 = (9.5 + idx * 2.6).toFixed(1);
      return `
        .lgr${idx} { animation: lgr-in-${idx} 12s ease-out infinite; }
        @keyframes lgr-in-${idx} {
          0%, ${t0}% { opacity: 0.15; transform: translateX(6px); }
          ${t1}%, 91% { opacity: 1; transform: translateX(0); }
          96%, 100% { opacity: 0.15; transform: translateX(4px); }
        }
      `;
    })
    .join('\n');

  const rightLabel = data.isSample ? 'Sample data' : '1 sq = 1%';
  const body = `
    ${cardFrame(width, height, p)}
    ${terminalHeader('cloc --languages', rightLabel, width, p, data.isSample)}
    <g>${gridRects.join('')}</g>
    <g>${legendXml}</g>
  `;

  return {
    width,
    height,
    title: 'Top Languages — cloc --languages',
    css: `${waveCss.join('\n')}\n${legendCss}`,
    body,
  };
}

// ============================================================================
// 6. STREAK CARD (1280 x 284) — $ git log --since="1 year ago"
// ============================================================================
function renderStreakCard(data, p, mode) {
  const width = 1280;
  const height = 284;
  const streak = data.streak;
  const weeks = (streak.weeks ?? []).slice(-53);
  const shades = p.shades;

  const startX = 46;
  const startY = 92;
  const cell = 12.5;
  const pitch = 15.5;

  const longestStart = streak.longest?.start;
  const longestEnd = streak.longest?.end;
  const isInLongest = (iso) =>
    Boolean(longestStart && longestEnd && iso >= longestStart && iso <= longestEnd);

  // Month labels above weeks
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabels = [];
  let lastMonth = -1;
  let lastLabelWeek = -4;
  weeks.forEach((week, wIdx) => {
    const firstDay = week[0];
    if (!firstDay) return;
    const m = new Date(`${firstDay.date}T00:00:00Z`).getUTCMonth();
    if (m !== lastMonth && wIdx - lastLabelWeek >= 3) {
      monthLabels.push(
        `<text x="${(startX + wIdx * pitch).toFixed(1)}" y="81" font-size="11" fill="${p.subtle}">${monthNames[m]}</text>`
      );
      lastMonth = m;
      lastLabelWeek = wIdx;
    }
  });

  const calRects = [];
  const streakHighlightCss = [];
  let streakDayIdx = 0;

  weeks.forEach((week, wIdx) => {
    const band = Math.min(12, Math.floor((wIdx / Math.max(1, weeks.length)) * 13));
    week.forEach((day, dIdx) => {
      const x = (startX + wIdx * pitch).toFixed(1);
      const y = (startY + dIdx * pitch).toFixed(1);
      const fill = shades[Math.min(4, Math.max(0, day.level ?? 0))];
      if (isInLongest(day.date)) {
        const sIdx = streakDayIdx;
        streakDayIdx += 1;
        const ringColor = mode === 'dark' ? '#9CF5AC' : '#114B24';
        const st0 = (20 + Math.min(10, sIdx * 1.8)).toFixed(1);
        const st1 = (24 + Math.min(10, sIdx * 1.8)).toFixed(1);
        calRects.push(
          `<rect class="sd-${sIdx}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${shades[4]}" stroke="${ringColor}" stroke-width="1.6" />`
        );
        streakHighlightCss.push(`
          .sd-${sIdx} { animation: sd-lit-${sIdx} 12s ease-out infinite; }
          @keyframes sd-lit-${sIdx} {
            0%, ${st0}% { fill: ${shades[0]}; stroke-opacity: 0; }
            ${st1}%, 91% { fill: ${shades[4]}; stroke-opacity: 1; }
            96%, 100% { fill: ${shades[0]}; stroke-opacity: 0; }
          }
        `);
      } else {
        calRects.push(
          `<rect class="cb-${band}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${fill}" />`
        );
      }
    });
  });

  const bandCss = [];
  for (let b = 0; b <= 12; b += 1) {
    const t0 = (2 + b * 1.3).toFixed(1);
    const t1 = (5.5 + b * 1.3).toFixed(1);
    bandCss.push(`
      .cb-${b} { animation: cal-b-${b} 12s ease-out infinite; }
      @keyframes cal-b-${b} {
        0%, ${t0}% { opacity: 0.18; }
        ${t1}%, 91% { opacity: 1; }
        96%, 100% { opacity: 0.18; }
      }
    `);
  }

  const rangeLabel = `${formatMonthYear(streak.rangeStart)} – ${formatMonthYear(streak.rangeEnd)}`;
  const curRange =
    streak.current?.count > 0
      ? streak.current.start === streak.current.end
        ? formatShortDate(streak.current.end)
        : `${formatShortDate(streak.current.start)} – ${formatShortDate(streak.current.end)}`
      : 'no active run';
  const longRange =
    streak.longest?.count > 0
      ? `${formatShortDate(streak.longest.start)} – ${formatShortDate(streak.longest.end)}`
      : '—';

  const kpis = [
    {
      label: 'TOTAL CONTRIBUTIONS',
      value: formatNumber(streak.totalContributions ?? 0),
      sub: rangeLabel,
      highlight: true,
    },
    {
      label: 'CURRENT STREAK',
      value: `${streak.current?.count ?? 0} ${streak.current?.count === 1 ? 'day' : 'days'}`,
      sub: curRange,
      highlight: false,
    },
    {
      label: 'LONGEST STREAK',
      value: `${streak.longest?.count ?? 0} ${streak.longest?.count === 1 ? 'day' : 'days'}`,
      sub: longRange,
      highlight: true,
    },
  ];

  const kpiXml = kpis
    .map((k, idx) => {
      const y = 76 + idx * 66;
      return `
        <g class="kpi k${idx}">
          <rect x="904" y="${y}" width="334" height="56" rx="10" fill="${p.surface}" stroke="${k.highlight ? p.accentSoft : p.border}" stroke-width="1.2" />
          <text x="922" y="${y + 22}" font-size="11" font-weight="700" fill="${p.subtle}">${escXml(k.label)}</text>
          <text x="922" y="${y + 42}" font-size="12" fill="${p.muted}">${escXml(k.sub)}</text>
          <text x="1220" y="${y + 36}" text-anchor="end" font-size="22" font-weight="700" fill="${k.highlight ? p.accent : p.text}">${escXml(k.value)}</text>
        </g>
      `;
    })
    .join('');

  const kpiCss = kpis
    .map((_, idx) => {
      const t0 = (12 + idx * 3.5).toFixed(1);
      const t1 = (17 + idx * 3.5).toFixed(1);
      return `
        .k${idx} { animation: kpi-in-${idx} 12s ease-out infinite; }
        @keyframes kpi-in-${idx} {
          0%, ${t0}% { opacity: 0.18; transform: translateX(8px); }
          ${t1}%, 91% { opacity: 1; transform: translateX(0); }
          96%, 100% { opacity: 0.18; transform: translateX(4px); }
        }
      `;
    })
    .join('\n');

  const legendSwatches = shades
    .map(
      (col, idx) =>
        `<rect x="${86 + idx * 16}" y="228" width="12" height="12" rx="2.5" fill="${col}" />`
    )
    .join('');
  const ringColor = mode === 'dark' ? '#9CF5AC' : '#114B24';

  const rightHeader = data.isSample ? 'Sample data' : rangeLabel;
  const body = `
    ${cardFrame(width, height, p)}
    ${terminalHeader('git log --since="1 year ago"', rightHeader, width, p, data.isSample)}
    <g>${monthLabels.join('')}</g>
    <g>${calRects.join('')}</g>
    <g>
      <text x="46" y="238" font-size="11.5" fill="${p.subtle}">Less</text>
      ${legendSwatches}
      <text x="172" y="238" font-size="11.5" fill="${p.subtle}">More</text>
      <rect x="240" y="228" width="12" height="12" rx="2.5" fill="${shades[4]}" stroke="${ringColor}" stroke-width="1.6" />
      <text x="260" y="238" font-size="11.5" fill="${p.muted}">longest streak</text>
    </g>
    <g>${kpiXml}</g>
  `;

  return {
    width,
    height,
    title: 'Contribution Streak — 1 Year Graph',
    css: `${bandCss.join('\n')}\n${streakHighlightCss.join('\n')}\n${kpiCss}`,
    body,
  };
}

// ============================================================================
// 7a. PROJECTS HEADER CARD (1280 x 72)
// ============================================================================
function renderProjectsHeaderCard(config, p) {
  const width = 1280;
  const height = 72;
  const stripCount = 16;
  const stripXml = [];
  const stripCss = [];

  for (let i = 0; i < stripCount; i += 1) {
    const x = width - 42 - (stripCount - i) * 18 + 4;
    const shade = p.shades[1 + (i % 4)];
    const t0 = (2 + i * 1.4).toFixed(1);
    const t1 = (6 + i * 1.4).toFixed(1);
    stripXml.push(
      `<rect class="ps${i}" x="${x}" y="29" width="14" height="14" rx="3" fill="${shade}" />`
    );
    stripCss.push(`
      .ps${i} { animation: ps-a${i} 12s ease-out infinite; }
      @keyframes ps-a${i} {
        0%, ${t0}% { fill: ${p.shades[0]}; opacity: 0.4; }
        ${t1}%, 91% { fill: ${shade}; opacity: 1; }
        96%, 100% { fill: ${p.shades[0]}; opacity: 0.4; }
      }
    `);
  }

  const body = `
    ${cardFrame(width, height, p)}
    <text x="42" y="42" font-size="15" font-weight="700" fill="${p.accent}">$</text>
    <text x="58" y="42" font-size="15" font-weight="700" fill="${p.text}">ls projects/</text>
    <text x="190" y="42" font-size="13" fill="${p.subtle}">selected public repositories (${(config.projects ?? []).length})</text>
    <g>${stripXml.join('')}</g>
  `;

  return { width, height, title: 'Featured Projects — ls projects/', css: stripCss.join('\n'), body };
}

// ============================================================================
// 7b. PROJECT CARD (630 x 214) — standalone clickable SVG
// ============================================================================
function renderProjectCard(project, idx, p) {
  const width = 630;
  const height = 214;
  const lines = wrapText(project.description, 56, 2);
  const tags = (project.tags ?? []).slice(0, 3);

  let tagX = 36;
  const tagsXml = tags
    .map((tag) => {
      const w = Math.max(58, tag.length * 8.4 + 22);
      const xml = `
        <rect x="${tagX}" y="154" width="${w.toFixed(0)}" height="26" rx="6" fill="${p.surface}" stroke="${p.border}" stroke-width="1" />
        <text x="${(tagX + w / 2).toFixed(1)}" y="171" text-anchor="middle" font-size="11.5" fill="${p.muted}">${escXml(tag)}</text>
      `;
      tagX += w + 10;
      return xml;
    })
    .join('');

  // Small 3-square corner accent badge
  const accentSquares = [0, 1, 2]
    .map(
      (k) =>
        `<rect class="pa${k}" x="${36 + k * 10}" y="26" width="7" height="7" rx="1.8" fill="${p.shades[2 + k]}" />`
    )
    .join('');

  const offset = idx * 2.2;
  const css = `
    .p-body { animation: p-in 12s ease-out infinite; }
    @keyframes p-in {
      0%, ${(2 + offset).toFixed(1)}% { opacity: 0.18; transform: translateY(6px); }
      ${(9 + offset).toFixed(1)}%, 91% { opacity: 1; transform: translateY(0); }
      96%, 100% { opacity: 0.18; transform: translateY(4px); }
    }
    .pa0 { animation: sq-p 12s ease-out infinite; }
    .pa1 { animation: sq-p 12s ease-out 0.15s infinite; }
    .pa2 { animation: sq-p 12s ease-out 0.3s infinite; }
    @keyframes sq-p {
      0%, 4% { opacity: 0.25; }
      12%, 91% { opacity: 1; }
      96%, 100% { opacity: 0.25; }
    }
  `;

  const body = `
    ${cardFrame(width, height, p)}
    <g>${accentSquares}</g>
    <g class="p-body">
      <text x="36" y="64" font-size="20" font-weight="700" fill="${p.text}">${escXml(project.name)}</text>
      <text x="${width - 36}" y="62" text-anchor="end" font-size="18" font-weight="700" fill="${p.accent}">↗</text>
      <text x="36" y="100" font-size="13.5" fill="${p.muted}">${escXml(lines[0] ?? '')}</text>
      ${lines[1] ? `<text x="36" y="122" font-size="13.5" fill="${p.muted}">${escXml(lines[1])}</text>` : ''}
      ${tagsXml}
      <g>
        <rect x="${width - 134}" y="161" width="11" height="11" rx="3" fill="${escXml(project.langColor || p.accent)}" />
        <text x="${width - 116}" y="171" font-size="13" font-weight="700" fill="${p.text}">${escXml(project.language || 'Code')}</text>
      </g>
    </g>
  `;

  return { width, height, title: `${project.name} — Featured Project`, css, body };
}

// ============================================================================
// 8. LINK BUTTON CARD (300 x 84) — standalone clickable SVG
// ============================================================================
function renderLinkCard(link, idx, p) {
  const width = 300;
  const height = 84;
  const iconPath = getIconPath(link.slug);
  const t0 = (2 + idx * 2.2).toFixed(1);
  const t1 = (8 + idx * 2.2).toFixed(1);

  const css = `
    .lk-inner { animation: lk-in 12s ease-out infinite; }
    @keyframes lk-in {
      0%, ${t0}% { opacity: 0.18; transform: translateY(5px); }
      ${t1}%, 91% { opacity: 1; transform: translateY(0); }
      96%, 100% { opacity: 0.18; transform: translateY(3px); }
    }
    .lk-dot { animation: lk-pulse 3s ease-in-out ${(idx * 0.4).toFixed(1)}s infinite; }
    @keyframes lk-pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.35; }
    }
  `;

  const handleSize = String(link.handle || '').length > 18 ? '11' : '12.5';
  const body = `
    ${cardFrame(width, height, p)}
    <g class="lk-inner">
      <rect x="20" y="18" width="48" height="48" rx="10" fill="${p.surface}" stroke="${p.border}" stroke-width="1.2" />
      <g transform="translate(32, 30) scale(1)">
        <path d="${iconPath}" fill="${p.text}" />
      </g>
      <text x="84" y="39" font-size="16" font-weight="700" fill="${p.text}">${escXml(link.label)}</text>
      <text x="84" y="59" font-size="${handleSize}" fill="${p.muted}">${escXml(link.handle)}</text>
      <rect class="lk-dot" x="${width - 28}" y="20" width="8" height="8" rx="2" fill="${p.accent}" />
    </g>
  `;

  return { width, height, title: `${link.label} — ${link.handle}`, css, body };
}

// ============================================================================
// 9. FOOTER CARD (1280 x 96)
// ============================================================================
function renderFooterCard(p) {
  const width = 1280;
  const height = 96;
  const count = 24;
  const startX = 338;
  const sq = 18;
  const pitch = 24;

  const rects = [];
  const cssParts = [];
  for (let i = 0; i < count; i += 1) {
    const x = startX + i * pitch;
    const shadeIdx = Math.min(4, 1 + Math.floor((i / (count - 1)) * 3.99));
    const fill = p.shades[shadeIdx];
    const t0 = (3 + i * 1.15).toFixed(2);
    const t1 = (6 + i * 1.15).toFixed(2);
    rects.push(`<rect class="fp${i}" x="${x}" y="39" width="${sq}" height="${sq}" rx="3.5" fill="${fill}" />`);
    cssParts.push(`
      .fp${i} { animation: fp-a${i} 12s ease-out infinite; }
      @keyframes fp-a${i} {
        0%, ${t0}% { fill: ${p.shades[0]}; opacity: 0.45; }
        ${t1}%, 91% { fill: ${fill}; opacity: 1; }
        96%, 100% { fill: ${p.shades[0]}; opacity: 0.45; }
      }
    `);
  }

  const css = `
    .up-to-date { animation: utd-in 12s ease-out infinite; }
    @keyframes utd-in {
      0%, 26% { opacity: 0.15; }
      34%, 91% { opacity: 1; }
      96%, 100% { opacity: 0.15; }
    }
    ${cssParts.join('\n')}
  `;

  const body = `
    ${cardFrame(width, height, p)}
    <text x="42" y="54" font-size="15" font-weight="700" fill="${p.accent}">$</text>
    <text x="58" y="54" font-size="15" font-weight="700" fill="${p.text}">git push origin main</text>
    <g>${rects.join('')}</g>
    <text class="up-to-date" x="${width - 42}" y="54" text-anchor="end" font-size="14.5" font-weight="700" fill="${p.accent}">Everything up-to-date</text>
  `;

  return { width, height, title: 'Footer — git push origin main', css, body };
}

// ============================================================================
// README.md & Local preview.html Generators
// ============================================================================
function pictureTag(name, alt, widthAttr) {
  return `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./profile/cards/${name}-light.svg" />
  <img alt="${escXml(alt)}" src="./profile/cards/${name}-dark.svg" width="${widthAttr}" />
</picture>`;
}

function generateReadme(config) {
  const projects = (config.projects ?? []).slice(0, 4);
  const links = (config.links ?? []).slice(0, 4);

  const projectRow1 = projects
    .slice(0, 2)
    .map((pr, idx) => `<a href="${escXml(pr.url)}">${pictureTag(`project-${idx + 1}`, `${pr.name} — ${pr.description}`, '49%')}</a>`)
    .join('\n  ');
  const projectRow2 = projects
    .slice(2, 4)
    .map((pr, idx) => `<a href="${escXml(pr.url)}">${pictureTag(`project-${idx + 3}`, `${pr.name} — ${pr.description}`, '49%')}</a>`)
    .join('\n  ');

  const linksRow = links
    .map((lk, idx) => `<a href="${escXml(lk.url)}">${pictureTag(`link-${idx + 1}`, `${lk.label}: ${lk.handle}`, '23%')}</a>`)
    .join('\n  ');

  return `<p align="center">
  ${pictureTag('header', `${config.displayName} — ${config.role}`, '100%')}
</p>

<p align="center">
  ${pictureTag('about', 'About — git log graph', '100%')}
</p>

<p align="center">
  ${pictureTag('stack', 'Tech Stack — ls stack/', '100%')}
</p>

<p align="center">
  ${pictureTag('stats', 'GitHub Stats — git stats', '49%')}
  ${pictureTag('languages', 'Top Languages — cloc --languages', '49%')}
</p>

<p align="center">
  ${pictureTag('streak', 'Contribution Streak — 1 Year Graph', '100%')}
</p>

<p align="center">
  ${pictureTag('projects-header', 'Featured Projects — ls projects/', '100%')}
</p>

<p align="center">
  ${projectRow1}
</p>

<p align="center">
  ${projectRow2}
</p>

<p align="center">
  ${linksRow}
</p>

<p align="center">
  ${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}
</p>
`;
}

function generatePreviewHtml(config) {
  const projects = (config.projects ?? []).slice(0, 4);
  const links = (config.links ?? []).slice(0, 4);

  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escXml(config.displayName)} (@${escXml(config.githubUsername)}) — GitHub Profile Preview</title>
  <style>
    :root {
      --page-bg: #010409;
      --canvas-bg: #0d1117;
      --border: #30363d;
      --text: #e6edf3;
      --muted: #8b949e;
      --btn-bg: #161b22;
      --accent: #39d353;
    }
    html[data-theme="light"] {
      --page-bg: #f6f8fa;
      --canvas-bg: #ffffff;
      --border: #d0d7de;
      --text: #1f2328;
      --muted: #57606a;
      --btn-bg: #f6f8fa;
      --accent: #1a7f37;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 64px;
      background: var(--page-bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      transition: background 0.2s ease, color 0.2s ease;
    }
    .topbar {
      max-width: 960px;
      margin: 0 auto 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px;
      background: var(--canvas-bg);
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .topbar .title {
      font-size: 13px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--muted);
    }
    .topbar .title strong { color: var(--text); }
    .toggle-group { display: flex; gap: 8px; }
    .btn {
      cursor: pointer;
      border: 1px solid var(--border);
      background: var(--btn-bg);
      color: var(--text);
      padding: 6px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
    }
    .btn.active {
      border-color: var(--accent);
      color: var(--accent);
    }
    .readme-box {
      max-width: 960px;
      margin: 0 auto;
      padding: 24px;
      background: var(--canvas-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .row {
      display: flex;
      flex-wrap: nowrap;
      justify-content: space-between;
      gap: 12px;
    }
    .row img, .row a { display: block; }
    .full { width: 100%; height: auto; }
    .half { width: calc(50% - 6px); }
    .half img { width: 100%; height: auto; }
    .quarter { width: calc(25% - 9px); }
    .quarter img { width: 100%; height: auto; }
  </style>
</head>
<body>
  <div class="topbar">
    <div class="title"><strong>${escXml(config.githubUsername)}</strong> / README.md · GitHub Emerald Preview</div>
    <div class="toggle-group">
      <button id="btn-dark" class="btn active" type="button" onclick="setTheme('dark')">Dark Mode</button>
      <button id="btn-light" class="btn" type="button" onclick="setTheme('light')">Light Mode</button>
    </div>
  </div>
  <main class="readme-box">
    <img class="full card" data-card="header" alt="Header" />
    <img class="full card" data-card="about" alt="About" />
    <img class="full card" data-card="stack" alt="Stack" />
    <div class="row">
      <div class="half"><img class="card" data-card="stats" alt="Stats" /></div>
      <div class="half"><img class="card" data-card="languages" alt="Languages" /></div>
    </div>
    <img class="full card" data-card="streak" alt="Streak" />
    <img class="full card" data-card="projects-header" alt="Projects" />
    <div class="row">
      ${projects.slice(0, 2).map((pr, i) => `<a class="half" href="${escXml(pr.url)}" target="_blank" rel="noreferrer"><img class="card" data-card="project-${i + 1}" alt="${escXml(pr.name)}" /></a>`).join('\n      ')}
    </div>
    <div class="row">
      ${projects.slice(2, 4).map((pr, i) => `<a class="half" href="${escXml(pr.url)}" target="_blank" rel="noreferrer"><img class="card" data-card="project-${i + 3}" alt="${escXml(pr.name)}" /></a>`).join('\n      ')}
    </div>
    <div class="row">
      ${links.map((lk, i) => `<a class="quarter" href="${escXml(lk.url)}" target="_blank" rel="noreferrer"><img class="card" data-card="link-${i + 1}" alt="${escXml(lk.label)}" /></a>`).join('\n      ')}
    </div>
    <img class="full card" data-card="footer" alt="Footer" />
  </main>
  <script>
    function setTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      document.getElementById('btn-dark').classList.toggle('active', theme === 'dark');
      document.getElementById('btn-light').classList.toggle('active', theme === 'light');
      document.querySelectorAll('img.card').forEach((img) => {
        const name = img.getAttribute('data-card');
        img.src = './profile/cards/' + name + '-' + theme + '.svg';
      });
    }
    const initial = new URLSearchParams(window.location.search).get('theme') === 'light' ? 'light' : 'dark';
    setTheme(initial);
  </script>
</body>
</html>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const paletteSet = config.palettes?.[config.theme || 'github-emerald'];
  if (!paletteSet) {
    throw new Error(`Unknown theme "${config.theme}" in profile/config.json`);
  }

  let data;
  try {
    data = JSON.parse(await fs.readFile(DATA_PATH, 'utf8'));
  } catch {
    data = buildSampleData(config.githubUsername);
    console.log('profile/data/github.json not found — rendering with labeled Sample data.');
  }

  const [regular, bold, avatarGrids] = await Promise.all([
    fs.readFile(FONT_REGULAR_PATH),
    fs.readFile(FONT_BOLD_PATH),
    buildAvatarMatrix(config),
  ]);
  const fontBuffers = { regular, bold };

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const modes = ['dark', 'light'];
  let fileCount = 0;

  for (const mode of modes) {
    const p = paletteSet[mode];
    const cards = [
      ['header', renderHeaderCard(config, p, mode, avatarGrids[mode])],
      ['about', renderAboutCard(config, p)],
      ['stack', renderStackCard(config, p)],
      ['stats', renderStatsCard(data, p)],
      ['languages', renderLanguagesCard(data, p)],
      ['streak', renderStreakCard(data, p, mode)],
      ['projects-header', renderProjectsHeaderCard(config, p)],
      ...(config.projects ?? []).slice(0, 4).map((pr, idx) => [`project-${idx + 1}`, renderProjectCard(pr, idx, p)]),
      ...(config.links ?? []).slice(0, 4).map((lk, idx) => [`link-${idx + 1}`, renderLinkCard(lk, idx, p)]),
      ['footer', renderFooterCard(p)],
    ];

    await Promise.all(
      cards.map(async ([name, spec]) => {
        const fontCss = await embedFonts(spec.body, fontBuffers);
        const svg = wrapSvg({ ...spec, fontCss });
        await fs.writeFile(path.join(CARDS_DIR, `${name}-${mode}.svg`), svg, 'utf8');
        fileCount += 1;
      })
    );
  }

  await fs.writeFile(path.join(ROOT_DIR, 'README.md'), generateReadme(config), 'utf8');
  await fs.writeFile(path.join(ROOT_DIR, 'preview.html'), generatePreviewHtml(config), 'utf8');

  console.log(`Rendered ${fileCount} animated SVGs (dark + light), README.md, and preview.html.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
