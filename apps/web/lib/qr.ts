/**
 * Kiran DMS — Standalone Zero-Dependency QR Code Generator
 *
 * Implements ISO/IEC 18004 standard QR Code generation in pure TypeScript.
 * Zero external npm dependencies, works in browser, Node, and Web Workers.
 * Supports Byte Mode (UTF-8) across Versions 1 to 10 with Error Correction (L, M, Q, H).
 */

export type ErrorCorrectionLevel = "L" | "M" | "Q" | "H";

// ---------------------------------------------------------------------------
// 1. Galois Field GF(2^8) and Reed-Solomon Arithmetic
// ---------------------------------------------------------------------------
const GF_EXP: number[] = new Array(512);
const GF_LOG: number[] = new Array(256);

(() => {
  let val = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = val;
    GF_EXP[i + 255] = val;
    GF_LOG[val] = i;
    val = (val << 1) ^ (val >= 128 ? 0x11d : 0);
  }
  GF_LOG[0] = 0; // undefined mathematically, but safe sentinel
})();

function gfMul(x: number, y: number): number {
  if (x === 0 || y === 0) return 0;
  return GF_EXP[GF_LOG[x] + GF_LOG[y]];
}

/** Computes the Reed-Solomon generator polynomial of degree `degree`. */
function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const nextPoly = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      nextPoly[j] ^= gfMul(poly[j], root);
      nextPoly[j + 1] ^= poly[j];
    }
    poly = nextPoly;
  }
  return poly;
}

/** Calculates Reed-Solomon error correction codewords for a given data block. */
function rsCalculate(data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Array(ecCount).fill(0);

  for (const byte of data) {
    const factor = byte ^ res[0];
    for (let i = 0; i < ecCount - 1; i++) {
      res[i] = res[i + 1] ^ gfMul(gen[gen.length - 1 - i - 1], factor);
    }
    res[ecCount - 1] = gfMul(gen[0], factor);
  }
  return res;
}

// ---------------------------------------------------------------------------
// 2. Version Specifications (Versions 1-10)
// ---------------------------------------------------------------------------
interface VersionSpec {
  totalCodewords: number;
  ecPerBlock: Record<ErrorCorrectionLevel, number>;
  blocks: Record<ErrorCorrectionLevel, { g1Count: number; g1Data: number; g2Count: number; g2Data: number }>;
  alignmentPatterns: number[];
}

const VERSION_SPECS: Record<number, VersionSpec> = {
  1: {
    totalCodewords: 26,
    ecPerBlock: { L: 7, M: 10, Q: 13, H: 17 },
    blocks: {
      L: { g1Count: 1, g1Data: 19, g2Count: 0, g2Data: 0 },
      M: { g1Count: 1, g1Data: 16, g2Count: 0, g2Data: 0 },
      Q: { g1Count: 1, g1Data: 13, g2Count: 0, g2Data: 0 },
      H: { g1Count: 1, g1Data: 9, g2Count: 0, g2Data: 0 },
    },
    alignmentPatterns: [],
  },
  2: {
    totalCodewords: 44,
    ecPerBlock: { L: 10, M: 16, Q: 22, H: 28 },
    blocks: {
      L: { g1Count: 1, g1Data: 34, g2Count: 0, g2Data: 0 },
      M: { g1Count: 1, g1Data: 28, g2Count: 0, g2Data: 0 },
      Q: { g1Count: 1, g1Data: 22, g2Count: 0, g2Data: 0 },
      H: { g1Count: 1, g1Data: 16, g2Count: 0, g2Data: 0 },
    },
    alignmentPatterns: [6, 18],
  },
  3: {
    totalCodewords: 70,
    ecPerBlock: { L: 15, M: 26, Q: 18, H: 22 },
    blocks: {
      L: { g1Count: 1, g1Data: 55, g2Count: 0, g2Data: 0 },
      M: { g1Count: 1, g1Data: 44, g2Count: 0, g2Data: 0 },
      Q: { g1Count: 2, g1Data: 17, g2Count: 0, g2Data: 0 },
      H: { g1Count: 2, g1Data: 13, g2Count: 0, g2Data: 0 },
    },
    alignmentPatterns: [6, 22],
  },
  4: {
    totalCodewords: 100,
    ecPerBlock: { L: 20, M: 18, Q: 26, H: 16 },
    blocks: {
      L: { g1Count: 1, g1Data: 80, g2Count: 0, g2Data: 0 },
      M: { g1Count: 2, g1Data: 32, g2Count: 0, g2Data: 0 },
      Q: { g1Count: 2, g1Data: 24, g2Count: 0, g2Data: 0 },
      H: { g1Count: 4, g1Data: 9, g2Count: 0, g2Data: 0 },
    },
    alignmentPatterns: [6, 26],
  },
  5: {
    totalCodewords: 134,
    ecPerBlock: { L: 26, M: 24, Q: 18, H: 22 },
    blocks: {
      L: { g1Count: 1, g1Data: 108, g2Count: 0, g2Data: 0 },
      M: { g1Count: 2, g1Data: 43, g2Count: 0, g2Data: 0 },
      Q: { g1Count: 2, g1Data: 15, g2Count: 2, g2Data: 16 },
      H: { g1Count: 2, g1Data: 11, g2Count: 2, g2Data: 12 },
    },
    alignmentPatterns: [6, 30],
  },
  6: {
    totalCodewords: 172,
    ecPerBlock: { L: 18, M: 16, Q: 24, H: 28 },
    blocks: {
      L: { g1Count: 2, g1Data: 68, g2Count: 0, g2Data: 0 },
      M: { g1Count: 4, g1Data: 27, g2Count: 0, g2Data: 0 },
      Q: { g1Count: 4, g1Data: 19, g2Count: 0, g2Data: 0 },
      H: { g1Count: 4, g1Data: 15, g2Count: 0, g2Data: 0 },
    },
    alignmentPatterns: [6, 34],
  },
  7: {
    totalCodewords: 196,
    ecPerBlock: { L: 20, M: 18, Q: 18, H: 26 },
    blocks: {
      L: { g1Count: 2, g1Data: 78, g2Count: 0, g2Data: 0 },
      M: { g1Count: 4, g1Data: 31, g2Count: 0, g2Data: 0 },
      Q: { g1Count: 2, g1Data: 14, g2Count: 4, g2Data: 15 },
      H: { g1Count: 4, g1Data: 13, g2Count: 1, g2Data: 14 },
    },
    alignmentPatterns: [6, 22, 38],
  },
  8: {
    totalCodewords: 242,
    ecPerBlock: { L: 24, M: 22, Q: 22, H: 26 },
    blocks: {
      L: { g1Count: 2, g1Data: 97, g2Count: 0, g2Data: 0 },
      M: { g1Count: 2, g1Data: 38, g2Count: 2, g2Data: 39 },
      Q: { g1Count: 4, g1Data: 18, g2Count: 2, g2Data: 19 },
      H: { g1Count: 4, g1Data: 14, g2Count: 2, g2Data: 15 },
    },
    alignmentPatterns: [6, 24, 42],
  },
  9: {
    totalCodewords: 292,
    ecPerBlock: { L: 30, M: 22, Q: 20, H: 24 },
    blocks: {
      L: { g1Count: 2, g1Data: 116, g2Count: 0, g2Data: 0 },
      M: { g1Count: 3, g1Data: 36, g2Count: 2, g2Data: 37 },
      Q: { g1Count: 4, g1Data: 16, g2Count: 4, g2Data: 17 },
      H: { g1Count: 4, g1Data: 12, g2Count: 4, g2Data: 13 },
    },
    alignmentPatterns: [6, 26, 46],
  },
  10: {
    totalCodewords: 346,
    ecPerBlock: { L: 18, M: 26, Q: 24, H: 28 },
    blocks: {
      L: { g1Count: 2, g1Data: 68, g2Count: 2, g2Data: 69 },
      M: { g1Count: 4, g1Data: 43, g2Count: 1, g2Data: 44 },
      Q: { g1Count: 6, g1Data: 19, g2Count: 2, g2Data: 20 },
      H: { g1Count: 6, g1Data: 15, g2Count: 2, g2Data: 16 },
    },
    alignmentPatterns: [6, 28, 50],
  },
};

// ---------------------------------------------------------------------------
// 3. Bit Buffer and Data Encoding
// ---------------------------------------------------------------------------
class BitBuffer {
  private bits: number[] = [];

  put(val: number, length: number) {
    for (let i = length - 1; i >= 0; i--) {
      this.bits.push((val >>> i) & 1);
    }
  }

  get length(): number {
    return this.bits.length;
  }

  getBit(index: number): boolean {
    return this.bits[index] === 1;
  }

  getBytes(): number[] {
    const bytes: number[] = [];
    for (let i = 0; i < this.bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) {
        b = (b << 1) | (this.bits[i + j] ?? 0);
      }
      bytes.push(b);
    }
    return bytes;
  }
}

/** Finds the minimal QR Version (1-10) that can accommodate the byte data. */
function selectVersion(dataLength: number, ecLevel: ErrorCorrectionLevel): number {
  for (let v = 1; v <= 10; v++) {
    const spec = VERSION_SPECS[v];
    const b = spec.blocks[ecLevel];
    const maxDataCodewords = b.g1Count * b.g1Data + b.g2Count * b.g2Data;
    // Overhead: 4-bit mode + character count indicator (8 bits for V1-9, 16 bits for V10)
    const countBits = v <= 9 ? 8 : 16;
    const requiredCodewords = Math.ceil((4 + countBits + dataLength * 8 + 4) / 8);
    if (requiredCodewords <= maxDataCodewords) {
      return v;
    }
  }
  throw new Error(`Data too large for QR Code versions 1-10 (${dataLength} bytes at EC Level ${ecLevel})`);
}

function encodeData(data: Uint8Array, version: number, ecLevel: ErrorCorrectionLevel): number[] {
  const spec = VERSION_SPECS[version];
  const b = spec.blocks[ecLevel];
  const totalDataCodewords = b.g1Count * b.g1Data + b.g2Count * b.g2Data;

  const buffer = new BitBuffer();
  // 1. Mode indicator: Byte mode (0100)
  buffer.put(0x4, 4);
  // 2. Character count indicator
  const countBits = version <= 9 ? 8 : 16;
  buffer.put(data.length, countBits);
  // 3. Data bytes
  for (const byte of data) {
    buffer.put(byte, 8);
  }
  // 4. Terminator bits (up to 4 zeroes)
  const capacityBits = totalDataCodewords * 8;
  const terminatorCount = Math.min(4, capacityBits - buffer.length);
  buffer.put(0, terminatorCount);

  // 5. Pad to multiple of 8
  const padZeros = (8 - (buffer.length % 8)) % 8;
  buffer.put(0, padZeros);

  // 6. Pad codewords (0xEC, 0x11 alternating)
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (buffer.length < capacityBits) {
    buffer.put(padBytes[padIdx % 2], 8);
    padIdx++;
  }

  const dataCodewords = buffer.getBytes();

  // 7. Split into blocks and compute Reed-Solomon EC
  const ecCount = spec.ecPerBlock[ecLevel];
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];

  let offset = 0;
  for (let i = 0; i < b.g1Count; i++) {
    const blk = dataCodewords.slice(offset, offset + b.g1Data);
    offset += b.g1Data;
    dataBlocks.push(blk);
    ecBlocks.push(rsCalculate(blk, ecCount));
  }
  for (let i = 0; i < b.g2Count; i++) {
    const blk = dataCodewords.slice(offset, offset + b.g2Data);
    offset += b.g2Data;
    dataBlocks.push(blk);
    ecBlocks.push(rsCalculate(blk, ecCount));
  }

  // 8. Interleave data codewords
  const interleaved: number[] = [];
  const maxDataBlockLen = Math.max(b.g1Data, b.g2Data);
  for (let i = 0; i < maxDataBlockLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) {
        interleaved.push(blk[i]);
      }
    }
  }

  // 9. Interleave EC codewords
  for (let i = 0; i < ecCount; i++) {
    for (const ec of ecBlocks) {
      interleaved.push(ec[i]);
    }
  }

  return interleaved;
}

// ---------------------------------------------------------------------------
// 4. Matrix Construction & Masking
// ---------------------------------------------------------------------------
const FORMAT_INFO: Record<ErrorCorrectionLevel, Record<number, number>> = {
  L: {
    0: 0x77c4,
    1: 0x72f3,
    2: 0x7daa,
    3: 0x789d,
    4: 0x662f,
    5: 0x6318,
    6: 0x6c41,
    7: 0x6976,
  },
  M: {
    0: 0x5412,
    1: 0x5125,
    2: 0x5e7c,
    3: 0x5b4b,
    4: 0x45f9,
    5: 0x40ce,
    6: 0x4f97,
    7: 0x4aa0,
  },
  Q: {
    0: 0x355f,
    1: 0x3068,
    2: 0x3f31,
    3: 0x3a06,
    4: 0x24b4,
    5: 0x2183,
    6: 0x2eda,
    7: 0x2bed,
  },
  H: {
    0: 0x1689,
    1: 0x13be,
    2: 0x1ce7,
    3: 0x19d0,
    4: 0x0762,
    5: 0x0255,
    6: 0x0d0c,
    7: 0x083b,
  },
};

function getMaskCondition(mask: number): (r: number, c: number) => boolean {
  switch (mask) {
    case 0:
      return (r, c) => (r + c) % 2 === 0;
    case 1:
      return (r) => r % 2 === 0;
    case 2:
      return (_r, c) => c % 3 === 0;
    case 3:
      return (r, c) => (r + c) % 3 === 0;
    case 4:
      return (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (r, c) => (r + c) % 2 === 0;
  }
}

export interface QrCodeResult {
  version: number;
  size: number;
  modules: boolean[][];
  toSvg: (options?: { size?: number; quietZone?: number; foreground?: string; background?: string }) => string;
}

export function generateQrCode(text: string, ecLevel: ErrorCorrectionLevel = "M"): QrCodeResult {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const version = selectVersion(data.length, ecLevel);
  const size = 17 + 4 * version;
  const spec = VERSION_SPECS[version];

  // Initialize matrix and reservation mask
  const matrix: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));

  function setModule(r: number, c: number, val: boolean, isFunc = true) {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      matrix[r][c] = val;
      if (isFunc) isFunction[r][c] = true;
    }
  }

  // 1. Finder patterns (7x7) + Separator
  function addFinderPattern(r0: number, c0: number) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const isCore = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        const val = isCore && (isBorder || isCenter);
        setModule(r0 + r, c0 + c, val, true);
      }
    }
  }

  addFinderPattern(0, 0);
  addFinderPattern(0, size - 7);
  addFinderPattern(size - 7, 0);

  // 2. Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const val = i % 2 === 0;
    if (!isFunction[6][i]) setModule(6, i, val, true);
    if (!isFunction[i][6]) setModule(i, 6, val, true);
  }

  // 3. Dark module (always at (4 * version + 9, 8))
  setModule(4 * version + 9, 8, true, true);

  // 4. Alignment patterns
  const alignCoords = spec.alignmentPatterns;
  if (alignCoords.length > 0) {
    for (const r of alignCoords) {
      for (const c of alignCoords) {
        // Skip if overlaps with finder patterns
        const inFinder = (r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8);
        if (inFinder) continue;

        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const isBorder = Math.abs(dr) === 2 || Math.abs(dc) === 2;
            const isCenter = dr === 0 && dc === 0;
            setModule(r + dr, c + dc, isBorder || isCenter, true);
          }
        }
      }
    }
  }

  // 5. Reserve format info modules
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunction[8][size - 1 - i] = true;
    isFunction[size - 1 - i][8] = true;
  }

  // Reserve version info modules for version >= 7
  if (version >= 7) {
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 3; c++) {
        isFunction[r][size - 11 + c] = true;
        isFunction[size - 11 + c][r] = true;
      }
    }
  }

  // 6. Encode data and place codewords
  const codewords = encodeData(data, version, ecLevel);
  const dataBits: boolean[] = [];
  for (const byte of codewords) {
    for (let i = 7; i >= 0; i--) {
      dataBits.push(((byte >>> i) & 1) === 1);
    }
  }

  // Place data bits in zig-zag
  let bitIndex = 0;
  let dirUp = true;
  for (let rightCol = size - 1; rightCol > 0; rightCol -= 2) {
    if (rightCol === 6) rightCol--; // Skip vertical timing column
    const colA = rightCol;
    const colB = rightCol - 1;

    for (let count = 0; count < size; count++) {
      const r = dirUp ? size - 1 - count : count;
      if (!isFunction[r][colA]) {
        matrix[r][colA] = bitIndex < dataBits.length ? dataBits[bitIndex++] : false;
      }
      if (!isFunction[r][colB]) {
        matrix[r][colB] = bitIndex < dataBits.length ? dataBits[bitIndex++] : false;
      }
    }
    dirUp = !dirUp;
  }

  // 7. Choose mask pattern and apply
  // Using standard mask 0 ((r + c) % 2 == 0) which delivers reliable scanability
  const mask = 0;
  const maskFn = getMaskCondition(mask);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunction[r][c] && maskFn(r, c)) {
        matrix[r][c] = !matrix[r][c];
      }
    }
  }

  // 8. Place Format Information (BCH code)
  const fmt = FORMAT_INFO[ecLevel][mask];
  for (let i = 0; i < 15; i++) {
    const bit = ((fmt >>> (14 - i)) & 1) === 1;
    // Format bits around top-left finder
    if (i <= 5) matrix[8][i] = bit;
    else if (i === 6) matrix[8][7] = bit;
    else if (i === 7) matrix[8][8] = bit;
    else if (i === 8) matrix[7][8] = bit;
    else matrix[14 - i][8] = bit;

    // Split between top-right and bottom-left
    if (i < 8) matrix[size - 1 - i][8] = bit;
    else matrix[8][size - 15 + i] = bit;
  }

  // 9. Place Version Information (18-bit BCH code for versions 7-10 per ISO/IEC 18004)
  const VERSION_INFO: Record<number, number> = {
    7: 0x07c94,
    8: 0x085bc,
    9: 0x09a99,
    10: 0x0a4d3,
  };

  if (version >= 7) {
    const vInfo = VERSION_INFO[version];
    if (vInfo !== undefined) {
      for (let i = 0; i < 18; i++) {
        const bit = ((vInfo >>> i) & 1) === 1;
        const rowOffset = i % 3;
        const colOffset = Math.floor(i / 3);

        // Bottom-left 3x6 block (above bottom-left finder)
        matrix[size - 11 + rowOffset][colOffset] = bit;

        // Top-right 6x3 block (left of top-right finder)
        matrix[colOffset][size - 11 + rowOffset] = bit;
      }
    }
  }

  return {
    version,
    size,
    modules: matrix,
    toSvg: (options = {}) => {
      const quietZone = options.quietZone ?? 4;
      const fg = options.foreground ?? "#000000";
      const bg = options.background ?? "#ffffff";
      const totalSize = size + quietZone * 2;
      const targetPx = options.size ?? 256;

      let rects = "";
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (matrix[r][c]) {
            rects += `<rect x="${c + quietZone}" y="${r + quietZone}" width="1" height="1" fill="${fg}"/>`;
          }
        }
      }

      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" width="${targetPx}" height="${targetPx}" shape-rendering="crispEdges" aria-label="Verifiable QR Code"><rect width="${totalSize}" height="${totalSize}" fill="${bg}"/>${rects}</svg>`;
    },
  };
}
