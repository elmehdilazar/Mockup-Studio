// server.ts
import express from "express";
import http from "node:http";
import fs4 from "node:fs";
import path4 from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// server/captureService.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { chromium } from "playwright-core";

// server/urlSecurity.ts
import dns from "node:dns/promises";
import net from "node:net";
var BLOCKED_HOSTNAMES = /* @__PURE__ */ new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data"
]);
var UNSAFE_PROTOCOLS_PREFIX = /^(javascript|data|file|ftp|blob|about|vbscript|chrome|chrome-extension):/i;
var UrlValidationError = class extends Error {
  constructor(message, code = "INVALID_URL", statusCode = 400) {
    super(message);
    this.name = "UrlValidationError";
    this.code = code;
    this.statusCode = statusCode;
  }
};
function normalizeAndValidateUrl(rawInput) {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new UrlValidationError("Please enter a website URL.", "EMPTY_URL");
  }
  if (trimmed.length > 2048) {
    throw new UrlValidationError("URL exceeds maximum length of 2048 characters.", "URL_TOO_LONG");
  }
  if (UNSAFE_PROTOCOLS_PREFIX.test(trimmed)) {
    throw new UrlValidationError("Only public http:// and https:// URLs are allowed.", "UNSAFE_PROTOCOL");
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new UrlValidationError("The URL format appears invalid. Example: https://example.com", "MALFORMED_URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UrlValidationError("Only HTTP and HTTPS protocols are permitted.", "UNSAFE_PROTOCOL");
  }
  if (parsed.username || parsed.password) {
    throw new UrlValidationError("URLs with embedded credentials are not allowed.", "CREDENTIALS_NOT_ALLOWED");
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new UrlValidationError("URL must include a valid domain or hostname.", "MISSING_HOST");
  }
  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".localhost") || hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new UrlValidationError("Access to local or internal network hostnames is blocked.", "BLOCKED_HOST", 403);
  }
  if (net.isIP(hostname) && isBlockedIp(hostname)) {
    throw new UrlValidationError("Access to private, loopback, or metadata IP addresses is blocked.", "SSRF_BLOCKED_IP", 403);
  }
  return parsed;
}
function isBlockedIp(rawIp) {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const ipVersion = net.isIP(ip);
  if (ipVersion === 0) {
    return true;
  }
  if (ipVersion === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b, c] = parts;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 192 && b === 0 && c === 2) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  if (ip === "::" || ip === "::1") return true;
  if (ip.startsWith("::ffff:")) {
    const tail = ip.slice(7);
    if (net.isIPv4(tail)) {
      return isBlockedIp(tail);
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(tail);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const ipv4 = `${hi >> 8 & 255}.${hi & 255}.${lo >> 8 & 255}.${lo & 255}`;
      return isBlockedIp(ipv4);
    }
    return true;
  }
  const firstGroup = ip.split(":")[0];
  const firstVal = firstGroup ? parseInt(firstGroup, 16) : 0;
  if ((firstVal & 65024) === 64512) return true;
  if ((firstVal & 65472) === 65152) return true;
  if ((firstVal & 65280) === 65280) return true;
  return false;
}
async function assertSafePublicUrl(rawInput, lookupFn = (hostname) => dns.lookup(hostname, { all: true, verbatim: true })) {
  const url = normalizeAndValidateUrl(rawInput);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new UrlValidationError("Target IP address is restricted.", "SSRF_BLOCKED_IP", 403);
    }
    return { url, addresses: [hostname] };
  }
  let records;
  try {
    records = await lookupFn(hostname);
  } catch {
    throw new UrlValidationError(
      `Could not resolve domain "${hostname}". Verify the URL is spelled correctly and publicly reachable.`,
      "DNS_RESOLUTION_FAILED",
      400
    );
  }
  if (!records || records.length === 0) {
    throw new UrlValidationError(`Domain "${hostname}" returned no DNS records.`, "DNS_EMPTY", 400);
  }
  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new UrlValidationError(
        `Blocked request because "${hostname}" resolves to a restricted network address.`,
        "SSRF_BLOCKED_DNS",
        403
      );
    }
  }
  return {
    url,
    addresses: records.map((r) => r.address)
  };
}

// server/pngTools.ts
import zlib from "node:zlib";
var PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
var MAX_OUTPUT_IMAGE_DIMENSION = 4e3;
function planVerticalSegments(params) {
  const dpr = Math.max(1, Number(params.deviceScaleFactor) || 1);
  const maxSegW = Math.max(
    280,
    Math.min(MAX_OUTPUT_IMAGE_DIMENSION, Math.round(params.maxSegmentWidthPx || MAX_OUTPUT_IMAGE_DIMENSION))
  );
  const maxSegH = Math.max(
    500,
    Math.min(MAX_OUTPUT_IMAGE_DIMENSION, Math.round(params.maxSegmentHeightPx || MAX_OUTPUT_IMAGE_DIMENSION))
  );
  const maxDocH = Math.max(500, Math.round(params.maxFullPageHeightCss || 24e3));
  const safeDocHeightCss = Math.max(1, Math.round(params.documentHeightCss));
  const truncatedByHeightLimit = safeDocHeightCss > maxDocH;
  const effectiveCssHeight = Math.min(safeDocHeightCss, maxDocH);
  const maxSegmentCssHeight = Math.max(1, Math.floor(maxSegH / dpr));
  const expectedTotalPhysicalWidth = Math.min(
    maxSegW,
    Math.max(1, Math.round(params.viewportWidthCss * dpr))
  );
  const rawSegments = [];
  let cursorY = 0;
  while (cursorY < effectiveCssHeight) {
    const remaining = effectiveCssHeight - cursorY;
    const segCssH = Math.min(maxSegmentCssHeight, remaining);
    rawSegments.push({ cssOffsetY: cursorY, cssHeight: segCssH });
    cursorY += segCssH;
  }
  const totalParts = rawSegments.length;
  let physicalCursorY = 0;
  const segments = rawSegments.map((seg, idx) => {
    const expectedPhysicalHeight = Math.min(maxSegH, Math.round(seg.cssHeight * dpr));
    const item = {
      partNumber: idx + 1,
      totalParts,
      cssOffsetY: seg.cssOffsetY,
      cssHeight: seg.cssHeight,
      expectedPhysicalWidth: expectedTotalPhysicalWidth,
      expectedPhysicalHeight,
      physicalOffsetY: physicalCursorY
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
    truncatedByHeightLimit
  };
}
function readPngDimensions(buffer) {
  if (buffer.length < 26 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("Invalid PNG buffer: missing PNG signature.");
  }
  const chunkType = buffer.subarray(12, 16).toString("ascii");
  if (chunkType !== "IHDR") {
    throw new Error(`Invalid PNG buffer: expected IHDR chunk, found ${chunkType}.`);
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer[24],
    colorType: buffer[25]
  };
}
function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}
function decodePngToRgba(buffer) {
  const { width, height, bitDepth, colorType } = readPngDimensions(buffer);
  if (bitDepth !== 8) {
    throw new Error(`Unsupported PNG bit depth (${bitDepth}) for PNG processing.`);
  }
  const interlace = buffer[28];
  if (interlace !== 0) {
    throw new Error("Interlaced PNG images are not supported for tile stitching.");
  }
  let channels;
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
  const idatChunks = [];
  let offset = 8;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buffer.length) break;
    if (type === "IDAT") {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }
  const compressed = Buffer.concat(idatChunks);
  const inflated = zlib.inflateSync(compressed);
  const rowBytes = width * channels;
  const expectedLength = (rowBytes + 1) * height;
  if (inflated.length < expectedLength) {
    throw new Error("Corrupted PNG data: decompressed stream shorter than expected.");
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
      let value;
      switch (filterType) {
        case 0:
          value = rawByte;
          break;
        case 1:
          value = rawByte + left & 255;
          break;
        case 2:
          value = rawByte + up & 255;
          break;
        case 3:
          value = rawByte + (left + up >> 1) & 255;
          break;
        case 4:
          value = rawByte + paethPredictor(left, up, upLeft) & 255;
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
var CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let c = 4294967295;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 255] ^ c >>> 8;
  }
  return (c ^ 4294967295) >>> 0;
}
function makePngChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}
function encodeRgbaToPng(width, height, rgba) {
  const rowBytes = width * 4;
  const rawScanlines = Buffer.alloc((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const srcStart = y * rowBytes;
    const dstStart = y * (rowBytes + 1);
    rawScanlines[dstStart] = 1;
    for (let x = 0; x < rowBytes; x++) {
      const left = x >= 4 ? rgba[srcStart + x - 4] : 0;
      rawScanlines[dstStart + 1 + x] = rgba[srcStart + x] - left & 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const compressed = zlib.deflateSync(rawScanlines, { level: 3 });
  return Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0))
  ]);
}
function stitchPngTilesVertically(tiles) {
  if (tiles.length === 0) {
    throw new Error("Cannot stitch an empty list of PNG tiles.");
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
function fitSegmentsIntoSinglePng(segmentBuffers, maxWidth = MAX_OUTPUT_IMAGE_DIMENSION, maxHeight = MAX_OUTPUT_IMAGE_DIMENSION) {
  if (segmentBuffers.length === 0) {
    throw new Error("Cannot fit an empty list of segments.");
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
      originalHeight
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
          decoded.rgba[i00] * w00 + decoded.rgba[i10] * w10 + decoded.rgba[i01] * w01 + decoded.rgba[i11] * w11
        );
        dstRgba[outOff + 1] = Math.round(
          decoded.rgba[i00 + 1] * w00 + decoded.rgba[i10 + 1] * w10 + decoded.rgba[i01 + 1] * w01 + decoded.rgba[i11 + 1] * w11
        );
        dstRgba[outOff + 2] = Math.round(
          decoded.rgba[i00 + 2] * w00 + decoded.rgba[i10 + 2] * w10 + decoded.rgba[i01 + 2] * w01 + decoded.rgba[i11 + 2] * w11
        );
        dstRgba[outOff + 3] = Math.round(
          decoded.rgba[i00 + 3] * w00 + decoded.rgba[i10 + 3] * w10 + decoded.rgba[i01 + 3] * w01 + decoded.rgba[i11 + 3] * w11
        );
      }
    }
    srcSegmentStartY = segEndY;
  }
  const buffer = encodeRgbaToPng(dstW, dstH, dstRgba);
  return { buffer, width: dstW, height: dstH, originalWidth, originalHeight };
}

// server/stickyHeaderHelper.ts
function computeSafeTileStep(params) {
  const remainingCss = Math.max(0, params.segmentEndDocY - params.desiredDocY);
  const desiredTileCss = Math.min(params.viewportHeight, remainingCss);
  const clipY = Math.max(0, params.desiredDocY - params.actualScrollY);
  const maxAvailableInViewport = Math.max(0, params.viewportHeight - clipY);
  const clipHeight = Math.min(desiredTileCss, maxAvailableInViewport);
  return {
    clipY,
    clipHeight,
    nextDocY: params.desiredDocY + clipHeight
  };
}

// server/captureService.ts
var DEFAULT_VIEWPORTS = {
  desktop: { width: 1920, height: 1080 },
  laptop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  smartphone: { width: 390, height: 844 }
};
var MAX_VIEWPORT_WIDTH = 2560;
var MAX_VIEWPORT_HEIGHT = 2400;
var DEFAULT_MAX_SEGMENT_HEIGHT = MAX_OUTPUT_IMAGE_DIMENSION;
var DEFAULT_MAX_FULL_PAGE_HEIGHT = Math.max(
  2e3,
  Math.min(4e4, Number(process.env.CAPTURE_MAX_FULL_PAGE_HEIGHT || 24e3))
);
var MAX_SCROLL_TIME_MS = Math.max(
  3e3,
  Math.min(25e3, Number(process.env.CAPTURE_MAX_SCROLL_TIME_MS || 12e3))
);
var MAX_CONCURRENT_CAPTURES = Math.max(
  1,
  Math.min(8, Math.round(Number(process.env.CAPTURE_MAX_CONCURRENCY || 2)) || 2)
);
var CAPTURE_TIMEOUT_MS = Math.max(
  15e3,
  Math.min(12e4, Math.round(Number(process.env.CAPTURE_TIMEOUT_MS || 6e4)) || 6e4)
);
var JOB_TTL_MS = 5 * 60 * 1e3;
var CAPTURE_RUNTIME_DEFAULTS = {
  maxConcurrency: MAX_CONCURRENT_CAPTURES,
  timeoutMs: CAPTURE_TIMEOUT_MS
};
var activeCaptures = 0;
var waitQueue = [];
var captureJobs = /* @__PURE__ */ new Map();
function normalizeCaptureMode(requestedMode, fullPageFlag) {
  if (requestedMode === "viewport") return "viewport";
  if (requestedMode === "fullPageSingle") return "fullPageSingle";
  if (requestedMode === "fullPageAutoSplit") return "fullPageAutoSplit";
  if (requestedMode === "fullPageFit4000") return "fullPageFit4000";
  if (requestedMode === "fullPage") return "fullPageAutoSplit";
  return fullPageFlag ? "fullPageAutoSplit" : "viewport";
}
function sanitizeMaxSegmentHeight(requested) {
  if (!requested || !Number.isFinite(requested)) {
    return DEFAULT_MAX_SEGMENT_HEIGHT;
  }
  return Math.max(500, Math.min(MAX_OUTPUT_IMAGE_DIMENSION, Math.round(requested)));
}
function acquireSlot() {
  if (activeCaptures < MAX_CONCURRENT_CAPTURES) {
    activeCaptures += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeCaptures += 1;
      resolve();
    });
  });
}
function releaseSlot() {
  activeCaptures = Math.max(0, activeCaptures - 1);
  const next = waitQueue.shift();
  if (next) {
    next();
  }
}
function pruneExpiredJobs() {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [id, job] of captureJobs.entries()) {
    if (job.updatedAt < cutoff) {
      captureJobs.delete(id);
    }
  }
}
function isExecutableFile(candidate) {
  if (!candidate) return false;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith("MY_")) return false;
  try {
    fs.accessSync(trimmed, fs.constants.X_OK);
    return fs.statSync(trimmed).isFile();
  } catch {
    return false;
  }
}
function discoverChromiumExecutable() {
  const envPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_EXECUTABLE_PATH;
  if (isExecutableFile(envPath)) {
    return envPath.trim();
  }
  try {
    const playwrightDefault = chromium.executablePath();
    if (isExecutableFile(playwrightDefault)) {
      return playwrightDefault;
    }
  } catch {
  }
  const searchRoots = ["/ms-playwright", path.join(os.homedir(), ".cache", "ms-playwright")];
  for (const root of searchRoots) {
    if (!fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root);
      for (const entry of entries) {
        const candidates = [
          path.join(root, entry, "chrome-linux", "chrome"),
          path.join(root, entry, "chrome-linux64", "chrome"),
          path.join(root, entry, "chrome-headless-shell-linux64", "chrome-headless-shell"),
          path.join(root, entry, "chrome-headless-shell")
        ];
        for (const c of candidates) {
          if (isExecutableFile(c)) {
            return c;
          }
        }
      }
    } catch {
    }
  }
  const systemCandidates = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable"
  ];
  for (const c of systemCandidates) {
    if (isExecutableFile(c)) return c;
  }
  return void 0;
}
function sanitizeViewport(device, custom) {
  const fallback = DEFAULT_VIEWPORTS[device];
  if (!custom) return fallback;
  const width = Math.max(
    280,
    Math.min(MAX_VIEWPORT_WIDTH, Math.round(Number(custom.width) || fallback.width))
  );
  const height = Math.max(
    320,
    Math.min(MAX_VIEWPORT_HEIGHT, Math.round(Number(custom.height) || fallback.height))
  );
  return { width, height };
}
function sanitizeMaxFullPageHeight(requested) {
  if (!requested || !Number.isFinite(requested)) {
    return DEFAULT_MAX_FULL_PAGE_HEIGHT;
  }
  return Math.max(2e3, Math.min(4e4, Math.round(requested)));
}
function detectBotOrChallenge(statusCode, title, bodySnippet) {
  const t = title.toLowerCase();
  const b = bodySnippet.toLowerCase();
  if (t.includes("just a moment") || t.includes("attention required") || b.includes("cf-browser-verification") || b.includes("challenges.cloudflare.com") || b.includes("checking if the site connection is secure") || b.includes("enable javascript and cookies to continue")) {
    return "This website is protected by a security verification or Cloudflare challenge. Upload screenshots manually to compose your mockup.";
  }
  if (b.includes("g-recaptcha") || b.includes("hcaptcha") || b.includes("cf-turnstile") || t.includes("captcha") || t.includes("are you a robot") || t.includes("human verification")) {
    return "This website requires CAPTCHA or human verification. Please upload screenshots manually instead.";
  }
  if (statusCode === 403 || statusCode === 401 || statusCode === 429) {
    if (b.includes("access denied") || b.includes("forbidden") || b.includes("rate limit") || b.includes("blocked")) {
      return `The website blocked automated access (HTTP ${statusCode}). Please upload screenshots manually.`;
    }
  }
  return null;
}
async function installSsrfRouteGuard(context) {
  const hostSafetyCache = /* @__PURE__ */ new Map();
  await context.route("**/*", async (route) => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith("data:") || reqUrl.startsWith("blob:") || reqUrl === "about:blank") {
      await route.continue();
      return;
    }
    let parsed;
    try {
      parsed = new URL(reqUrl);
    } catch {
      await route.abort("blockedbyclient");
      return;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      await route.abort("blockedbyclient");
      return;
    }
    const cacheKey = parsed.hostname.toLowerCase();
    const cached = hostSafetyCache.get(cacheKey);
    if (cached === true) {
      await route.continue();
      return;
    }
    if (cached === false) {
      await route.abort("blockedbyclient");
      return;
    }
    try {
      await assertSafePublicUrl(reqUrl);
      hostSafetyCache.set(cacheKey, true);
      await route.continue();
    } catch {
      hostSafetyCache.set(cacheKey, false);
      await route.abort("blockedbyclient");
    }
  });
}
async function preparePageForFullPageCapture(page, viewport, maxFullPageHeight) {
  const result = await page.evaluate(
    async ({ vpHeight, maxHeight, maxDurationMs }) => {
      for (const img of Array.from(document.querySelectorAll("img"))) {
        if (img.getAttribute("loading") === "lazy") {
          img.setAttribute("loading", "eager");
        }
      }
      const startedAt = Date.now();
      const stepPx = Math.max(300, Math.floor(vpHeight * 0.78));
      let currentY = 0;
      let stableBottomChecks = 0;
      let lastHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        document.documentElement?.offsetHeight || 0,
        document.body?.offsetHeight || 0,
        window.innerHeight || vpHeight
      );
      let hitHeightLimit = false;
      let hitTimeLimit = false;
      while (true) {
        if (Date.now() - startedAt >= maxDurationMs) {
          hitTimeLimit = true;
          break;
        }
        const docH = Math.max(
          document.documentElement?.scrollHeight || 0,
          document.body?.scrollHeight || 0,
          document.documentElement?.offsetHeight || 0,
          document.body?.offsetHeight || 0,
          window.innerHeight || vpHeight
        );
        if (docH > maxHeight) {
          hitHeightLimit = true;
          if (currentY + vpHeight >= maxHeight) {
            break;
          }
        }
        const effectiveTargetLimit = Math.min(docH, maxHeight);
        const nextY = Math.min(currentY + stepPx, Math.max(0, effectiveTargetLimit - vpHeight));
        window.scrollTo({ top: nextY, left: 0, behavior: "instant" });
        currentY = nextY;
        await new Promise((resolve) => setTimeout(resolve, 140));
        for (const img of Array.from(document.querySelectorAll('img[loading="lazy"]'))) {
          img.setAttribute("loading", "eager");
        }
        const updatedHeight = Math.max(
          document.documentElement?.scrollHeight || 0,
          document.body?.scrollHeight || 0,
          document.documentElement?.offsetHeight || 0,
          document.body?.offsetHeight || 0,
          window.innerHeight || vpHeight
        );
        const atBottom = currentY + vpHeight >= Math.min(updatedHeight, maxHeight) - 4;
        if (atBottom) {
          if (updatedHeight > maxHeight) {
            hitHeightLimit = true;
            break;
          }
          if (Math.abs(updatedHeight - lastHeight) <= 4) {
            stableBottomChecks += 1;
            if (stableBottomChecks >= 2) {
              break;
            }
          } else {
            stableBottomChecks = 0;
          }
        } else {
          stableBottomChecks = 0;
        }
        lastHeight = updatedHeight;
      }
      const allImages = Array.from(document.images);
      await Promise.race([
        Promise.all(
          allImages.map((img) => {
            if (img.complete && img.naturalWidth > 0) {
              return typeof img.decode === "function" ? img.decode().catch(() => {
              }) : Promise.resolve();
            }
            return new Promise((resolve) => {
              img.addEventListener("load", () => resolve(), { once: true });
              img.addEventListener("error", () => resolve(), { once: true });
            });
          })
        ),
        new Promise((resolve) => setTimeout(resolve, 4e3))
      ]);
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      window.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => setTimeout(resolve, 220));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const finalDocHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        document.documentElement?.offsetHeight || 0,
        document.body?.offsetHeight || 0,
        window.innerHeight || vpHeight
      );
      return {
        documentHeight: finalDocHeight,
        hitHeightLimit,
        hitTimeLimit
      };
    },
    {
      vpHeight: viewport.height,
      maxHeight: maxFullPageHeight,
      maxDurationMs: MAX_SCROLL_TIME_MS
    }
  );
  return result;
}
async function neutralizeStickyAndFixedForCapture(page, viewport) {
  return page.evaluate(
    async ({ vpW, vpH }) => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      window.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const win = window;
      if (win.__mockupCaptureStickyState) {
        const prev = win.__mockupCaptureStickyState;
        if (prev.styleEl && prev.styleEl.parentNode) {
          prev.styleEl.parentNode.removeChild(prev.styleEl);
        }
        const entries = Array.from(prev.originals.entries()).reverse();
        for (let i = 0; i < entries.length; i++) {
          const el = entries[i][0];
          const propMap = entries[i][1];
          for (const [prop, saved] of propMap.entries()) {
            if (saved.value) {
              el.style.setProperty(prop, saved.value, saved.priority);
            } else {
              el.style.removeProperty(prop);
            }
          }
        }
        delete win.__mockupCaptureStickyState;
      }
      const styleEl = document.createElement("style");
      styleEl.id = "__mockup-capture-helper-style__";
      styleEl.textContent = "html, body { scroll-behavior: auto !important; } *, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; }";
      (document.head || document.documentElement).appendChild(styleEl);
      const originals = /* @__PURE__ */ new Map();
      const neutralizedSet = /* @__PURE__ */ new Set();
      const hideOnScrollElements = /* @__PURE__ */ new Set();
      const initialInFlowTopElements = /* @__PURE__ */ new Map();
      const initialDocHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        document.documentElement?.offsetHeight || 0,
        document.body?.offsetHeight || 0,
        window.innerHeight || vpH
      );
      const headerTokenRe = /(?:^|[\s_-])(header|navbar|nav-bar|topbar|top-bar|masthead|announcement|promo-bar|banner|site-nav|main-nav|primary-nav|sticky-nav|sticky-header|fixed-header|toolbar|menubar|subnav|sub-nav)(?:$|[\s_-])/i;
      const modalTokenRe = /(?:^|[\s_-])(modal|dialog|drawer|backdrop|overlay|lightbox|cookie|consent|toast|snackbar|chat|intercom|crisp|drift|zendesk|hubspot)(?:$|[\s_-])/i;
      const allElements = [];
      const rootStack = [document];
      while (rootStack.length > 0) {
        const root = rootStack.pop();
        const nodes = root.querySelectorAll("*");
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i];
          if (node instanceof HTMLElement) {
            allElements.push(node);
          }
          if (node.shadowRoot) {
            rootStack.push(node.shadowRoot);
          }
        }
      }
      const snapshots = [];
      for (let i = 0; i < allElements.length; i++) {
        const el = allElements[i];
        if (el === document.documentElement || el === document.body) continue;
        const cs = window.getComputedStyle(el);
        const pos = cs.position;
        const tag = (el.tagName || "").toLowerCase();
        const role = (el.getAttribute("role") || "").toLowerCase();
        const cls = typeof el.className === "string" ? el.className : "";
        const tokens = `${el.id || ""} ${cls}`;
        const headerLike = role !== "dialog" && role !== "alertdialog" && (tag === "header" || tag === "nav" || role === "banner" || role === "navigation" || headerTokenRe.test(tokens) && (!modalTokenRe.test(tokens) || headerTokenRe.test(tokens)));
        if (pos === "fixed" || pos === "sticky") {
          const opacity = Number.parseFloat(cs.opacity || "1");
          const r = el.getBoundingClientRect();
          const isVisible = cs.display !== "none" && cs.visibility !== "hidden" && cs.visibility !== "collapse" && Number.isFinite(opacity) && opacity > 0.01 && r.width > 0.5 && r.height > 0.5;
          if (!isVisible) continue;
          const parsedZ = Number.parseInt(cs.zIndex, 10);
          snapshots.push({
            el,
            pos,
            rect: {
              top: r.top,
              left: r.left,
              right: r.right,
              bottom: r.bottom,
              width: r.width,
              height: r.height
            },
            offsetWidth: el.offsetWidth,
            offsetHeight: el.offsetHeight,
            hasTransform: cs.transform !== "none" && cs.transform !== "",
            headerLike,
            zIndex: Number.isFinite(parsedZ) ? parsedZ : 0,
            pointerEvents: cs.pointerEvents || "auto"
          });
        } else if (pos === "static" || pos === "relative") {
          if (cs.display !== "none" && cs.visibility !== "hidden" && el.offsetHeight > 0 && el.offsetHeight < vpH * 0.65 && (headerLike || el.offsetWidth >= vpW * 0.25 && el.offsetTop < Math.max(520, vpH))) {
            let cursor = el;
            let refEl = null;
            while (cursor && cursor !== document.body && !refEl) {
              let sib = cursor.nextElementSibling;
              while (sib) {
                if (sib instanceof HTMLElement) {
                  const scs = window.getComputedStyle(sib);
                  if (scs.display !== "none" && (scs.position === "static" || scs.position === "relative") && sib.offsetHeight > 0) {
                    refEl = sib;
                    break;
                  }
                }
                sib = sib.nextElementSibling;
              }
              cursor = cursor.parentElement;
            }
            initialInFlowTopElements.set(el, {
              refEl,
              refInitialDocTop: refEl ? refEl.getBoundingClientRect().top : 0,
              marginTop: cs.marginTop || "0px",
              marginBottom: cs.marginBottom || "0px",
              heightPx: Math.round(el.getBoundingClientRect().height * 100) / 100
            });
          }
        }
      }
      let stickyNeutralized = 0;
      let fixedAnchored = 0;
      for (let i = 0; i < snapshots.length; i++) {
        const item = snapshots[i];
        const el = item.el;
        if (item.pos === "sticky") {
          let propMap2 = originals.get(el);
          if (!propMap2) {
            propMap2 = /* @__PURE__ */ new Map();
            originals.set(el, propMap2);
          }
          const stickyProps = ["position", "top", "bottom", "left", "right", "transition"];
          for (let p = 0; p < stickyProps.length; p++) {
            const prop = stickyProps[p];
            if (!propMap2.has(prop)) {
              propMap2.set(prop, {
                value: el.style.getPropertyValue(prop),
                priority: el.style.getPropertyPriority(prop)
              });
            }
          }
          el.style.setProperty("position", "relative", "important");
          el.style.setProperty("top", "auto", "important");
          el.style.setProperty("bottom", "auto", "important");
          el.style.setProperty("left", "auto", "important");
          el.style.setProperty("right", "auto", "important");
          el.style.setProperty("transition", "none", "important");
          neutralizedSet.add(el);
          stickyNeutralized += 1;
          continue;
        }
        const coversWidth = item.rect.width >= vpW * 0.9;
        const coversHeight = item.rect.height >= vpH * 0.9;
        if (coversWidth && coversHeight && (item.zIndex < 0 || item.pointerEvents === "none" && item.zIndex <= 0 && !item.headerLike)) {
          continue;
        }
        if (item.rect.bottom <= 0 || item.rect.top >= vpH || item.rect.right <= 0 || item.rect.left >= vpW) {
          hideOnScrollElements.add(el);
          continue;
        }
        if (item.rect.height >= vpH * 0.65 && item.rect.height > 260) {
          hideOnScrollElements.add(el);
          continue;
        }
        const topThreshold = Math.max(240, vpH * 0.38);
        const nearTop = item.rect.top >= -4 && item.rect.top <= topThreshold;
        const spansMeaningfulWidth = item.rect.width >= vpW * 0.35 || item.headerLike;
        const nearBottom = item.rect.bottom >= vpH - 64 && item.rect.top >= vpH * 0.5;
        const isTopHeaderCandidate = !nearBottom && nearTop && spansMeaningfulWidth && item.rect.height <= Math.max(360, vpH * 0.5);
        if (!isTopHeaderCandidate && !nearBottom) {
          hideOnScrollElements.add(el);
          continue;
        }
        const targetDocTop = nearBottom ? Math.round(
          Math.max(
            item.rect.top,
            initialDocHeight - Math.max(0, vpH - item.rect.bottom) - item.rect.height
          ) * 100
        ) / 100 : item.rect.top;
        let propMap = originals.get(el);
        if (!propMap) {
          propMap = /* @__PURE__ */ new Map();
          originals.set(el, propMap);
        }
        const fixedProps = [
          "position",
          "top",
          "left",
          "right",
          "bottom",
          "width",
          "height",
          "min-width",
          "max-width",
          "min-height",
          "max-height",
          "box-sizing",
          "transition"
        ];
        for (let p = 0; p < fixedProps.length; p++) {
          const prop = fixedProps[p];
          if (!propMap.has(prop)) {
            propMap.set(prop, {
              value: el.style.getPropertyValue(prop),
              priority: el.style.getPropertyPriority(prop)
            });
          }
        }
        const widthPx = item.hasTransform && item.offsetWidth > 0 ? item.offsetWidth : Math.round(item.rect.width * 100) / 100;
        const heightPx = item.hasTransform && item.offsetHeight > 0 ? item.offsetHeight : Math.round(item.rect.height * 100) / 100;
        el.style.setProperty("position", "absolute", "important");
        el.style.setProperty("top", "0px", "important");
        el.style.setProperty("left", "0px", "important");
        el.style.setProperty("right", "auto", "important");
        el.style.setProperty("bottom", "auto", "important");
        el.style.setProperty("width", `${widthPx}px`, "important");
        el.style.setProperty("height", `${heightPx}px`, "important");
        el.style.setProperty("min-width", "0px", "important");
        el.style.setProperty("max-width", "none", "important");
        el.style.setProperty("min-height", "0px", "important");
        el.style.setProperty("max-height", "none", "important");
        el.style.setProperty("box-sizing", "border-box", "important");
        el.style.setProperty("transition", "none", "important");
        const probeRect = el.getBoundingClientRect();
        const deltaTop = Math.round((targetDocTop - probeRect.top) * 100) / 100;
        const deltaLeft = Math.round((item.rect.left - probeRect.left) * 100) / 100;
        el.style.setProperty("top", `${deltaTop}px`, "important");
        el.style.setProperty("left", `${deltaLeft}px`, "important");
        const finalRect = el.getBoundingClientRect();
        let isClippedOrShifted = Math.abs(finalRect.top - targetDocTop) > 3 || Math.abs(finalRect.left - item.rect.left) > 3;
        if (!isClippedOrShifted) {
          let ancestor = el.parentElement || (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
          while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
            const acs = window.getComputedStyle(ancestor);
            const clipsY = acs.overflowY === "hidden" || acs.overflowY === "clip" || acs.overflowY === "scroll" || acs.overflowY === "auto";
            const clipsX = acs.overflowX === "hidden" || acs.overflowX === "clip" || acs.overflowX === "scroll" || acs.overflowX === "auto";
            if (clipsY || clipsX) {
              const ar = ancestor.getBoundingClientRect();
              if (clipsY && (ar.top > finalRect.top + 2 || ar.bottom < finalRect.bottom - 2) || clipsX && (ar.left > finalRect.left + 2 || ar.right < finalRect.right - 2)) {
                isClippedOrShifted = true;
                break;
              }
            }
            ancestor = ancestor.parentElement || (ancestor.getRootNode() instanceof ShadowRoot ? ancestor.getRootNode().host : null);
          }
        }
        if (isClippedOrShifted) {
          for (const [prop, saved] of propMap.entries()) {
            if (saved.value) {
              el.style.setProperty(prop, saved.value, saved.priority);
            } else {
              el.style.removeProperty(prop);
            }
          }
          originals.delete(el);
          hideOnScrollElements.add(el);
        } else {
          neutralizedSet.add(el);
          fixedAnchored += 1;
        }
      }
      win.__mockupCaptureStickyState = {
        styleEl,
        originals,
        neutralizedSet,
        hideOnScrollElements,
        initialInFlowTopElements,
        initialDocHeight
      };
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return {
        stickyNeutralized,
        fixedAnchored,
        hiddenOnScroll: hideOnScrollElements.size
      };
    },
    { vpW: viewport.width, vpH: viewport.height }
  );
}
async function guardScrolledTileStickyElements(page, viewport, targetY) {
  return page.evaluate(
    async ({ vpW, vpH, scrollTargetY }) => {
      const win = window;
      const state = win.__mockupCaptureStickyState;
      const headerTokenRe = /(?:^|[\s_-])(header|navbar|nav-bar|topbar|top-bar|masthead|announcement|promo-bar|banner|site-nav|main-nav|primary-nav|sticky-nav|sticky-header|fixed-header|toolbar|menubar|subnav|sub-nav)(?:$|[\s_-])/i;
      if (scrollTargetY > 0 && state) {
        for (const el of state.hideOnScrollElements) {
          let propMap = state.originals.get(el);
          if (!propMap) {
            propMap = /* @__PURE__ */ new Map();
            state.originals.set(el, propMap);
          }
          const hideProps = ["visibility", "opacity", "pointer-events"];
          for (let p = 0; p < hideProps.length; p++) {
            const prop = hideProps[p];
            if (!propMap.has(prop)) {
              propMap.set(prop, {
                value: el.style.getPropertyValue(prop),
                priority: el.style.getPropertyPriority(prop)
              });
            }
          }
          el.style.setProperty("visibility", "hidden", "important");
          el.style.setProperty("opacity", "0", "important");
          el.style.setProperty("pointer-events", "none", "important");
        }
      }
      window.scrollTo({ top: scrollTargetY, left: 0, behavior: "instant" });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (scrollTargetY > 0 && state) {
        for (let pass = 0; pass < 2; pass++) {
          let flowRestored = false;
          const currentDocHeight = Math.max(
            document.documentElement?.scrollHeight || 0,
            document.body?.scrollHeight || 0,
            document.documentElement?.offsetHeight || 0,
            document.body?.offsetHeight || 0,
            window.innerHeight || vpH
          );
          const docHeightShrank = currentDocHeight < state.initialDocHeight - 8;
          const rootStack = [document];
          while (rootStack.length > 0) {
            const root = rootStack.pop();
            const nodes = root.querySelectorAll("*");
            for (let i = 0; i < nodes.length; i++) {
              const node = nodes[i];
              if (node.shadowRoot) {
                rootStack.push(node.shadowRoot);
              }
              if (!(node instanceof HTMLElement)) continue;
              if (node === document.documentElement || node === document.body) continue;
              const cs = window.getComputedStyle(node);
              const pos = cs.position;
              if (pos !== "fixed" && pos !== "sticky") continue;
              const opacity = Number.parseFloat(cs.opacity || "1");
              const r = node.getBoundingClientRect();
              const isVisible = cs.display !== "none" && cs.visibility !== "hidden" && cs.visibility !== "collapse" && Number.isFinite(opacity) && opacity > 0.01 && r.width > 0.5 && r.height > 0.5;
              if (!isVisible) continue;
              const tag = (node.tagName || "").toLowerCase();
              const role = (node.getAttribute("role") || "").toLowerCase();
              const cls = typeof node.className === "string" ? node.className : "";
              const headerLike = tag === "header" || tag === "nav" || role === "banner" || role === "navigation" || headerTokenRe.test(`${node.id || ""} ${cls}`);
              const parsedZ = Number.parseInt(cs.zIndex, 10);
              const zIndex = Number.isFinite(parsedZ) ? parsedZ : 0;
              if (pos === "fixed" && r.width >= vpW * 0.9 && r.height >= vpH * 0.9 && (zIndex < 0 || cs.pointerEvents === "none" && zIndex <= 0 && !headerLike)) {
                continue;
              }
              let propMap = state.originals.get(node);
              if (!propMap) {
                propMap = /* @__PURE__ */ new Map();
                state.originals.set(node, propMap);
              }
              if (pos === "sticky") {
                const stickyProps = ["position", "top", "bottom", "left", "right", "transition"];
                for (let p = 0; p < stickyProps.length; p++) {
                  const prop = stickyProps[p];
                  if (!propMap.has(prop)) {
                    propMap.set(prop, {
                      value: node.style.getPropertyValue(prop),
                      priority: node.style.getPropertyPriority(prop)
                    });
                  }
                }
                node.style.setProperty("position", "relative", "important");
                node.style.setProperty("top", "auto", "important");
                node.style.setProperty("bottom", "auto", "important");
                node.style.setProperty("left", "auto", "important");
                node.style.setProperty("right", "auto", "important");
                node.style.setProperty("transition", "none", "important");
                state.neutralizedSet.add(node);
                continue;
              }
              const inFlowMeta = state.initialInFlowTopElements.get(node);
              let shiftedLayout = docHeightShrank;
              if (inFlowMeta && inFlowMeta.refEl && inFlowMeta.refEl.isConnected) {
                const currentRefDocTop = inFlowMeta.refEl.getBoundingClientRect().top + window.scrollY;
                shiftedLayout = currentRefDocTop < inFlowMeta.refInitialDocTop - 4;
              }
              if (inFlowMeta && shiftedLayout) {
                const flowProps = [
                  "position",
                  "top",
                  "bottom",
                  "left",
                  "right",
                  "margin-top",
                  "margin-bottom",
                  "height",
                  "box-sizing",
                  "transition"
                ];
                for (let p = 0; p < flowProps.length; p++) {
                  const prop = flowProps[p];
                  if (!propMap.has(prop)) {
                    propMap.set(prop, {
                      value: node.style.getPropertyValue(prop),
                      priority: node.style.getPropertyPriority(prop)
                    });
                  }
                }
                node.style.setProperty("position", "relative", "important");
                node.style.setProperty("top", "auto", "important");
                node.style.setProperty("bottom", "auto", "important");
                node.style.setProperty("left", "auto", "important");
                node.style.setProperty("right", "auto", "important");
                node.style.setProperty("margin-top", inFlowMeta.marginTop, "important");
                node.style.setProperty("margin-bottom", inFlowMeta.marginBottom, "important");
                if (inFlowMeta.heightPx > 0) {
                  node.style.setProperty("height", `${inFlowMeta.heightPx}px`, "important");
                  node.style.setProperty("box-sizing", "border-box", "important");
                }
                node.style.setProperty("transition", "none", "important");
                state.neutralizedSet.add(node);
                flowRestored = true;
              } else {
                const hideProps = ["visibility", "opacity", "pointer-events"];
                for (let p = 0; p < hideProps.length; p++) {
                  const prop = hideProps[p];
                  if (!propMap.has(prop)) {
                    propMap.set(prop, {
                      value: node.style.getPropertyValue(prop),
                      priority: node.style.getPropertyPriority(prop)
                    });
                  }
                }
                node.style.setProperty("visibility", "hidden", "important");
                node.style.setProperty("opacity", "0", "important");
                node.style.setProperty("pointer-events", "none", "important");
                state.hideOnScrollElements.add(node);
              }
            }
          }
          if (!flowRestored) {
            break;
          }
          window.scrollTo({ top: scrollTargetY, left: 0, behavior: "instant" });
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        }
      }
      return {
        actualScrollY: Math.round(window.scrollY),
        viewportHeight: window.innerHeight
      };
    },
    { vpW: viewport.width, vpH: viewport.height, scrollTargetY: targetY }
  );
}
async function restoreStickyAndFixedAfterCapture(page) {
  await page.evaluate(() => {
    const win = window;
    const state = win.__mockupCaptureStickyState;
    if (state) {
      if (state.styleEl && state.styleEl.parentNode) {
        state.styleEl.parentNode.removeChild(state.styleEl);
      }
      const entries = Array.from(state.originals.entries()).reverse();
      for (let i = 0; i < entries.length; i++) {
        const el = entries[i][0];
        const propMap = entries[i][1];
        for (const [prop, saved] of propMap.entries()) {
          if (saved.value) {
            el.style.setProperty(prop, saved.value, saved.priority);
          } else {
            el.style.removeProperty(prop);
          }
        }
      }
      delete win.__mockupCaptureStickyState;
    }
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    window.dispatchEvent(new Event("scroll"));
  }).catch(() => {
  });
}
async function captureSegmentedFullPage(page, viewport, deviceScaleFactor, documentHeightCss, maxSegmentHeightPx, maxFullPageHeightCss, onProgress, manageStickyLifecycle = true) {
  const plan = planVerticalSegments({
    documentHeightCss,
    viewportWidthCss: viewport.width,
    deviceScaleFactor,
    maxSegmentWidthPx: MAX_OUTPUT_IMAGE_DIMENSION,
    maxSegmentHeightPx,
    maxFullPageHeightCss
  });
  const maxClipWidthCss = Math.min(
    viewport.width,
    Math.max(1, Math.floor(MAX_OUTPUT_IMAGE_DIMENSION / deviceScaleFactor))
  );
  const capturedSegments = [];
  let runningPhysicalOffsetY = 0;
  if (manageStickyLifecycle) {
    await neutralizeStickyAndFixedForCapture(page, viewport);
  }
  try {
    for (const seg of plan.segments) {
      onProgress?.(`Capturing part ${seg.partNumber} of ${seg.totalParts}...`);
      const tiles = [];
      let y = seg.cssOffsetY;
      const segEndCssY = seg.cssOffsetY + seg.cssHeight;
      while (y < segEndCssY) {
        const scrollState = await guardScrolledTileStickyElements(page, viewport, y);
        const tileStep = computeSafeTileStep({
          desiredDocY: y,
          segmentEndDocY: segEndCssY,
          actualScrollY: scrollState.actualScrollY,
          viewportHeight: viewport.height
        });
        if (tileStep.clipHeight <= 0) {
          break;
        }
        const tileBuffer = await page.screenshot({
          type: "png",
          fullPage: false,
          clip: {
            x: 0,
            y: tileStep.clipY,
            width: maxClipWidthCss,
            height: tileStep.clipHeight
          },
          animations: "disabled"
        });
        tiles.push(tileBuffer);
        y = tileStep.nextDocY;
      }
      if (tiles.length === 0) {
        continue;
      }
      const stitched = stitchPngTilesVertically(tiles);
      if (stitched.width > MAX_OUTPUT_IMAGE_DIMENSION || stitched.height > maxSegmentHeightPx) {
        throw new Error(
          `Segment ${seg.partNumber} (${stitched.width}\xD7${stitched.height}px) exceeded maximum allowed dimensions (${MAX_OUTPUT_IMAGE_DIMENSION}\xD7${maxSegmentHeightPx}px).`
        );
      }
      capturedSegments.push({
        partNumber: capturedSegments.length + 1,
        totalParts: plan.segments.length,
        buffer: stitched.buffer,
        width: stitched.width,
        height: stitched.height,
        offsetY: runningPhysicalOffsetY,
        cssOffsetY: seg.cssOffsetY,
        cssHeight: Math.round(stitched.height / deviceScaleFactor)
      });
      runningPhysicalOffsetY += stitched.height;
    }
  } finally {
    if (manageStickyLifecycle) {
      await restoreStickyAndFixedAfterCapture(page);
    }
  }
  if (capturedSegments.length === 0) {
    throw new Error("Segmented full-page capture produced no image segments.");
  }
  const actualTotalParts = capturedSegments.length;
  for (let i = 0; i < actualTotalParts; i++) {
    capturedSegments[i].partNumber = i + 1;
    capturedSegments[i].totalParts = actualTotalParts;
  }
  return {
    segments: capturedSegments,
    totalWidth: capturedSegments[0].width,
    totalHeight: runningPhysicalOffsetY,
    capturedCssHeight: plan.effectiveCssHeight,
    truncatedByHeightLimit: plan.truncatedByHeightLimit
  };
}
async function captureSingleViewport(browser, targetUrl, device, viewport, delayMs, captureMode, maxFullPageHeight, maxSegmentHeight = DEFAULT_MAX_SEGMENT_HEIGHT, onProgress, options) {
  const safeMaxSegH = sanitizeMaxSegmentHeight(maxSegmentHeight);
  const isFullPage = captureMode !== "viewport";
  const isTouchDevice = device === "smartphone" || device === "tablet";
  const requestedDpr = options?.deviceScaleFactor === 2 ? 2 : options?.deviceScaleFactor === 1 ? 1 : null;
  const maxSafeDprForWidth = viewport.width * 2 <= MAX_OUTPUT_IMAGE_DIMENSION ? 2 : 1;
  const deviceScaleFactor = requestedDpr !== null ? Math.min(requestedDpr, maxSafeDprForWidth) : device === "smartphone" ? 2 : 1;
  const userAgent = device === "smartphone" ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" : device === "tablet" ? "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" : "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor,
    isMobile: isTouchDevice,
    hasTouch: isTouchDevice,
    userAgent,
    ignoreHTTPSErrors: false,
    javaScriptEnabled: true,
    locale: "en-US"
  });
  try {
    if (!options?.allowLocalhostForTest) {
      await installSsrfRouteGuard(context);
    }
    const page = await context.newPage();
    page.setDefaultTimeout(CAPTURE_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(CAPTURE_TIMEOUT_MS);
    onProgress?.("Loading website...");
    let mainStatus;
    const response = await page.goto(targetUrl, {
      waitUntil: "domcontentloaded",
      timeout: CAPTURE_TIMEOUT_MS
    });
    mainStatus = response?.status();
    const finalUrl = page.url() && page.url() !== "about:blank" ? page.url() : targetUrl;
    if (!options?.allowLocalhostForTest && finalUrl !== targetUrl) {
      await assertSafePublicUrl(finalUrl);
    }
    await page.waitForLoadState("networkidle", { timeout: 6e3 }).catch(() => {
    });
    await page.evaluate(async () => {
      if (document.fonts) {
        await document.fonts.ready;
      }
    }).catch(() => {
    });
    let documentHeight = viewport.height;
    let truncated = false;
    let truncationReason;
    if (isFullPage) {
      onProgress?.("Scrolling & hydrating lazy content...");
      const scrollSummary = await preparePageForFullPageCapture(page, viewport, maxFullPageHeight);
      documentHeight = scrollSummary.documentHeight;
      if (scrollSummary.hitHeightLimit || documentHeight > maxFullPageHeight) {
        truncated = true;
        truncationReason = `Document height (${documentHeight}px) exceeded the configured maximum full-page capture limit (${maxFullPageHeight}px).`;
      } else if (scrollSummary.hitTimeLimit) {
        truncated = true;
        truncationReason = `Auto-scroll stopped after ${Math.round(MAX_SCROLL_TIME_MS / 1e3)}s (possible infinite-scroll website); captured up to ${documentHeight}px.`;
      }
      await page.waitForLoadState("networkidle", { timeout: 3e3 }).catch(() => {
      });
    } else {
      await page.evaluate(async () => {
        const imgs = Array.from(document.images).slice(0, 32);
        await Promise.race([
          Promise.all(
            imgs.map(
              (img) => img.complete ? Promise.resolve() : new Promise((res) => {
                img.addEventListener("load", () => res(), { once: true });
                img.addEventListener("error", () => res(), { once: true });
              })
            )
          ),
          new Promise((res) => setTimeout(res, 2500))
        ]);
      }).catch(() => {
      });
    }
    if (delayMs > 0) {
      await page.waitForTimeout(delayMs);
    }
    const inspection = await page.evaluate(() => ({
      title: document.title || "",
      bodyText: (document.body?.innerText || "").slice(0, 1200),
      htmlSnippet: (document.documentElement?.innerHTML || "").slice(0, 1800),
      scrollHeight: Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        window.innerHeight
      )
    })).catch(() => ({
      title: "",
      bodyText: "",
      htmlSnippet: "",
      scrollHeight: documentHeight || viewport.height
    }));
    documentHeight = Math.max(documentHeight, inspection.scrollHeight);
    const blockedMsg = detectBotOrChallenge(
      mainStatus,
      inspection.title,
      `${inspection.bodyText}
${inspection.htmlSnippet}`
    );
    if (blockedMsg) {
      const err = new Error(blockedMsg);
      err.code = "BLOCKED_ACCESS";
      throw err;
    }
    let resolvedCaptureMode = captureMode;
    let fallbackApplied = false;
    let fallbackReason;
    let fitWarning;
    let tiledCapture = false;
    let resultSegments = [];
    let totalWidth = 0;
    let totalHeight = 0;
    if (captureMode === "viewport") {
      onProgress?.("Capturing viewport...");
      const maxClipW = Math.min(
        viewport.width,
        Math.floor(MAX_OUTPUT_IMAGE_DIMENSION / deviceScaleFactor)
      );
      const maxClipH = Math.min(viewport.height, Math.floor(safeMaxSegH / deviceScaleFactor));
      const needsClip = maxClipW < viewport.width || maxClipH < viewport.height;
      const buf = await page.screenshot({
        type: "png",
        fullPage: false,
        clip: needsClip ? { x: 0, y: 0, width: maxClipW, height: maxClipH } : void 0,
        animations: "disabled"
      });
      const dims = readPngDimensions(buf);
      totalWidth = dims.width;
      totalHeight = dims.height;
      resultSegments = [
        {
          partNumber: 1,
          totalParts: 1,
          dataUrl: `data:image/png;base64,${buf.toString("base64")}`,
          width: dims.width,
          height: dims.height,
          offsetY: 0,
          cssOffsetY: 0,
          cssHeight: Math.round(dims.height / deviceScaleFactor)
        }
      ];
    } else {
      const targetCssHeight = Math.min(documentHeight, maxFullPageHeight);
      if (documentHeight > maxFullPageHeight && !truncated) {
        truncated = true;
        truncationReason = `Document height (${documentHeight}px) exceeded the configured maximum full-page capture limit (${maxFullPageHeight}px).`;
      }
      const estimatedPhysicalW = Math.round(viewport.width * deviceScaleFactor);
      const estimatedPhysicalH = Math.round(targetCssHeight * deviceScaleFactor);
      const fitsInSingleImageLimit = !truncated && estimatedPhysicalW <= MAX_OUTPUT_IMAGE_DIMENSION && estimatedPhysicalH <= safeMaxSegH;
      await neutralizeStickyAndFixedForCapture(page, viewport);
      try {
        let nativeSingleBuffer = null;
        if (fitsInSingleImageLimit) {
          onProgress?.("Capturing full page (1 of 1)...");
          try {
            const candidate = await page.screenshot({
              type: "png",
              fullPage: true,
              animations: "disabled"
            });
            const dims = readPngDimensions(candidate);
            const actualCssH = Math.round(dims.height / deviceScaleFactor);
            if (dims.width <= MAX_OUTPUT_IMAGE_DIMENSION && dims.height <= safeMaxSegH && actualCssH >= targetCssHeight - 32) {
              nativeSingleBuffer = candidate;
            }
          } catch {
            nativeSingleBuffer = null;
          }
        }
        if (nativeSingleBuffer) {
          const dims = readPngDimensions(nativeSingleBuffer);
          totalWidth = dims.width;
          totalHeight = dims.height;
          resultSegments = [
            {
              partNumber: 1,
              totalParts: 1,
              dataUrl: `data:image/png;base64,${nativeSingleBuffer.toString("base64")}`,
              width: dims.width,
              height: dims.height,
              offsetY: 0,
              cssOffsetY: 0,
              cssHeight: Math.round(dims.height / deviceScaleFactor)
            }
          ];
        } else if (captureMode === "fullPageFit4000") {
          tiledCapture = true;
          const segmented = await captureSegmentedFullPage(
            page,
            viewport,
            deviceScaleFactor,
            targetCssHeight,
            MAX_OUTPUT_IMAGE_DIMENSION,
            maxFullPageHeight,
            (msg) => onProgress?.(`${msg} (Fit to ${safeMaxSegH})`),
            false
          );
          onProgress?.(`Scaling full page to fit within ${MAX_OUTPUT_IMAGE_DIMENSION}\xD7${safeMaxSegH}px...`);
          const fitted = fitSegmentsIntoSinglePng(
            segmented.segments.map((s) => s.buffer),
            MAX_OUTPUT_IMAGE_DIMENSION,
            safeMaxSegH
          );
          const verifiedDims = readPngDimensions(fitted.buffer);
          totalWidth = verifiedDims.width;
          totalHeight = verifiedDims.height;
          resultSegments = [
            {
              partNumber: 1,
              totalParts: 1,
              dataUrl: `data:image/png;base64,${fitted.buffer.toString("base64")}`,
              width: verifiedDims.width,
              height: verifiedDims.height,
              offsetY: 0,
              cssOffsetY: 0,
              cssHeight: Math.round(verifiedDims.height / deviceScaleFactor)
            }
          ];
          if (fitted.originalWidth > verifiedDims.width || fitted.originalHeight > verifiedDims.height) {
            fitWarning = `Proportionally scaled from ${fitted.originalWidth}\xD7${fitted.originalHeight} px to ${verifiedDims.width}\xD7${verifiedDims.height} px to stay within the ${MAX_OUTPUT_IMAGE_DIMENSION}\xD7${safeMaxSegH} px resolution limit. Long pages may appear smaller; use Auto Split for full native detail.`;
          }
        } else {
          tiledCapture = true;
          const segmented = await captureSegmentedFullPage(
            page,
            viewport,
            deviceScaleFactor,
            targetCssHeight,
            safeMaxSegH,
            maxFullPageHeight,
            onProgress,
            false
          );
          totalWidth = segmented.totalWidth;
          totalHeight = segmented.totalHeight;
          resultSegments = segmented.segments.map((seg) => ({
            partNumber: seg.partNumber,
            totalParts: seg.totalParts,
            dataUrl: `data:image/png;base64,${seg.buffer.toString("base64")}`,
            width: seg.width,
            height: seg.height,
            offsetY: seg.offsetY,
            cssOffsetY: seg.cssOffsetY,
            cssHeight: seg.cssHeight
          }));
          if (captureMode === "fullPageSingle" && resultSegments.length > 1) {
            resolvedCaptureMode = "fullPageAutoSplit";
            fallbackApplied = true;
            fallbackReason = `Full-page dimensions (${totalWidth}\xD7${totalHeight} px) exceed the ${MAX_OUTPUT_IMAGE_DIMENSION}\xD7${safeMaxSegH} px single-image limit. Automatically switched to Full Page (Auto Split) across ${resultSegments.length} ordered segments to preserve complete page quality.`;
          } else if (captureMode === "fullPageSingle") {
            resolvedCaptureMode = "fullPageSingle";
          }
        }
      } finally {
        await restoreStickyAndFixedAfterCapture(page);
      }
    }
    return {
      websiteUrl: finalUrl,
      captureMode,
      resolvedCaptureMode,
      dataUrl: resultSegments[0].dataUrl,
      segments: resultSegments,
      segmentCount: resultSegments.length,
      maxSegmentHeight: safeMaxSegH,
      width: totalWidth,
      height: totalHeight,
      documentHeight,
      truncated,
      truncationReason,
      fallbackApplied,
      fallbackReason,
      fitWarning,
      tiledCapture,
      capturedAt: Date.now()
    };
  } finally {
    await context.close().catch(() => {
    });
  }
}
async function startCaptureJob(options) {
  pruneExpiredJobs();
  const { url: validatedUrl } = await assertSafePublicUrl(options.url);
  const requestedDevices = options.devices && options.devices.length > 0 ? options.devices : ["desktop", "laptop", "tablet", "smartphone"];
  const delayMs = Math.max(0, Math.min(5e3, Math.round(Number(options.delayMs) || 350)));
  const captureMode = normalizeCaptureMode(options.captureMode, options.fullPage);
  const maxSegmentHeight = sanitizeMaxSegmentHeight(options.maxSegmentHeight);
  const maxFullPageHeight = sanitizeMaxFullPageHeight(options.maxFullPageHeight);
  const jobId = crypto.randomUUID();
  const initialDevices = {};
  for (const d of ["desktop", "laptop", "tablet", "smartphone"]) {
    const vp = sanitizeViewport(d, options.viewports?.[d]);
    initialDevices[d] = {
      websiteUrl: validatedUrl.href,
      device: d,
      captureMode,
      maxSegmentHeight,
      status: requestedDevices.includes(d) ? "pending" : "completed",
      viewport: vp
    };
  }
  const job = {
    jobId,
    url: validatedUrl.href,
    captureMode,
    maxSegmentHeight,
    status: "queued",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    devices: initialDevices
  };
  captureJobs.set(jobId, job);
  const requestedDpr = options.deviceScaleFactor === 2 ? 2 : options.deviceScaleFactor === 1 ? 1 : void 0;
  void executeCaptureJob(
    job,
    validatedUrl.href,
    requestedDevices,
    delayMs,
    captureMode,
    maxFullPageHeight,
    maxSegmentHeight,
    requestedDpr
  );
  return job;
}
async function executeCaptureJob(job, targetUrl, requestedDevices, delayMs, captureMode, maxFullPageHeight, maxSegmentHeight, deviceScaleFactor) {
  await acquireSlot();
  job.status = "running";
  job.updatedAt = Date.now();
  let browser = null;
  try {
    const executablePath = discoverChromiumExecutable();
    if (!executablePath) {
      throw Object.assign(
        new Error(
          "Headless Chromium is not installed or executable in this server runtime. You can continue using Mockup Studio by uploading screenshots manually in the Screens tab."
        ),
        { code: "BROWSER_UNAVAILABLE" }
      );
    }
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-background-networking",
        "--disable-default-apps",
        "--disable-extensions",
        "--disable-sync",
        "--no-first-run"
      ]
    });
    let successCount = 0;
    let failCount = 0;
    for (const device of requestedDevices) {
      const outcome = job.devices[device];
      outcome.status = "capturing";
      outcome.progressText = "Initializing viewport...";
      job.updatedAt = Date.now();
      const startedAt = Date.now();
      try {
        const result = await captureSingleViewport(
          browser,
          targetUrl,
          device,
          outcome.viewport,
          delayMs,
          captureMode,
          maxFullPageHeight,
          maxSegmentHeight,
          (progressText) => {
            outcome.progressText = progressText;
            job.updatedAt = Date.now();
          },
          { deviceScaleFactor }
        );
        outcome.websiteUrl = result.websiteUrl;
        outcome.captureMode = result.captureMode;
        outcome.resolvedCaptureMode = result.resolvedCaptureMode;
        outcome.status = "completed";
        outcome.progressText = result.segmentCount > 1 ? `Completed (${result.segmentCount} parts)` : "Completed";
        outcome.dataUrl = result.dataUrl;
        outcome.segments = result.segments;
        outcome.segmentCount = result.segmentCount;
        outcome.maxSegmentHeight = result.maxSegmentHeight;
        outcome.width = result.width;
        outcome.height = result.height;
        outcome.documentHeight = result.documentHeight;
        outcome.truncated = result.truncated;
        outcome.truncationReason = result.truncationReason;
        outcome.fallbackApplied = result.fallbackApplied;
        outcome.fallbackReason = result.fallbackReason;
        outcome.fitWarning = result.fitWarning;
        outcome.tiledCapture = result.tiledCapture;
        outcome.capturedAt = result.capturedAt;
        outcome.durationMs = Date.now() - startedAt;
        successCount += 1;
      } catch (err) {
        const errorObj = err;
        outcome.status = "failed";
        outcome.progressText = void 0;
        outcome.durationMs = Date.now() - startedAt;
        if (errorObj instanceof UrlValidationError) {
          outcome.errorCode = errorObj.code;
          outcome.error = errorObj.message;
        } else if (errorObj.code === "BLOCKED_ACCESS") {
          outcome.errorCode = "BLOCKED_ACCESS";
          outcome.error = errorObj.message;
        } else if (/timeout/i.test(errorObj.message)) {
          outcome.errorCode = "CAPTURE_TIMEOUT";
          outcome.error = `Timed out waiting for ${device} ${captureMode !== "viewport" ? "full-page " : ""}view to finish rendering.`;
        } else if (/ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_REFUSED|ERR_ADDRESS_UNREACHABLE|ERR_CONNECTION_TIMED_OUT/i.test(
          errorObj.message
        )) {
          outcome.errorCode = "SITE_UNREACHABLE";
          outcome.error = "Website could not be reached from the capture server.";
        } else {
          outcome.errorCode = "CAPTURE_ERROR";
          outcome.error = errorObj.message || `Failed to capture ${device} ${captureMode} screenshot.`;
        }
        failCount += 1;
        if (outcome.errorCode === "BLOCKED_ACCESS") {
          for (const remaining of requestedDevices) {
            if (job.devices[remaining].status === "pending") {
              job.devices[remaining].status = "failed";
              job.devices[remaining].errorCode = "BLOCKED_ACCESS";
              job.devices[remaining].error = outcome.error;
              failCount += 1;
            }
          }
          job.errorCode = "BLOCKED_ACCESS";
          job.error = outcome.error;
          break;
        }
      }
      job.updatedAt = Date.now();
    }
    if (successCount > 0 && failCount === 0) {
      job.status = "completed";
    } else if (successCount > 0 && failCount > 0) {
      job.status = "partial";
    } else {
      job.status = "failed";
      if (!job.error) {
        const firstErr = requestedDevices.map((d) => job.devices[d]).find((d) => d.error);
        job.error = firstErr?.error || "Failed to capture screenshots for this URL.";
        job.errorCode = firstErr?.errorCode || "CAPTURE_FAILED";
      }
    }
  } catch (err) {
    const errorObj = err;
    job.status = "failed";
    job.error = errorObj.message || "Capture browser failed to start.";
    job.errorCode = errorObj.code || "BROWSER_ERROR";
    for (const d of requestedDevices) {
      if (job.devices[d].status === "pending" || job.devices[d].status === "capturing") {
        job.devices[d].status = "failed";
        job.devices[d].error = job.error;
        job.devices[d].errorCode = job.errorCode;
      }
    }
  } finally {
    job.updatedAt = Date.now();
    if (browser) {
      await browser.close().catch(() => {
      });
    }
    releaseSlot();
  }
}
function getCaptureJobStatus(jobId) {
  pruneExpiredJobs();
  const job = captureJobs.get(jobId);
  if (!job) return null;
  job.updatedAt = Date.now();
  return job;
}

// server/websiteAnalyzer.ts
import { chromium as chromium2 } from "playwright-core";
function normalizeHexColor(input, fallback) {
  if (!input || typeof input !== "string") return fallback;
  const trimmed = input.trim();
  const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const raw = hexMatch[1];
    if (raw.length === 3) {
      return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toUpperCase();
    }
    return `#${raw}`.toUpperCase();
  }
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (rgbMatch) {
    const alpha = rgbMatch[4] !== void 0 ? Number(rgbMatch[4]) : 1;
    if (alpha < 0.15) return fallback;
    const r = Math.max(0, Math.min(255, Number(rgbMatch[1])));
    const g = Math.max(0, Math.min(255, Number(rgbMatch[2])));
    const b = Math.max(0, Math.min(255, Number(rgbMatch[3])));
    const hex = [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
    return `#${hex}`;
  }
  return fallback;
}
function getRelativeLuminance(hex) {
  const clean = normalizeHexColor(hex, "#111114").slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function getColorSaturation(hex) {
  const clean = normalizeHexColor(hex, "#3B82F6").slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}
function classifyVisualTone(params) {
  const bgLum = getRelativeLuminance(params.backgroundHex);
  const sat = getColorSaturation(params.primaryHex);
  const fontLower = (params.headingFont || "").toLowerCase();
  if (bgLum < 0.22) {
    return "dark-tech";
  }
  if (fontLower.includes("serif") || fontLower.includes("garamond") || fontLower.includes("playfair") || fontLower.includes("editorial") || fontLower.includes("georgia")) {
    return "editorial-light";
  }
  if (sat > 0.52) {
    return "vibrant-brand";
  }
  return "corporate-clean";
}
function recommendVideoStyle(tone, sectionCount, galleryCount) {
  if (tone === "dark-tech") return "cinematic-tech";
  if (tone === "editorial-light") return "minimal-editorial";
  if (galleryCount >= 6) return "premium-showcase";
  if (sectionCount >= 5) return "build-reveal";
  return "agency-portfolio";
}
function extractDomainName(rawUrl) {
  try {
    const parsed = new URL(rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`);
    const domain = parsed.hostname.replace(/^www\./i, "");
    const stem = domain.split(".")[0] || domain;
    const siteName = stem.charAt(0).toUpperCase() + stem.slice(1);
    return { domain, siteName };
  } catch {
    const clean = (rawUrl || "Website").trim() || "Website";
    return { domain: clean, siteName: clean };
  }
}
function buildScreenshotOnlyAnalysis(url, documentHeight = 4e3, viewportWidth = 1920, note) {
  const { domain, siteName } = extractDomainName(url);
  return {
    url,
    domain,
    siteName,
    title: siteName,
    tagline: `Interactive web experience at ${domain}`,
    logoText: siteName,
    brandColors: {
      primary: "#2563EB",
      secondary: "#1D4ED8",
      accent: "#38BDF8",
      background: "#0F1117",
      surface: "#181B24",
      text: "#F8FAFC",
      swatches: ["#2563EB", "#38BDF8", "#0F1117", "#181B24", "#F8FAFC"]
    },
    typography: {
      headingFont: "Inter",
      bodyFont: "Inter",
      heroHeadline: siteName,
      heroSubheadline: `Digital experience across desktop, tablet, and mobile`
    },
    navLinks: [],
    ctaButtons: [],
    sections: [
      {
        id: "sec-hero",
        kind: "hero",
        title: "Hero Section",
        summary: "Primary viewport introduction captured from website screenshot.",
        y: 0,
        height: Math.min(1080, documentHeight),
        yPct: 0,
        heightPct: Math.min(1, 1080 / Math.max(1080, documentHeight)),
        elementCount: 1
      },
      {
        id: "sec-mid",
        kind: "content",
        title: "Core Page Flow",
        summary: "Middle document sections presented from real captured screenshots.",
        y: Math.round(documentHeight * 0.35),
        height: Math.round(documentHeight * 0.4),
        yPct: 0.35,
        heightPct: 0.4,
        elementCount: 1
      },
      {
        id: "sec-footer",
        kind: "footer",
        title: "Closing Section",
        summary: "Lower website fold and footer.",
        y: Math.round(documentHeight * 0.78),
        height: Math.round(documentHeight * 0.22),
        yPct: 0.78,
        heightPct: 0.22,
        elementCount: 1
      }
    ],
    cardTitles: [],
    galleryImageCount: 0,
    hasFooter: true,
    documentHeight,
    viewportWidth,
    visualTone: "dark-tech",
    recommendedStyle: "build-reveal",
    extractionQuality: "screenshot-only",
    extractionNote: note || "Semantic page structure was not extracted; presentation uses real captured screenshots without fabricating page details.",
    analyzedAt: Date.now()
  };
}
async function analyzeWebsiteForVideo(rawUrl, options) {
  let targetHref = rawUrl.trim();
  if (!options?.allowLocalhostForTest) {
    const validated = await assertSafePublicUrl(rawUrl);
    targetHref = validated.url.href;
  }
  const executablePath = discoverChromiumExecutable();
  let browser = null;
  try {
    browser = await chromium2.launch({
      headless: true,
      executablePath,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu"
      ]
    });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
      ignoreHTTPSErrors: false,
      javaScriptEnabled: true,
      locale: "en-US"
    });
    if (!options?.allowLocalhostForTest) {
      const hostCache = /* @__PURE__ */ new Map();
      await context.route("**/*", async (route) => {
        const reqUrl = route.request().url();
        if (reqUrl.startsWith("data:") || reqUrl.startsWith("blob:") || reqUrl === "about:blank") {
          await route.continue();
          return;
        }
        try {
          const parsed = new URL(reqUrl);
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            await route.abort("blockedbyclient");
            return;
          }
          const key = parsed.hostname.toLowerCase();
          if (hostCache.get(key) === true) {
            await route.continue();
            return;
          }
          await assertSafePublicUrl(reqUrl);
          hostCache.set(key, true);
          await route.continue();
        } catch {
          await route.abort("blockedbyclient");
        }
      });
    }
    const page = await context.newPage();
    page.setDefaultTimeout(2e4);
    await page.goto(targetHref, { waitUntil: "domcontentloaded", timeout: 2e4 });
    await page.waitForLoadState("networkidle", { timeout: 5e3 }).catch(() => {
    });
    await page.evaluate(async () => {
      if (document.fonts) await document.fonts.ready;
    }).catch(() => {
    });
    const extracted = await page.evaluate(() => {
      const docHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        900
      );
      const vpWidth = window.innerWidth || 1440;
      const metaDesc = document.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() || document.querySelector('meta[property="og:description"]')?.getAttribute("content")?.trim() || "";
      const ogSiteName = document.querySelector('meta[property="og:site_name"]')?.getAttribute("content")?.trim() || "";
      const themeColor = document.querySelector('meta[name="theme-color"]')?.getAttribute("content")?.trim() || "";
      const bodyStyle = window.getComputedStyle(document.body);
      const htmlStyle = window.getComputedStyle(document.documentElement);
      const bgRaw = bodyStyle.backgroundColor && bodyStyle.backgroundColor !== "rgba(0, 0, 0, 0)" ? bodyStyle.backgroundColor : htmlStyle.backgroundColor || "rgb(255, 255, 255)";
      const textRaw = bodyStyle.color || "rgb(17, 24, 39)";
      const bodyFontRaw = (bodyStyle.fontFamily || "Inter").split(",")[0].replace(/['"]/g, "").trim();
      const h1El = document.querySelector("h1");
      const h1Style = h1El ? window.getComputedStyle(h1El) : bodyStyle;
      const headingFontRaw = (h1Style.fontFamily || bodyFontRaw).split(",")[0].replace(/['"]/g, "").trim();
      const heroHeadline = (h1El?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120);
      let heroSubheadline = "";
      if (h1El?.parentElement) {
        const p = h1El.parentElement.querySelector("p");
        if (p) {
          heroSubheadline = (p.textContent || "").replace(/\s+/g, " ").trim().slice(0, 160);
        }
      }
      if (!heroSubheadline) heroSubheadline = metaDesc.slice(0, 160);
      const navLinks = [];
      const navEls = Array.from(document.querySelectorAll("header a, nav a")).slice(0, 24);
      for (const a of navEls) {
        const txt = (a.textContent || "").replace(/\s+/g, " ").trim();
        if (txt.length >= 2 && txt.length <= 24 && !navLinks.includes(txt)) {
          navLinks.push(txt);
        }
        if (navLinks.length >= 7) break;
      }
      let logoText = ogSiteName;
      let logoImageUrl = "";
      const headerEl = document.querySelector("header, nav");
      if (headerEl) {
        const logoImg = headerEl.querySelector("img");
        if (logoImg && logoImg.src && logoImg.src.startsWith("http")) {
          logoImageUrl = logoImg.src;
          if (!logoText && logoImg.alt) logoText = logoImg.alt.trim().slice(0, 40);
        }
        if (!logoText) {
          const brandLink = headerEl.querySelector("a");
          const txt = (brandLink?.textContent || "").replace(/\s+/g, " ").trim();
          if (txt && txt.length <= 36) logoText = txt;
        }
      }
      const ctaButtons = [];
      const accentCandidates = [];
      if (themeColor) accentCandidates.push(themeColor);
      const interactiveEls = Array.from(
        document.querySelectorAll(
          'a[class*="btn"], a[class*="button"], a[class*="cta"], button, [role="button"], main a'
        )
      ).slice(0, 60);
      for (const el of interactiveEls) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 20) continue;
        const st = window.getComputedStyle(el);
        const bg = st.backgroundColor;
        if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent" && bg !== "rgb(255, 255, 255)" && bg !== "rgb(0, 0, 0)" && !accentCandidates.includes(bg)) {
          accentCandidates.push(bg);
        }
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (txt.length >= 2 && txt.length <= 32 && !ctaButtons.includes(txt) && ctaButtons.length < 6) {
          ctaButtons.push(txt);
        }
      }
      let surfaceRaw = bgRaw;
      const cardTitles = [];
      const cardEls = Array.from(
        document.querySelectorAll('article, [class*="card"], [class*="feature"], main li')
      ).slice(0, 40);
      for (const card of cardEls) {
        const rect = card.getBoundingClientRect();
        if (rect.width < 120 || rect.height < 60) continue;
        const st = window.getComputedStyle(card);
        if (surfaceRaw === bgRaw && st.backgroundColor && st.backgroundColor !== "rgba(0, 0, 0, 0)" && st.backgroundColor !== bgRaw) {
          surfaceRaw = st.backgroundColor;
        }
        const heading = card.querySelector("h2, h3, h4");
        const txt = (heading?.textContent || "").replace(/\s+/g, " ").trim();
        if (txt.length >= 3 && txt.length <= 64 && !cardTitles.includes(txt) && cardTitles.length < 8) {
          cardTitles.push(txt);
        }
      }
      const rawSections = [];
      const candidates = Array.from(
        document.querySelectorAll("header, main > section, main > div, section, footer")
      );
      const seenY = [];
      for (const el of candidates) {
        const rect = el.getBoundingClientRect();
        const absY = Math.max(0, Math.round(rect.top + window.scrollY));
        const h = Math.round(rect.height);
        if (rect.width < vpWidth * 0.45 || h < 60) continue;
        if (seenY.some((prev) => Math.abs(prev - absY) < 160)) continue;
        const tag = el.tagName.toLowerCase();
        const heading = el.querySelector("h1, h2, h3");
        const headingText = (heading?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 70);
        const pText = (el.querySelector("p")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120);
        const imgCount = el.querySelectorAll("img").length;
        const btnCount = el.querySelectorAll("button, a").length;
        let kind = "content";
        if (tag === "header" && absY < 200) kind = "nav";
        else if (tag === "footer" || absY > docHeight * 0.8) kind = "footer";
        else if (absY < 420) kind = "hero";
        else if (imgCount >= 3) kind = "gallery";
        else if (el.querySelectorAll("article, h3").length >= 3) kind = "cards";
        else if (btnCount >= 1 && h < 520) kind = "cta";
        else kind = "features";
        rawSections.push({
          kind,
          title: headingText || (kind === "nav" ? "Navigation Bar" : kind === "hero" ? "Hero Showcase" : kind === "footer" ? "Footer & Links" : kind === "gallery" ? "Visual Gallery" : "Featured Section"),
          summary: pText || `Captured ${kind} layout block (${h}px tall).`,
          y: absY,
          height: h,
          elementCount: Math.min(24, el.querySelectorAll("h1,h2,h3,p,img,a,button").length)
        });
        seenY.push(absY);
        if (rawSections.length >= 10) break;
      }
      const galleryImageCount = Array.from(document.images).filter(
        (img) => img.naturalWidth >= 140 && img.naturalHeight >= 100
      ).length;
      const hasFooter = Boolean(document.querySelector("footer"));
      return {
        title: (document.title || "").trim(),
        metaDesc,
        logoText,
        logoImageUrl,
        bgRaw,
        surfaceRaw,
        textRaw,
        accentCandidates,
        headingFontRaw,
        bodyFontRaw,
        heroHeadline,
        heroSubheadline,
        navLinks,
        ctaButtons,
        cardTitles,
        rawSections,
        galleryImageCount,
        hasFooter,
        docHeight,
        vpWidth
      };
    });
    await context.close().catch(() => {
    });
    const { domain, siteName: domainSiteName } = extractDomainName(targetHref);
    const cleanedTitle = (extracted.title || "").split(/[|\-–—]/)[0].trim();
    const siteName = extracted.logoText || cleanedTitle || domainSiteName;
    const bgHex = normalizeHexColor(extracted.bgRaw, "#0F1117");
    const textHex = normalizeHexColor(extracted.textRaw, getRelativeLuminance(bgHex) < 0.4 ? "#F8FAFC" : "#0F172A");
    const surfaceHex = normalizeHexColor(
      extracted.surfaceRaw,
      getRelativeLuminance(bgHex) < 0.4 ? "#181B24" : "#F1F5F9"
    );
    const primaryHex = normalizeHexColor(extracted.accentCandidates[0], "#2563EB");
    const secondaryHex = normalizeHexColor(extracted.accentCandidates[1], primaryHex);
    const accentHex = normalizeHexColor(extracted.accentCandidates[2], "#38BDF8");
    const swatches = Array.from(
      /* @__PURE__ */ new Set([primaryHex, secondaryHex, accentHex, bgHex, surfaceHex, textHex])
    ).slice(0, 6);
    const sections = extracted.rawSections.sort((a, b) => a.y - b.y).map((s, idx) => ({
      id: `sec-${idx + 1}`,
      kind: s.kind,
      title: s.title,
      summary: s.summary,
      y: s.y,
      height: s.height,
      yPct: Math.max(0, Math.min(1, s.y / Math.max(1, extracted.docHeight))),
      heightPct: Math.max(0.04, Math.min(1, s.height / Math.max(1, extracted.docHeight))),
      elementCount: s.elementCount
    }));
    const visualTone = classifyVisualTone({
      backgroundHex: bgHex,
      primaryHex,
      headingFont: extracted.headingFontRaw,
      sectionCount: sections.length
    });
    const recommendedStyle = recommendVideoStyle(
      visualTone,
      sections.length,
      extracted.galleryImageCount
    );
    const hasRichSemantics = Boolean(extracted.heroHeadline) && sections.length >= 2;
    const extractionQuality = hasRichSemantics ? "full-semantic" : sections.length >= 1 || extracted.title ? "partial-semantic" : "screenshot-only";
    return {
      url: targetHref,
      domain,
      siteName,
      title: extracted.title || siteName,
      tagline: extracted.heroSubheadline || extracted.metaDesc || `Web experience at ${domain}`,
      logoText: extracted.logoText || siteName,
      logoImageUrl: extracted.logoImageUrl || void 0,
      brandColors: {
        primary: primaryHex,
        secondary: secondaryHex,
        accent: accentHex,
        background: bgHex,
        surface: surfaceHex,
        text: textHex,
        swatches
      },
      typography: {
        headingFont: extracted.headingFontRaw || "Inter",
        bodyFont: extracted.bodyFontRaw || "Inter",
        heroHeadline: extracted.heroHeadline || siteName,
        heroSubheadline: extracted.heroSubheadline || extracted.metaDesc || ""
      },
      navLinks: extracted.navLinks,
      ctaButtons: extracted.ctaButtons,
      sections: sections.length > 0 ? sections : buildScreenshotOnlyAnalysis(targetHref, extracted.docHeight, extracted.vpWidth).sections,
      cardTitles: extracted.cardTitles,
      galleryImageCount: extracted.galleryImageCount,
      hasFooter: extracted.hasFooter,
      documentHeight: extracted.docHeight,
      viewportWidth: extracted.vpWidth,
      visualTone,
      recommendedStyle,
      extractionQuality,
      extractionNote: extractionQuality === "screenshot-only" ? "Limited semantic markup detected; presentation relies on real captured screenshots." : void 0,
      analyzedAt: Date.now()
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to inspect live DOM.";
    return buildScreenshotOnlyAnalysis(
      targetHref,
      4e3,
      1920,
      `Live DOM analysis fell back to screenshot-based mode (${message}).`
    );
  } finally {
    if (browser) {
      await browser.close().catch(() => {
      });
    }
  }
}

// server/geminiClient.ts
import fs3 from "node:fs";
import os3 from "node:os";
import path3 from "node:path";
import crypto3 from "node:crypto";
import { spawn as spawn2 } from "node:child_process";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

// server/videoRenderer.ts
import fs2 from "node:fs";
import os2 from "node:os";
import path2 from "node:path";
import crypto2 from "node:crypto";
import { spawn } from "node:child_process";
var VIDEO_WORK_DIR = path2.join(os2.tmpdir(), "mockup-studio-video-renders");
var AUDIO_WORK_DIR = path2.join(os2.tmpdir(), "mockup-studio-video-audio");
var ARTIFACT_TTL_MS = 90 * 60 * 1e3;
var MAX_AUDIO_BYTES = 25 * 1024 * 1024;
var renderSessions = /* @__PURE__ */ new Map();
var audioStore = /* @__PURE__ */ new Map();
var cachedFfmpegVersion = null;
function ensureDir(dir) {
  if (!fs2.existsSync(dir)) {
    fs2.mkdirSync(dir, { recursive: true });
  }
}
function isFfmpegAvailable() {
  return new Promise((resolve) => {
    const proc = spawn("ffmpeg", ["-version"], { shell: false, stdio: "ignore" });
    proc.on("error", () => resolve(false));
    proc.on("close", (code) => resolve(code === 0));
  });
}
function getFfmpegVersion() {
  if (cachedFfmpegVersion) {
    return Promise.resolve(cachedFfmpegVersion);
  }
  return new Promise((resolve) => {
    const proc = spawn("ffmpeg", ["-version"], { shell: false, stdio: ["ignore", "pipe", "ignore"] });
    let stdout = "";
    proc.stdout?.on("data", (chunk) => {
      if (stdout.length < 512) {
        stdout += chunk.toString("utf8");
      }
    });
    proc.on("error", () => resolve("unknown"));
    proc.on("close", () => {
      const firstLine = stdout.split(/\r?\n/)[0]?.trim() || "unknown";
      const match = firstLine.match(/ffmpeg version\s+([^\s]+)/i);
      cachedFfmpegVersion = match ? `FFmpeg ${match[1]}` : firstLine.slice(0, 80);
      resolve(cachedFfmpegVersion);
    });
  });
}
function pruneExpiredArtifacts() {
  const cutoff = Date.now() - ARTIFACT_TTL_MS;
  for (const [id, session] of renderSessions.entries()) {
    const lastActive = Math.max(session.updatedAt, session.lastAccessedAt);
    if (lastActive < cutoff && session.status !== "streaming" && session.status !== "finalizing" && session.status !== "validating") {
      fs2.rmSync(session.outputPath, { force: true });
      renderSessions.delete(id);
    }
  }
  for (const [id, entry] of audioStore.entries()) {
    if (entry.createdAt < cutoff) {
      fs2.rmSync(entry.filePath, { force: true });
      audioStore.delete(id);
    }
  }
}
function sanitizeBaseSlug(raw) {
  const cleaned = (raw || "website-presentation").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return cleaned || "website-presentation";
}
var ALLOWED_AUDIO_MIMES = /* @__PURE__ */ new Map([
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/wave", "wav"],
  ["audio/ogg", "ogg"],
  ["audio/mp4", "m4a"],
  ["audio/x-m4a", "m4a"],
  ["audio/aac", "aac"],
  ["audio/webm", "webm"]
]);
function storeUploadedAudio(params) {
  ensureDir(AUDIO_WORK_DIR);
  pruneExpiredArtifacts();
  if (!params.buffer || params.buffer.length === 0) {
    throw new Error("Uploaded audio file is empty.");
  }
  if (params.buffer.length > MAX_AUDIO_BYTES) {
    throw new Error("Audio file exceeds the 25 MB upload limit.");
  }
  const normalizedMime = (params.mimeType || "").split(";")[0].trim().toLowerCase();
  const ext = ALLOWED_AUDIO_MIMES.get(normalizedMime);
  if (!ext) {
    throw new Error(
      `Unsupported audio format (${normalizedMime || "unknown"}). Upload MP3, WAV, M4A, OGG, or AAC.`
    );
  }
  const audioId = crypto2.randomUUID();
  const filePath = path2.resolve(AUDIO_WORK_DIR, `${audioId}.${ext}`);
  if (!filePath.startsWith(AUDIO_WORK_DIR + path2.sep)) {
    throw new Error("Invalid audio file path.");
  }
  fs2.writeFileSync(filePath, params.buffer);
  const safeName = path2.basename(params.originalName || `soundtrack.${ext}`).slice(0, 80);
  audioStore.set(audioId, {
    audioId,
    filePath,
    filename: safeName,
    mimeType: normalizedMime,
    sizeBytes: params.buffer.length,
    createdAt: Date.now()
  });
  return {
    audioId,
    filename: safeName,
    sizeBytes: params.buffer.length
  };
}
function startVideoRenderSession(params) {
  ensureDir(VIDEO_WORK_DIR);
  pruneExpiredArtifacts();
  const rawWidth = Math.max(320, Math.min(3840, Math.round(Number(params.width) || 1920)));
  const rawHeight = Math.max(320, Math.min(2160, Math.round(Number(params.height) || 1080)));
  const width = rawWidth % 2 === 0 ? rawWidth : rawWidth - 1;
  const height = rawHeight % 2 === 0 ? rawHeight : rawHeight - 1;
  const fps = Math.max(12, Math.min(60, Math.round(Number(params.fps) || 30)));
  const totalFrames = Math.max(1, Math.min(7200, Math.round(Number(params.totalFrames) || 300)));
  const format = params.format === "webm" ? "webm" : "mp4";
  const jobId = crypto2.randomUUID();
  const slug = sanitizeBaseSlug(params.projectSlug || "website-presentation");
  const filename = `${slug}-video.${format}`;
  const outputPath = path2.resolve(VIDEO_WORK_DIR, `${jobId}.${format}`);
  if (!outputPath.startsWith(VIDEO_WORK_DIR + path2.sep)) {
    throw new Error("Invalid render output path.");
  }
  const durationSec = totalFrames / fps;
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "image2pipe",
    "-vcodec",
    "mjpeg",
    "-framerate",
    String(fps),
    "-i",
    "pipe:0"
  ];
  let hasAudioInput = false;
  let audioPath = null;
  if (params.audioId && /^[a-f0-9-]{36}$/i.test(params.audioId)) {
    const entry = audioStore.get(params.audioId);
    if (entry && fs2.existsSync(entry.filePath)) {
      const resolvedAudio = path2.resolve(entry.filePath);
      if (resolvedAudio.startsWith(AUDIO_WORK_DIR + path2.sep)) {
        audioPath = resolvedAudio;
        hasAudioInput = true;
      }
    }
  }
  const fadeOutStart = Math.max(0, durationSec - 1.2).toFixed(2);
  const vol = Math.max(0.05, Math.min(1, Number(params.audioVolume ?? 0.65)));
  if (hasAudioInput && audioPath) {
    args.push("-stream_loop", "-1", "-i", audioPath);
    args.push(
      "-filter_complex",
      `[1:a]volume=${vol.toFixed(2)},afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.1[aout]`,
      "-map",
      "0:v:0",
      "-map",
      "[aout]",
      "-shortest"
    );
  } else if (params.sfxEnabled) {
    args.push(
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=110:sample_rate=44100:duration=${durationSec.toFixed(2)}`
    );
    args.push(
      "-filter_complex",
      `[1:a]lowpass=f=240,volume=0.025,afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutStart}:d=1.0[aout]`,
      "-map",
      "0:v:0",
      "-map",
      "[aout]",
      "-shortest"
    );
    hasAudioInput = true;
  }
  let codec = "H.264 (libx264)";
  const h264Level = width > 1920 || height > 1080 ? "5.1" : "4.1";
  if (format === "mp4") {
    args.push(
      "-vf",
      `scale=${width}:${height}:flags=lanczos,format=yuv420p`,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "19",
      "-profile:v",
      "high",
      "-level:v",
      h264Level,
      "-pix_fmt",
      "yuv420p",
      "-g",
      String(fps * 2),
      "-r",
      String(fps),
      "-movflags",
      "+faststart"
    );
    if (hasAudioInput) {
      args.push("-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2");
    }
  } else {
    codec = "VP9 (libvpx-vp9)";
    args.push(
      "-vf",
      `scale=${width}:${height}:flags=lanczos,format=yuv420p`,
      "-c:v",
      "libvpx-vp9",
      "-deadline",
      "realtime",
      "-cpu-used",
      "6",
      "-crf",
      "28",
      "-b:v",
      "0",
      "-pix_fmt",
      "yuv420p",
      "-g",
      String(fps * 2),
      "-r",
      String(fps)
    );
    if (hasAudioInput) {
      args.push("-c:a", "libopus", "-b:a", "128k");
    }
  }
  args.push(outputPath);
  const ffmpeg = spawn("ffmpeg", args, {
    shell: false,
    stdio: ["pipe", "ignore", "pipe"]
  });
  const now = Date.now();
  let resolveExit;
  const exitPromise = new Promise(
    (resolve) => {
      resolveExit = resolve;
    }
  );
  const session = {
    jobId,
    width,
    height,
    fps,
    format,
    totalFrames,
    framesReceived: 0,
    outputPath,
    filename,
    codec,
    status: "streaming",
    createdAt: now,
    updatedAt: now,
    lastAccessedAt: now,
    ffmpeg,
    stderrTail: "",
    exitPromise
  };
  ffmpeg.stderr?.on("data", (chunk) => {
    session.stderrTail = (session.stderrTail + chunk.toString("utf8")).slice(-3e3);
  });
  ffmpeg.on("error", (err) => {
    session.stderrTail = `${session.stderrTail}
${err.message}`.slice(-3e3);
    resolveExit({ code: -1, signal: null });
  });
  ffmpeg.on("close", (code, signal) => {
    session.exitCode = code;
    resolveExit({ code, signal });
  });
  renderSessions.set(jobId, session);
  return { jobId, filename, width, height, fps, format };
}
async function appendFramesToRenderSession(jobId, frameBuffers) {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
    throw new Error("Invalid render job ID.");
  }
  const session = renderSessions.get(jobId);
  if (!session || session.status !== "streaming" || !session.ffmpeg?.stdin) {
    throw new Error("Render session is not active or has already completed.");
  }
  const stdin = session.ffmpeg.stdin;
  for (const frame of frameBuffers) {
    if (!frame || frame.length < 4) continue;
    if (frame[0] !== 255 || frame[1] !== 216) {
      throw new Error("Invalid JPEG frame payload received by video renderer.");
    }
    const ok = stdin.write(frame);
    if (!ok) {
      await new Promise((resolve, reject) => {
        const onDrain = () => {
          stdin.off("error", onErr);
          resolve();
        };
        const onErr = (err) => {
          stdin.off("drain", onDrain);
          reject(err);
        };
        stdin.once("drain", onDrain);
        stdin.once("error", onErr);
      });
    }
    session.framesReceived += 1;
  }
  session.updatedAt = Date.now();
  session.lastAccessedAt = session.updatedAt;
  return {
    framesReceived: session.framesReceived,
    totalFrames: session.totalFrames
  };
}
function inspectContainerOnDisk(filePath, format) {
  const stat = fs2.statSync(filePath);
  const fileSize = stat.size;
  if (fileSize < 1024) {
    return { valid: false, boxes: [], reason: `Output file too small (${fileSize} bytes).` };
  }
  const fd = fs2.openSync(filePath, "r");
  try {
    if (format === "webm") {
      const header = Buffer.alloc(16);
      const read = fs2.readSync(fd, header, 0, 16, 0);
      const isEbml = read >= 4 && header[0] === 26 && header[1] === 69 && header[2] === 223 && header[3] === 163;
      return {
        valid: isEbml,
        boxes: isEbml ? ["EBML"] : [],
        reason: isEbml ? void 0 : "WebM EBML header missing."
      };
    }
    const boxes = [];
    const headerBuf = Buffer.alloc(16);
    let offset = 0;
    let truncated = false;
    while (offset + 8 <= fileSize && boxes.length < 256) {
      const read = fs2.readSync(fd, headerBuf, 0, Math.min(16, fileSize - offset), offset);
      if (read < 8) {
        truncated = true;
        break;
      }
      const rawSize = headerBuf.readUInt32BE(0);
      const type = headerBuf.subarray(4, 8).toString("ascii");
      if (!/^[\x20-\x7e]{4}$/.test(type)) {
        truncated = true;
        break;
      }
      let boxSize = rawSize;
      let minHeader = 8;
      if (rawSize === 1) {
        if (read < 16) {
          truncated = true;
          break;
        }
        const hi = headerBuf.readUInt32BE(8);
        const lo = headerBuf.readUInt32BE(12);
        boxSize = hi * 4294967296 + lo;
        minHeader = 16;
      } else if (rawSize === 0) {
        boxSize = fileSize - offset;
      }
      if (boxSize < minHeader || offset + boxSize > fileSize) {
        boxes.push(type);
        truncated = true;
        break;
      }
      boxes.push(type);
      offset += boxSize;
    }
    if (offset < fileSize) {
      truncated = true;
    }
    const hasFtyp = boxes.includes("ftyp");
    const hasMoov = boxes.includes("moov");
    const hasMdat = boxes.includes("mdat");
    if (!hasFtyp || !hasMoov || !hasMdat || truncated) {
      const missing = [];
      if (!hasFtyp) missing.push("ftyp");
      if (!hasMoov) missing.push("moov");
      if (!hasMdat) missing.push("mdat");
      if (truncated) missing.push("complete box EOF");
      return {
        valid: false,
        boxes,
        reason: `MP4 container verification failed (missing ${missing.join(", ")}).`
      };
    }
    return { valid: true, boxes };
  } finally {
    fs2.closeSync(fd);
  }
}
function parseFrameRateFraction(raw) {
  if (!raw) return 0;
  const parts = raw.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Math.round(num / den * 100) / 100;
    }
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}
function runFfprobeJson(filePath) {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_format",
        "-show_streams",
        "-count_frames",
        "-print_format",
        "json",
        filePath
      ],
      { shell: false, stdio: ["ignore", "pipe", "pipe"] }
    );
    let stdout = "";
    let stderr = "";
    proc.stdout?.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    proc.stderr?.on("data", (chunk) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-1500);
    });
    proc.on("error", (err) => reject(new Error(`ffprobe unavailable: ${err.message}`)));
    proc.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`ffprobe exited with code ${code}: ${stderr.trim() || "corrupt file"}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (err) {
        reject(new Error(`Failed to parse ffprobe output: ${err.message}`));
      }
    });
  });
}
function verifySingleFrameDecodesAt(filePath, timestampSec) {
  return new Promise((resolve) => {
    const safeTs = Math.max(0, timestampSec).toFixed(3);
    const proc = spawn(
      "ffmpeg",
      [
        "-v",
        "error",
        "-ss",
        safeTs,
        "-i",
        filePath,
        "-frames:v",
        "1",
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "pipe:1"
      ],
      { shell: false, stdio: ["ignore", "pipe", "pipe"] }
    );
    const chunks = [];
    let totalLen = 0;
    proc.stdout?.on("data", (chunk) => {
      totalLen += chunk.length;
      if (chunks.length < 4) {
        chunks.push(chunk);
      }
    });
    proc.on("error", () => resolve(false));
    proc.on("close", (code) => {
      if (code !== 0 || totalLen < 128) {
        resolve(false);
        return;
      }
      const head = Buffer.concat(chunks);
      const isPng = head.length >= 8 && head[0] === 137 && head[1] === 80 && head[2] === 78 && head[3] === 71;
      resolve(isPng);
    });
  });
}
async function validateRenderedVideoFile(params) {
  const notes = [];
  const boxCheck = inspectContainerOnDisk(params.filePath, params.format);
  if (!boxCheck.valid) {
    notes.push(boxCheck.reason || "Container structure invalid.");
    return {
      valid: false,
      formatName: "invalid",
      videoCodec: "unknown",
      pixelFormat: "unknown",
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: false,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes
    };
  }
  const probeData = await runFfprobeJson(params.filePath);
  const formatName = String(probeData.format?.format_name || "");
  const streams = Array.isArray(probeData.streams) ? probeData.streams : [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");
  if (!videoStream) {
    notes.push("No recognizable video stream found by ffprobe.");
    return {
      valid: false,
      formatName,
      videoCodec: "none",
      pixelFormat: "unknown",
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: Boolean(audioStream),
      audioCodec: audioStream?.codec_name,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes
    };
  }
  const videoCodec = String(videoStream.codec_name || "unknown");
  const pixelFormat = String(videoStream.pix_fmt || "unknown");
  const width = Number(videoStream.width || 0);
  const height = Number(videoStream.height || 0);
  const durationSec = Number(probeData.format?.duration || videoStream.duration || 0);
  const fps = parseFrameRateFraction(videoStream.avg_frame_rate) || parseFrameRateFraction(videoStream.r_frame_rate) || params.expectedFps;
  const frameCount = Number(videoStream.nb_read_frames || videoStream.nb_frames || 0) || Math.round(durationSec * fps);
  if (params.format === "mp4") {
    if (!formatName.includes("mp4")) {
      notes.push(`Unexpected container format (${formatName}); expected MP4.`);
    }
    if (videoCodec !== "h264") {
      notes.push(`Unexpected MP4 video codec (${videoCodec}); expected h264.`);
    }
  } else {
    if (!formatName.includes("webm") && !formatName.includes("matroska")) {
      notes.push(`Unexpected WebM container format (${formatName}).`);
    }
    if (videoCodec !== "vp9") {
      notes.push(`Unexpected WebM video codec (${videoCodec}); expected vp9.`);
    }
  }
  if (width !== params.expectedWidth || height !== params.expectedHeight) {
    notes.push(
      `Resolution mismatch: got ${width}\xD7${height}, expected ${params.expectedWidth}\xD7${params.expectedHeight}.`
    );
  }
  if (!Number.isFinite(durationSec) || durationSec <= 0.1) {
    notes.push(`Invalid or zero duration (${durationSec}s).`);
  }
  const expectedDurationSec = params.expectedFrames / Math.max(1, params.expectedFps);
  if (expectedDurationSec >= 1 && durationSec < expectedDurationSec * 0.75) {
    notes.push(
      `Truncated duration: got ${durationSec.toFixed(2)}s vs expected ~${expectedDurationSec.toFixed(2)}s.`
    );
  }
  if (frameCount < Math.max(1, Math.floor(params.expectedFrames * 0.8))) {
    notes.push(
      `Incomplete frame count: got ${frameCount} frames vs expected ${params.expectedFrames}.`
    );
  }
  const startTs = 0;
  const middleTs = Math.max(0, durationSec * 0.5);
  const endTs = Math.max(0, durationSec - Math.max(0.15, 2 / Math.max(1, fps)));
  const [startOk, middleOk, endOk] = await Promise.all([
    verifySingleFrameDecodesAt(params.filePath, startTs),
    verifySingleFrameDecodesAt(params.filePath, middleTs),
    verifySingleFrameDecodesAt(params.filePath, endTs)
  ]);
  if (!startOk || !middleOk || !endOk) {
    notes.push(
      `Frame decode verification failed (start=${startOk}, middle=${middleOk}, end=${endOk}).`
    );
  }
  return {
    valid: notes.length === 0,
    formatName,
    videoCodec,
    pixelFormat,
    width,
    height,
    durationSec: Math.round(durationSec * 100) / 100,
    fps: Math.round(fps * 100) / 100,
    frameCount,
    hasAudio: Boolean(audioStream),
    audioCodec: audioStream?.codec_name,
    mp4Boxes: boxCheck.boxes,
    decodedCheckpoints: { startOk, middleOk, endOk },
    validationNotes: notes.length > 0 ? notes : void 0
  };
}
async function probeAndValidateAnyVideoFile(filePath, format = "mp4") {
  const notes = [];
  const boxCheck = inspectContainerOnDisk(filePath, format);
  if (!boxCheck.valid) {
    notes.push(boxCheck.reason || "Container structure invalid.");
    return {
      valid: false,
      formatName: "invalid",
      videoCodec: "unknown",
      pixelFormat: "unknown",
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: false,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes
    };
  }
  let probeData;
  try {
    probeData = await runFfprobeJson(filePath);
  } catch (err) {
    notes.push(err instanceof Error ? err.message : "ffprobe inspection failed.");
    return {
      valid: false,
      formatName: "invalid",
      videoCodec: "unknown",
      pixelFormat: "unknown",
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: false,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes
    };
  }
  const formatName = String(probeData.format?.format_name || "");
  const streams = Array.isArray(probeData.streams) ? probeData.streams : [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");
  if (!videoStream) {
    notes.push("No video stream detected in provider video file.");
    return {
      valid: false,
      formatName,
      videoCodec: "none",
      pixelFormat: "unknown",
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: Boolean(audioStream),
      audioCodec: audioStream?.codec_name,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes
    };
  }
  const videoCodec = String(videoStream.codec_name || "unknown");
  const pixelFormat = String(videoStream.pix_fmt || "unknown");
  const width = Number(videoStream.width || 0);
  const height = Number(videoStream.height || 0);
  const durationSec = Number(probeData.format?.duration || videoStream.duration || 0);
  const fps = parseFrameRateFraction(videoStream.avg_frame_rate) || parseFrameRateFraction(videoStream.r_frame_rate) || 24;
  const frameCount = Number(videoStream.nb_read_frames || videoStream.nb_frames || 0) || Math.round(durationSec * fps);
  if (width <= 0 || height <= 0) {
    notes.push(`Invalid video dimensions (${width}\xD7${height}).`);
  }
  if (!Number.isFinite(durationSec) || durationSec <= 0.1) {
    notes.push(`Invalid video duration (${durationSec}s).`);
  }
  const startTs = 0;
  const middleTs = Math.max(0, durationSec * 0.5);
  const endTs = Math.max(0, durationSec - Math.max(0.15, 2 / Math.max(1, fps)));
  const [startOk, middleOk, endOk] = await Promise.all([
    verifySingleFrameDecodesAt(filePath, startTs),
    verifySingleFrameDecodesAt(filePath, middleTs),
    verifySingleFrameDecodesAt(filePath, endTs)
  ]);
  if (!startOk || !middleOk || !endOk) {
    notes.push(
      `Frame decode verification failed (start=${startOk}, middle=${middleOk}, end=${endOk}).`
    );
  }
  return {
    valid: notes.length === 0,
    formatName,
    videoCodec,
    pixelFormat,
    width,
    height,
    durationSec: Math.round(durationSec * 100) / 100,
    fps: Math.round(fps * 100) / 100,
    frameCount,
    hasAudio: Boolean(audioStream),
    audioCodec: audioStream?.codec_name,
    mp4Boxes: boxCheck.boxes,
    decodedCheckpoints: { startOk, middleOk, endOk },
    validationNotes: notes.length > 0 ? notes : void 0
  };
}
async function finalizeVideoRenderSession(jobId) {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
    throw new Error("Invalid render job ID.");
  }
  const session = renderSessions.get(jobId);
  if (!session) {
    throw new Error("Render session not found or expired.");
  }
  if (session.status === "completed" && session.fileSizeBytes && session.probe?.valid) {
    session.lastAccessedAt = Date.now();
    return {
      jobId: session.jobId,
      downloadUrl: `/api/video/render/${session.jobId}/file`,
      filename: session.filename,
      format: session.format,
      width: session.probe.width || session.width,
      height: session.probe.height || session.height,
      fps: session.probe.fps || session.fps,
      durationSec: session.probe.durationSec || session.durationSec || session.framesReceived / session.fps,
      fileSizeBytes: session.fileSizeBytes,
      codec: session.codec,
      renderedAt: session.updatedAt,
      renderer: "Native FFmpeg (server-side)",
      ffmpegVersion: session.ffmpegVersion || await getFfmpegVersion(),
      exitCode: session.exitCode ?? 0,
      frameCount: session.probe.frameCount || session.framesReceived,
      probe: session.probe,
      stderrTail: session.stderrTail
    };
  }
  session.status = "finalizing";
  session.updatedAt = Date.now();
  if (session.framesReceived === 0) {
    abortVideoRenderSession(jobId);
    throw new Error("Video export failed: Generated MP4 is incomplete or corrupted. (0 frames received)");
  }
  if (session.ffmpeg?.stdin && !session.ffmpeg.stdin.writableEnded) {
    session.ffmpeg.stdin.end();
  }
  const exit = await session.exitPromise;
  session.exitCode = exit.code;
  session.ffmpeg = null;
  const ffmpegVersion = await getFfmpegVersion();
  session.ffmpegVersion = ffmpegVersion;
  if (exit.code !== 0) {
    session.status = "failed";
    session.error = session.stderrTail.trim() || `FFmpeg exited abnormally with code ${exit.code}.`;
    fs2.rmSync(session.outputPath, { force: true });
    throw new Error(
      `Video export failed: Generated ${session.format.toUpperCase()} is incomplete or corrupted. (${session.error})`
    );
  }
  if (!fs2.existsSync(session.outputPath)) {
    session.status = "failed";
    session.error = "Rendered output file was not written to disk.";
    throw new Error(
      `Video export failed: Generated ${session.format.toUpperCase()} is incomplete or corrupted. (${session.error})`
    );
  }
  session.status = "validating";
  session.updatedAt = Date.now();
  const stat = fs2.statSync(session.outputPath);
  const probe = await validateRenderedVideoFile({
    filePath: session.outputPath,
    format: session.format,
    expectedWidth: session.width,
    expectedHeight: session.height,
    expectedFps: session.fps,
    expectedFrames: session.framesReceived
  });
  if (!probe.valid) {
    session.status = "failed";
    session.probe = probe;
    const reason = probe.validationNotes?.join(" ") || "Output failed FFprobe validation.";
    session.error = reason;
    fs2.rmSync(session.outputPath, { force: true });
    throw new Error(
      `Video export failed: Generated ${session.format.toUpperCase()} is incomplete or corrupted. (${reason})`
    );
  }
  session.status = "completed";
  session.fileSizeBytes = stat.size;
  session.durationSec = Math.round(probe.durationSec * 10) / 10;
  session.probe = probe;
  session.updatedAt = Date.now();
  session.lastAccessedAt = session.updatedAt;
  return {
    jobId: session.jobId,
    downloadUrl: `/api/video/render/${session.jobId}/file`,
    filename: session.filename,
    format: session.format,
    width: probe.width,
    height: probe.height,
    fps: Math.round(probe.fps) || session.fps,
    durationSec: session.durationSec,
    fileSizeBytes: stat.size,
    codec: session.codec,
    renderedAt: session.updatedAt,
    renderer: "Native FFmpeg (server-side)",
    ffmpegVersion,
    exitCode: exit.code,
    frameCount: probe.frameCount,
    probe,
    stderrTail: session.stderrTail
  };
}
function abortVideoRenderSession(jobId) {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return;
  const session = renderSessions.get(jobId);
  if (!session) return;
  if (session.ffmpeg) {
    try {
      session.ffmpeg.stdin?.destroy();
      session.ffmpeg.kill("SIGKILL");
    } catch {
    }
    session.ffmpeg = null;
  }
  session.status = "failed";
  session.error = "Cancelled by user.";
  fs2.rmSync(session.outputPath, { force: true });
  renderSessions.delete(jobId);
}
function deleteRenderedVideoSession(jobId) {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return false;
  const session = renderSessions.get(jobId);
  if (!session) return false;
  if (session.status === "streaming" || session.status === "finalizing") {
    abortVideoRenderSession(jobId);
    return true;
  }
  fs2.rmSync(session.outputPath, { force: true });
  renderSessions.delete(jobId);
  return true;
}
function getRenderedVideoFile(jobId) {
  pruneExpiredArtifacts();
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return null;
  const session = renderSessions.get(jobId);
  if (!session || session.status !== "completed" || !session.probe?.valid) return null;
  const resolved = path2.resolve(session.outputPath);
  if (!resolved.startsWith(VIDEO_WORK_DIR + path2.sep) || !fs2.existsSync(resolved)) {
    return null;
  }
  const stat = fs2.statSync(resolved);
  if (stat.size <= 0) return null;
  session.lastAccessedAt = Date.now();
  return {
    filePath: resolved,
    filename: session.filename,
    mimeType: session.format === "webm" ? "video/webm" : "video/mp4",
    sizeBytes: stat.size
  };
}

// server/geminiClient.ts
var OMNI_VIDEO_MODEL = "gemini-omni-1.2-flash";
var OMNI_API_VERSION = "v1beta";
var OMNI_INTERACTIONS_ENDPOINT = `https://generativelanguage.googleapis.com/${OMNI_API_VERSION}/interactions`;
var OMNI_MODEL_INFO_ENDPOINT = `https://generativelanguage.googleapis.com/${OMNI_API_VERSION}/models/${OMNI_VIDEO_MODEL}`;
var STORYBOARD_MODEL = "gemini-4-hydrogen";
function resolveInstalledGenAiSdkVersion() {
  try {
    const pkgPath = path3.resolve(process.cwd(), "node_modules/@google/genai/package.json");
    if (fs3.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs3.readFileSync(pkgPath, "utf8"));
      if (parsed.version) return parsed.version;
    }
  } catch {
  }
  return "3.6.1";
}
var GENAI_SDK_VERSION = resolveInstalledGenAiSdkVersion();
var VEO_CLIPS_DIR = path3.join(os3.tmpdir(), "mockup-studio-veo-clips");
var VEO_CLIP_TTL_MS = 90 * 60 * 1e3;
var veoClipRegistry = /* @__PURE__ */ new Map();
var aiFullVideoJobs = /* @__PURE__ */ new Map();
var aiJobClipSpecs = /* @__PURE__ */ new Map();
var aiJobAbortFlags = /* @__PURE__ */ new Map();
var lastDiagnosticsState = {
  authStatus: "missing_key",
  accessStatus: "unverified",
  quotaStatus: "Not checked yet (run Verify API Access to inspect model access without video charges).",
  modelMetadata: null,
  lastError: null,
  checkedAt: null
};
function ensureVeoDir() {
  if (!fs3.existsSync(VEO_CLIPS_DIR)) {
    fs3.mkdirSync(VEO_CLIPS_DIR, { recursive: true });
  }
}
function sanitizeSlug(raw) {
  const cleaned = (raw || "ai-website-video").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return cleaned || "ai-website-video";
}
function pruneExpiredVeoClips() {
  const cutoff = Date.now() - VEO_CLIP_TTL_MS;
  for (const [id, entry] of veoClipRegistry.entries()) {
    if (Math.max(entry.createdAt, entry.lastAccessedAt) < cutoff) {
      fs3.rmSync(entry.filePath, { force: true });
      veoClipRegistry.delete(id);
    }
  }
  for (const [jobId, job] of aiFullVideoJobs.entries()) {
    if (job.updatedAt < cutoff && job.status !== "queued" && job.status !== "generating" && job.status !== "assembling" && job.status !== "validating") {
      aiFullVideoJobs.delete(jobId);
      aiJobClipSpecs.delete(jobId);
      aiJobAbortFlags.delete(jobId);
    }
  }
}
function getApiKey() {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key || key === "MY_GEMINI_API_KEY") return null;
  return key;
}
function redactSecrets(raw) {
  let out = raw || "";
  const apiKey = getApiKey();
  if (apiKey && apiKey.length >= 6) {
    out = out.split(apiKey).join("[REDACTED_KEY]");
  }
  out = out.replace(/([?&]key=)[^&\s"']+/gi, "$1[REDACTED_KEY]");
  out = out.replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_KEY]");
  return out;
}
function createServerGeminiClient() {
  const apiKey = getApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
function createServerOmniInteractionsClient() {
  const apiKey = getApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: OMNI_API_VERSION,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
async function getVeoCapabilities() {
  const apiKeyConfigured = Boolean(getApiKey());
  const ffmpegAvailable = await isFfmpegAvailable();
  return {
    model: OMNI_VIDEO_MODEL,
    apiVersion: OMNI_API_VERSION,
    endpoint: OMNI_INTERACTIONS_ENDPOINT,
    sdkVersion: GENAI_SDK_VERSION,
    apiKeyConfigured,
    requiresPaidKey: true,
    ffmpegAvailable,
    supportedDurationsSec: [3, 4, 5, 6, 7, 8, 9, 10, 12, 15],
    supportedAspectRatios: ["16:9", "9:16"],
    supportedResolutions: ["720p", "1080p", "4k"],
    supportsInputImages: true,
    supportsMultiImageRefs: true,
    maxReferenceImages: 6,
    supportsChainedExtension: true,
    guidance: apiKeyConfigured ? `Gemini Omni (${OMNI_VIDEO_MODEL}) uses the official ${OMNI_API_VERSION} Interactions API (${OMNI_INTERACTIONS_ENDPOINT}). Separate Gemini API billing applies (not Google Flow subscription credits). Run "Test Video API" first to verify one 6s clip before generating a full 6-scene presentation.` : `No server-side GEMINI_API_KEY is configured in Settings > Secrets. Use "Google Flow \u2014 External Workflow" (ZIP package + import) or configure a billing-enabled GEMINI_API_KEY in Settings > Secrets for Gemini Omni API generation.`
  };
}
var VALID_COMPONENTS = /* @__PURE__ */ new Set([
  "CinematicProjectIntro",
  "WebsiteBuildReveal",
  "HeroSectionReveal",
  "TypographyAnimation",
  "WebsiteScroll",
  "ImageMaskReveal",
  "DeviceTransition",
  "ResponsiveShowcase",
  "UIComponentHighlight",
  "MultiDeviceFinalReveal",
  "KineticTypographyHook",
  "BrandIdentityReveal",
  "ExplodedUiLayers",
  "SplitScreenEditorial",
  "BentoGridShowcase",
  "DigitalBlueprintReveal",
  "ParallaxFloatingCards",
  "CircularSpotlightReveal"
]);
var VALID_CAMERAS = /* @__PURE__ */ new Set([
  "static",
  "dolly-in",
  "dolly-out",
  "pan-left",
  "pan-right",
  "parallax-drift",
  "orbital-tilt"
]);
var VALID_TRANSITIONS = /* @__PURE__ */ new Set([
  "cross-dissolve",
  "cinematic-wipe",
  "zoom-through",
  "slide-push",
  "editorial-curtain",
  "blur-morph",
  "diagonal-wipe",
  "circular-iris",
  "match-cut-zoom",
  "split-reveal"
]);
var VALID_BACKGROUNDS = /* @__PURE__ */ new Set([
  "dark-studio",
  "brand-gradient",
  "swiss-light",
  "obsidian-grid",
  "cinematic-glow"
]);
var VALID_SFX = /* @__PURE__ */ new Set([
  "none",
  "subtle-whoosh",
  "glass-tap",
  "shutter-reveal",
  "deep-swell",
  "minimal-chime"
]);
var VALID_EASINGS = /* @__PURE__ */ new Set([
  "expo-out",
  "cubic-in-out",
  "quint-out",
  "smooth-spring"
]);
var VALID_STYLE_PRESETS = /* @__PURE__ */ new Set([
  "minimal-editorial",
  "apple-product",
  "build-reveal",
  "agency-portfolio",
  "behance-case-study",
  "cinematic-tech",
  "cinematic-dark",
  "luxury-brand",
  "kinetic-typography",
  "responsive-transform",
  "digital-blueprint",
  "corporate-clean",
  "futuristic-tech",
  "minimal-white-studio",
  "dark-premium-studio",
  "exploded-ui",
  "creative-split-screen",
  "bento-grid-showcase",
  "brand-to-website",
  "complete-creative-portfolio",
  "cinematic-responsive-morph-pro",
  "premium-showcase"
]);
async function generateGeminiStoryboard(params) {
  const ai = createServerGeminiClient();
  if (!ai) return null;
  const {
    analysis,
    stylePreset,
    targetDurationSec,
    sceneCount,
    customInstructions,
    generationMode = "ai-director",
    creativeLevel = "extra-creative",
    creativeSeed = Math.floor(Math.random() * 99999),
    language = "en",
    previousComponents = []
  } = params;
  const clampedTarget = Math.max(8, Math.min(120, Math.round(targetDurationSec)));
  const clampedCount = typeof sceneCount === "number" && Number.isFinite(sceneCount) ? Math.max(4, Math.min(9, Math.round(sceneCount))) : clampedTarget >= 35 ? 8 : 6;
  const langGuidance = language === "fr" ? "Write overlayTitle and overlaySubtitle in polished editorial French." : language === "ar" ? "Write overlayTitle and overlaySubtitle in refined modern Arabic (RTL-ready, concise)." : "Write overlayTitle and overlaySubtitle in sharp, agency-grade English.";
  const modeDirective = generationMode === "custom-prompt" && customInstructions?.trim() ? `MODE C (CUSTOM CREATIVE PROMPT): Faithfully translate the user's creative brief below into an original, visually extraordinary Remotion scene composition.
User Brief: "${customInstructions.trim().slice(0, 800)}"` : generationMode === "creative-remix" ? `MODE D (CREATIVE REMIX \u2014 SEED #${creativeSeed}): Invent a GENUINELY DIFFERENT visual direction, opening hook, scene sequence, layout architecture, background mood, and transitions compared to the previous sequence [${previousComponents.join(", ") || "standard"}]. Do NOT simply reuse the same component order.` : generationMode === "ai-director" ? `MODE B (INTELLIGENT AI CREATIVE DIRECTOR \u2014 SEED #${creativeSeed}): Independently analyze this website's industry, audience, visual language, and structure, then select the strongest matching template style and compose a bespoke high-craft 8-beat or 6-beat motion design story.` : `MODE A (TEMPLATE DIRECTION): Tailor the "${stylePreset}" visual system specifically to this website's real sections and brand personality.`;
  const levelDirective = creativeLevel === "minimal" ? "CREATIVE LEVEL: MINIMAL \u2014 Quiet gallery restraint, generous whitespace, measured cuts, clean typography." : creativeLevel === "premium" ? "CREATIVE LEVEL: PREMIUM \u2014 High-craft studio lighting, refined depth, structured storytelling, crisp transitions." : "CREATIVE LEVEL: EXTRA CREATIVE \u2014 Award-winning Awwwards/Behance motion direction combining kinetic typography hooks, exploded UI layers, bento grids, split-screen choreography, digital blueprint construction, and dynamic spatial reveals.";
  const prompt = `${modeDirective}
${levelDirective}
${langGuidance}

REAL WEBSITE INTELLIGENCE (DO NOT INVENT FAKE STATS, AWARDS, OR CLAIMS):
- Website Name: ${analysis.siteName}
- Domain: ${analysis.domain}
- Tagline: ${analysis.tagline || "Not provided"}
- Hero Headline: ${analysis.typography.heroHeadline || analysis.title}
- Visual Tone: ${analysis.visualTone}
- Brand Colors: primary ${analysis.brandColors.primary}, secondary ${analysis.brandColors.secondary}, accent ${analysis.brandColors.accent}, background ${analysis.brandColors.background}
- Typography: headings "${analysis.typography.headingFont}", body "${analysis.typography.bodyFont}"
- Real Detected Sections (${analysis.sections.length}): ${analysis.sections.map((s) => `${s.kind}: ${s.title}`).join("; ") || "Homepage hero & primary content"}
- Navigation Links: ${analysis.navLinks.slice(0, 8).join(", ") || "None extracted"}
- Real CTAs: ${analysis.ctaButtons.slice(0, 5).join(", ") || "None extracted"}
- Card / Feature Headings: ${analysis.cardTitles.slice(0, 6).join(", ") || "None extracted"}
- Current Selected Template: ${stylePreset}
- Target Total Duration: ${clampedTarget} seconds
- Target Scene Count: ${clampedCount} scenes
${customInstructions && generationMode !== "custom-prompt" ? `- Extra Creative Notes: ${customInstructions.slice(0, 500)}` : ""}

AVAILABLE MOTION COMPONENTS (choose diverse, visually distinct components\u2014avoid repeating the same component back-to-back):
1. KineticTypographyHook \u2014 Bold staggered kinetic display opening with masked website teaser
2. BrandIdentityReveal \u2014 Brand palette spectrum, font system specimen, and live brand lockup
3. DigitalBlueprintReveal \u2014 Architectural blueprint grid + precision wireframe assembly into real UI
4. WebsiteBuildReveal \u2014 Modular layout container construction morphing into real homepage
5. HeroSectionReveal \u2014 Cinematic studio hero push-in with real headline callouts
6. ExplodedUiLayers \u2014 Real homepage sliced into separated floating UI layers (navbar, hero, content) that reassemble cleanly
7. SplitScreenEditorial \u2014 Coordinated dual-panel split-screen pairing editorial typography with scrolling site views
8. BentoGridShowcase \u2014 Dynamic modular bento mosaic combining desktop crop, mobile view, brand swatches & navigation
9. ParallaxFloatingCards \u2014 Multi-depth floating UI panels with layered parallax motion
10. CircularSpotlightReveal \u2014 Dramatic circular iris aperture reveal with sculpted studio lighting
11. WebsiteScroll \u2014 Seamless full-page multi-segment vertical scroll walkthrough
12. UIComponentHighlight \u2014 Magnified loupe spotlight on real navigation, cards, or CTAs
13. ImageMaskReveal \u2014 Geometric editorial aperture wipe showcasing key page imagery
14. TypographyAnimation \u2014 High-contrast typographic hierarchy & color system showcase
15. DeviceTransition \u2014 Smooth hardware handoff between Desktop, Laptop, Tablet, and Smartphone
16. ResponsiveShowcase \u2014 Side-by-side responsive breakpoint showcase across real device captures
17. CinematicProjectIntro \u2014 Refined studio opening slate with domain & brand accent
18. MultiDeviceFinalReveal \u2014 Iconic multi-device studio finale with project title & URL

AVAILABLE TRANSITIONS: cross-dissolve, cinematic-wipe, zoom-through, slide-push, editorial-curtain, blur-morph, diagonal-wipe, circular-iris, match-cut-zoom, split-reveal.
AVAILABLE BACKGROUNDS: dark-studio, brand-gradient, swiss-light, obsidian-grid, cinematic-glow.
AVAILABLE TEMPLATE PRESETS: minimal-editorial, apple-product, build-reveal, agency-portfolio, behance-case-study, cinematic-tech, cinematic-dark, luxury-brand, kinetic-typography, responsive-transform, digital-blueprint, corporate-clean, futuristic-tech, minimal-white-studio, dark-premium-studio, exploded-ui, creative-split-screen, bento-grid-showcase, brand-to-website, complete-creative-portfolio.

STORYTELLING RULES:
- Craft a compelling arc (opening hook -> brand identity / construction -> hero reveal -> pages/features & UI depth -> responsive proof -> multi-device finale).
- Ensure scene durations sum closely to ${clampedTarget} seconds.
- Use ONLY real facts from the website intelligence above. Never invent statistics, testimonials, or unverified claims.
- Every scene must feel purposely directed by a senior motion designer.`;
  try {
    const timeoutMs = 14e3;
    const response = await Promise.race([
      ai.models.generateContent({
        model: STORYBOARD_MODEL,
        contents: prompt,
        config: {
          systemInstruction: "You are an award-winning Creative Director and Senior Remotion Motion Designer (Awwwards/Behance/After Effects caliber). Return strictly valid JSON conforming to the provided schema. Never output JavaScript code.",
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              concept: {
                type: Type.OBJECT,
                properties: {
                  industry: { type: Type.STRING },
                  targetAudience: { type: Type.STRING },
                  visualLanguage: { type: Type.STRING },
                  openingHook: { type: Type.STRING },
                  storytellingArc: { type: Type.STRING },
                  typographyDirection: { type: Type.STRING },
                  backgroundTreatment: { type: Type.STRING },
                  transitionLanguage: { type: Type.STRING },
                  pacingStrategy: { type: Type.STRING },
                  recommendedTemplateId: { type: Type.STRING },
                  reasoning: { type: Type.STRING }
                },
                required: [
                  "industry",
                  "visualLanguage",
                  "openingHook",
                  "storytellingArc",
                  "recommendedTemplateId",
                  "reasoning"
                ]
              },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    component: { type: Type.STRING },
                    durationSec: { type: Type.NUMBER },
                    websiteElements: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING }
                    },
                    cameraMovement: { type: Type.STRING },
                    easing: { type: Type.STRING },
                    animationDescription: { type: Type.STRING },
                    transition: { type: Type.STRING },
                    backgroundStyle: { type: Type.STRING },
                    overlayTitle: { type: Type.STRING },
                    overlaySubtitle: { type: Type.STRING },
                    sfxCue: { type: Type.STRING },
                    scrollStartPct: { type: Type.NUMBER },
                    scrollEndPct: { type: Type.NUMBER }
                  },
                  required: [
                    "name",
                    "component",
                    "durationSec",
                    "animationDescription",
                    "overlayTitle"
                  ]
                }
              }
            },
            required: ["concept", "scenes"]
          }
        }
      }),
      new Promise(
        (_, reject) => setTimeout(() => reject(new Error("Gemini Creative Director timed out")), timeoutMs)
      )
    ]);
    const rawText = (response.text || "").trim();
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 3) return null;
    const rawRec = String(parsed.concept?.recommendedTemplateId || stylePreset);
    const recommendedStylePreset = VALID_STYLE_PRESETS.has(
      rawRec
    ) ? rawRec : stylePreset;
    const isLightRecommended = recommendedStylePreset === "minimal-editorial" || recommendedStylePreset === "minimal-white-studio";
    const concept = {
      industry: String(parsed.concept?.industry || "Digital Product & Web Experience").slice(0, 80),
      targetAudience: String(
        parsed.concept?.targetAudience || "Design-conscious visitors & decision makers"
      ).slice(0, 120),
      visualLanguage: String(
        parsed.concept?.visualLanguage || "Precision studio motion with editorial framing"
      ).slice(0, 140),
      openingHook: String(
        parsed.concept?.openingHook || "Kinetic display hook revealing the live interface"
      ).slice(0, 140),
      storytellingArc: String(
        parsed.concept?.storytellingArc || "Hook \u2192 Brand Identity \u2192 Construction \u2192 Hero Reveal \u2192 UI Exploration \u2192 Responsive Finale"
      ).slice(0, 220),
      typographyDirection: String(
        parsed.concept?.typographyDirection || `${analysis.typography.headingFont} hierarchy with crisp editorial tracking`
      ).slice(0, 120),
      backgroundTreatment: String(
        parsed.concept?.backgroundTreatment || (isLightRecommended ? "Warm daylight studio with hairline grid" : "Sculpted obsidian studio with brand rim light")
      ).slice(0, 120),
      transitionLanguage: String(
        parsed.concept?.transitionLanguage || "Diagonal wipes, optical curtains, and calibrated match cuts"
      ).slice(0, 120),
      pacingStrategy: String(
        parsed.concept?.pacingStrategy || "Energetic opening hook, measured hero holds, decisive finale"
      ).slice(0, 120),
      recommendedTemplateId: recommendedStylePreset,
      reasoning: String(
        parsed.concept?.reasoning || `Tailored motion choreography highlighting ${analysis.siteName}'s real layout structure, typography, and responsive craft.`
      ).slice(0, 280),
      generatedAt: Date.now(),
      mode: generationMode
    };
    const normalized = parsed.scenes.slice(0, 9).map((item, idx) => {
      const comp = VALID_COMPONENTS.has(item.component) ? item.component : idx === 0 ? "KineticTypographyHook" : idx === parsed.scenes.length - 1 ? "MultiDeviceFinalReveal" : "HeroSectionReveal";
      const cam = VALID_CAMERAS.has(item.cameraMovement) ? item.cameraMovement : "dolly-in";
      const trans = VALID_TRANSITIONS.has(item.transition) ? item.transition : "diagonal-wipe";
      const bg = VALID_BACKGROUNDS.has(item.backgroundStyle) ? item.backgroundStyle : isLightRecommended ? "swiss-light" : "dark-studio";
      const sfx = VALID_SFX.has(item.sfxCue) ? item.sfxCue : "subtle-whoosh";
      const easing = VALID_EASINGS.has(item.easing) ? item.easing : "expo-out";
      const dur = Math.max(2, Math.min(18, Number(item.durationSec) || 5));
      return {
        id: `scene-${Date.now()}-${idx + 1}`,
        sceneNumber: idx + 1,
        name: String(item.name || `Scene ${idx + 1}`).slice(0, 60),
        component: comp,
        durationSec: Math.round(dur * 10) / 10,
        websiteElements: Array.isArray(item.websiteElements) ? item.websiteElements.map((e) => String(e)).slice(0, 6) : ["Captured Website Screenshot"],
        cameraMovement: cam,
        easing,
        animationDescription: String(
          item.animationDescription || "Precision deterministic Remotion motion choreography."
        ).slice(0, 240),
        transition: trans,
        backgroundStyle: bg,
        overlayTitle: String(item.overlayTitle || analysis.siteName).slice(0, 80),
        overlaySubtitle: String(item.overlaySubtitle || analysis.domain).slice(0, 120),
        sfxCue: sfx,
        renderEngine: "deterministic",
        scrollStartPct: typeof item.scrollStartPct === "number" ? Math.max(0, Math.min(1, item.scrollStartPct)) : comp === "WebsiteScroll" ? 0.06 : 0,
        scrollEndPct: typeof item.scrollEndPct === "number" ? Math.max(0, Math.min(1, item.scrollEndPct)) : comp === "WebsiteScroll" ? 0.94 : 0.28
      };
    });
    return {
      scenes: normalized,
      concept,
      recommendedStylePreset,
      source: "gemini"
    };
  } catch (err) {
    console.warn(
      "[Gemini Creative Director] Falling back to deterministic engine:",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}
async function regenerateSingleSceneWithGemini(params) {
  const ai = createServerGeminiClient();
  if (!ai) return null;
  const { analysis, scene, stylePreset, creativePrompt, language = "en" } = params;
  const prompt = `Reimagine Scene ${scene.sceneNumber} ("${scene.name}") for website "${analysis.siteName}" (${analysis.domain}) in style "${stylePreset}".
Current component: ${scene.component}, camera: ${scene.cameraMovement}, transition: ${scene.transition}, background: ${scene.backgroundStyle}.
Pick a DIFFERENT motion component, camera movement, and transition so the scene feels genuinely refreshed while preserving ${scene.durationSec}s duration and staying 100% faithful to the real website.
${creativePrompt ? `User creative note: ${creativePrompt.slice(0, 300)}` : ""}
Language for overlayTitle/overlaySubtitle: ${language}.
Allowed components: KineticTypographyHook, BrandIdentityReveal, DigitalBlueprintReveal, WebsiteBuildReveal, HeroSectionReveal, ExplodedUiLayers, SplitScreenEditorial, BentoGridShowcase, ParallaxFloatingCards, CircularSpotlightReveal, WebsiteScroll, UIComponentHighlight, ImageMaskReveal, TypographyAnimation, DeviceTransition, ResponsiveShowcase, CinematicProjectIntro, MultiDeviceFinalReveal.
Allowed transitions: cross-dissolve, cinematic-wipe, zoom-through, slide-push, editorial-curtain, blur-morph, diagonal-wipe, circular-iris, match-cut-zoom, split-reveal.`;
  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model: STORYBOARD_MODEL,
        contents: prompt,
        config: {
          systemInstruction: "You are a Senior Motion Designer refreshing one Remotion scene. Return valid JSON matching the schema.",
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              component: { type: Type.STRING },
              cameraMovement: { type: Type.STRING },
              easing: { type: Type.STRING },
              animationDescription: { type: Type.STRING },
              transition: { type: Type.STRING },
              backgroundStyle: { type: Type.STRING },
              overlayTitle: { type: Type.STRING },
              overlaySubtitle: { type: Type.STRING },
              sfxCue: { type: Type.STRING }
            },
            required: ["name", "component", "animationDescription", "overlayTitle"]
          }
        }
      }),
      new Promise(
        (_, reject) => setTimeout(() => reject(new Error("Single-scene AI refresh timed out")), 9e3)
      )
    ]);
    const rawText = (response.text || "").trim();
    if (!rawText) return null;
    const item = JSON.parse(rawText);
    return {
      ...scene,
      name: String(item.name || scene.name).slice(0, 60),
      component: VALID_COMPONENTS.has(item.component) ? item.component : scene.component,
      cameraMovement: VALID_CAMERAS.has(item.cameraMovement) ? item.cameraMovement : scene.cameraMovement,
      easing: VALID_EASINGS.has(item.easing) ? item.easing : scene.easing,
      transition: VALID_TRANSITIONS.has(item.transition) ? item.transition : scene.transition,
      backgroundStyle: VALID_BACKGROUNDS.has(item.backgroundStyle) ? item.backgroundStyle : scene.backgroundStyle,
      sfxCue: VALID_SFX.has(item.sfxCue) ? item.sfxCue : scene.sfxCue,
      animationDescription: String(item.animationDescription || scene.animationDescription).slice(0, 240),
      overlayTitle: String(item.overlayTitle || scene.overlayTitle).slice(0, 80),
      overlaySubtitle: String(item.overlaySubtitle || scene.overlaySubtitle).slice(0, 120)
    };
  } catch {
    return null;
  }
}
function parseDataUrlImages(urls) {
  const parts = [];
  for (const raw of urls.slice(0, 6)) {
    if (!raw || typeof raw !== "string" || !raw.startsWith("data:image/")) continue;
    const commaIdx = raw.indexOf(",");
    if (commaIdx === -1) continue;
    const header = raw.slice(5, commaIdx);
    const mimeType = header.split(";")[0] || "image/jpeg";
    const base64Data = raw.slice(commaIdx + 1);
    if (base64Data.length > 0 && base64Data.length < 15e6) {
      parts.push({
        type: "image",
        mime_type: mimeType,
        data: base64Data
      });
    }
  }
  return parts;
}
function extractNumericStatus(err) {
  if (err && typeof err === "object") {
    const obj = err;
    for (const key of ["status", "statusCode", "httpStatus", "code"]) {
      const val = obj[key];
      if (typeof val === "number" && val >= 400 && val <= 599) return val;
    }
    if (obj.response && typeof obj.response === "object") {
      const status = obj.response.status;
      if (typeof status === "number" && status >= 400 && status <= 599) return status;
    }
    if (obj.error && typeof obj.error === "object") {
      const code = obj.error.code;
      if (typeof code === "number" && code >= 400 && code <= 599) return code;
    }
  }
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const match = msg.match(/\b(400|401|402|403|404|429|500|502|503|504)\b/);
  if (match) return Number(match[1]);
  if (/API_KEY_INVALID|INVALID_ARGUMENT/i.test(msg)) return 400;
  if (/UNAUTHENTICATED/i.test(msg)) return 401;
  if (/PAYMENT_REQUIRED|INSUFFICIENT_CREDITS/i.test(msg)) return 402;
  if (/PERMISSION_DENIED/i.test(msg)) return 403;
  if (/NOT_FOUND/i.test(msg)) return 404;
  if (/RESOURCE_EXHAUSTED|RATE_LIMIT/i.test(msg)) return 429;
  if (/UNAVAILABLE|INTERNAL/i.test(msg)) return 503;
  return null;
}
function classifyProviderError(err, endpoint = OMNI_INTERACTIONS_ENDPOINT) {
  const rawMessage = redactSecrets(err instanceof Error ? err.message : String(err ?? "Unknown provider error"));
  const status = extractNumericStatus(err) ?? 502;
  const now = Date.now();
  let code = "PROVIDER_API_ERROR";
  let message = rawMessage;
  let troubleshooting = "Inspect Provider Diagnostics and retry after resolving the underlying error.";
  let retryable = false;
  if (status === 400) {
    if (/API_KEY_INVALID/i.test(rawMessage)) {
      code = "API_KEY_INVALID";
      message = `400 Invalid Gemini API Key: ${rawMessage}`;
      troubleshooting = "Your server-side GEMINI_API_KEY was rejected as invalid. Select or update a valid billing-enabled key in Settings > Secrets.";
    } else {
      code = "INVALID_REQUEST";
      message = `400 Invalid request or unsupported parameters: ${rawMessage}`;
      troubleshooting = "Check clip duration (3s\u201310s with start/end frames, 3s\u201315s standalone), resolution (720p/1080p/4k), aspect ratio (16:9 or 9:16), and reference image count (max 6). Do not retry without fixing the request parameters.";
    }
    retryable = false;
  } else if (status === 401) {
    code = "UNAUTHORIZED";
    message = `401 Invalid authentication: ${rawMessage}`;
    troubleshooting = "The server-side GEMINI_API_KEY failed authentication. Verify your API key in Settings > Secrets.";
    retryable = false;
  } else if (status === 402) {
    code = "INSUFFICIENT_CREDITS";
    message = `402 Insufficient prepaid credits: ${rawMessage}`;
    troubleshooting = "Your Google AI / Cloud account has insufficient prepaid credits or billing balance for Gemini Omni video generation. Add credits or switch to Google Flow \u2014 External Workflow.";
    retryable = false;
  } else if (status === 403) {
    code = "PERMISSION_DENIED";
    message = `403 Missing permissions or access: ${rawMessage}`;
    troubleshooting = "Your Google Cloud project or API key does not have permission or paid billing enabled for gemini-omni-1.2-flash. Check API key restrictions and billing tier in Settings > Secrets, or use Google Flow \u2014 External Workflow (Gemini API uses separate billing, not Google Flow subscription credits).";
    retryable = false;
  } else if (status === 404) {
    code = "MODEL_OR_ENDPOINT_NOT_FOUND";
    message = `404 Model or endpoint unavailable (${OMNI_VIDEO_MODEL} on ${OMNI_API_VERSION}): ${rawMessage}`;
    troubleshooting = `Verified request targeted ${endpoint} (${OMNI_API_VERSION}). If 404 persists, your Google Cloud project or region may not yet have access enabled for ${OMNI_VIDEO_MODEL} on the v1beta Interactions API. Run "Verify API Access" or use Google Flow \u2014 External Workflow.`;
    retryable = false;
  } else if (status === 429) {
    code = "RATE_LIMIT_OR_QUOTA_EXCEEDED";
    message = `429 Rate limit or quota exceeded: ${rawMessage}`;
    troubleshooting = "Your API key hit a rate limit or free-tier quota wall (gemini-omni-1.2-flash requires a paid billing tier). Wait for quota reset, select a billing-enabled API key in Settings > Secrets, or use Google Flow \u2014 External Workflow.";
    retryable = false;
  } else if (status === 500 || status === 502 || status === 503 || status === 504) {
    code = "PROVIDER_TEMPORARY_FAILURE";
    message = `${status} Temporary Google provider service error: ${rawMessage}`;
    troubleshooting = "Google Gemini Omni returned a temporary server error or timed out. Wait a moment and retry this individual clip (your previously completed clips are preserved).";
    retryable = true;
  } else {
    code = "PROVIDER_API_ERROR";
    message = rawMessage;
    troubleshooting = 'Check network connectivity and run "Verify API Access" in Provider Diagnostics.';
    retryable = /timeout|ECONNRESET|ETIMEDOUT|fetch failed/i.test(rawMessage);
  }
  const detail = {
    statusCode: status,
    code,
    message,
    troubleshooting,
    retryable,
    endpoint,
    apiVersion: OMNI_API_VERSION,
    timestamp: now
  };
  const typed = new Error(message);
  typed.statusCode = status;
  typed.code = code;
  typed.troubleshooting = troubleshooting;
  typed.retryable = retryable;
  typed.detail = detail;
  return typed;
}
function recordDiagnosticError(detail) {
  lastDiagnosticsState.lastError = detail;
  if (detail.statusCode === 401 || detail.code === "API_KEY_INVALID") {
    lastDiagnosticsState.authStatus = "invalid_key";
    lastDiagnosticsState.accessStatus = "restricted";
  } else if (detail.statusCode === 403) {
    lastDiagnosticsState.authStatus = "permission_denied";
    lastDiagnosticsState.accessStatus = "restricted";
  } else if (detail.statusCode === 404) {
    lastDiagnosticsState.accessStatus = "not_found";
  } else if (detail.statusCode === 429) {
    lastDiagnosticsState.accessStatus = "rate_limited";
    lastDiagnosticsState.quotaStatus = "Quota or rate limit exceeded (HTTP 429).";
  } else if (detail.statusCode === 402) {
    lastDiagnosticsState.quotaStatus = "Insufficient prepaid credits (HTTP 402).";
  }
}
async function getProviderDiagnosticsSnapshot() {
  const apiKeyConfigured = Boolean(getApiKey());
  const ffmpegAvailable = await isFfmpegAvailable();
  const authStatus = !apiKeyConfigured ? "missing_key" : lastDiagnosticsState.authStatus === "missing_key" ? "configured_unverified" : lastDiagnosticsState.authStatus;
  return {
    provider: "Google Gemini Omni \u2014 Automatic API Generation (Interactions API)",
    model: OMNI_VIDEO_MODEL,
    apiVersion: OMNI_API_VERSION,
    endpoint: OMNI_INTERACTIONS_ENDPOINT,
    modelInfoEndpoint: OMNI_MODEL_INFO_ENDPOINT,
    sdkVersion: `@google/genai ${GENAI_SDK_VERSION}`,
    authStatus,
    accessStatus: apiKeyConfigured ? lastDiagnosticsState.accessStatus : "unverified",
    quotaStatus: apiKeyConfigured ? lastDiagnosticsState.quotaStatus : "No server-side GEMINI_API_KEY configured in Settings > Secrets.",
    billingNote: "Gemini Omni API uses separate Google AI / Cloud API billing tied to your server-side GEMINI_API_KEY \u2014 it does NOT consume Google Flow subscription credits.",
    ffmpegAvailable,
    supportedDurationsSec: [3, 4, 5, 6, 7, 8, 9, 10, 12, 15],
    supportedAspectRatios: ["16:9", "9:16"],
    supportedResolutions: ["720p", "1080p", "4k"],
    supportsImageToVideo: true,
    modelMetadata: lastDiagnosticsState.modelMetadata,
    lastError: lastDiagnosticsState.lastError,
    checkedAt: lastDiagnosticsState.checkedAt
  };
}
async function verifyGeminiOmniAccess() {
  const apiKey = getApiKey();
  const ffmpegAvailable = await isFfmpegAvailable();
  const now = Date.now();
  if (!apiKey) {
    lastDiagnosticsState = {
      authStatus: "missing_key",
      accessStatus: "unverified",
      quotaStatus: "No GEMINI_API_KEY configured on the server (Settings > Secrets).",
      modelMetadata: null,
      lastError: {
        statusCode: 401,
        code: "MISSING_API_KEY",
        message: "Server-side GEMINI_API_KEY is not configured.",
        troubleshooting: "Add a billing-enabled GEMINI_API_KEY in AI Studio Settings > Secrets, or use Google Flow \u2014 External Workflow.",
        retryable: false,
        endpoint: OMNI_MODEL_INFO_ENDPOINT,
        apiVersion: OMNI_API_VERSION,
        timestamp: now
      },
      checkedAt: now
    };
    return getProviderDiagnosticsSnapshot();
  }
  try {
    const res = await fetch(OMNI_MODEL_INFO_ENDPOINT, {
      method: "GET",
      headers: {
        "x-goog-api-key": apiKey,
        Accept: "application/json",
        "User-Agent": "aistudio-build"
      }
    });
    const rateRemaining = res.headers.get("x-ratelimit-remaining") || res.headers.get("x-goog-quota-remaining");
    const rateLimit = res.headers.get("x-ratelimit-limit");
    let bodyJson = null;
    try {
      bodyJson = await res.json();
    } catch {
      bodyJson = null;
    }
    if (res.ok && bodyJson) {
      const methods = Array.isArray(bodyJson.supportedGenerationMethods) ? bodyJson.supportedGenerationMethods.map((m) => String(m)) : void 0;
      lastDiagnosticsState = {
        authStatus: "authenticated",
        accessStatus: "accessible",
        quotaStatus: rateRemaining ? `Rate-limit remaining: ${rateRemaining}${rateLimit ? ` / ${rateLimit}` : ""}. Paid billing tier required for video generation.` : 'API key valid & model visible on v1beta. Google does not expose credit balance via metadata endpoint; run "Test Video API" (1 short 6s clip) to verify paid video generation quota.',
        modelMetadata: {
          name: typeof bodyJson.name === "string" ? bodyJson.name : `models/${OMNI_VIDEO_MODEL}`,
          displayName: typeof bodyJson.displayName === "string" ? bodyJson.displayName : OMNI_VIDEO_MODEL,
          version: typeof bodyJson.version === "string" ? bodyJson.version : OMNI_API_VERSION,
          description: typeof bodyJson.description === "string" ? bodyJson.description : void 0,
          supportedGenerationMethods: methods
        },
        lastError: null,
        checkedAt: now
      };
      return {
        ...await getProviderDiagnosticsSnapshot(),
        ffmpegAvailable
      };
    }
    const errPayload = bodyJson?.error;
    const providerMsg = typeof errPayload?.message === "string" && errPayload.message || `HTTP ${res.status} ${res.statusText}`;
    const syntheticErr = Object.assign(new Error(providerMsg), { status: res.status });
    const classified = classifyProviderError(syntheticErr, OMNI_MODEL_INFO_ENDPOINT);
    lastDiagnosticsState = {
      authStatus: res.status === 401 || classified.code === "API_KEY_INVALID" ? "invalid_key" : res.status === 403 ? "permission_denied" : "authenticated",
      accessStatus: res.status === 404 ? "not_found" : res.status === 429 ? "rate_limited" : res.status === 403 || res.status === 401 ? "restricted" : "error",
      quotaStatus: res.status === 429 ? "Quota or rate limit exceeded (HTTP 429)." : res.status === 402 ? "Insufficient prepaid credits (HTTP 402)." : `Metadata probe returned HTTP ${res.status}.`,
      modelMetadata: null,
      lastError: classified.detail,
      checkedAt: now
    };
    return getProviderDiagnosticsSnapshot();
  } catch (err) {
    const classified = classifyProviderError(err, OMNI_MODEL_INFO_ENDPOINT);
    lastDiagnosticsState = {
      authStatus: "configured_unverified",
      accessStatus: "error",
      quotaStatus: "Unable to reach Google Gemini v1beta endpoint.",
      modelMetadata: null,
      lastError: classified.detail,
      checkedAt: now
    };
    return getProviderDiagnosticsSnapshot();
  }
}
function extractVideoPartFromInteraction(interaction) {
  if (!interaction || typeof interaction !== "object") return null;
  const obj = interaction;
  const direct = obj.output_video;
  if (direct && (direct.data || direct.uri)) {
    return {
      data: typeof direct.data === "string" ? direct.data : void 0,
      uri: typeof direct.uri === "string" ? direct.uri : void 0,
      mime_type: typeof direct.mime_type === "string" ? direct.mime_type : "video/mp4"
    };
  }
  if (Array.isArray(obj.steps)) {
    for (let i = obj.steps.length - 1; i >= 0; i--) {
      const step = obj.steps[i];
      if (!step || !Array.isArray(step.content)) continue;
      for (let j = step.content.length - 1; j >= 0; j--) {
        const part = step.content[j];
        if (part && part.type === "video" && (typeof part.data === "string" || typeof part.uri === "string")) {
          return {
            data: typeof part.data === "string" ? part.data : void 0,
            uri: typeof part.uri === "string" ? part.uri : void 0,
            mime_type: typeof part.mime_type === "string" ? part.mime_type : "video/mp4"
          };
        }
      }
    }
  }
  if (Array.isArray(obj.outputs)) {
    for (let i = obj.outputs.length - 1; i >= 0; i--) {
      const part = obj.outputs[i];
      if (part && part.type === "video" && (typeof part.data === "string" || typeof part.uri === "string")) {
        return {
          data: typeof part.data === "string" ? part.data : void 0,
          uri: typeof part.uri === "string" ? part.uri : void 0,
          mime_type: typeof part.mime_type === "string" ? part.mime_type : "video/mp4"
        };
      }
    }
  }
  return null;
}
async function generateVeoClip(input) {
  if (!input.costApproved) {
    const err = Object.assign(
      new Error("Explicit user cost approval is required before submitting a paid Gemini Omni video request."),
      { status: 400 }
    );
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    classified.code = "COST_APPROVAL_REQUIRED";
    throw classified;
  }
  const ai = createServerOmniInteractionsClient();
  if (!ai) {
    const err = Object.assign(
      new Error("No server-side GEMINI_API_KEY is configured in Settings > Secrets."),
      { status: 401 }
    );
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    classified.code = "PAID_KEY_REQUIRED";
    recordDiagnosticError(classified.detail);
    throw classified;
  }
  const prompt = (input.prompt || "").trim();
  if (prompt.length < 8) {
    const err = Object.assign(
      new Error("Please provide a descriptive scene prompt (at least 8 characters)."),
      { status: 400 }
    );
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    classified.code = "INVALID_PROMPT";
    throw classified;
  }
  const combinedImageUrls = [
    ...Array.isArray(input.referenceImageDataUrls) ? input.referenceImageDataUrls : [],
    ...input.referenceImageDataUrl ? [input.referenceImageDataUrl] : []
  ];
  const imageParts = parseDataUrlImages(combinedImageUrls);
  const maxAllowedDuration = Boolean(input.previousInteractionId) || imageParts.length === 2 ? 10 : 15;
  const clampedDuration = Math.max(
    3,
    Math.min(maxAllowedDuration, Math.round(input.durationSec || 6))
  );
  const aspectRatio = input.aspectRatio === "9:16" ? "9:16" : "16:9";
  const resolution = input.resolution === "4k" ? "4k" : input.resolution === "1080p" ? "1080p" : "720p";
  const interactionInput = imageParts.length > 0 ? [...imageParts, { type: "text", text: prompt }] : prompt;
  const requestPayload = {
    model: OMNI_VIDEO_MODEL,
    api_version: OMNI_API_VERSION,
    input: interactionInput,
    background: false,
    store: input.store === true,
    stream: false,
    response_format: {
      type: "video",
      aspect_ratio: aspectRatio,
      duration: `${clampedDuration}s`,
      resolution
    }
  };
  if (input.previousInteractionId) {
    requestPayload.previous_interaction_id = input.previousInteractionId;
  }
  try {
    const interactionsApi = ai.interactions;
    let interaction;
    try {
      interaction = await interactionsApi.create(requestPayload, { timeout: 3e5 });
    } catch (firstErr) {
      const firstStatus = extractNumericStatus(firstErr);
      const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      const isChainSpecificIssue = Boolean(input.previousInteractionId) && firstStatus === 400 && /previous_interaction_id|interaction.*not found|cannot chain/i.test(firstMsg);
      if (isChainSpecificIssue) {
        const fallbackPayload = { ...requestPayload };
        delete fallbackPayload.previous_interaction_id;
        interaction = await interactionsApi.create(fallbackPayload, { timeout: 3e5 });
      } else {
        throw firstErr;
      }
    }
    const videoPart = extractVideoPartFromInteraction(interaction);
    if (!videoPart || !videoPart.data && !videoPart.uri) {
      throw Object.assign(
        new Error(
          `Gemini Omni (${OMNI_VIDEO_MODEL} via ${OMNI_API_VERSION}) completed without returning video data or URI in the interaction response.`
        ),
        { status: 502 }
      );
    }
    ensureVeoDir();
    pruneExpiredVeoClips();
    const clipId = crypto3.randomUUID();
    const mimeType = videoPart.mime_type || "video/mp4";
    const format = mimeType.includes("webm") ? "webm" : "mp4";
    const slug = sanitizeSlug(input.projectSlug || "ai-video");
    const filename = `${slug}-clip-${clipId.slice(0, 8)}.${format}`;
    const filePath = path3.resolve(VEO_CLIPS_DIR, `${clipId}.${format}`);
    if (!filePath.startsWith(VEO_CLIPS_DIR + path3.sep)) {
      throw new Error("Invalid clip storage path.");
    }
    let buf;
    if (videoPart.data) {
      const cleanedB64 = videoPart.data.replace(/^data:video\/[a-z0-9.+-]+;base64,/i, "").trim();
      buf = Buffer.from(cleanedB64, "base64");
    } else if (videoPart.uri) {
      const apiKey = getApiKey();
      let dlRes = await fetch(videoPart.uri, {
        headers: apiKey ? { "x-goog-api-key": apiKey } : void 0
      });
      if (!dlRes.ok && apiKey && (dlRes.status === 401 || dlRes.status === 403)) {
        const sep = videoPart.uri.includes("?") ? "&" : "?";
        dlRes = await fetch(`${videoPart.uri}${sep}key=${encodeURIComponent(apiKey)}`);
      }
      if (!dlRes.ok) {
        throw Object.assign(
          new Error(`Failed to download provider video artifact (HTTP ${dlRes.status}).`),
          { status: dlRes.status }
        );
      }
      buf = Buffer.from(await dlRes.arrayBuffer());
    } else {
      throw new Error("Provider returned no video payload.");
    }
    if (buf.length < 2048) {
      throw Object.assign(
        new Error(`Provider returned an unexpectedly small video payload (${buf.length} bytes).`),
        { status: 502 }
      );
    }
    fs3.writeFileSync(filePath, buf);
    const probe = await probeAndValidateAnyVideoFile(filePath, format);
    if (!probe.valid) {
      fs3.rmSync(filePath, { force: true });
      throw Object.assign(
        new Error(
          `Provider returned an invalid or corrupted video file: ${probe.validationNotes?.join("; ") || "failed ffprobe validation"}`
        ),
        { status: 502 }
      );
    }
    const now = Date.now();
    veoClipRegistry.set(clipId, {
      clipId,
      filePath,
      filename,
      createdAt: now,
      lastAccessedAt: now,
      mimeType,
      sizeBytes: buf.length,
      probe
    });
    lastDiagnosticsState.authStatus = "authenticated";
    lastDiagnosticsState.accessStatus = "accessible";
    lastDiagnosticsState.lastError = null;
    lastDiagnosticsState.checkedAt = now;
    return {
      clipId,
      clipUrl: `/api/video/ai/clip/${clipId}`,
      interactionId: typeof interaction?.id === "string" ? interaction.id : void 0,
      mimeType,
      sizeBytes: buf.length,
      probe,
      model: OMNI_VIDEO_MODEL,
      apiVersion: OMNI_API_VERSION,
      endpoint: OMNI_INTERACTIONS_ENDPOINT
    };
  } catch (err) {
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    recordDiagnosticError(classified.detail);
    throw classified;
  }
}
async function runGeminiOmniTestClip(input) {
  const safePrompt = (input.prompt || "").trim() || "Smooth cinematic website interface reveal with clean studio lighting, gentle camera push-in, crisp typography, and refined depth of field.";
  const result = await generateVeoClip({
    prompt: safePrompt,
    durationSec: 6,
    aspectRatio: "16:9",
    resolution: "720p",
    referenceImageDataUrl: input.referenceImageDataUrl,
    store: false,
    projectSlug: `${input.projectSlug || "website"}-api-test`,
    costApproved: input.costApproved
  });
  return {
    clipId: result.clipId,
    clipUrl: result.clipUrl,
    interactionId: result.interactionId,
    mimeType: result.mimeType,
    sizeBytes: result.sizeBytes,
    probe: result.probe,
    model: result.model,
    apiVersion: result.apiVersion,
    endpoint: result.endpoint,
    durationSec: 6,
    resolution: "720p",
    aspectRatio: "16:9",
    testedAt: Date.now()
  };
}
function getAiVideoClipFile(clipId) {
  pruneExpiredVeoClips();
  if (!/^[a-f0-9-]{36}$/i.test(clipId)) return null;
  const entry = veoClipRegistry.get(clipId);
  if (!entry) return null;
  const resolved = path3.resolve(entry.filePath);
  if (!resolved.startsWith(VEO_CLIPS_DIR + path3.sep) || !fs3.existsSync(resolved)) {
    return null;
  }
  const stat = fs3.statSync(resolved);
  if (stat.size <= 0) return null;
  entry.lastAccessedAt = Date.now();
  return {
    filePath: resolved,
    filename: entry.filename,
    mimeType: entry.mimeType,
    sizeBytes: stat.size,
    probe: entry.probe
  };
}
function runFfmpegCommand(args) {
  return new Promise((resolve) => {
    const proc = spawn2("ffmpeg", args, { shell: false, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    proc.stderr?.on("data", (chunk) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-3e3);
    });
    proc.on("error", (err) => resolve({ code: -1, stderr: err.message }));
    proc.on("close", (code) => resolve({ code, stderr }));
  });
}
async function assembleAiClipsOnServer(params) {
  const resolvedEntries = [];
  for (const id of params.clipIds) {
    const entry = veoClipRegistry.get(id);
    if (!entry || !fs3.existsSync(entry.filePath)) {
      throw new Error(`AI video clip ${id} is missing or expired.`);
    }
    resolvedEntries.push(entry);
  }
  if (resolvedEntries.length === 0) {
    throw new Error("No validated AI video clips provided for assembly.");
  }
  const slug = sanitizeSlug(params.projectSlug || "ai-website-presentation");
  const engineLabel = params.engineLabel || `Google Gemini Omni (${OMNI_VIDEO_MODEL} \xB7 ${OMNI_API_VERSION})`;
  if (resolvedEntries.length === 1) {
    const single = resolvedEntries[0];
    const probe = single.probe || await probeAndValidateAnyVideoFile(single.filePath, "mp4");
    if (!probe.valid) {
      throw new Error(
        `Provider MP4 failed validation: ${probe.validationNotes?.join("; ") || "corrupted stream"}`
      );
    }
    single.filename = `${slug}-ai-video.mp4`;
    single.lastAccessedAt = Date.now();
    return {
      assemblyMode: "single-clip-passthrough",
      artifact: {
        jobId: single.clipId,
        downloadUrl: `/api/video/ai/clip/${single.clipId}`,
        filename: single.filename,
        format: "mp4",
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        durationSec: probe.durationSec,
        fileSizeBytes: single.sizeBytes,
        codec: `${probe.videoCodec.toUpperCase()} (Original Provider Stream)`,
        renderedAt: Date.now(),
        renderer: `${engineLabel} (Direct Provider MP4 \u2014 Zero Re-Encoding)`,
        ffmpegVersion: "N/A (Direct Provider Passthrough)",
        exitCode: 0,
        frameCount: probe.frameCount,
        probe
      }
    };
  }
  const ffmpegOk = await isFfmpegAvailable();
  if (!ffmpegOk) {
    throw new Error(
      "No verified video assembly engine (FFmpeg) is available on this server to combine multiple clips. Download individual clip MP4s or export the All-Clips ZIP instead."
    );
  }
  ensureVeoDir();
  const assembledId = crypto3.randomUUID();
  const listPath = path3.resolve(VEO_CLIPS_DIR, `${assembledId}-concat.txt`);
  const outPath = path3.resolve(VEO_CLIPS_DIR, `${assembledId}.mp4`);
  if (!outPath.startsWith(VEO_CLIPS_DIR + path3.sep)) {
    throw new Error("Invalid assembled video path.");
  }
  const concatManifest = resolvedEntries.map((entry) => `file '${entry.filePath.replace(/'/g, "'\\''")}'`).join("\n");
  fs3.writeFileSync(listPath, concatManifest, "utf8");
  let assemblyMode = "lossless-concat";
  let ffmpegStderr = "";
  try {
    const lossless = await runFfmpegCommand([
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listPath,
      "-c",
      "copy",
      "-movflags",
      "+faststart",
      outPath
    ]);
    ffmpegStderr = lossless.stderr;
    let probe = null;
    if (lossless.code === 0 && fs3.existsSync(outPath) && fs3.statSync(outPath).size > 2048) {
      probe = await probeAndValidateAnyVideoFile(outPath, "mp4");
    }
    if (!probe || !probe.valid) {
      assemblyMode = "normalized-h264";
      fs3.rmSync(outPath, { force: true });
      const firstProbe = resolvedEntries[0].probe;
      const targetW = firstProbe?.width || (params.aspectRatio === "9:16" ? 720 : 1280);
      const targetH = firstProbe?.height || (params.aspectRatio === "9:16" ? 1280 : 720);
      const evenW = targetW % 2 === 0 ? targetW : targetW - 1;
      const evenH = targetH % 2 === 0 ? targetH : targetH - 1;
      const normalized = await runFfmpegCommand([
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        listPath,
        "-vf",
        `scale=${evenW}:${evenH}:force_original_aspect_ratio=decrease,pad=${evenW}:${evenH}:(ow-iw)/2:(oh-ih)/2:color=black,fps=30`,
        "-c:v",
        "libx264",
        "-profile:v",
        "high",
        "-level:v",
        "4.2",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        outPath
      ]);
      ffmpegStderr = normalized.stderr;
      if (normalized.code !== 0 || !fs3.existsSync(outPath)) {
        throw new Error(
          `Failed to assemble AI video clips with FFmpeg: ${normalized.stderr || "unknown FFmpeg error"}`
        );
      }
      probe = await probeAndValidateAnyVideoFile(outPath, "mp4");
      if (!probe.valid) {
        fs3.rmSync(outPath, { force: true });
        throw new Error(
          `Assembled AI MP4 failed validation: ${probe.validationNotes?.join("; ") || "corrupt output"}`
        );
      }
    }
    const stat = fs3.statSync(outPath);
    const filename = `${slug}-ai-full-video.mp4`;
    const now = Date.now();
    veoClipRegistry.set(assembledId, {
      clipId: assembledId,
      filePath: outPath,
      filename,
      createdAt: now,
      lastAccessedAt: now,
      mimeType: "video/mp4",
      sizeBytes: stat.size,
      probe
    });
    const ffmpegVersion = await getFfmpegVersion();
    return {
      assemblyMode,
      artifact: {
        jobId: assembledId,
        downloadUrl: `/api/video/ai/clip/${assembledId}`,
        filename,
        format: "mp4",
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        durationSec: probe.durationSec,
        fileSizeBytes: stat.size,
        codec: assemblyMode === "lossless-concat" ? `${probe.videoCodec.toUpperCase()} (Lossless Concat)` : "H.264 (libx264)",
        renderedAt: now,
        renderer: assemblyMode === "lossless-concat" ? `${engineLabel} + Lossless FFmpeg Concat` : `${engineLabel} + Normalized H.264 Assembly`,
        ffmpegVersion,
        exitCode: 0,
        frameCount: probe.frameCount,
        probe,
        stderrTail: ffmpegStderr
      }
    };
  } finally {
    fs3.rmSync(listPath, { force: true });
  }
}
function startFullAiVideoJob(input) {
  if (!input.costApproved) {
    const classified = classifyProviderError(
      Object.assign(
        new Error("Explicit user confirmation is required before running paid Gemini Omni video generation."),
        { status: 400 }
      ),
      OMNI_INTERACTIONS_ENDPOINT
    );
    classified.code = "COST_APPROVAL_REQUIRED";
    throw classified;
  }
  if (!getApiKey()) {
    const classified = classifyProviderError(
      Object.assign(
        new Error("No billing-enabled GEMINI_API_KEY is configured in Settings > Secrets."),
        { status: 401 }
      ),
      OMNI_INTERACTIONS_ENDPOINT
    );
    classified.code = "PAID_KEY_REQUIRED";
    recordDiagnosticError(classified.detail);
    throw classified;
  }
  if (!Array.isArray(input.clips) || input.clips.length === 0 || input.clips.length > 12) {
    const classified = classifyProviderError(
      Object.assign(new Error("AI full-video job requires between 1 and 12 planned clips."), { status: 400 }),
      OMNI_INTERACTIONS_ENDPOINT
    );
    classified.code = "INVALID_CLIPS";
    throw classified;
  }
  pruneExpiredVeoClips();
  const jobId = crypto3.randomUUID();
  const now = Date.now();
  const aspectRatio = input.aspectRatio === "9:16" ? "9:16" : "16:9";
  const resolution = input.resolution === "4k" ? "4k" : input.resolution === "1080p" ? "1080p" : "720p";
  const storedSpecs = input.clips.map((c, idx) => ({
    clipIndex: idx,
    sceneNumbers: Array.isArray(c.sceneNumbers) ? c.sceneNumbers : [idx + 1],
    sceneTitle: String(c.sceneTitle || `Scene ${idx + 1}`).slice(0, 120),
    prompt: String(c.prompt || "").slice(0, 4e3),
    durationSec: Math.max(3, Math.min(10, Math.round(Number(c.durationSec) || 6))),
    referenceImageDataUrls: Array.isArray(c.referenceImageDataUrls) ? c.referenceImageDataUrls.slice(0, 6) : void 0,
    useChainedPreviousInteraction: c.useChainedPreviousInteraction === true
  }));
  const clipRecords = storedSpecs.map((spec) => ({
    clipIndex: spec.clipIndex,
    sceneNumbers: spec.sceneNumbers,
    sceneTitle: spec.sceneTitle,
    prompt: spec.prompt,
    durationSec: spec.durationSec,
    status: "queued"
  }));
  const job = {
    jobId,
    engine: input.engine === "google-veo" ? "google-veo" : "gemini-omni",
    model: OMNI_VIDEO_MODEL,
    apiVersion: OMNI_API_VERSION,
    endpoint: OMNI_INTERACTIONS_ENDPOINT,
    status: "generating",
    aspectRatio,
    resolution,
    targetDurationSec: Math.max(3, Math.min(90, Math.round(Number(input.targetDurationSec) || 30))),
    clips: clipRecords,
    finalArtifact: null,
    lastError: null,
    createdAt: now,
    updatedAt: now
  };
  aiFullVideoJobs.set(jobId, job);
  aiJobClipSpecs.set(jobId, { projectSlug: input.projectSlug, clips: storedSpecs });
  aiJobAbortFlags.set(jobId, false);
  void (async () => {
    const ffmpegAvailable = await isFfmpegAvailable();
    job.ffmpegAvailable = ffmpegAvailable;
    let lastInteractionId;
    let haltedOnPermanentError = false;
    try {
      for (let i = 0; i < storedSpecs.length; i++) {
        if (aiJobAbortFlags.get(jobId)) {
          job.status = "aborted";
          job.error = "Generation cancelled by user.";
          job.updatedAt = Date.now();
          return;
        }
        const spec = storedSpecs[i];
        const rec = job.clips[i];
        rec.status = "generating";
        rec.startedAt = Date.now();
        rec.error = void 0;
        rec.errorStatusCode = void 0;
        rec.errorCode = void 0;
        rec.troubleshooting = void 0;
        job.updatedAt = Date.now();
        try {
          const result = await generateVeoClip({
            prompt: spec.prompt,
            durationSec: rec.durationSec,
            aspectRatio,
            resolution,
            referenceImageDataUrls: spec.referenceImageDataUrls,
            store: true,
            previousInteractionId: spec.useChainedPreviousInteraction && lastInteractionId ? lastInteractionId : void 0,
            projectSlug: `${input.projectSlug || "website"}-scene-${String(i + 1).padStart(2, "0")}`,
            costApproved: true
          });
          rec.status = "completed";
          rec.clipId = result.clipId;
          rec.clipUrl = result.clipUrl;
          rec.interactionId = result.interactionId;
          rec.mimeType = result.mimeType;
          rec.sizeBytes = result.sizeBytes;
          rec.probe = result.probe;
          rec.completedAt = Date.now();
          job.updatedAt = Date.now();
          if (result.interactionId) {
            lastInteractionId = result.interactionId;
          }
        } catch (clipErr) {
          const classified = classifyProviderError(clipErr, OMNI_INTERACTIONS_ENDPOINT);
          rec.status = "failed";
          rec.error = classified.message;
          rec.errorStatusCode = classified.statusCode;
          rec.errorCode = classified.code;
          rec.troubleshooting = classified.troubleshooting;
          rec.retryable = classified.retryable;
          rec.completedAt = Date.now();
          job.lastError = classified.detail;
          job.updatedAt = Date.now();
          if (!classified.retryable) {
            haltedOnPermanentError = true;
            break;
          }
        }
      }
      if (aiJobAbortFlags.get(jobId)) {
        job.status = "aborted";
        job.error = "Generation cancelled by user.";
        job.updatedAt = Date.now();
        return;
      }
      const completedClips = job.clips.filter((c) => c.status === "completed" && c.clipId);
      const failedClips = job.clips.filter((c) => c.status === "failed");
      if (completedClips.length === 0) {
        const firstFail = failedClips[0];
        job.status = "failed";
        job.error = firstFail ? `Clip ${firstFail.clipIndex + 1}/${job.clips.length} (${firstFail.sceneTitle}) failed: ${firstFail.error}` : "No AI video clips completed.";
        job.updatedAt = Date.now();
        return;
      }
      if (failedClips.length > 0 || haltedOnPermanentError) {
        job.status = "partial";
        job.error = `${completedClips.length}/${job.clips.length} clip${completedClips.length === 1 ? "" : "s"} completed; ${failedClips.length} failed. Successful clips are preserved\u2014retry failed scenes or download individual clips/ZIP.`;
        job.updatedAt = Date.now();
        return;
      }
      const completedIds = completedClips.map((c) => c.clipId);
      if (completedIds.length === 1 || ffmpegAvailable) {
        job.status = "assembling";
        job.updatedAt = Date.now();
        const assembled = await assembleAiClipsOnServer({
          clipIds: completedIds,
          projectSlug: input.projectSlug,
          aspectRatio,
          resolution,
          engineLabel: `Google Gemini Omni (${OMNI_VIDEO_MODEL} \xB7 ${OMNI_API_VERSION})`
        });
        job.finalArtifact = assembled.artifact;
        job.assemblyMode = assembled.assemblyMode;
      }
      job.status = "completed";
      job.error = void 0;
      job.updatedAt = Date.now();
    } catch (err) {
      const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
      const completedClips = job.clips.filter((c) => c.status === "completed" && c.clipId);
      job.status = completedClips.length > 0 ? "partial" : "failed";
      job.error = classified.message;
      job.lastError = classified.detail;
      job.updatedAt = Date.now();
    }
  })();
  return job;
}
async function retryAiJobClip(params) {
  if (!params.costApproved) {
    const classified = classifyProviderError(
      Object.assign(new Error("Explicit user cost approval is required to retry a paid AI video clip."), {
        status: 400
      }),
      OMNI_INTERACTIONS_ENDPOINT
    );
    classified.code = "COST_APPROVAL_REQUIRED";
    throw classified;
  }
  const job = getFullAiVideoJob(params.jobId);
  const specBundle = aiJobClipSpecs.get(params.jobId);
  if (!job || !specBundle) {
    const err = Object.assign(new Error("AI video job not found or expired."), { status: 404 });
    throw classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
  }
  const rec = job.clips[params.clipIndex];
  const spec = specBundle.clips[params.clipIndex];
  if (!rec || !spec) {
    const err = Object.assign(new Error(`Invalid clip index ${params.clipIndex}.`), { status: 400 });
    throw classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
  }
  let prevInteractionId;
  if (spec.useChainedPreviousInteraction && params.clipIndex > 0) {
    for (let i = params.clipIndex - 1; i >= 0; i--) {
      if (job.clips[i]?.status === "completed" && job.clips[i]?.interactionId) {
        prevInteractionId = job.clips[i].interactionId;
        break;
      }
    }
  }
  rec.status = "generating";
  rec.error = void 0;
  rec.errorStatusCode = void 0;
  rec.errorCode = void 0;
  rec.troubleshooting = void 0;
  rec.startedAt = Date.now();
  job.updatedAt = Date.now();
  try {
    const result = await generateVeoClip({
      prompt: spec.prompt,
      durationSec: rec.durationSec,
      aspectRatio: job.aspectRatio,
      resolution: job.resolution,
      referenceImageDataUrls: spec.referenceImageDataUrls,
      store: true,
      previousInteractionId: prevInteractionId,
      projectSlug: `${specBundle.projectSlug || "website"}-scene-${String(params.clipIndex + 1).padStart(2, "0")}`,
      costApproved: true
    });
    rec.status = "completed";
    rec.clipId = result.clipId;
    rec.clipUrl = result.clipUrl;
    rec.interactionId = result.interactionId;
    rec.mimeType = result.mimeType;
    rec.sizeBytes = result.sizeBytes;
    rec.probe = result.probe;
    rec.completedAt = Date.now();
    job.lastError = null;
    const remainingIncomplete = job.clips.filter((c) => c.status !== "completed");
    if (remainingIncomplete.length === 0) {
      const ffmpegAvailable = await isFfmpegAvailable();
      job.ffmpegAvailable = ffmpegAvailable;
      const completedIds = job.clips.map((c) => c.clipId).filter((id) => Boolean(id));
      if (completedIds.length === 1 || ffmpegAvailable) {
        const assembled = await assembleAiClipsOnServer({
          clipIds: completedIds,
          projectSlug: specBundle.projectSlug,
          aspectRatio: job.aspectRatio,
          resolution: job.resolution,
          engineLabel: `Google Gemini Omni (${OMNI_VIDEO_MODEL} \xB7 ${OMNI_API_VERSION})`
        });
        job.finalArtifact = assembled.artifact;
        job.assemblyMode = assembled.assemblyMode;
      }
      job.status = "completed";
      job.error = void 0;
    } else {
      const completedCount = job.clips.filter((c) => c.status === "completed").length;
      job.status = completedCount > 0 ? "partial" : "failed";
      job.error = `${completedCount}/${job.clips.length} clips completed. Retry remaining clips or download completed clips.`;
    }
    job.updatedAt = Date.now();
    return job;
  } catch (err) {
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    rec.status = "failed";
    rec.error = classified.message;
    rec.errorStatusCode = classified.statusCode;
    rec.errorCode = classified.code;
    rec.troubleshooting = classified.troubleshooting;
    rec.retryable = classified.retryable;
    rec.completedAt = Date.now();
    job.lastError = classified.detail;
    const completedCount = job.clips.filter((c) => c.status === "completed").length;
    job.status = completedCount > 0 ? "partial" : "failed";
    job.error = `Retry for Clip ${params.clipIndex + 1} (${rec.sceneTitle}) failed: ${classified.message}`;
    job.updatedAt = Date.now();
    throw classified;
  }
}
function getFullAiVideoJob(jobId) {
  pruneExpiredVeoClips();
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return null;
  return aiFullVideoJobs.get(jobId) || null;
}
function abortFullAiVideoJob(jobId) {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return false;
  if (!aiFullVideoJobs.has(jobId)) return false;
  aiJobAbortFlags.set(jobId, true);
  const job = aiFullVideoJobs.get(jobId);
  if (job && (job.status === "queued" || job.status === "generating" || job.status === "assembling")) {
    const completedCount = job.clips.filter((c) => c.status === "completed").length;
    job.status = completedCount > 0 ? "partial" : "aborted";
    job.error = completedCount > 0 ? `Generation stopped by user. ${completedCount} completed clip${completedCount === 1 ? "" : "s"} preserved.` : "Generation cancelled by user.";
    job.updatedAt = Date.now();
  }
  return true;
}

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path4.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var RATE_LIMIT_PER_MIN = Math.max(
  1,
  Math.round(Number(process.env.CAPTURE_RATE_LIMIT_PER_MIN || 10)) || 10
);
var ipRateMap = /* @__PURE__ */ new Map();
function captureRateLimiter(req, res, next) {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const entry = ipRateMap.get(clientIp);
  if (!entry || now > entry.resetAt) {
    ipRateMap.set(clientIp, { count: 1, resetAt: now + 6e4 });
    next();
    return;
  }
  if (entry.count >= RATE_LIMIT_PER_MIN) {
    res.status(429).json({
      error: "Too many capture requests. Please wait a minute before trying again, or upload screenshots manually.",
      code: "RATE_LIMITED"
    });
    return;
  }
  entry.count += 1;
  next();
}
async function createApp() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set("trust proxy", 1);
  app.use("/api/video/render", express.json({ limit: "45mb" }));
  app.use("/api/video/ai", express.json({ limit: "45mb" }));
  app.use("/api/video/veo/generate", express.json({ limit: "20mb" }));
  app.use("/api/video/audio/upload", express.raw({ type: ["audio/*", "application/octet-stream"], limit: "25mb" }));
  app.use(express.json({ limit: "2mb" }));
  app.use("/api", (req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", process.env.ALLOWED_ORIGIN || "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Range, X-Audio-Filename");
    res.setHeader(
      "Access-Control-Expose-Headers",
      "Content-Length, Content-Range, Content-Type, Content-Disposition, Accept-Ranges, X-Video-Total-Bytes"
    );
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.get("/api/health", async (_req, res) => {
    const chromiumPath = discoverChromiumExecutable();
    const ffmpegAvailable = await isFfmpegAvailable();
    const veoCapabilities = await getVeoCapabilities();
    res.json({
      status: "ok",
      chromiumAvailable: Boolean(chromiumPath),
      ffmpegAvailable,
      captureDefaults: {
        maxConcurrency: CAPTURE_RUNTIME_DEFAULTS.maxConcurrency,
        rateLimitPerMin: RATE_LIMIT_PER_MIN,
        timeoutMs: CAPTURE_RUNTIME_DEFAULTS.timeoutMs
      },
      veoCapabilities,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.get("/api/video/remotion-capabilities", async (_req, res) => {
    const chromiumPath = discoverChromiumExecutable();
    const ffmpegAvailable = await isFfmpegAvailable();
    const serverRendererInstalled = fs4.existsSync(
      path4.resolve(__dirname, "node_modules/@remotion/renderer")
    );
    const bundlerInstalled = fs4.existsSync(
      path4.resolve(__dirname, "node_modules/@remotion/bundler")
    );
    const serverSupported = Boolean(
      serverRendererInstalled && bundlerInstalled && chromiumPath && ffmpegAvailable
    );
    res.json({
      remotionBrowserSupported: true,
      remotionServerSupported: serverSupported,
      legacyFfmpegSupported: ffmpegAvailable,
      chromiumAvailable: Boolean(chromiumPath),
      ffmpegAvailable,
      serverReason: serverSupported ? "Remotion Node.js SSR renderer available on server." : "Server-side @remotion/renderer + Webpack bundler is disabled in the Google AI Studio gVisor preview runtime to avoid heavy headless-browser bundling overhead. Use Remotion Browser Renderer (WebCodecs) for native MP4 rendering, or Legacy FFmpeg Server as fallback."
    });
  });
  app.get("/api/capture", (_req, res) => {
    const chromiumPath = discoverChromiumExecutable();
    res.json({
      available: true,
      chromiumAvailable: Boolean(chromiumPath),
      mode: "same-origin-integrated-server",
      endpoints: {
        capture: "/api/capture",
        start: "/api/capture/start",
        status: "/api/capture/status/:jobId"
      },
      defaults: {
        maxConcurrency: CAPTURE_RUNTIME_DEFAULTS.maxConcurrency,
        rateLimitPerMin: RATE_LIMIT_PER_MIN,
        timeoutMs: CAPTURE_RUNTIME_DEFAULTS.timeoutMs
      }
    });
  });
  const handleStartCapture = async (req, res) => {
    try {
      const body = req.body || {};
      if (!body.url || typeof body.url !== "string") {
        res.status(400).json({ error: "Please provide a valid website URL.", code: "MISSING_URL" });
        return;
      }
      const allowedDevices = /* @__PURE__ */ new Set(["desktop", "laptop", "tablet", "smartphone"]);
      const devices = Array.isArray(body.devices) ? body.devices.filter((d) => allowedDevices.has(d)) : void 0;
      const job = await startCaptureJob({
        url: body.url,
        devices,
        viewports: body.viewports,
        delayMs: body.delayMs,
        fullPage: body.fullPage,
        captureMode: body.captureMode,
        maxSegmentHeight: body.maxSegmentHeight,
        maxFullPageHeight: body.maxFullPageHeight,
        deviceScaleFactor: body.deviceScaleFactor === 2 ? 2 : body.deviceScaleFactor === 1 ? 1 : void 0
      });
      res.status(202).json(job);
    } catch (err) {
      if (err instanceof UrlValidationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const message = err instanceof Error ? err.message : "Unable to start capture job.";
      res.status(500).json({ error: message, code: "SERVER_ERROR" });
    }
  };
  app.post("/api/capture", captureRateLimiter, handleStartCapture);
  app.post("/api/capture/start", captureRateLimiter, handleStartCapture);
  app.get("/api/capture/status/:jobId", (req, res) => {
    const job = getCaptureJobStatus(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "Capture job expired or not found.", code: "JOB_NOT_FOUND" });
      return;
    }
    res.json(job);
  });
  app.post("/api/video/analyze", captureRateLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      if (!body.url || typeof body.url !== "string") {
        res.status(400).json({ error: "Please provide a valid website URL to analyze." });
        return;
      }
      const analysis = await analyzeWebsiteForVideo(body.url);
      res.json({ analysis });
    } catch (err) {
      if (err instanceof UrlValidationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const message = err instanceof Error ? err.message : "Website analysis failed.";
      res.status(500).json({ error: message });
    }
  });
  app.post("/api/video/storyboard", async (req, res) => {
    try {
      const body = req.body || {};
      if (!body.analysis || !body.stylePreset) {
        res.status(400).json({ error: "Website analysis and video style preset are required." });
        return;
      }
      const result = await generateGeminiStoryboard({
        analysis: body.analysis,
        stylePreset: body.stylePreset,
        targetDurationSec: Number(body.targetDurationSec) || 30,
        sceneCount: typeof body.sceneCount === "number" ? body.sceneCount : void 0,
        customInstructions: typeof body.customInstructions === "string" ? body.customInstructions : void 0,
        generationMode: body.generationMode,
        creativeLevel: body.creativeLevel,
        creativeSeed: typeof body.creativeSeed === "number" ? body.creativeSeed : void 0,
        language: body.language,
        previousComponents: Array.isArray(body.previousComponents) ? body.previousComponents : void 0
      });
      if (!result) {
        res.json({ scenes: null, concept: null, source: "deterministic" });
        return;
      }
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Storyboard generation failed.";
      res.status(500).json({ error: message });
    }
  });
  app.post("/api/video/regenerate-scene", async (req, res) => {
    try {
      const body = req.body || {};
      if (!body.analysis || !body.scene || !body.stylePreset) {
        res.status(400).json({ error: "Website analysis, scene, and stylePreset are required." });
        return;
      }
      const updated = await regenerateSingleSceneWithGemini({
        analysis: body.analysis,
        scene: body.scene,
        stylePreset: body.stylePreset,
        creativePrompt: typeof body.creativePrompt === "string" ? body.creativePrompt : void 0,
        language: body.language
      });
      if (!updated) {
        res.json({ scene: null, source: "deterministic" });
        return;
      }
      res.json({ scene: updated, source: "gemini" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Scene regeneration failed.";
      res.status(500).json({ error: message });
    }
  });
  const serveBinaryVideoFile = (req, res, file) => {
    const download = req.query.download === "1";
    res.setHeader(
      "Content-Disposition",
      `${download ? "attachment" : "inline"}; filename="${file.filename}"`
    );
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("Content-Encoding", "identity");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Video-Total-Bytes", String(file.sizeBytes));
    const streamRange = (start, end, partial) => {
      const clampedEnd = Math.min(file.sizeBytes - 1, end);
      if (!Number.isFinite(start) || !Number.isFinite(clampedEnd) || start < 0 || start > clampedEnd || start >= file.sizeBytes) {
        res.setHeader("Content-Range", `bytes */${file.sizeBytes}`);
        res.status(416).end();
        return;
      }
      const chunkLen = clampedEnd - start + 1;
      if (partial) {
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${clampedEnd}/${file.sizeBytes}`);
      } else {
        res.status(200);
      }
      res.setHeader("Content-Length", String(chunkLen));
      const stream = fs4.createReadStream(file.filePath, { start, end: clampedEnd });
      stream.on("error", () => {
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to read video file." });
        } else {
          res.destroy();
        }
      });
      res.on("close", () => {
        stream.destroy();
      });
      stream.pipe(res);
    };
    if (req.query.start !== void 0 || req.query.end !== void 0) {
      const qStart = Number(req.query.start ?? 0);
      const qEnd = req.query.end !== void 0 ? Number(req.query.end) : file.sizeBytes - 1;
      streamRange(qStart, qEnd, true);
      return;
    }
    const range = req.headers.range;
    if (range) {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      if (!match || !match[1] && !match[2]) {
        res.setHeader("Content-Range", `bytes */${file.sizeBytes}`);
        res.status(416).end();
        return;
      }
      const start = match[1] ? Number(match[1]) : Math.max(0, file.sizeBytes - Number(match[2]));
      const end = match[1] ? match[2] ? Math.min(file.sizeBytes - 1, Number(match[2])) : file.sizeBytes - 1 : file.sizeBytes - 1;
      streamRange(start, end, true);
      return;
    }
    streamRange(0, file.sizeBytes - 1, false);
  };
  const sendProviderErrorResponse = (res, err, fallbackMessage) => {
    const typed = err;
    const statusCode = typeof typed.statusCode === "number" && typed.statusCode >= 400 && typed.statusCode <= 599 ? typed.statusCode : 500;
    res.status(statusCode).json({
      error: typed.message || fallbackMessage,
      code: typed.code || "PROVIDER_API_ERROR",
      statusCode,
      troubleshooting: typed.troubleshooting,
      retryable: Boolean(typed.retryable),
      detail: typed.detail
    });
  };
  app.get("/api/video/veo/capabilities", async (_req, res) => {
    res.json(await getVeoCapabilities());
  });
  app.get("/api/video/ai/diagnostics", async (req, res) => {
    try {
      const diagnostics = req.query.verify === "1" ? await verifyGeminiOmniAccess() : await getProviderDiagnosticsSnapshot();
      res.json(diagnostics);
    } catch (err) {
      sendProviderErrorResponse(res, err, "Failed to read Gemini Omni provider diagnostics.");
    }
  });
  app.post("/api/video/ai/verify-access", async (_req, res) => {
    try {
      const diagnostics = await verifyGeminiOmniAccess();
      res.json(diagnostics);
    } catch (err) {
      sendProviderErrorResponse(res, err, "Failed to verify Gemini Omni v1beta access.");
    }
  });
  app.post("/api/video/ai/test-clip", captureRateLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      const result = await runGeminiOmniTestClip({
        prompt: typeof body.prompt === "string" ? body.prompt : void 0,
        referenceImageDataUrl: typeof body.referenceImageDataUrl === "string" ? body.referenceImageDataUrl : void 0,
        projectSlug: typeof body.projectSlug === "string" ? body.projectSlug : void 0,
        costApproved: body.costApproved === true
      });
      res.json(result);
    } catch (err) {
      sendProviderErrorResponse(res, err, "Gemini Omni single-clip API test failed.");
    }
  });
  app.post("/api/video/veo/generate", captureRateLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      const result = await generateVeoClip({
        prompt: String(body.prompt || ""),
        durationSec: Number(body.durationSec) || 6,
        aspectRatio: body.aspectRatio === "9:16" ? "9:16" : "16:9",
        resolution: body.resolution === "4k" ? "4k" : body.resolution === "1080p" ? "1080p" : "720p",
        referenceImageDataUrl: typeof body.referenceImageDataUrl === "string" ? body.referenceImageDataUrl : void 0,
        referenceImageDataUrls: Array.isArray(body.referenceImageDataUrls) ? body.referenceImageDataUrls.filter((u) => typeof u === "string") : void 0,
        store: body.store === true,
        previousInteractionId: typeof body.previousInteractionId === "string" ? body.previousInteractionId : void 0,
        projectSlug: typeof body.projectSlug === "string" ? body.projectSlug : void 0,
        costApproved: body.costApproved === true
      });
      res.json(result);
    } catch (err) {
      sendProviderErrorResponse(res, err, "Google Gemini Omni video generation failed.");
    }
  });
  app.post("/api/video/ai/generate-full", captureRateLimiter, (req, res) => {
    try {
      const body = req.body || {};
      const job = startFullAiVideoJob({
        engine: body.engine === "google-veo" ? "google-veo" : "gemini-omni",
        aspectRatio: body.aspectRatio === "9:16" ? "9:16" : "16:9",
        resolution: body.resolution === "4k" ? "4k" : body.resolution === "1080p" ? "1080p" : "720p",
        targetDurationSec: Number(body.targetDurationSec) || 30,
        projectSlug: typeof body.projectSlug === "string" ? body.projectSlug : void 0,
        costApproved: body.costApproved === true,
        clips: Array.isArray(body.clips) ? body.clips : []
      });
      res.status(202).json(job);
    } catch (err) {
      sendProviderErrorResponse(res, err, "Unable to start Gemini Omni video generation job.");
    }
  });
  app.get("/api/video/ai/job/:jobId", (req, res) => {
    const job = getFullAiVideoJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "AI video job not found or expired." });
      return;
    }
    res.json(job);
  });
  app.post("/api/video/ai/job/:jobId/retry-clip/:clipIndex", captureRateLimiter, async (req, res) => {
    try {
      const clipIndex = Number(req.params.clipIndex);
      const body = req.body || {};
      if (!Number.isInteger(clipIndex) || clipIndex < 0) {
        res.status(400).json({ error: "Invalid clip index.", code: "INVALID_CLIP_INDEX" });
        return;
      }
      const job = await retryAiJobClip({
        jobId: req.params.jobId,
        clipIndex,
        costApproved: body.costApproved === true
      });
      res.json(job);
    } catch (err) {
      sendProviderErrorResponse(res, err, "Failed to retry scene clip.");
    }
  });
  app.post("/api/video/ai/job/:jobId/abort", (req, res) => {
    const ok = abortFullAiVideoJob(req.params.jobId);
    res.json({ ok });
  });
  app.post("/api/video/ai/assemble", async (req, res) => {
    try {
      const body = req.body || {};
      const result = await assembleAiClipsOnServer({
        clipIds: Array.isArray(body.clipIds) ? body.clipIds.filter((c) => typeof c === "string") : [],
        projectSlug: typeof body.projectSlug === "string" ? body.projectSlug : void 0,
        aspectRatio: body.aspectRatio === "9:16" ? "9:16" : "16:9",
        resolution: body.resolution === "4k" ? "4k" : body.resolution === "1080p" ? "1080p" : "720p",
        engineLabel: typeof body.engineLabel === "string" ? body.engineLabel : void 0
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to assemble AI video clips.";
      res.status(400).json({ error: message });
    }
  });
  app.head("/api/video/ai/clip/:clipId", (req, res) => {
    const file = getAiVideoClipFile(req.params.clipId);
    if (!file) {
      res.status(404).end();
      return;
    }
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Length", String(file.sizeBytes));
    res.setHeader("X-Video-Total-Bytes", String(file.sizeBytes));
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("Content-Encoding", "identity");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.status(200).end();
  });
  app.get("/api/video/ai/clip/:clipId", (req, res) => {
    const file = getAiVideoClipFile(req.params.clipId);
    if (!file) {
      res.status(404).json({ error: "AI video clip not found or expired.", code: "VIDEO_NOT_FOUND" });
      return;
    }
    serveBinaryVideoFile(req, res, file);
  });
  app.get("/api/video/veo/clip/:clipId", (req, res) => {
    const file = getAiVideoClipFile(req.params.clipId);
    if (!file) {
      res.status(404).json({ error: "Veo clip not found or expired." });
      return;
    }
    serveBinaryVideoFile(req, res, file);
  });
  app.post("/api/video/audio/upload", (req, res) => {
    try {
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const mimeType = String(req.headers["content-type"] || "audio/mpeg");
      const originalName = decodeURIComponent(
        String(req.headers["x-audio-filename"] || "soundtrack.mp3")
      );
      const stored = storeUploadedAudio({ buffer: buf, mimeType, originalName });
      res.json(stored);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Audio upload failed.";
      res.status(400).json({ error: message });
    }
  });
  app.post("/api/video/render/start", async (req, res) => {
    try {
      const ffmpegOk = await isFfmpegAvailable();
      if (!ffmpegOk) {
        res.status(503).json({ error: "FFmpeg is not available on the rendering server." });
        return;
      }
      const body = req.body || {};
      const session = startVideoRenderSession({
        width: Number(body.width) || 1920,
        height: Number(body.height) || 1080,
        fps: Number(body.fps) || 30,
        format: body.format === "webm" ? "webm" : "mp4",
        totalFrames: Number(body.totalFrames) || 300,
        projectSlug: typeof body.projectSlug === "string" ? body.projectSlug : void 0,
        audioId: typeof body.audioId === "string" ? body.audioId : null,
        audioVolume: typeof body.audioVolume === "number" ? body.audioVolume : 0.65,
        sfxEnabled: body.sfxEnabled === true
      });
      res.status(201).json(session);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to start video render session.";
      res.status(400).json({ error: message });
    }
  });
  app.post("/api/video/render/:jobId/frames", async (req, res) => {
    try {
      const body = req.body || {};
      if (!Array.isArray(body.frames) || body.frames.length === 0) {
        res.status(400).json({ error: "Missing frames array." });
        return;
      }
      const buffers = body.frames.map((b64) => {
        const clean = typeof b64 === "string" ? b64.replace(/^data:image\/jpeg;base64,/, "") : "";
        return Buffer.from(clean, "base64");
      });
      const progress = await appendFramesToRenderSession(req.params.jobId, buffers);
      res.json(progress);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to append rendered frames.";
      res.status(400).json({ error: message });
    }
  });
  app.post("/api/video/render/:jobId/finalize", async (req, res) => {
    try {
      const artifact = await finalizeVideoRenderSession(req.params.jobId);
      res.json(artifact);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to finalize rendered video.";
      res.status(500).json({ error: message });
    }
  });
  app.post("/api/video/render/:jobId/abort", (req, res) => {
    abortVideoRenderSession(req.params.jobId);
    res.json({ ok: true });
  });
  app.delete("/api/video/render/:jobId", (req, res) => {
    const removed = deleteRenderedVideoSession(req.params.jobId);
    res.json({ ok: true, removed });
  });
  app.head("/api/video/render/:jobId/file", (req, res) => {
    const file = getRenderedVideoFile(req.params.jobId);
    if (!file) {
      res.status(404).end();
      return;
    }
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Length", String(file.sizeBytes));
    res.setHeader("X-Video-Total-Bytes", String(file.sizeBytes));
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("Content-Encoding", "identity");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.status(200).end();
  });
  app.get("/api/video/render/:jobId/file", (req, res) => {
    const file = getRenderedVideoFile(req.params.jobId);
    if (!file) {
      res.status(404).json({ error: "Rendered video file not found or expired.", code: "VIDEO_NOT_FOUND" });
      return;
    }
    const download = req.query.download === "1";
    res.setHeader(
      "Content-Disposition",
      `${download ? "attachment" : "inline"}; filename="${file.filename}"`
    );
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("Content-Encoding", "identity");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Video-Total-Bytes", String(file.sizeBytes));
    const streamRange = (start, end, partial) => {
      const clampedEnd = Math.min(file.sizeBytes - 1, end);
      if (!Number.isFinite(start) || !Number.isFinite(clampedEnd) || start < 0 || start > clampedEnd || start >= file.sizeBytes) {
        res.setHeader("Content-Range", `bytes */${file.sizeBytes}`);
        res.status(416).end();
        return;
      }
      const chunkLen = clampedEnd - start + 1;
      if (partial) {
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${clampedEnd}/${file.sizeBytes}`);
      } else {
        res.status(200);
      }
      res.setHeader("Content-Length", String(chunkLen));
      const stream = fs4.createReadStream(file.filePath, { start, end: clampedEnd });
      stream.on("error", () => {
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to read rendered video file." });
        } else {
          res.destroy();
        }
      });
      res.on("close", () => {
        stream.destroy();
      });
      stream.pipe(res);
    };
    if (req.query.start !== void 0 || req.query.end !== void 0) {
      const qStart = Number(req.query.start ?? 0);
      const qEnd = req.query.end !== void 0 ? Number(req.query.end) : file.sizeBytes - 1;
      streamRange(qStart, qEnd, true);
      return;
    }
    const range = req.headers.range;
    if (range) {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      if (!match || !match[1] && !match[2]) {
        res.setHeader("Content-Range", `bytes */${file.sizeBytes}`);
        res.status(416).end();
        return;
      }
      const start = match[1] ? Number(match[1]) : Math.max(0, file.sizeBytes - Number(match[2]));
      const end = match[1] ? match[2] ? Math.min(file.sizeBytes - 1, Number(match[2])) : file.sizeBytes - 1 : file.sizeBytes - 1;
      streamRange(start, end, true);
      return;
    }
    streamRange(0, file.sizeBytes - 1, false);
  });
  if (process.env.NODE_ENV !== "production") {
    const hmrDisabled = process.env.DISABLE_HMR === "true";
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer }
      },
      appType: "spa"
    });
    if (hmrDisabled) {
      app.get("/@vite/client", (_req, res) => {
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path4.resolve(__dirname, "dist");
    if (fs4.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path4.join(distPath, "index.html"));
      });
    }
  }
  return httpServer;
}
createApp().then((httpServer) => {
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Mockup Studio server listening on http://localhost:${PORT}`);
  });
}).catch((err) => {
  console.error("Failed to start Mockup Studio server:", err);
  process.exit(1);
});
