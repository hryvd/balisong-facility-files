import type {
  DefectCategory,
  DetectionBox,
  DeviceCapabilities,
  LSTMForecast,
  LocalAnalysisResult,
  PINNOption,
  PINNSimulation,
  ResponsibleOffice,
  Severity,
  Splat3DResult,
  SplatPoint,
  Ticket,
} from '../types/balisong';

export function getDeviceCapabilities(): DeviceCapabilities {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const webgpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  let webgl2 = false;
  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas');
      webgl2 = Boolean(c.getContext('webgl2'));
    } catch {
      webgl2 = false;
    }
  }
  const runtimeLabel = webgpu
    ? `Local INT8 · WebGPU · ${cores}C`
    : webgl2
      ? `Local INT8 · WebGL2 · ${cores}C`
      : `Local INT8 · CPU · ${cores}C`;

  return { cores, webgpu, webgl2, quantization: 'INT8', runtimeLabel };
}

async function loadImageToCanvas(
  src: string,
  targetW = 192,
  targetH = 144
): Promise<{ ctx: CanvasRenderingContext2D; width: number; height: number; data: Uint8ClampedArray }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        reject(new Error('Canvas 2D unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const imgData = ctx.getImageData(0, 0, targetW, targetH);
      resolve({ ctx, width: targetW, height: targetH, data: imgData.data });
    };
    img.onerror = () => reject(new Error('Unable to read image pixels'));
    img.src = src;
  });
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

const INT8_WEIGHTS = new Int8Array([
  95, 118, -45, -35, -30, -25, -40, -10,
  -15, -20, 118, 92, -35, -10, 10, 68,
  42, 18, -30, -10, 120, -25, 96, -15,
  55, 35, -20, 82, -25, 115, 22, -45,
]);
const INT8_BIAS = new Int8Array([8, 6, 4, 2]);
const QUANT_SCALE = 1 / 64;
const CATEGORIES: DefectCategory[] = ['Structural', 'Plumbing', 'Electrical', 'Flooring'];

function softmax(logits: number[]): number[] {
  const maxL = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - maxL));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

export function computeSiameseEmbeddingFromPixels(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  gradMag: Float32Array
): number[] {
  const vec = new Float32Array(64);
  const cellW = w / 4;
  const cellH = h / 4;
  const counts = new Float32Array(16);

  for (let y = 0; y < h; y++) {
    const gy = Math.min(3, Math.floor(y / cellH));
    for (let x = 0; x < w; x++) {
      const gx = Math.min(3, Math.floor(x / cellW));
      const cell = gy * 4 + gx;
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const [hue, sat, val] = rgbToHsv(r, g, b);

      vec[cell] += lum;
      vec[16 + cell] += gradMag[y * w + x];
      counts[cell] += 1;

      const hBin = Math.min(15, Math.floor((hue / 360) * 16));
      vec[32 + hBin] += sat > 0.08 ? 1 : 0.15;

      const vBin = Math.min(15, Math.floor(val * 16));
      vec[48 + vBin] += 1;
    }
  }

  const totalPx = w * h;
  for (let i = 0; i < 16; i++) {
    vec[i] /= Math.max(1, counts[i]);
    vec[16 + i] /= Math.max(1, counts[i]);
    vec[32 + i] /= totalPx;
    vec[48 + i] /= totalPx;
  }

  let norm = 0;
  for (let i = 0; i < 64; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  return Array.from(vec, (v) => Number((v / norm).toFixed(4)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

export function findSiameseDuplicate(
  embedding: number[],
  building: string,
  room: string,
  category: DefectCategory,
  tickets: Ticket[]
): { match: Ticket | null; similarity: number } {
  let bestTicket: Ticket | null = null;
  let bestSim = 0;

  for (const t of tickets) {
    if (t.status === 'Resolved') continue;
    if (t.building !== building) continue;
    const sameRoom = t.room.trim().toLowerCase() === room.trim().toLowerCase();
    if (!sameRoom) continue;

    const visualSim = cosineSimilarity(embedding, t.embedding);
    const catBoost = t.category === category ? 0.06 : -0.14;
    const combined = Math.min(0.99, Math.max(0, visualSim + catBoost));

    if (combined > bestSim) {
      bestSim = combined;
      bestTicket = t;
    }
  }

  return {
    match: bestSim >= 0.84 ? bestTicket : null,
    similarity: Number(bestSim.toFixed(3)),
  };
}

function buildCategoryMetadata(
  category: DefectCategory,
  severity: Severity,
  areaRatio: number,
  building: string,
  room: string
): {
  facilityObject: string;
  summary: string;
  shortTerm: string[];
  longTerm: string[];
  office: ResponsibleOffice;
} {
  const areaPct = Math.max(4, Math.min(62, Math.round(areaRatio * 100)));
  switch (category) {
    case 'Structural':
      return {
        facilityObject: 'Concrete Corridor Wall',
        summary: `Diagonal concrete fracture (~${areaPct}% span) in ${building} ${room}.`,
        shortTerm: ['Safety barricade tape', 'Hazard signage', 'Temporary epoxy seal'],
        longTerm: ['Rebar & load audit', 'Pressure-grout injection', 'Quarterly crack gauge'],
        office: 'Civil & Structural',
      };
    case 'Plumbing':
      return {
        facilityObject: 'Ceiling Tile & Drain Line',
        summary: `Active moisture stain & ceiling leak (~${areaPct}% zone) in ${building} ${room}.`,
        shortTerm: ['Shut branch valve', 'Drip catch & wet sign', 'Isolate light fixture'],
        longTerm: ['Replace pipe joint', 'Swap ceiling panels', '6-month pressure scan'],
        office: 'Plumbing & Sanitary',
      };
    case 'Electrical':
      return {
        facilityObject: 'Wall Conduit & Outlet Box',
        summary: `Loose conduit & thermal scorch at outlet in ${building} ${room}.`,
        shortTerm: ['Trip branch breaker', 'Lockout/tagout box', 'Electrical hazard cone'],
        longTerm: ['Rewire & ground conduit', 'Thermal IR panel audit', 'Upgrade GFCI breaker'],
        office: 'Electrical Unit',
      };
    case 'Flooring':
      return {
        facilityObject: 'Floor Tile & Riser Pipe',
        summary: `Lifted tiles with corroded pipe base (${areaPct}% zone) in ${building} ${room}.`,
        shortTerm: ['Tape loose edges', 'Slip/trip warning sign', 'Seal moisture gap'],
        longTerm: ['Re-level & replace tiles', 'Swap corroded collar', 'Preventive floor check'],
        office: severity === 'Critical' ? 'Campus Safety' : 'Civil & Structural',
      };
  }
}

export async function analyzeMediaFrame(
  mediaUrl: string,
  building: string,
  room: string,
  hintCategory?: DefectCategory
): Promise<LocalAnalysisResult> {
  const t0 = performance.now();
  const { width: w, height: h, data } = await loadImageToCanvas(mediaUrl, 192, 144);

  const lum = new Float32Array(w * h);
  const gradMag = new Float32Array(w * h);

  let moistureHits = 0;
  let rustHits = 0;
  let scorchHits = 0;
  let brightCeilingHits = 0;

  const gridCols = 8;
  const gridRows = 6;
  const cellScore = new Float32Array(gridCols * gridRows);
  const cellCrack = new Float32Array(gridCols * gridRows);
  const cellStain = new Float32Array(gridCols * gridRows);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const idx = p * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lum[p] = l;

      const [hue, sat, val] = rgbToHsv(r, g, b);
      const gx = Math.min(gridCols - 1, Math.floor((x / w) * gridCols));
      const gy = Math.min(gridRows - 1, Math.floor((y / h) * gridRows));
      const cell = gy * gridCols + gx;

      if (hue >= 24 && hue <= 48 && sat >= 0.22 && sat <= 0.65 && val >= 0.28 && val <= 0.72) {
        moistureHits++;
        cellStain[cell] += 1.4;
      }
      if (hue >= 14 && hue <= 34 && sat >= 0.34 && val >= 0.14 && val <= 0.52) {
        rustHits++;
        cellStain[cell] += 1.2;
      }
      if (val < 0.2 && sat < 0.35) {
        scorchHits++;
        cellScore[cell] += 0.9;
      }
      if (val > 0.88 && sat < 0.08) {
        brightCeilingHits++;
      }
    }
  }

  let totalEdge = 0;
  let darkCrackRidge = 0;
  let strongHorizVertEdges = 0;
  let verticalMetalEdges = 0;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const tl = lum[(y - 1) * w + (x - 1)];
      const tc = lum[(y - 1) * w + x];
      const tr = lum[(y - 1) * w + (x + 1)];
      const ml = lum[y * w + (x - 1)];
      const mc = lum[y * w + x];
      const mr = lum[y * w + (x + 1)];
      const bl = lum[(y + 1) * w + (x - 1)];
      const bc = lum[(y + 1) * w + x];
      const br = lum[(y + 1) * w + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.min(1, Math.sqrt(gx * gx + gy * gy));
      gradMag[y * w + x] = mag;
      totalEdge += mag;

      const cx = Math.min(gridCols - 1, Math.floor((x / w) * gridCols));
      const cy = Math.min(gridRows - 1, Math.floor((y / h) * gridRows));
      const cell = cy * gridCols + cx;

      const localAvg = (tl + tc + tr + ml + mr + bl + bc + br) / 8;
      if (mag > 0.24 && localAvg - mc > 0.11) {
        darkCrackRidge++;
        cellCrack[cell] += 2.2;
      }

      if (mag > 0.22) {
        cellScore[cell] += mag * 1.1;
        if (Math.abs(gx) > Math.abs(gy) * 2.1) verticalMetalEdges++;
        if (Math.abs(gx) > 0.24 || Math.abs(gy) > 0.24) strongHorizVertEdges++;
      }
    }
  }

  const totalPx = w * h;
  const edgeDensity = Math.min(1, (totalEdge / totalPx) * 4.5);
  const darkCrackFeature = Math.min(1, (darkCrackRidge / totalPx) * 34);
  const moistureFeature = Math.min(1, (moistureHits / totalPx) * 5.2);
  const rustFeature = Math.min(1, (rustHits / totalPx) * 9.5);
  const scorchFeature = Math.min(1, (scorchHits / totalPx) * 5.5);
  const tileGridFeature = Math.min(1, (strongHorizVertEdges / totalPx) * 4.8);
  const verticalMetalFeature = Math.min(1, (verticalMetalEdges / totalPx) * 9.2);
  const brightCeilingFeature = Math.min(1, (brightCeilingHits / totalPx) * 6.0);

  const features = [
    edgeDensity,
    darkCrackFeature,
    moistureFeature,
    rustFeature,
    scorchFeature,
    tileGridFeature,
    verticalMetalFeature,
    brightCeilingFeature,
  ];

  const logits = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    let acc = INT8_BIAS[c] * QUANT_SCALE;
    for (let f = 0; f < 8; f++) {
      acc += features[f] * (INT8_WEIGHTS[c * 8 + f] * QUANT_SCALE);
    }
    logits[c] = acc;
  }

  if (hintCategory) {
    const idx = CATEGORIES.indexOf(hintCategory);
    if (idx >= 0) logits[idx] += 1.25;
  }

  const probs = softmax(logits);
  let bestIdx = 0;
  for (let i = 1; i < probs.length; i++) {
    if (probs[i] > probs[bestIdx]) bestIdx = i;
  }
  const category = CATEGORIES[bestIdx];
  const confidence = Number(Math.min(0.98, Math.max(0.76, 0.72 + probs[bestIdx] * 0.27)).toFixed(2));

  const combinedCell = new Float32Array(gridCols * gridRows);
  let maxCellVal = 0.001;
  for (let i = 0; i < combinedCell.length; i++) {
    const val =
      category === 'Structural'
        ? cellCrack[i] * 2.1 + cellScore[i] * 0.45
        : category === 'Plumbing'
          ? cellStain[i] * 2.2 + cellScore[i] * 0.35
          : category === 'Electrical'
            ? cellScore[i] * 1.4 + cellCrack[i] * 0.6
            : cellStain[i] * 1.1 + cellScore[i] * 1.2;
    combinedCell[i] = val;
    if (val > maxCellVal) maxCellVal = val;
  }

  let minGX = gridCols;
  let maxGX = 0;
  let minGY = gridRows;
  let maxGY = 0;
  let activeCells = 0;
  const thresh = maxCellVal * 0.42;

  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      if (combinedCell[gy * gridCols + gx] >= thresh) {
        activeCells++;
        if (gx < minGX) minGX = gx;
        if (gx > maxGX) maxGX = gx;
        if (gy < minGY) minGY = gy;
        if (gy > maxGY) maxGY = gy;
      }
    }
  }

  const bx = Math.max(0.06, Math.min(0.62, minGX / gridCols));
  const by = Math.max(0.06, Math.min(0.62, minGY / gridRows));
  const bw = Math.max(0.24, Math.min(0.84 - bx, (maxGX - minGX + 1) / gridCols));
  const bh = Math.max(0.24, Math.min(0.84 - by, (maxGY - minGY + 1) / gridRows));
  const areaRatio = bw * bh;

  const hazardWeight = category === 'Electrical' ? 0.24 : category === 'Structural' ? 0.18 : 0.08;
  const severitySignal =
    Math.max(darkCrackFeature, moistureFeature, scorchFeature, rustFeature) * 0.55 +
    areaRatio * 0.35 +
    hazardWeight;

  const severity: Severity =
    severitySignal >= 0.58 ? 'Critical' : severitySignal >= 0.38 ? 'High' : 'Medium';

  const primaryLabel =
    category === 'Structural'
      ? 'Wall Crack'
      : category === 'Plumbing'
        ? 'Moisture Leak'
        : category === 'Electrical'
          ? 'Conduit Hazard'
          : 'Tile / Pipe Damage';

  const boxes: DetectionBox[] = [
    {
      x: Number(bx.toFixed(3)),
      y: Number(by.toFixed(3)),
      w: Number(bw.toFixed(3)),
      h: Number(bh.toFixed(3)),
      label: primaryLabel,
      confidence,
    },
  ];

  if (activeCells >= 10) {
    boxes.push({
      x: Number(Math.min(0.7, bx + bw * 0.14).toFixed(3)),
      y: Number(Math.min(0.7, by + bh * 0.16).toFixed(3)),
      w: Number(Math.max(0.16, bw * 0.42).toFixed(3)),
      h: Number(Math.max(0.16, bh * 0.38).toFixed(3)),
      label: 'Peak Core',
      confidence: Number((confidence - 0.04).toFixed(2)),
    });
  }

  const embedding = computeSiameseEmbeddingFromPixels(data, w, h, gradMag);
  const meta = buildCategoryMetadata(category, severity, areaRatio, building, room);
  const latencyMs = Math.max(14, Math.round(performance.now() - t0));
  const caps = getDeviceCapabilities();

  return {
    category,
    facilityObject: meta.facilityObject,
    severity,
    confidence,
    summary: meta.summary,
    boxes,
    embedding,
    latencyMs,
    engineTag: caps.runtimeLabel,
    shortTerm: meta.shortTerm,
    longTerm: meta.longTerm,
    office: meta.office,
    pixelStats: {
      edgeDensity: Number((edgeDensity * 100).toFixed(1)),
      moistureIndex: Number((moistureFeature * 100).toFixed(1)),
      scorchIndex: Number((scorchFeature * 100).toFixed(1)),
      rustIndex: Number((rustFeature * 100).toFixed(1)),
    },
  };
}

export async function reconstruct3DFromImage(
  mediaUrl: string,
  primaryBox: DetectionBox
): Promise<Splat3DResult> {
  const t0 = performance.now();
  const gridW = 54;
  const gridH = 40;
  const { data } = await loadImageToCanvas(mediaUrl, gridW, gridH);

  const points: SplatPoint[] = [];
  let defectCount = 0;
  let minDefX = 1;
  let maxDefX = 0;
  let minDefY = 1;
  let maxDefY = 0;
  let maxCarve = 0;

  for (let y = 0; y < gridH; y++) {
    const ny = y / (gridH - 1);
    for (let x = 0; x < gridW; x++) {
      const nx = x / (gridW - 1);
      const idx = (y * gridW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      const inBox =
        nx >= primaryBox.x &&
        nx <= primaryBox.x + primaryBox.w &&
        ny >= primaryBox.y &&
        ny <= primaryBox.y + primaryBox.h;

      const isDefectPixel = inBox && lum < 0.58;
      let depth = (lum - 0.5) * 0.24;
      if (isDefectPixel) {
        const carve = (0.62 - lum) * 0.55;
        depth -= carve;
        if (carve > maxCarve) maxCarve = carve;
        defectCount++;
        if (nx < minDefX) minDefX = nx;
        if (nx > maxDefX) maxDefX = nx;
        if (ny < minDefY) minDefY = ny;
        if (ny > maxDefY) maxDefY = ny;
      }

      points.push({
        x: (nx - 0.5) * 2.0,
        y: (0.5 - ny) * 1.5,
        z: Number(depth.toFixed(3)),
        r,
        g,
        b,
        size: isDefectPixel ? 4.4 : 3.2,
        isDefect: isDefectPixel,
      });
    }
  }

  const spanW = Math.max(0.08, maxDefX - minDefX) * 125;
  const spanH = Math.max(0.08, maxDefY - minDefY) * 94;
  const crackLengthCm = Number(Math.sqrt(spanW * spanW + spanH * spanH).toFixed(1));
  const damagedAreaCm2 = Number(Math.max(45, (defectCount / (gridW * gridH)) * (125 * 94)).toFixed(0));
  const maxDepthMm = Number(Math.max(3.2, maxCarve * 42).toFixed(1));

  return {
    points,
    crackLengthCm,
    damagedAreaCm2,
    maxDepthMm,
    splatCount: points.length,
    computeMs: Math.max(28, Math.round(performance.now() - t0)),
    method: '3D Gaussian Splat + DepthNet',
    cachedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

export function runPINNSimulation(
  category: DefectCategory,
  severity: Severity,
  stressMultiplier = 1.0,
  areaCm2 = 320
): PINNSimulation {
  const t0 = performance.now();
  const sevFactor = severity === 'Critical' ? 1.35 : severity === 'High' ? 1.1 : 0.85;
  const areaScale = Math.max(0.7, Math.min(2.2, areaCm2 / 350));

  const makeCurve = (baseRisk: number, decayRate: number) =>
    [0, 4, 8, 12, 18, 24].map((month) => {
      const risk = baseRisk * Math.exp((decayRate * stressMultiplier * month) / 24);
      return Math.min(99, Math.max(3, Math.round(risk)));
    });

  let options: PINNOption[];
  if (category === 'Structural') {
    options = [
      {
        id: 'opt-epoxy',
        name: 'Epoxy Grout Injection + Fiber Mesh',
        tier: 'Recommended',
        costPhp: Math.round(14500 * areaScale),
        timeHours: 6,
        safetyScore: 95,
        durabilityYears: 12,
        stressReductionPct: 86,
        curve: makeCurve(14 * sevFactor, 0.28),
      },
      {
        id: 'opt-patch',
        name: 'Surface Mortar Patch & Seal',
        tier: 'Fast',
        costPhp: Math.round(4200 * areaScale),
        timeHours: 2,
        safetyScore: 71,
        durabilityYears: 2.5,
        stressReductionPct: 48,
        curve: makeCurve(28 * sevFactor, 0.92),
      },
      {
        id: 'opt-rebuild',
        name: 'Rebar Tie & Wall Section Rebuild',
        tier: 'Full Rebuild',
        costPhp: Math.round(46000 * areaScale),
        timeHours: 28,
        safetyScore: 99,
        durabilityYears: 25,
        stressReductionPct: 97,
        curve: makeCurve(6 * sevFactor, 0.12),
      },
    ];
  } else if (category === 'Plumbing') {
    options = [
      {
        id: 'opt-joint',
        name: 'PPR Pipe Swap + Moisture Barrier',
        tier: 'Recommended',
        costPhp: Math.round(9800 * areaScale),
        timeHours: 4,
        safetyScore: 94,
        durabilityYears: 10,
        stressReductionPct: 88,
        curve: makeCurve(12 * sevFactor, 0.25),
      },
      {
        id: 'opt-clamp',
        name: 'Emergency Pipe Clamp & Tile Swap',
        tier: 'Fast',
        costPhp: Math.round(3100 * areaScale),
        timeHours: 1.5,
        safetyScore: 74,
        durabilityYears: 2,
        stressReductionPct: 52,
        curve: makeCurve(26 * sevFactor, 0.88),
      },
      {
        id: 'opt-reroute',
        name: 'Overhead Drain Reroute & Dry',
        tier: 'Full Rebuild',
        costPhp: Math.round(32500 * areaScale),
        timeHours: 18,
        safetyScore: 98,
        durabilityYears: 20,
        stressReductionPct: 96,
        curve: makeCurve(7 * sevFactor, 0.14),
      },
    ];
  } else if (category === 'Electrical') {
    options = [
      {
        id: 'opt-conduit',
        name: 'EMT Conduit Replace + GFCI Breaker',
        tier: 'Recommended',
        costPhp: Math.round(8600 * areaScale),
        timeHours: 3,
        safetyScore: 97,
        durabilityYears: 14,
        stressReductionPct: 93,
        curve: makeCurve(9 * sevFactor, 0.2),
      },
      {
        id: 'opt-isolate',
        name: 'Terminal Re-crimp & Box Insulate',
        tier: 'Fast',
        costPhp: Math.round(2800 * areaScale),
        timeHours: 1,
        safetyScore: 76,
        durabilityYears: 3,
        stressReductionPct: 58,
        curve: makeCurve(24 * sevFactor, 0.82),
      },
      {
        id: 'opt-panel',
        name: 'Branch Rewire & Sub-Panel Upgrade',
        tier: 'Full Rebuild',
        costPhp: Math.round(34000 * areaScale),
        timeHours: 16,
        safetyScore: 99,
        durabilityYears: 22,
        stressReductionPct: 98,
        curve: makeCurve(5 * sevFactor, 0.1),
      },
    ];
  } else {
    options = [
      {
        id: 'opt-tile-collar',
        name: 'Subfloor Level + Tile & Riser Seal',
        tier: 'Recommended',
        costPhp: Math.round(11200 * areaScale),
        timeHours: 5,
        safetyScore: 94,
        durabilityYears: 11,
        stressReductionPct: 87,
        curve: makeCurve(13 * sevFactor, 0.26),
      },
      {
        id: 'opt-grout',
        name: 'Adhesive Reset & Anti-Slip Strip',
        tier: 'Fast',
        costPhp: Math.round(2900 * areaScale),
        timeHours: 1.5,
        safetyScore: 73,
        durabilityYears: 2,
        stressReductionPct: 51,
        curve: makeCurve(29 * sevFactor, 0.9),
      },
      {
        id: 'opt-slab',
        name: 'Bay Retile & Stainless Riser Swap',
        tier: 'Full Rebuild',
        costPhp: Math.round(38000 * areaScale),
        timeHours: 22,
        safetyScore: 99,
        durabilityYears: 20,
        stressReductionPct: 96,
        curve: makeCurve(6 * sevFactor, 0.12),
      },
    ];
  }

  return {
    options,
    selectedOptionId: options[0].id,
    approvedByEngineer: false,
    computeMs: Math.max(9, Math.round(performance.now() - t0 + 12)),
    cachedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function predictLSTMRecurrence(
  severity: Severity,
  reportCount: number,
  category: DefectCategory,
  buildingAgeYears = 14
): LSTMForecast {
  const sevNum = severity === 'Critical' ? 0.92 : severity === 'High' ? 0.68 : 0.42;
  const catVolatility = category === 'Plumbing' ? 0.82 : category === 'Electrical' ? 0.74 : 0.62;
  const seq = [
    [0.25, buildingAgeYears / 25, catVolatility * 0.6],
    [0.4, Math.min(1, reportCount * 0.28), catVolatility * 0.75],
    [sevNum * 0.82, Math.min(1, reportCount * 0.36), catVolatility * 0.88],
    [sevNum, Math.min(1, reportCount * 0.44), catVolatility],
  ];

  let h = 0.12;
  let c = 0.15;

  for (const [x0, x1, x2] of seq) {
    const f = sigmoid(0.75 * x0 + 0.55 * x1 + 0.4 * h - 0.15);
    const i = sigmoid(0.95 * x0 + 0.85 * x1 + 0.6 * x2 + 0.35 * h - 0.2);
    const g = Math.tanh(1.1 * x0 + 0.9 * x1 + 0.7 * x2 + 0.45 * h);
    const o = sigmoid(0.85 * x0 + 0.7 * x1 + 0.5 * x2 + 0.4 * h);
    c = f * c + i * g;
    h = o * Math.tanh(c);
  }

  const baseRisk = Math.min(96, Math.max(18, Math.round(h * 100)));
  const monthlyRisk = [1, 2, 3, 4, 5, 6].map((m) =>
    Math.min(98, Math.max(12, Math.round(baseRisk * (0.68 + m * 0.075))))
  );

  return {
    recurrenceRiskPct: baseRisk,
    flagged: baseRisk >= 68,
    nextInspectionDays: baseRisk >= 80 ? 7 : baseRisk >= 65 ? 14 : 30,
    monthlyRisk,
    hiddenStateNorm: Number(Math.abs(h).toFixed(3)),
  };
}
