import QRCode from 'qrcode';

/**
 * One QR matrix is the single source of truth for the whole diorama.
 * `dark[r * size + c]` is 1 for a dark module; `kind` says which part of the
 * symbol a module belongs to, so the scene can style finder / alignment
 * patterns without ever changing which modules are dark.
 */
export const KIND = {
  DATA: 0,
  FINDER: 1,
  SEPARATOR: 2,
  TIMING: 3,
  ALIGNMENT: 4,
  FORMAT: 5, // format info, version info and the fixed dark module
} as const;
export type ModuleKind = (typeof KIND)[keyof typeof KIND];

export type EcLevel = 'L' | 'M' | 'Q' | 'H';

export interface QRMatrix {
  text: string;
  size: number;
  version: number;
  ecLevel: EcLevel;
  mask: number;
  dark: Uint8Array;
  kind: Uint8Array;
}

/** Quartile error correction: survives the voxel gaps and real-world glare. */
export const EC_LEVEL: EcLevel = 'Q';
/** Never smaller than version 3, so every tree has an alignment pattern and a full crown. */
export const MIN_VERSION = 3;

export function alignmentCenters(version: number): number[] {
  if (version < 2) return [];
  const size = version * 4 + 17;
  const count = Math.floor(version / 7) + 2;
  const interval = size === 145 ? 26 : Math.ceil((size - 13) / (2 * count - 2)) * 2;
  const pos = [size - 7];
  for (let i = 1; i < count - 1; i++) pos[i] = pos[i - 1] - interval;
  pos.push(6);
  return pos.reverse();
}

export function encodeQR(text: string): QRMatrix {
  let qr = QRCode.create(text, { errorCorrectionLevel: EC_LEVEL });
  if (qr.version < MIN_VERSION) {
    qr = QRCode.create(text, { errorCorrectionLevel: EC_LEVEL, version: MIN_VERSION });
  }
  const size = qr.modules.size;
  const dark = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) dark[i] = qr.modules.data[i] ? 1 : 0;
  const kind = classify(size, qr.version, qr.modules.reservedBit);
  return {
    text,
    size,
    version: qr.version,
    ecLevel: EC_LEVEL,
    mask: Number(qr.maskPattern ?? 0),
    dark,
    kind,
  };
}

function classify(size: number, version: number, reserved: Uint8Array): Uint8Array {
  const kind = new Uint8Array(size * size);
  const inFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
  const inSeparator = (r: number, c: number) =>
    !inFinder(r, c) && ((r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8));

  const centers = alignmentCenters(version);
  const last = centers[centers.length - 1];
  const align: Array<[number, number]> = [];
  for (const r of centers) {
    for (const c of centers) {
      if ((r === 6 && c === 6) || (r === 6 && c === last) || (r === last && c === 6)) continue;
      align.push([r, c]);
    }
  }
  const inAlignment = (r: number, c: number) =>
    align.some(([ar, ac]) => Math.abs(ar - r) <= 2 && Math.abs(ac - c) <= 2);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const i = r * size + c;
      if (inFinder(r, c)) kind[i] = KIND.FINDER;
      else if (inSeparator(r, c)) kind[i] = KIND.SEPARATOR;
      else if (inAlignment(r, c)) kind[i] = KIND.ALIGNMENT;
      else if (r === 6 || c === 6) kind[i] = KIND.TIMING;
      else if (reserved[i]) kind[i] = KIND.FORMAT;
      else kind[i] = KIND.DATA;
    }
  }
  return kind;
}
