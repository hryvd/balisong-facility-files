import { useState } from 'react';
import {
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  LayoutDashboard,
} from 'lucide-react';
import type { BuildingReport, DeviceCapabilities, Severity, Ticket } from '../types/balisong';
import { CAMPUS_BUILDINGS } from '../data/campusData';
import BalisongLogo from './BalisongLogo';

interface LandingViewProps {
  tickets: Ticket[];
  reports: BuildingReport[];
  capabilities: DeviceCapabilities;
  onLaunchCapture: () => void;
  onLaunchOperations: (section?: 'tickets' | 'reports' | 'eval') => void;
  onInspectTicket: (ticketId: string) => void;
}

function severityBadgeClass(s: Severity): string {
  if (s === 'Critical') return 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]';
  if (s === 'High') return 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]';
  return 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]';
}

const PIPELINE_STAGES = [
  {
    step: '01',
    title: 'Defect Detection',
    tech: 'YOLO + INT8',
    desc: 'Locates cracks, leaks, conduit faults, and tile damage directly on-device without long forms.',
  },
  {
    step: '02',
    title: 'Duplicate Merge',
    tech: '64D Siamese',
    desc: 'Matches new submissions against open room tickets via cosine similarity while incrementing report counts.',
  },
  {
    step: '03',
    title: '3D Geometry',
    tech: 'Gaussian Splat',
    desc: 'Reconstructs high-severity defects into 3D point clouds to measure crack span, area, and depth.',
  },
  {
    step: '04',
    title: 'Repair Simulation',
    tech: 'PINN Solver',
    desc: 'Compares fast, recommended, and full-rebuild interventions across cost, downtime, safety, and 24-month risk.',
  },
  {
    step: '05',
    title: 'Recurrence & Briefs',
    tech: 'LSTM + Routing',
    desc: 'Flags chronic failure zones early and compiles plain-language building dispatches for each maintenance unit.',
  },
] as const;

export default function LandingView({
  tickets,
  reports,
  capabilities,
  onLaunchCapture,
  onLaunchOperations,
  onInspectTicket,
}: LandingViewProps) {
  const [featuredId, setFeaturedId] = useState<string>(tickets[0]?.id ?? 'BL-101');
  const featured = tickets.find((t) => t.id === featuredId) ?? tickets[0];

  const openCriticalCount = tickets.filter(
    (t) => t.severity === 'Critical' && t.status !== 'Resolved'
  ).length;
  const computeBackend = capabilities.webgpu
    ? 'WebGPU'
    : capabilities.webgl2
      ? 'WebGL2'
      : 'CPU';

  return (
    <div className="max-w-7xl mx-auto space-y-10 sm:space-y-12">
      {/* 1. HERO & INTERACTIVE LIVE DEFECT DOSSIER */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center pt-2 sm:pt-5 pb-8 sm:pb-10 border-b border-[#E5E2DC]">
        {/* Left: Editorial Title & Entry Actions */}
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2.5">
            <span className="w-2 h-2 bg-[#B91C1C]" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57534E]">
              BatStateU – TNEU Alangilan Campus
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.06] text-[#141413]">
            BALISONG<span className="text-[#B91C1C]">:</span>
            <span className="block mt-1">Facility Files</span>
          </h1>

          <p className="text-sm sm:text-base text-[#57534E] leading-relaxed max-w-xl">
            Capture a photo or 3-second clip of any campus facility defect. On-device neural
            models locate damage, deduplicate repeat reports, reconstruct 3D geometry, and simulate
            engineering repairs prior to dispatch.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onLaunchCapture}
              className="btn-primary px-5 py-3 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>Report a Defect</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onLaunchOperations('tickets')}
              className="btn-secondary px-5 py-3 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Open Operations</span>
            </button>
          </div>

          {/* Live System Readiness Strip */}
          <div className="grid grid-cols-3 divide-x divide-[#E5E2DC] border border-[#E5E2DC] rounded-lg bg-white overflow-hidden">
            <div className="px-3.5 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Runtime
              </div>
              <div className="text-xs font-mono font-semibold text-[#141413] mt-0.5 truncate tabular">
                {capabilities.quantization} · {computeBackend}
              </div>
            </div>
            <div className="px-3.5 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Active Files
              </div>
              <div className="text-xs font-mono font-semibold text-[#141413] mt-0.5 inline-flex items-center gap-1.5 tabular">
                {openCriticalCount > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C]" aria-hidden="true" />
                )}
                <span>{tickets.length} tracked</span>
              </div>
            </div>
            <div className="px-3.5 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Campus Zones
              </div>
              <div className="text-xs font-mono font-semibold text-[#141413] mt-0.5 tabular">
                {CAMPUS_BUILDINGS.length} buildings
              </div>
            </div>
          </div>
        </div>

        {/* Right: Interactive Live Campus File Dossier */}
        {featured && (
          <div className="lg:col-span-6">
            <div className="surface-panel rounded-xl overflow-hidden">
              {/* Top Dossier Switcher Bar */}
              <div className="px-4 py-2.5 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between gap-2 flex-wrap">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                  Live File · {featured.id}
                </span>

                <div className="flex items-center gap-1">
                  {tickets.slice(0, 4).map((t) => {
                    const active = t.id === featured.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setFeaturedId(t.id)}
                        className={`px-2 py-1 rounded text-[11px] font-mono font-semibold transition cursor-pointer tabular ${
                          active
                            ? 'bg-[#161615] text-white'
                            : 'bg-white border border-[#E5E2DC] text-[#57534E] hover:text-[#141413]'
                        }`}
                      >
                        {t.id}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dark Optical Stage */}
              <div className="relative aspect-[16/10] bg-[#111214] overflow-hidden">
                <img
                  src={featured.mediaUrl}
                  alt={featured.facilityObject}
                  className="w-full h-full object-cover"
                />

                {featured.boxes.map((box, idx) => {
                  const insideTop = box.y < 0.12;
                  return (
                    <div
                      key={idx}
                      style={{
                        left: `${box.x * 100}%`,
                        top: `${box.y * 100}%`,
                        width: `${box.w * 100}%`,
                        height: `${box.h * 100}%`,
                      }}
                      className={`absolute rounded pointer-events-none ${
                        idx === 0
                          ? 'border-2 border-[#EF4444]'
                          : 'border border-dashed border-[#F59E0B]'
                      }`}
                    >
                      <span
                        className={`absolute px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold whitespace-nowrap bg-[#111214]/90 border border-white/15 tabular ${
                          insideTop ? 'top-1.5 left-1.5' : '-top-6 left-0'
                        } ${idx === 0 ? 'text-white' : 'text-[#FCD34D]'}`}
                      >
                        {box.label} {Math.round(box.confidence * 100)}%
                      </span>
                    </div>
                  );
                })}

                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                  <span className="px-2.5 py-1 rounded bg-[#111214]/85 border border-white/15 text-white text-[11px] font-medium truncate">
                    {featured.building} · {featured.room} — {featured.facilityObject}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-[#111214]/85 border border-white/15 text-white text-[11px] font-mono shrink-0 tabular">
                    {featured.latencyMs} ms · {Math.round(featured.confidence * 100)}%
                  </span>
                </div>
              </div>

              {/* Structured Dossier Footer */}
              <div className="bg-white border-t border-[#E5E2DC]">
                <div className="grid grid-cols-3 divide-x divide-[#E5E2DC] border-b border-[#EFECE6]">
                  <div className="px-3.5 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                      Severity
                    </div>
                    <div className="mt-1">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${severityBadgeClass(
                          featured.severity
                        )}`}
                      >
                        {featured.severity}
                      </span>
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                      3D Geometry
                    </div>
                    <div className="text-xs font-mono font-semibold text-[#141413] mt-1 tabular">
                      {featured.splat3D
                        ? `${featured.splat3D.crackLengthCm} cm`
                        : featured.needs3D
                          ? 'Hydrating…'
                          : 'Deferred'}
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                      LSTM Risk
                    </div>
                    <div
                      className={`text-xs font-mono font-semibold mt-1 tabular ${
                        featured.lstm.flagged ? 'text-[#B91C1C]' : 'text-[#141413]'
                      }`}
                    >
                      {featured.lstm.recurrenceRiskPct}%
                    </div>
                  </div>
                </div>

                <div className="px-4 py-2.5 bg-[#FAF9F6] flex items-center justify-between gap-3">
                  <div className="text-xs text-[#57534E] truncate">
                    <span className="font-semibold text-[#141413]">{featured.office}</span>
                    <span className="mx-1.5 text-[#C9C3B8]">·</span>
                    <span>{featured.status}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectTicket(featured.id)}
                    className="text-xs font-semibold text-[#141413] hover:text-[#B91C1C] inline-flex items-center gap-1 shrink-0 cursor-pointer transition"
                  >
                    <span>Inspect Full File</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. BENCHMARK METRICS BAND */}
      <section aria-label="System performance benchmarks">
        <div className="surface-panel rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E5E2DC] overflow-hidden">
          <div className="p-5 space-y-1">
            <div className="text-2xl sm:text-3xl font-mono font-bold text-[#141413] tabular">
              94.8%
            </div>
            <div className="text-xs font-semibold text-[#141413]">Detection Accuracy</div>
            <div className="text-[11px] text-[#6E6A63]">Quantized INT8 YOLO + Classifier</div>
          </div>
          <div className="p-5 space-y-1">
            <div className="text-2xl sm:text-3xl font-mono font-bold text-[#141413] tabular">
              ±2.1 mm
            </div>
            <div className="text-xs font-semibold text-[#141413]">3D Measure Precision</div>
            <div className="text-[11px] text-[#6E6A63]">Gaussian Splat + DepthNet</div>
          </div>
          <div className="p-5 space-y-1">
            <div className="text-2xl sm:text-3xl font-mono font-bold text-[#141413] tabular">
              4.2 hrs
            </div>
            <div className="text-xs font-semibold text-[#141413]">Report-to-Repair Time</div>
            <div className="text-[11px] font-medium text-[#15803D] tabular">
              -89% vs 38h manual baseline
            </div>
          </div>
          <div className="p-5 space-y-1">
            <div className="text-2xl sm:text-3xl font-mono font-bold text-[#141413] tabular">
              0.93
            </div>
            <div className="text-xs font-semibold text-[#141413]">Macro F1-Score</div>
            <div className="text-[11px] text-[#6E6A63]">1,250+ verified campus clips</div>
          </div>
        </div>
      </section>

      {/* 3. FIVE-STAGE LOCAL ML PIPELINE MATRIX */}
      <section className="space-y-4">
        <div className="space-y-1">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#B91C1C]">
            Pipeline Architecture
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#141413]">
            From a 3-second clip to an engineer-approved repair plan
          </h2>
        </div>

        <div className="surface-panel rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-[#E5E2DC]">
          {PIPELINE_STAGES.map((stage) => (
            <div key={stage.step} className="p-4 sm:p-5 space-y-2.5 bg-white">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[#B91C1C] tabular">
                  {stage.step}
                </span>
                <span className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#FAF9F6] border border-[#E5E2DC] text-[#57534E]">
                  {stage.tech}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-[#141413]">{stage.title}</h3>
              <p className="text-xs text-[#57534E] leading-relaxed">{stage.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. CAMPUS COVERAGE MATRIX & ROLE WORKFLOWS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Alangilan Campus Coverage */}
        <div className="lg:col-span-7 surface-panel rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 bg-[#FAF9F6] border-b border-[#E5E2DC] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#141413]" />
              <h2 className="text-xs font-semibold text-[#141413]">Alangilan Campus Coverage</h2>
            </div>
            <span className="text-[11px] font-mono text-[#6E6A63] tabular">
              {reports.length} active buildings · {CAMPUS_BUILDINGS.length} monitored
            </span>
          </div>

          <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5 flex-1">
            {CAMPUS_BUILDINGS.map((b) => {
              const openInBldg = tickets.filter(
                (t) => t.building === b.code && t.status !== 'Resolved'
              );
              const crit = openInBldg.find((t) => t.severity === 'Critical');
              const high = openInBldg.find((t) => t.severity === 'High');
              const topTicket = crit ?? high ?? openInBldg[0];

              const statusText = crit
                ? `${openInBldg.filter((t) => t.severity === 'Critical').length} critical`
                : high
                  ? `${openInBldg.filter((t) => t.severity === 'High').length} high`
                  : openInBldg.length > 0
                    ? `${openInBldg.length} medium`
                    : 'All clear';

              const dotColor = crit
                ? 'bg-[#B91C1C]'
                : high
                  ? 'bg-[#D97706]'
                  : openInBldg.length > 0
                    ? 'bg-[#64748B]'
                    : 'bg-[#15803D]';

              return (
                <button
                  key={b.code}
                  type="button"
                  onClick={() => (topTicket ? onInspectTicket(topTicket.id) : onLaunchCapture())}
                  className="p-3 rounded-lg border border-[#E5E2DC] bg-white hover:border-[#161615] hover:bg-[#FAF9F6] text-left transition flex flex-col justify-between gap-2.5 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-xs font-bold text-[#141413]">{b.code}</span>
                      <span className={`w-2 h-2 rounded-full ${dotColor}`} aria-hidden="true" />
                    </div>
                    <div className="text-[11px] text-[#57534E] truncate mt-0.5">{b.label}</div>
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono pt-1 border-t border-[#EFECE6] tabular">
                    <span
                      className={
                        openInBldg.length === 0
                          ? 'text-[#15803D] font-semibold'
                          : crit
                            ? 'text-[#B91C1C] font-semibold'
                            : 'text-[#141413] font-semibold'
                      }
                    >
                      {statusText}
                    </span>
                    <span className="text-[#6E6A63]">{b.rooms.length} zones</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Two Campus Entry Paths */}
        <div className="lg:col-span-5 surface-panel rounded-xl overflow-hidden flex flex-col divide-y divide-[#E5E2DC]">
          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                Students, Faculty &amp; Staff
              </div>
              <h3 className="text-base font-bold text-[#141413]">Field Capture</h3>
              <p className="text-xs text-[#57534E] leading-relaxed">
                Select your building and room once, capture a photo or 3-second video clip, and let
                local AI generate and deduplicate the ticket automatically.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={onLaunchCapture}
                className="btn-primary px-4 py-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Start Field Capture</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4 bg-[#FAF9F6]">
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                Maintenance Engineers &amp; Offices
              </div>
              <h3 className="text-base font-bold text-[#141413]">Operations Console</h3>
              <p className="text-xs text-[#57534E] leading-relaxed">
                Inspect 3D splat measurements, verify PINN repair simulations, review LSTM recurrence
                risk, and dispatch color-coded building briefs.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onLaunchOperations('tickets')}
                className="btn-secondary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Open Defect Queue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onLaunchOperations('reports')}
                className="text-xs font-semibold text-[#141413] hover:text-[#B91C1C] px-2 py-2 inline-flex items-center gap-1 cursor-pointer transition"
              >
                <span>Building Reports</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5. INSTITUTIONAL COLOPHON FOOTER */}
      <footer className="border-t border-[#E5E2DC] pt-6 pb-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <BalisongLogo size={24} />
          <div>
            <div className="text-xs font-bold text-[#141413]">
              BALISONG<span className="text-[#B91C1C]">:</span> Facility Files
            </div>
            <div className="text-[11px] text-[#6E6A63]">
              Batangas State University – The National Engineering University · Alangilan Campus
              (College of Engineering)
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <button
            type="button"
            onClick={onLaunchCapture}
            className="font-medium text-[#57534E] hover:text-[#141413] cursor-pointer transition"
          >
            Field Capture
          </button>
          <button
            type="button"
            onClick={() => onLaunchOperations('tickets')}
            className="font-medium text-[#57534E] hover:text-[#141413] cursor-pointer transition"
          >
            Defect Queue
          </button>
          <button
            type="button"
            onClick={() => onLaunchOperations('reports')}
            className="font-medium text-[#57534E] hover:text-[#141413] cursor-pointer transition"
          >
            Building Reports
          </button>
          <button
            type="button"
            onClick={() => onLaunchOperations('eval')}
            className="font-medium text-[#57534E] hover:text-[#141413] cursor-pointer transition"
          >
            Evaluation
          </button>
          <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-mono text-[#6E6A63] pl-2 border-l border-[#E5E2DC]">
            <CheckCircle2 className="w-3 h-3 text-[#15803D]" />
            On-device inference · No cloud required
          </span>
        </div>
      </footer>
    </div>
  );
}
