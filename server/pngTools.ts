import zlib from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export const MAX_OUTPUT_IMAGE_DIMENSION = 4000;

export interface PngDimensions {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
}

export interface DecodedRgbaPng {
  width: number;
  height: number;
  rgba: Buffer;
}

export interface PlannedSegment {
  partNumber: number; // 1-based
  totalParts: number;
  cssOffsetY: number;
  cssHeight: number;
  expectedPhysicalWidth: number;
  expectedPhysicalHeight: number;
  physicalOffsetY: number;
}

export interface VerticalSegmentPlan {
  segments: PlannedSegment[];
  effectiveCssHeight: number;
  expectedTotalPhysicalWidth: number;
  expectedTotalPhysicalHeight: number;
  maxSegmentCssHeight: number;
  truncatedByHeightLimit: boolean;
}

/**
 * Pure planner that divides a full-page document height into consecutive vertical segments
 * where EVERY segment strictly respects the maximum physical pixel dimensions (<= 4000x4000)
 * after accounting for deviceScaleFactor, with exact remaining height on the final segment.
 */
export function planVerticalSegments(params: {
  documentHeightCss: number;
  viewportWidthCss: number;
  deviceScaleFactor: number;
  maxSegmentWidthPx?: number;
  maxSegmentHeightPx?: number;
  maxFullPageHeightCss?: number;
}): VerticalSegmentPlan {
  const dpr = Math.max(1, Number(params.deviceScaleFactor) || 1);
  const maxSegW = Math.max(
    280,
    Math.min(MAX_OUTPUT_IMAGE_DIMENSION, Math.round(params.maxSegmentWidthPx || MAX_OUTPUT_IMAGE_DIMENSION))
  );
  const maxSegH = Math.max(
    500,
    Math.min(MAX_OUTPUT_IMAGE_DIMENSION, Math.round(params.maxSegmentHeightPx || MAX_OUTPUT_IMAGE_DIMENSION))
  );
  const maxDocH = Math.max(500, Math.round(params.maxFullPageHeightCss || 24000));

  const safeDocHeightCss = Math.max(1, Math.round(params.documentHeightCss));
  const truncatedByHeightLimit = safeDocHeightCss > maxDocH;
  const effectiveCssHeight = Math.min(safeDocHeightCss, maxDocH);

  // Convert physical segment height cap into integer CSS pixel height so physicalHeight <= maxSegH
  const maxSegmentCssHeight = Math.max(1, Math.floor(maxSegH / dpr));
  const expectedTotalPhysicalWidth = Math.min(
    maxSegW,
    Math.max(1, Math.round(params.viewportWidthCss * dpr))
  );

  const rawSegments: Array<{ cssOffsetY: number; cssHeight: number }> = [];
  let cursorY = 0;
  while (cursorY < effectiveCssHeight) {
    const remaining = effectiveCssHeight - cursorY;
    const segCssH = Math.min(maxSegmentCssHeight, remaining);
    rawSegments.push({ cssOffsetY: cursorY, cssHeight: segCssH });
    cursorY += segCssH;
  }

  const totalParts = rawSegments.length;
  let physicalCursorY = 0;
  const segments: PlannedSegment[] = rawSegments.map((seg, idx) => {
    const expectedPhysicalHeight = Math.min(maxSegH, Math.round(seg.cssHeight * dpr));
    const item: PlannedSegment = {
      partNumber: idx + 1,
      totalParts,
      cssOffsetY: seg.cssOffsetY,
      cssHeight: seg.cssHeight,
      expectedPhysicalWidth: expectedTotalPhysicalWidth,
      expectedPhysicalHeight,
      physicalOffsetY: physicalCursorY,
    };
    physicalCursorY += expectedPhysicalHeight;
    return item;
  });

  return {
    segments,
    effectiveCssHeight,
    expectedTotalPhysicalWidth,
    expectedTotalPhysicalHeight: physicalCursorY,
    maxSegmentCssHeight,
    truncatedByHeightLimit,
  };
}

/**
 * Reads the exact pixel width, height, bit depth, and color type directly from a PNG IHDR chunk.
 */
export function readPngDimensions(buffer: Buffer): PngDimensions {
  if (buffer.length < 26 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG buffer: missing PNG signature.');
  }
  const chunkType = buffer.subarray(12, 16).toString('ascii');
  if (chunkType !== 'IHDR') {
    throw new Error(`Invalid PNG buffer: expected IHDR chunk, found ${chunkType}.`);
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer[24],
    colorType: buffer[25],
  };
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decodes an 8-bit non-interlaced PNG (Grayscale, RGB, Grayscale+Alpha, or RGBA)
 * into a raw RGBA pixel buffer using Node's built-in zlib.
 */
export function decodePngToRgba(buffer: Buffer): DecodedRgbaPng {
  const { width, height, bitDepth, colorType } = readPngDimensions(buffer);
  if (bitDepth !== 8) {
    throw new Error(`Unsupported PNG bit depth (${bitDepth}) for PNG processing.`);
  }
  const interlace = buffer[28];
  if (interlace !== 0) {
    throw new Error('Interlaced PNG images are not supported for tile stitching.');
  }

  let channels: number;
  switch (colorType) {
    case 0:
      channels = 1;
      break;
    case 2:
      channels = 3;
      break;
    case 4:
      channels = 2;
      break;
    case 6:
      channels = 4;
      break;
    default:
      throw new Error(`Unsupported PNG color type (${colorType}) for PNG processing.`);
  }

  const idatChunks: Buffer[] = [];
  let offset = 8;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buffer.length) break;
    if (type === 'IDAT') {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  const compressed = Buffer.concat(idatChunks);
  const inflated = zlib.inflateSync(compressed);
  const rowBytes = width * channels;
  const expectedLength = (rowBytes + 1) * height;
  if (inflated.length < expectedLength) {
    throw new Error('Corrupted PNG data: decompressed stream shorter than expected.');
  }

  const reconstructed = Buffer.alloc(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const inRowStart = y * (rowBytes + 1);
    const filterType = inflated[inRowStart];
    const outRowStart = y * rowBytes;
    const prevRowStart = (y - 1) * rowBytes;

    for (let x = 0; x < rowBytes; x++) {
      const rawByte = inflated[inRowStart + 1 + x];
      const left = x >= channels ? reconstructed[outRowStart + x - channels] : 0;
      const up = y > 0 ? reconstructed[prevRowStart + x] : 0;
      const upLeft = y > 0 && x >= channels ? reconstructed[prevRowStart + x - channels] : 0;

      let value: number;
      switch (filterType) {
        case 0:
          value = rawByte;
          break;
        case 1:
          value = (rawByte + left) & 0xff;
          break;
        case 2:
          value = (rawByte + up) & 0xff;
          break;
        case 3:
          value = (rawByte + ((left + up) >> 1)) & 0xff;
          break;
        case 4:
          value = (rawByte + paethPredictor(left, up, upLeft)) & 0xff;
          break;
        default:
          throw new Error(`Unsupported PNG scanline filter type: ${filterType}`);
      }
      reconstructed[outRowStart + x] = value;
    }
  }

  if (colorType === 6) {
    return { width, height, rgba: reconstructed };
  }

  const rgba = Buffer.alloc(width * height * 4);
  const pixelCount = width * height;
  if (colorType === 2) {
    for (let i = 0; i < pixelCount; i++) {
      const s = i * 3;
      const d = i * 4;
      rgba[d] = reconstructed[s];
      rgba[d + 1] = reconstructed[s + 1];
      rgba[d + 2] = reconstructed[s + 2];
      rgba[d + 3] = 255;
    }
  } else if (colorType === 0) {
    for (let i = 0; i < pixelCount; i++) {
      const g = reconstructed[i];
      const d = i * 4;
      rgba[d] = g;
      rgba[d + 1] = g;
      rgba[d + 2] = g;
      rgba[d + 3] = 255;
    }
  } else if (colorType === 4) {
    for (let i = 0; i < pixelCount; i++) {
      const s = i * 2;
      const d = i * 4;
      const g = reconstructed[s];
      rgba[d] = g;
      rgba[d + 1] = g;
      rgba[d + 2] = g;
      rgba[d + 3] = reconstructed[s + 1];
    }
  }

  return { width, height, rgba };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Encodes a raw RGBA buffer into a lossless PNG using Sub filtering for compact compression.
 */
export function encodeRgbaToPng(width: number, height: number, rgba: Buffer): Buffer {
  const rowBytes = width * 4;
  const rawScanlines = Buffer.alloc((rowBytes + 1) * height);

  for (let y = 0; y < height; y++) {
    const srcStart = y * rowBytes;
    const dstStart = y * (rowBytes + 1);
    rawScanlines[dstStart] = 1; // Filter type 1 (Sub)
    for (let x = 0; x < rowBytes; x++) {
      const left = x >= 4 ? rgba[srcStart + x - 4] : 0;
      rawScanlines[dstStart + 1 + x] = (rgba[srcStart + x] - left) & 0xff;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(rawScanlines, { level: 3 });

  return Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Stitches an ordered sequence of vertical PNG tiles into a single PNG
 * with zero gaps, zero overlaps, and exact top-to-bottom ordering.
 */
export function stitchPngTilesVertically(tiles: Buffer[]): {
  buffer: Buffer;
  width: number;
  height: number;
} {
  if (tiles.length === 0) {
    throw new Error('Cannot stitch an empty list of PNG tiles.');
  }
  if (tiles.length === 1) {
    const dims = readPngDimensions(tiles[0]);
    return { buffer: tiles[0], width: dims.width, height: dims.height };
  }

  const decodedTiles = tiles.map((tile) => decodePngToRgba(tile));
  const targetWidth = decodedTiles[0].width;
  let totalHeight = 0;
  for (const tile of decodedTiles) {
    totalHeight += tile.height;
  }

  const combined = Buffer.alloc(targetWidth * totalHeight * 4);
  let yOffset = 0;

  for (const tile of decodedTiles) {
    if (tile.width === targetWidth) {
      tile.rgba.copy(combined, yOffset * targetWidth * 4);
    } else {
      const copyRowBytes = Math.min(tile.width, targetWidth) * 4;
      for (let y = 0; y < tile.height; y++) {
        const srcRowStart = y * tile.width * 4;
        const dstRowStart = (yOffset + y) * targetWidth * 4;
        tile.rgba.copy(combined, dstRowStart, srcRowStart, srcRowStart + copyRowBytes);
      }
    }
    yOffset += tile.height;
  }

  const buffer = encodeRgbaToPng(targetWidth, totalHeight, combined);
  return { buffer, width: targetWidth, height: totalHeight };
}

/**
 * Bilinearly resizes a sequence of ordered vertical PNG segments into a single PNG
 * strictly within maxWidth x maxHeight (<= 4000 x 4000) while preserving exact aspect ratio,
 * WITHOUT creating an oversized full-size intermediate RGBA buffer.
 */
export function fitSegmentsIntoSinglePng(
  segmentBuffers: Buffer[],
  maxWidth = MAX_OUTPUT_IMAGE_DIMENSION,
  maxHeight = MAX_OUTPUT_IMAGE_DIMENSION
): { buffer: Buffer; width: number; height: number; originalWidth: number; originalHeight: number } {
  if (segmentBuffers.length === 0) {
    throw new Error('Cannot fit an empty list of segments.');
  }

  const meta = segmentBuffers.map((buf) => readPngDimensions(buf));
  const originalWidth = meta[0].width;
  const originalHeight = meta.reduce((sum, d) => sum + d.height, 0);

  const safeMaxW = Math.max(64, Math.min(MAX_OUTPUT_IMAGE_DIMENSION, Math.round(maxWidth)));
  const safeMaxH = Math.max(64, Math.min(MAX_OUTPUT_IMAGE_DIMENSION, Math.round(maxHeight)));

  const scale = Math.min(1, safeMaxW / originalWidth, safeMaxH / originalHeight);
  const dstW = Math.max(1, Math.min(safeMaxW, Math.round(originalWidth * scale)));
  const dstH = Math.max(1, Math.min(safeMaxH, Math.round(originalHeight * scale)));

  if (scale >= 1 && segmentBuffers.length === 1) {
    return {
      buffer: segmentBuffers[0],
      width: originalWidth,
      height: originalHeight,
      originalWidth,
      originalHeight,
    };
  }

  const dstRgba = Buffer.alloc(dstW * dstH * 4);
  const invScaleX = originalWidth / dstW;
  const invScaleY = originalHeight / dstH;

  let srcSegmentStartY = 0;

  for (let s = 0; s < segmentBuffers.length; s++) {
    const decoded = decodePngToRgba(segmentBuffers[s]);
    const segStartY = srcSegmentStartY;
    const segEndY = segStartY + decoded.height;

    const dstStartY = Math.max(0, Math.floor(segStartY / invScaleY));
    const dstEndY = Math.min(dstH, Math.ceil(segEndY / invScaleY));

    for (let dy = dstStartY; dy < dstEndY; dy++) {
      const srcYGlobal = (dy + 0.5) * invScaleY - 0.5;
      if (srcYGlobal < segStartY - 0.5 || srcYGlobal >= segEndY - 0.5) continue;

      const localY = Math.max(0, Math.min(decoded.height - 1, srcYGlobal - segStartY));
      const y0 = Math.floor(localY);
      const y1 = Math.min(decoded.height - 1, y0 + 1);
      const fy = localY - y0;

      const row0 = y0 * decoded.width * 4;
      const row1 = y1 * decoded.width * 4;
      const dstRow = dy * dstW * 4;

      for (let dx = 0; dx < dstW; dx++) {
        const srcX = Math.max(0, Math.min(decoded.width - 1, (dx + 0.5) * invScaleX - 0.5));
        const x0 = Math.floor(srcX);
        const x1 = Math.min(decoded.width - 1, x0 + 1);
        const fx = srcX - x0;

        const i00 = row0 + x0 * 4;
        const i10 = row0 + x1 * 4;
        const i01 = row1 + x0 * 4;
        const i11 = row1 + x1 * 4;
        const outOff = dstRow + dx * 4;

        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        dstRgba[outOff] = Math.round(
          decoded.rgba[i00] * w00 +
            decoded.rgba[i10] * w10 +
            decoded.rgba[i01] * w01 +
            decoded.rgba[i11] * w11
        );
        dstRgba[outOff + 1] = Math.round(
          decoded.rgba[i00 + 1] * w00 +
            decoded.rgba[i10 + 1] * w10 +
            decoded.rgba[i01 + 1] * w01 +
            decoded.rgba[i11 + 1] * w11
        );
        dstRgba[outOff + 2] = Math.round(
          decoded.rgba[i00 + 2] * w00 +
            decoded.rgba[i10 + 2] * w10 +
            decoded.rgba[i01 + 2] * w01 +
            decoded.rgba[i11 + 2] * w11
        );
        dstRgba[outOff + 3] = Math.round(
          decoded.rgba[i00 + 3] * w00 +
            decoded.rgba[i10 + 3] * w10 +
            decoded.rgba[i01 + 3] * w01 +
            decoded.rgba[i11 + 3] * w11
        );
      }
    }

    srcSegmentStartY = segEndY;
  }

  const buffer = encodeRgbaToPng(dstW, dstH, dstRgba);
  return { buffer, width: dstW, height: dstH, originalWidth, originalHeight };
}
