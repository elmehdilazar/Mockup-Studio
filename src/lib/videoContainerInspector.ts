import type { VideoFormat } from '../types/video';

export interface Mp4TopLevelBox {
  type: string;
  offset: number;
  size: number;
}

export interface BinaryContainerInspection {
  valid: boolean;
  detectedPayloadKind: 'mp4' | 'webm' | 'html' | 'json' | 'empty' | 'unknown';
  boxes: string[];
  hasFtyp: boolean;
  hasMoov: boolean;
  hasMdat: boolean;
  truncated: boolean;
  reason?: string;
}

function readAscii4(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

/**
 * Inspects the first 128 bytes to catch HTML error/auth pages or JSON responses
 * mistakenly served for a binary video endpoint.
 */
export function detectTextErrorPayload(bytes: Uint8Array): 'html' | 'json' | null {
  const sampleLen = Math.min(bytes.byteLength, 128);
  let start = 0;
  while (
    start < sampleLen &&
    (bytes[start] === 0x20 ||
      bytes[start] === 0x09 ||
      bytes[start] === 0x0a ||
      bytes[start] === 0x0d ||
      bytes[start] === 0xef ||
      bytes[start] === 0xbb ||
      bytes[start] === 0xbf)
  ) {
    start += 1;
  }
  if (start >= sampleLen) return null;

  const first = bytes[start];
  if (first === 0x3c /* '<' */) {
    let snippet = '';
    for (let i = start; i < sampleLen; i++) {
      snippet += String.fromCharCode(bytes[i]);
    }
    const lower = snippet.toLowerCase();
    if (
      lower.startsWith('<!doctype') ||
      lower.startsWith('<html') ||
      lower.startsWith('<head') ||
      lower.startsWith('<body') ||
      lower.startsWith('<?xml') ||
      lower.startsWith('<script')
    ) {
      return 'html';
    }
  }
  if (first === 0x7b /* '{' */ || first === 0x5b /* '[' */) {
    let snippet = '';
    for (let i = start; i < sampleLen; i++) {
      snippet += String.fromCharCode(bytes[i]);
    }
    if (snippet.includes('"error"') || snippet.includes('"status"') || snippet.includes('"code"')) {
      return 'json';
    }
  }
  return null;
}

/**
 * Parses top-level ISO Base Media File Format (MP4) boxes strictly honoring
 * Uint8Array byteOffset and byteLength.
 */
export function parseMp4TopLevelBoxes(bytes: Uint8Array): {
  boxes: Mp4TopLevelBox[];
  truncated: boolean;
} {
  const boxes: Mp4TopLevelBox[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  let truncated = false;
  const maxBoxes = 256;

  while (offset + 8 <= bytes.byteLength && boxes.length < maxBoxes) {
    const rawSize = view.getUint32(offset, false);
    const type = readAscii4(bytes, offset + 4);

    // Printable ASCII 4CC check
    const validFourCC = /^[\x20-\x7e]{4}$/.test(type);
    if (!validFourCC) {
      truncated = true;
      break;
    }

    let boxSize = rawSize;
    let headerSize = 8;

    if (rawSize === 1) {
      // 64-bit extended size
      if (offset + 16 > bytes.byteLength) {
        truncated = true;
        break;
      }
      const hi = view.getUint32(offset + 8, false);
      const lo = view.getUint32(offset + 12, false);
      boxSize = hi * 4294967296 + lo;
      headerSize = 16;
    } else if (rawSize === 0) {
      // Box extends to end of file
      boxSize = bytes.byteLength - offset;
    }

    if (boxSize < headerSize) {
      truncated = true;
      break;
    }

    if (offset + boxSize > bytes.byteLength) {
      boxes.push({ type, offset, size: boxSize });
      truncated = true;
      break;
    }

    boxes.push({ type, offset, size: boxSize });
    offset += boxSize;
  }

  if (offset < bytes.byteLength && bytes.byteLength - offset < 8) {
    truncated = true;
  }

  return { boxes, truncated };
}

/**
 * Validates binary video bytes for MP4 or WebM container integrity.
 * Explicitly rejects HTML/JSON error pages, empty/truncated payloads, and missing moov/mdat atoms.
 */
export function inspectVideoBinaryBytes(
  bytes: Uint8Array,
  format: VideoFormat,
  minSizeBytes = 1024
): BinaryContainerInspection {
  if (!bytes || bytes.byteLength === 0) {
    return {
      valid: false,
      detectedPayloadKind: 'empty',
      boxes: [],
      hasFtyp: false,
      hasMoov: false,
      hasMdat: false,
      truncated: true,
      reason: 'Video payload is empty (0 bytes).',
    };
  }

  const textPayload = detectTextErrorPayload(bytes);
  if (textPayload === 'html') {
    return {
      valid: false,
      detectedPayloadKind: 'html',
      boxes: [],
      hasFtyp: false,
      hasMoov: false,
      hasMdat: false,
      truncated: true,
      reason:
        'Received an HTML page instead of binary video data (likely an authentication redirect or proxy error).',
    };
  }
  if (textPayload === 'json') {
    return {
      valid: false,
      detectedPayloadKind: 'json',
      boxes: [],
      hasFtyp: false,
      hasMoov: false,
      hasMdat: false,
      truncated: true,
      reason: 'Received a JSON error response instead of binary video data.',
    };
  }

  if (bytes.byteLength < minSizeBytes) {
    return {
      valid: false,
      detectedPayloadKind: 'unknown',
      boxes: [],
      hasFtyp: false,
      hasMoov: false,
      hasMdat: false,
      truncated: true,
      reason: `Video binary is unexpectedly small (${bytes.byteLength} bytes).`,
    };
  }

  if (format === 'webm') {
    const isEbml =
      bytes.byteLength >= 4 &&
      bytes[0] === 0x1a &&
      bytes[1] === 0x45 &&
      bytes[2] === 0xdf &&
      bytes[3] === 0xa3;
    return {
      valid: isEbml,
      detectedPayloadKind: isEbml ? 'webm' : 'unknown',
      boxes: isEbml ? ['EBML'] : [],
      hasFtyp: false,
      hasMoov: false,
      hasMdat: false,
      truncated: !isEbml,
      reason: isEbml ? undefined : 'Missing WebM EBML container header.',
    };
  }

  // MP4 ISO BMFF structural check
  const { boxes, truncated } = parseMp4TopLevelBoxes(bytes);
  const boxTypes = boxes.map((b) => b.type);
  const hasFtyp = boxTypes[0] === 'ftyp' || boxTypes.includes('ftyp');
  const hasMoov = boxTypes.includes('moov');
  const hasMdat = boxTypes.includes('mdat');

  if (!hasFtyp) {
    return {
      valid: false,
      detectedPayloadKind: 'unknown',
      boxes: boxTypes,
      hasFtyp: false,
      hasMoov,
      hasMdat,
      truncated: true,
      reason: 'Missing MP4 ftyp file type header.',
    };
  }

  if (!hasMoov || !hasMdat) {
    return {
      valid: false,
      detectedPayloadKind: 'mp4',
      boxes: boxTypes,
      hasFtyp,
      hasMoov,
      hasMdat,
      truncated: true,
      reason: !hasMoov
        ? 'MP4 container is missing the moov metadata atom (incomplete finalization).'
        : 'MP4 container is missing the mdat media data atom.',
    };
  }

  if (truncated) {
    return {
      valid: false,
      detectedPayloadKind: 'mp4',
      boxes: boxTypes,
      hasFtyp,
      hasMoov,
      hasMdat,
      truncated: true,
      reason: 'MP4 top-level box structure is truncated before EOF.',
    };
  }

  return {
    valid: true,
    detectedPayloadKind: 'mp4',
    boxes: boxTypes,
    hasFtyp,
    hasMoov,
    hasMdat,
    truncated: false,
  };
}
