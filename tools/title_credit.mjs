import { readFileSync, writeFileSync } from 'node:fs';

const [inputPath, outputPath, ...lines] = process.argv.slice(2);
const texts = lines.length ? lines : ['DECOMP, ENG SCRIPT \u00a9 J. MACATO \u00b7 AGPL-3.0'];
if (!inputPath || !outputPath) {
  console.error('usage: node tools/title_credit.mjs BUILT_ROM OUTPUT_ROM [LINE]...');
  process.exit(2);
}

const GRAPHICS_POINTER = 0x9b804;
const FRAME_TABLE = 0x102ed0;
const ANIMATIONS = 0x102edc;
const TABLE_LITERALS = [0x9b8b0, 0x9be8c];
const FLAG_LOADS = [[0x9b85a, 0x25], [0x9be3e, 0x22]];
const STILL = 0x48;
const LOOPING = 0x60;
const CYCLE_FRAMES = 180;
const SHEET_TILES = 59;
const GLYPHS = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  ',': [0, 0, 0, 0, 0, 3, 2],
  '\u00b7': [0, 0, 0, 1, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 0, 1],
  '-': [0, 0, 0, 7, 0, 0, 0],
  '(': [1, 2, 2, 2, 2, 2, 1],
  ')': [2, 1, 1, 1, 1, 1, 2],
  0: [6, 9, 9, 9, 9, 9, 6],
  3: [14, 1, 1, 6, 1, 1, 14],
  A: [6, 9, 9, 15, 9, 9, 9],
  D: [14, 9, 9, 9, 9, 9, 14],
  E: [15, 8, 8, 14, 8, 8, 15],
  G: [6, 9, 8, 11, 9, 9, 6],
  K: [9, 10, 12, 8, 12, 10, 9],
  P: [14, 9, 9, 14, 8, 8, 8],
  W: [17, 17, 17, 21, 21, 27, 17],
  B: [14, 9, 9, 14, 9, 9, 14],
  C: [6, 9, 8, 8, 8, 9, 6],
  I: [7, 2, 2, 2, 2, 2, 7],
  J: [1, 1, 1, 1, 1, 9, 6],
  L: [8, 8, 8, 8, 8, 8, 15],
  M: [17, 27, 21, 17, 17, 17, 17],
  N: [9, 13, 13, 11, 11, 9, 9],
  O: [6, 9, 9, 9, 9, 9, 6],
  R: [14, 9, 9, 14, 10, 9, 9],
  S: [7, 8, 8, 6, 1, 1, 14],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [9, 9, 9, 9, 9, 9, 6],
  Y: [17, 17, 10, 4, 4, 4, 4],
};

function decompress(rom, offset) {
  if (rom[offset] !== 0x10) throw new Error('Expected BIOS LZ77 graphics.');
  const size = rom.readUIntLE(offset + 1, 3);
  const output = Buffer.alloc(size);
  let position = offset + 4;
  let written = 0;
  while (written < size) {
    const flags = rom[position++];
    for (let bit = 7; bit >= 0 && written < size; bit--) {
      if (flags & (1 << bit)) {
        const distance = ((rom[position] & 15) << 8) + rom[position + 1] + 1;
        let count = (rom[position] >> 4) + 3;
        position += 2;
        for (; count > 0 && written < size; count--, written++) output[written] = output[written - distance];
      } else {
        output[written++] = rom[position++];
      }
    }
  }
  return output;
}

function literalLz77(data) {
  const parts = [Buffer.from([0x10, data.length & 255, (data.length >> 8) & 255, (data.length >> 16) & 255])];
  for (let offset = 0; offset < data.length; offset += 8) {
    parts.push(Buffer.from([0]), data.subarray(offset, offset + 8));
  }
  const packed = Buffer.concat(parts);
  return Buffer.concat([packed, Buffer.alloc(-packed.length & 3)]);
}

const RAW = {};

function rowGlyph(sheet, list, count) {
  const parts = Array.from({ length: count }, (_, index) => ({
    tile: list.readUInt32LE(index * 20),
    x: list.readInt16LE(index * 20 + 4),
    y: list.readInt16LE(index * 20 + 6),
    w: list.readUInt16LE(index * 20 + 8),
    h: list.readUInt16LE(index * 20 + 10),
  }));
  const top = Math.min(...parts.map(part => part.y));
  const pixel = (x, y) => {
    const part = parts.find(item => x >= item.x && x < item.x + item.w && y >= item.y && y < item.y + item.h);
    if (!part) return 0;
    const dx = x - part.x;
    const dy = y - part.y;
    const value = sheet[(part.tile + (dy >> 3) * (part.w >> 3) + (dx >> 3)) * 32 + (dy & 7) * 4 + ((dx & 7) >> 1)];
    return dx & 1 ? value >> 4 : value & 15;
  };
  const column = x => Array.from({ length: 8 }, (_, y) => pixel(x, top + y));
  let x = Math.min(...parts.filter(part => part.y === top).map(part => part.x));
  while (column(x).every(value => !value)) x++;
  const rows = Array.from({ length: 8 }, () => []);
  for (; column(x).some(value => value); x++) column(x).forEach((value, y) => rows[y].push(value));
  return rows;
}

function render(line, ink, shadow) {
  const widths = [...line].map(char => {
    if (RAW[char]) return RAW[char][0].length;
    if (!GLYPHS[char]) throw new Error(`Title credit uses an unsupported glyph: ${char}`);
    return char === ' ' ? 2 : Math.max(...GLYPHS[char]).toString(2).length;
  });
  const width = widths.reduce((sum, value) => sum + value, 0) + line.length - 1;
  const tiles = Math.ceil(width / 8);
  const pixels = Array.from({ length: 8 }, () => new Uint8Array(tiles * 8));
  let left = 0;
  [...line].forEach((char, index) => {
    if (RAW[char]) {
      RAW[char].forEach((row, y) => row.forEach((value, x) => {
        if (value) pixels[y][left + x] = value;
      }));
      left += widths[index] + 1;
      return;
    }
    GLYPHS[char].forEach((row, y) => {
      for (let x = 0; x < widths[index]; x++) {
        if (row & (1 << (widths[index] - x - 1))) pixels[y][left + x] = ink;
      }
    });
    left += widths[index] + 1;
  });
  for (let y = 1; y < 8; y++) {
    for (let x = 0; x < tiles * 8; x++) {
      if (shadow && !pixels[y][x] && pixels[y - 1][x] === ink) pixels[y][x] = shadow;
    }
  }
  return { pixels, width, tiles };
}

const rom = Buffer.from(readFileSync(inputPath));
const pointer = offset => {
  const value = rom.readUInt32LE(offset);
  if (value >>> 24 !== 8) throw new Error(`No ROM pointer at 0x${offset.toString(16)}.`);
  return value & 0xffffff;
};
if (pointer(ANIMATIONS) !== FRAME_TABLE + 4 || rom.readUInt32LE(FRAME_TABLE + 4) !== 0x10000 || rom.readUInt32LE(FRAME_TABLE + 8) !== 0xffff) {
  throw new Error('Unexpected title copyright animation.');
}
for (const literal of TABLE_LITERALS) {
  if (rom.readUInt32LE(literal) !== 0x08000000 + FRAME_TABLE || rom.readUInt32LE(literal + 4) !== 0x08000000 + ANIMATIONS) {
    throw new Error('Unexpected title copyright sprite arguments.');
  }
}
for (const [offset, register] of FLAG_LOADS) {
  if (rom[offset] !== STILL || rom[offset + 1] !== register) throw new Error('Unexpected title sprite flag load.');
}
const tiles = decompress(rom, pointer(GRAPHICS_POINTER));
const used = tiles.length / 32;
const frames = pointer(FRAME_TABLE);
let pieces = 0;
while (rom.readUInt32LE(frames + pieces * 20) !== 0xffff) pieces++;
const notice = Buffer.from(rom.subarray(frames, frames + pieces * 20 + 4));
RAW['\u00a9'] = rowGlyph(tiles, notice, pieces);
const counts = new Array(16).fill(0);
for (const value of tiles) {
  counts[value & 15]++;
  counts[value >> 4]++;
}
const colors = counts.map((count, color) => [count, color]).slice(1).filter(entry => entry[0]).sort((a, b) => b[0] - a[0]);
if (!colors.length) throw new Error('The title copyright graphics are empty.');
const end = notice.subarray(pieces * 20);
let sheet = tiles;
const draw = text => {
  const run = render(text, colors[0][1], colors[1]?.[1] ?? 0);
  const first = sheet.length / 32;
  sheet = Buffer.concat([sheet, Buffer.alloc(run.tiles * 32)]);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < run.tiles * 8; x += 2) {
      sheet[(first + (x >> 3)) * 32 + y * 4 + ((x & 7) >> 1)] = run.pixels[y][x] | run.pixels[y][x + 1] << 4;
    }
  }
  return { ...run, first };
};
const place = (run, origin) => {
  const parts = [];
  for (let left = 0, size; left < run.tiles * 8; left += size) {
    const rest = run.tiles * 8 - left;
    size = rest >= 32 ? 32 : rest >= 16 ? 16 : 8;
    const piece = Buffer.from(notice.subarray(0, 20));
    piece.writeUInt32LE(run.first + (left >> 3), 0);
    piece.writeInt16LE(origin + left, 4);
    piece.writeUInt16LE(size, 8);
    parts.push(piece);
  }
  return parts;
};
let shared = '';
if (texts.length > 1) {
  for (let start = texts[0].indexOf(' '); start >= 0; start = texts[0].indexOf(' ', start + 1)) {
    const tail = texts[0].slice(start);
    if (texts.every(text => text.length > tail.length && text.endsWith(tail))) {
      shared = tail;
      break;
    }
  }
}
const tail = shared ? draw(shared.trimStart()) : null;
const gap = (shared.length - shared.trimStart().length) * 3 + 1;
const lists = [notice];
for (const text of texts) {
  const head = draw(shared ? text.slice(0, -shared.length) : text);
  const width = tail ? head.width + gap + tail.width : head.width;
  const origin = -Math.floor(width / 2);
  const parts = place(head, origin);
  if (tail) parts.push(...place(tail, origin + head.width + gap));
  lists.push(Buffer.concat([...parts, end]));
  console.log(`title credit: ${text} is ${width} pixels`);
}
if (sheet.length / 32 > SHEET_TILES) throw new Error(`The title lines need ${sheet.length / 32} tiles, the strip holds ${SHEET_TILES}.`);
let free = rom.length;
while (free > 0 && rom[free - 1] === 0xff) free--;
free = Math.ceil(free / 0x100) * 0x100 + 0x100;
const packed = literalLz77(sheet);
const base = 0x08000000 + free + packed.length;
const table = Buffer.alloc(lists.length * 4);
const script = Buffer.alloc(lists.length * 4 + 4);
let listAt = 0;
lists.forEach((list, index) => {
  table.writeUInt32LE(base + listAt, index * 4);
  script.writeInt16LE(index, index * 4);
  script.writeInt16LE(CYCLE_FRAMES, index * 4 + 2);
  listAt += list.length;
});
script.writeInt16LE(-1, lists.length * 4);
const tableAt = listAt;
const scriptAt = tableAt + table.length;
const animations = Buffer.alloc(4);
animations.writeUInt32LE(base + scriptAt, 0);
const block = Buffer.concat([packed, ...lists, table, script, animations]);
if (free + block.length > rom.length) throw new Error('No free space for the title credit.');
block.copy(rom, free);
rom.writeUInt32LE(0x08000000 + free, GRAPHICS_POINTER);
for (const literal of TABLE_LITERALS) {
  rom.writeUInt32LE(base + tableAt, literal);
  rom.writeUInt32LE(base + scriptAt + script.length, literal + 4);
}
for (const [offset] of FLAG_LOADS) rom[offset] = LOOPING;
writeFileSync(outputPath, rom);
console.log(`title credit data at 0x${free.toString(16)}, ${sheet.length / 32} tiles`);
