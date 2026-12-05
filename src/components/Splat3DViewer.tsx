import { useEffect, useRef, useState } from 'react';
import { Box, Layers, RotateCcw, Ruler, ZoomIn, ZoomOut } from 'lucide-react';
import type { Splat3DResult } from '../types/balisong';

interface Splat3DViewerProps {
  splat?: Splat3DResult;
  loading?: boolean;
  onTrigger3D?: () => void;
}

type ViewMode = 'splat' | 'depth' | 'caliper';

function projectPoint(
  x: number,
  y: number,
  z: number,
  cosY: number,
  sinY: number,
  cosP: number,
  sinP: number
) {
  const x1 = x * cosY - z * sinY;
  const z1 = x * sinY + z * cosY;
  const y2 = y * cosP - z1 * sinP;
  const z2 = y * sinP + z1 * cosP;
  return { x: x1, y: y2, z: z2 };
}

function depthRampColor(norm: number): [number, number, number] {
  // Scientific perceptual ramp: deep slate-blue -> cyan -> amber -> crimson
  const t = Math.max(0, Math.min(1, norm));
  const stops: [number, number, number][] = [
    [30, 58, 138],
    [6, 182, 212],
    [245, 158, 11],
    [220, 38, 38],
  ];
  const scaled = t * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ];
}

export default function Splat3DViewer({ splat, loading, onTrigger3D }: Splat3DViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<ViewMode>('splat');
  const [yaw, setYaw] = useState(-0.34);
  const [pitch, setPitch] = useState(0.22);
  const [zoom, setZoom] = useState(1.0);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 640, h: 290 });
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [splat, loading]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !splat) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = viewportSize.w;
    const h = viewportSize.h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Matte dark optical stage
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 24, w * 0.5, h * 0.5, w * 0.75);
    bg.addColorStop(0, '#171A1E');
    bg.addColorStop(1, '#0E1012');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle CAD floor perspective grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.08 + ((i + 4) / 8) * w * 0.84, h * 0.9);
      ctx.lineTo(w * 0.24 + ((i + 4) / 8) * w * 0.52, h * 0.63);
      ctx.stroke();
    }
    for (let j = 0; j < 4; j++) {
      const t = j / 3;
      const yLine = h * (0.63 + t * 0.27);
      const inset = w * (0.24 - t * 0.16);
      ctx.beginPath();
      ctx.moveTo(inset, yLine);
      ctx.lineTo(w - inset, yLine);
      ctx.stroke();
    }

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const fov = Math.min(w, h) * 1.18 * zoom;
    const camZ = 2.65;

    const projected: {
      sx: number;
      sy: number;
      pz: number;
      r: number;
      g: number;
      b: number;
      size: number;
      isDefect: boolean;
      rawZ: number;
    }[] = [];

    let defMinX = w;
    let defMaxX = 0;
    let defMinY = h;
    let defMaxY = 0;

    for (const pt of splat.points) {
      const p3 = projectPoint(pt.x, pt.y, pt.z, cosY, sinY, cosP, sinP);
      const depth = camZ - p3.z;
      if (depth <= 0.3) continue;
      const scale = fov / depth;
      const sx = w * 0.5 + p3.x * scale;
      const sy = h * 0.5 - p3.y * scale;

      if (pt.isDefect) {
        if (sx < defMinX) defMinX = sx;
        if (sx > defMaxX) defMaxX = sx;
        if (sy < defMinY) defMinY = sy;
        if (sy > defMaxY) defMaxY = sy;
      }

      projected.push({
        sx,
        sy,
        pz: depth,
        r: pt.r,
        g: pt.g,
        b: pt.b,
        size: Math.max(1.6, (pt.size * scale) / 145),
        isDefect: pt.isDefect,
        rawZ: pt.z,
      });
    }

    projected.sort((a, b) => b.pz - a.pz);

    for (const p of projected) {
      if (mode === 'depth') {
        const norm = (-p.rawZ + 0.14) * 2.25;
        const [r, g, b] = depthRampColor(norm);
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${p.isDefect ? 0.96 : 0.72})`;
      } else if (mode === 'caliper') {
        ctx.fillStyle = p.isDefect
          ? 'rgba(239, 68, 68, 0.95)'
          : `rgba(${p.r}, ${p.g}, ${p.b}, 0.25)`;
      } else {
        if (p.isDefect) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';
        } else {
          ctx.fillStyle = `rgba(${p.r}, ${p.g}, ${p.b}, 0.88)`;
        }
      }
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Engineering Caliper Dimension Overlay
    if ((mode === 'caliper' || mode === 'splat') && defMaxX > defMinX) {
      const dx = defMaxX - defMinX;
      const dy = defMaxY - defMinY;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * 7;
      const ny = (dx / len) * 7;

      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(defMinX, defMinY);
      ctx.lineTo(defMaxX, defMaxY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Perpendicular end-ticks & nodes
      for (const [cx, cy] of [
        [defMinX, defMinY],
        [defMaxX, defMaxY],
      ]) {
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - nx, cy - ny);
        ctx.lineTo(cx + nx, cy + ny);
        ctx.stroke();

        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // Measurement callout tag
      const mx = Math.max(46, Math.min(w - 46, (defMinX + defMaxX) / 2));
      const my = Math.max(24, Math.min(h - 24, (defMinY + defMaxY) / 2 - 14));
      const tag = `${splat.crackLengthCm} cm`;
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(tag).width + 14;
      ctx.fillStyle = 'rgba(17, 18, 20, 0.92)';
      ctx.beginPath();
      ctx.roundRect(mx - tw / 2, my - 10, tw, 20, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, mx, my + 0.5);
    }

    // Depth Field Scale Legend on Right Margin
    if (mode === 'depth') {
      const barX = w - 26;
      const barY = 48;
      const barW = 8;
      const barH = h - 96;
      if (barH > 40) {
        const grad = ctx.createLinearGradient(0, barY, 0, barY + barH);
        grad.addColorStop(0, '#DC2626');
        grad.addColorStop(0.35, '#F59E0B');
        grad.addColorStop(0.7, '#06B6D4');
        grad.addColorStop(1, '#1E3A8A');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, barH, 3);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = '500 10px "IBM Plex Mono", monospace';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${splat.maxDepthMm} mm`, barX - 6, barY + 4);
        ctx.fillText('0 mm', barX - 6, barY + barH - 4);
      }
    }

    // Live 3D Orientation Axis Gizmo (bottom-left)
    const originX = 30;
    const originY = h - 28;
    const axisLen = 17;
    const axes: { vec: [number, number, number]; color: string; label: string }[] = [
      { vec: [1, 0, 0], color: '#EF4444', label: 'X' },
      { vec: [0, 1, 0], color: '#22C55E', label: 'Y' },
      { vec: [0, 0, 1], color: '#3B82F6', label: 'Z' },
    ];
    const projectedAxes = axes
      .map((a) => {
        const p = projectPoint(a.vec[0], a.vec[1], a.vec[2], cosY, sinY, cosP, sinP);
        return { ...a, px: p.x, py: p.y, pz: p.z };
      })
      .sort((a, b) => a.pz - b.pz);

    for (const ax of projectedAxes) {
      const ex = originX + ax.px * axisLen;
      const ey = originY - ax.py * axisLen;
      ctx.strokeStyle = ax.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.font = '600 9px "IBM Plex Mono", monospace';
      ctx.fillStyle = ax.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ax.label, originX + ax.px * (axisLen + 8), originY - ax.py * (axisLen + 8));
    }
  }, [splat, yaw, pitch, mode, zoom, viewportSize]);

  if (loading) {
    return (
      <div className="surface-inset rounded-lg p-8 flex flex-col items-center justify-center gap-3 min-h-[280px]">
        <div className="w-7 h-7 rounded-full border-2 border-[#DDD8D0] border-t-[#161615] animate-spin" />
        <div className="text-center space-y-0.5">
          <p className="text-xs font-semibold text-[#141413]">
            Running 3D Gaussian Splat Reconstruction
          </p>
          <p className="text-[11px] font-mono text-[#6E6A63]">
            Estimating surface depth &amp; geometry on-device…
          </p>
        </div>
      </div>
    );
  }

  if (!splat) {
    return (
      <div className="surface-inset rounded-lg p-8 flex flex-col items-center justify-center gap-3 min-h-[260px] text-center">
        <div className="w-10 h-10 rounded-lg bg-white border border-[#E5E2DC] flex items-center justify-center text-[#57534E]">
          <Box className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <div className="text-xs font-semibold text-[#141413]">
            3D Reconstruction Deferred (Medium Severity)
          </div>
          <p className="text-[11px] text-[#6E6A63] max-w-xs">
            Medium-severity tickets skip automatic splatting to conserve device compute.
          </p>
        </div>
        {onTrigger3D && (
          <button
            type="button"
            onClick={onTrigger3D}
            className="btn-primary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer mt-1"
          >
            Run 3D Reconstruction
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="bg-[#EAE6DF] p-0.5 rounded-lg inline-flex items-center gap-0.5 border border-[#DFDBD2]">
          {(
            [
              ['splat', '3D Splat', Box],
              ['depth', 'Depth Field', Layers],
              ['caliper', 'Caliper', Ruler],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setMode(key)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                mode === key
                  ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-[#57534E] hover:text-[#141413]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex items-center border border-[#DDD8D0] bg-white rounded-lg overflow-hidden">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 text-[#57534E] hover:text-[#141413] hover:bg-[#FAF9F6] cursor-pointer transition"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono text-[#141413] border-x border-[#E5E2DC] tabular">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 text-[#57534E] hover:text-[#141413] hover:bg-[#FAF9F6] cursor-pointer transition"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setYaw(-0.34);
              setPitch(0.22);
              setZoom(1.0);
            }}
            className="btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>
      </div>

      {/* Interactive Canvas Viewport */}
      <div
        ref={containerRef}
        className="relative rounded-lg overflow-hidden border border-[#27272A] bg-[#0E1012] h-[260px] sm:h-[290px]"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            dragRef.current = { active: true, x: e.clientX, y: e.clientY };
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            dragRef.current = { active: true, x: e.clientX, y: e.clientY };
            setYaw((v) => v + dx * 0.008);
            setPitch((v) => Math.max(-0.9, Math.min(0.9, v + dy * 0.008)));
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          className="w-full h-full block cursor-grab active:cursor-grabbing select-none"
        />

        <div className="pointer-events-none absolute top-2.5 left-2.5 px-2.5 py-1 rounded bg-[#111214]/80 border border-white/15 text-white/90 text-[11px] font-mono tabular">
          Drag to orbit · {splat.splatCount.toLocaleString()} pts
        </div>
        <div className="pointer-events-none absolute top-2.5 right-2.5 px-2.5 py-1 rounded bg-[#111214]/80 border border-white/15 text-white/90 text-[11px] font-mono tabular">
          Cached · {splat.computeMs} ms
        </div>
      </div>

      {/* Unified Measurement Strip */}
      <div className="grid grid-cols-3 divide-x divide-[#E5E2DC] border border-[#E5E2DC] rounded-lg bg-[#FAF9F6] overflow-hidden">
        <div className="px-3.5 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
            Span Length
          </div>
          <div className="text-base sm:text-lg font-mono font-bold text-[#141413] mt-0.5 tabular">
            {splat.crackLengthCm} <span className="text-xs font-normal text-[#6E6A63]">cm</span>
          </div>
        </div>
        <div className="px-3.5 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
            Damaged Area
          </div>
          <div className="text-base sm:text-lg font-mono font-bold text-[#141413] mt-0.5 tabular">
            {splat.damagedAreaCm2} <span className="text-xs font-normal text-[#6E6A63]">cm²</span>
          </div>
        </div>
        <div className="px-3.5 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
            Max Depth
          </div>
          <div className="text-base sm:text-lg font-mono font-bold text-[#B91C1C] mt-0.5 tabular">
            {splat.maxDepthMm} <span className="text-xs font-normal text-[#6E6A63]">mm</span>
          </div>
        </div>
      </div>
    </div>
  );
}
