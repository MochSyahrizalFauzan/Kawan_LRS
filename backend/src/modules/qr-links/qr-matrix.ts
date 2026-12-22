import type { VersionSpec } from "./qr-galois.js";

export interface QrMatrixResult {
  readonly version: number;
  readonly size: number;
  readonly mask: number;
  readonly modules: readonly (readonly boolean[])[];
}

type SetFunctionModule = (r: number, c: number, dark: boolean) => void;

const TOP_LEFT_FORMAT_COORDS: ReadonlyArray<readonly [number, number]> = [
  [8, 0],
  [8, 1],
  [8, 2],
  [8, 3],
  [8, 4],
  [8, 5],
  [8, 7],
  [8, 8],
  [7, 8],
  [5, 8],
  [4, 8],
  [3, 8],
  [2, 8],
  [1, 8],
  [0, 8],
];

function computeFormatBitsM(mask: number): number {
  const data = mask & 0x7;
  let rem = data << 10;
  for (let i = 4; i >= 0; i -= 1) {
    if ((rem >>> (i + 10)) & 1) {
      rem ^= 0x537 << i;
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 5; i >= 0; i -= 1) {
    if ((rem >>> (i + 12)) & 1) {
      rem ^= 0x1f25 << i;
    }
  }
  return (version << 12) | rem;
}

function maskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function scoreLineRuns(getVal: (idx: number) => boolean, size: number): number {
  let penalty = 0;
  let runColor = getVal(0);
  let runLen = 1;
  for (let i = 1; i < size; i += 1) {
    const val = getVal(i);
    if (val === runColor) {
      runLen += 1;
      continue;
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
    runColor = val;
    runLen = 1;
  }
  if (runLen >= 5) penalty += 3 + (runLen - 5);
  return penalty;
}

function evaluatePenalty(modules: boolean[][], size: number): number {
  let penalty = 0;

  // Rule 1: 5+ same-color modules in a row/col
  for (let r = 0; r < size; r += 1) {
    penalty += scoreLineRuns((c) => modules[r]![c]!, size);
  }
  for (let c = 0; c < size; c += 1) {
    penalty += scoreLineRuns((r) => modules[r]![c]!, size);
  }

  // Rule 2: 2x2 same-color blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r]![c]!;
      if (modules[r]![c + 1] === v && modules[r + 1]![c] === v && modules[r + 1]![c + 1] === v) {
        penalty += 3;
      }
    }
  }

  // Rule 4: Balance of dark modules
  let darkCount = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r]![c]) darkCount += 1;
    }
  }
  const pct = (darkCount * 100) / (size * size);
  return penalty + Math.floor(Math.abs(pct - 50) / 5) * 10;
}

function drawFinderPattern(setFn: SetFunctionModule, top: number, left: number): void {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      setFn(top + dr, left + dc, inOuter && (isBorder || isCenter));
    }
  }
}

function drawSingleAlignment(setFn: SetFunctionModule, rCenter: number, cCenter: number): void {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFn(rCenter + dr, cCenter + dc, dist !== 1);
    }
  }
}

function drawFunctionPatterns(setFn: SetFunctionModule, spec: VersionSpec, size: number): void {
  drawFinderPattern(setFn, 0, 0);
  drawFinderPattern(setFn, 0, size - 7);
  drawFinderPattern(setFn, size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  for (const rCenter of spec.alignCenters) {
    for (const cCenter of spec.alignCenters) {
      const overlapsFinder =
        (rCenter < 9 && cCenter < 9) ||
        (rCenter < 9 && cCenter >= size - 8) ||
        (rCenter >= size - 8 && cCenter < 9);
      if (!overlapsFinder) drawSingleAlignment(setFn, rCenter, cCenter);
    }
  }

  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFn(8, i, false);
      setFn(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFn(8, size - 1 - i, false);
    setFn(size - 1 - i, 8, false);
  }
  setFn(size - 8, 8, true);

  if (spec.version < 7) return;
  const vBits = computeVersionBits(spec.version);
  for (let i = 0; i < 18; i += 1) {
    const dark = ((vBits >>> i) & 1) === 1;
    const a = Math.floor(i / 3);
    const b = size - 11 + (i % 3);
    setFn(b, a, dark);
    setFn(a, b, dark);
  }
}

function placeColumnPairBits(params: {
  readonly rightCol: number;
  readonly goingUp: boolean;
  readonly size: number;
  readonly isFunction: readonly (readonly boolean[])[];
  readonly baseModules: boolean[][];
  readonly allCodewords: Uint8Array;
  readonly totalBits: number;
  readonly startBitIndex: number;
}): number {
  let bitIndex = params.startBitIndex;
  for (let step = 0; step < params.size; step += 1) {
    const r = params.goingUp ? params.size - 1 - step : step;
    for (let dx = 0; dx < 2; dx += 1) {
      const c = params.rightCol - dx;
      if (params.isFunction[r]![c]) continue;
      const dark =
        bitIndex < params.totalBits
          ? ((params.allCodewords[bitIndex >>> 3]! >>> (7 - (bitIndex & 7))) & 1) === 1
          : false;
      if (bitIndex < params.totalBits) bitIndex += 1;
      params.baseModules[r]![c] = dark;
    }
  }
  return bitIndex;
}

function drawFormatBits(grid: boolean[][], size: number, mask: number): void {
  const fmt = computeFormatBitsM(mask);
  const bit = (pos: number) => ((fmt >>> pos) & 1) === 1;

  for (let i = 0; i < 15; i += 1) {
    const [r, c] = TOP_LEFT_FORMAT_COORDS[i]!;
    grid[r]![c] = bit(14 - i);
  }
  for (let i = 0; i < 7; i += 1) {
    grid[size - 1 - i]![8] = bit(14 - i);
  }
  for (let i = 0; i < 8; i += 1) {
    grid[8]![size - 8 + i] = bit(7 - i);
  }
}

export function buildQrMatrix(spec: VersionSpec, allCodewords: Uint8Array): QrMatrixResult {
  const size = 17 + 4 * spec.version;
  const isFunction: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const baseModules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  const setFn: SetFunctionModule = (r, c, dark) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    isFunction[r]![c] = true;
    baseModules[r]![c] = dark;
  };

  drawFunctionPatterns(setFn, spec, size);

  let bitIndex = 0;
  const totalBits = allCodewords.length * 8;
  let goingUp = true;
  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    bitIndex = placeColumnPairBits({
      rightCol,
      goingUp,
      size,
      isFunction,
      baseModules,
      allCodewords,
      totalBits,
      startBitIndex: bitIndex,
    });
    goingUp = !goingUp;
  }

  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules: boolean[][] = baseModules;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) => (isFunction[r]![c] ? val : maskCondition(mask, r, c) ? !val : val)),
    );
    drawFormatBits(candidate, size, mask);
    const penalty = evaluatePenalty(candidate, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  return {
    version: spec.version,
    size,
    mask: bestMask,
    modules: bestModules,
  };
}
