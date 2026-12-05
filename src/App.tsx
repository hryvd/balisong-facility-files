import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Home, LayoutDashboard } from 'lucide-react';
import type {
  DefectCategory,
  LocalAnalysisResult,
  PINNSimulation,
  Severity,
  Ticket,
  TicketStatus,
  UserRole,
  UserSetup,
} from './types/balisong';
import { compileBuildingReports, createInitialTickets } from './data/campusData';
import {
  analyzeMediaFrame,
  getDeviceCapabilities,
  predictLSTMRecurrence,
  reconstruct3DFromImage,
  runPINNSimulation,
} from './engine/localAI';
import BalisongLogo from './components/BalisongLogo';
import LandingView from './components/LandingView';
import ReporterView from './components/ReporterView';
import ReviewView from './components/ReviewView';

const SETUP_STORAGE_KEY = 'balisong_user_setup_v1';

function loadInitialSetup(): UserSetup {
  try {
    const raw = localStorage.getItem(SETUP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as UserSetup;
      if (parsed.building && parsed.room && parsed.role) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    building: 'CEAFA',
    room: '2F Hall',
    role: 'Student',
    completed: false,
  };
}

export default function App() {
  const [mode, setMode] = useState<'landing' | 'report' | 'review'>('landing');
  const [reviewSection, setReviewSection] = useState<'tickets' | 'reports' | 'eval'>('tickets');
  const [setup, setSetup] = useState<UserSetup>(loadInitialSetup);
  const [tickets, setTickets] = useState<Ticket[]>(createInitialTickets);
  const [selectedTicketId, setSelectedTicketId] = useState<string>('BL-101');
  const [routedBuildings, setRoutedBuildings] = useState<Record<string, boolean>>({
    COE: true,
  });
  const nextNumRef = useRef(105);
  const capabilities = useMemo(() => getDeviceCapabilities(), []);

  // Background Local AI hydration: compute Siamese embeddings & cached 3D Splats for seeded tickets
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      const initial = createInitialTickets();
      for (const t of initial) {
        if (cancelled) return;
        try {
          const analysis = await analyzeMediaFrame(t.mediaUrl, t.building, t.room, t.category);
          const splat = t.needs3D ? await reconstruct3DFromImage(t.mediaUrl, t.boxes[0]) : undefined;
          if (cancelled) return;
          setTickets((prev) =>
            prev.map((item) =>
              item.id === t.id
                ? {
                    ...item,
                    embedding: analysis.embedding,
                    splat3D: splat ?? item.splat3D,
                    splatLoading: false,
                  }
                : item
            )
          );
        } catch {
          // Keep ticket gracefully if image cannot be sampled
        }
      }
    };
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  const reports = useMemo(
    () => compileBuildingReports(tickets, routedBuildings),
    [tickets, routedBuildings]
  );

  const hasOpenCritical = useMemo(
    () => tickets.some((t) => t.severity === 'Critical' && t.status !== 'Resolved'),
    [tickets]
  );

  const handleSaveSetup = (next: UserSetup) => {
    setSetup(next);
    try {
      localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const triggerBackground3D = (ticketId: string, mediaUrl: string, box: Ticket['boxes'][0]) => {
    setTickets((prev) =>
      prev.map((t) => (t.id === ticketId ? { ...t, splatLoading: true, needs3D: true } : t))
    );
    window.setTimeout(() => {
      void reconstruct3DFromImage(mediaUrl, box).then((splat) => {
        setTickets((prev) =>
          prev.map((t) =>
            t.id === ticketId
              ? {
                  ...t,
                  splat3D: splat,
                  splatLoading: false,
                  pinn: runPINNSimulation(t.category, t.severity, 1.0, splat.damagedAreaCm2),
                }
              : t
          )
        );
      });
    }, 180);
  };

  const handleSubmitReport = (payload: {
    mediaUrl: string;
    mediaType: 'image' | 'clip';
    analysis: LocalAnalysisResult;
    building: string;
    room: string;
    role: UserRole;
    mergedTicketId?: string;
    siameseScore?: number;
  }): { ticketId: string; merged: boolean; reportCount: number } => {
    if (payload.mergedTicketId) {
      let updatedCount = 2;
      let targetFor3D: Ticket | null = null;

      setTickets((prev) =>
        prev.map((t) => {
          if (t.id !== payload.mergedTicketId) return t;
          updatedCount = t.reportCount + 1;
          const nextLstm = predictLSTMRecurrence(t.severity, updatedCount, t.category);
          const updated: Ticket = {
            ...t,
            reportCount: updatedCount,
            siameseScore: payload.siameseScore ?? t.siameseScore,
            needs3D: true,
            lstm: nextLstm,
          };
          if (!t.splat3D) targetFor3D = updated;
          return updated;
        })
      );

      if (targetFor3D) {
        const t3d = targetFor3D as Ticket;
        triggerBackground3D(t3d.id, t3d.mediaUrl, t3d.boxes[0]);
      }

      setSelectedTicketId(payload.mergedTicketId);
      return { ticketId: payload.mergedTicketId, merged: true, reportCount: updatedCount };
    }

    const id = `BL-${nextNumRef.current++}`;
    const needs3D = payload.analysis.severity !== 'Medium';
    const newTicket: Ticket = {
      id,
      building: payload.building,
      room: payload.room,
      role: payload.role,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      mediaUrl: payload.mediaUrl,
      mediaType: payload.mediaType,
      category: payload.analysis.category,
      facilityObject: payload.analysis.facilityObject,
      severity: payload.analysis.severity,
      confidence: payload.analysis.confidence,
      summary: payload.analysis.summary,
      boxes: payload.analysis.boxes,
      embedding: payload.analysis.embedding,
      reportCount: 1,
      status: needs3D ? '3D Queued' : 'New',
      office: payload.analysis.office,
      shortTerm: payload.analysis.shortTerm.map((label) => ({ label, done: false })),
      longTerm: payload.analysis.longTerm.map((label) => ({ label, done: false })),
      latencyMs: payload.analysis.latencyMs,
      needs3D,
      splatLoading: needs3D,
      pinn: runPINNSimulation(payload.analysis.category, payload.analysis.severity),
      lstm: predictLSTMRecurrence(payload.analysis.severity, 1, payload.analysis.category),
      labeledVerified: false,
    };

    setTickets((prev) => [newTicket, ...prev]);
    setSelectedTicketId(id);

    if (needs3D) {
      triggerBackground3D(id, newTicket.mediaUrl, newTicket.boxes[0]);
    }

    return { ticketId: id, merged: false, reportCount: 1 };
  };

  const handleToggleAction = (ticketId: string, bucket: 'shortTerm' | 'longTerm', index: number) => {
    setTickets((prev) =>
      prev.map((t) => {
        if (t.id !== ticketId) return t;
        const nextList = t[bucket].map((item, idx) =>
          idx === index ? { ...item, done: !item.done } : item
        );
        return { ...t, [bucket]: nextList };
      })
    );
  };

  const handleUpdateStatus = (ticketId: string, status: TicketStatus) => {
    setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, status } : t)));
  };

  const handleTrigger3D = (ticketId: string) => {
    const found = tickets.find((t) => t.id === ticketId);
    if (!found) return;
    triggerBackground3D(found.id, found.mediaUrl, found.boxes[0]);
  };

  const handleSelectPINNOption = (ticketId: string, optionId: string) => {
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId && t.pinn
          ? { ...t, pinn: { ...t.pinn, selectedOptionId: optionId } }
          : t
      )
    );
  };

  const handleApprovePINN = (ticketId: string) => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId && t.pinn
          ? {
              ...t,
              status: t.status === 'Resolved' ? 'Resolved' : 'Approved',
              pinn: { ...t.pinn, approvedByEngineer: true, approvedAt: now },
            }
          : t
      )
    );
  };

  const handleUpdatePINN = (ticketId: string, next: PINNSimulation) => {
    setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, pinn: next } : t)));
  };

  const handleUploadProof = (ticketId: string, dataUrl: string) => {
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId ? { ...t, repairProofUrl: dataUrl, status: 'Resolved' } : t
      )
    );
  };

  const handleRouteReport = (building: string) => {
    setRoutedBuildings((prev) => ({ ...prev, [building]: true }));
  };

  const handleVerifyLabel = (ticketId: string, category: DefectCategory, severity: Severity) => {
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId ? { ...t, category, severity, labeledVerified: true } : t
      )
    );
  };

  const computeBackend = capabilities.webgpu
    ? 'WebGPU'
    : capabilities.webgl2
      ? 'WebGL2'
      : 'CPU';

  return (
    <div className="min-h-screen bg-[#F6F5F2] text-[#141413] pb-12">
      {/* Precision Full-Width Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#F6F5F2]/92 backdrop-blur-md border-b border-[#E5E2DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setMode('landing')}
            className="flex items-center gap-2.5 cursor-pointer group focus:outline-none shrink-0"
          >
            <BalisongLogo size={30} />
            {/* Mobile stacked lockup */}
            <div className="flex flex-col text-left sm:hidden leading-tight">
              <span className="text-[13px] font-bold tracking-tight text-[#141413]">
                BALISONG<span className="text-[#B91C1C]">:</span>
              </span>
              <span className="text-[10px] font-medium text-[#57534E]">Facility Files</span>
            </div>
            {/* Desktop inline lockup */}
            <div className="hidden sm:flex items-center gap-2.5">
              <span className="text-[15px] font-bold tracking-tight text-[#141413]">
                BALISONG<span className="text-[#B91C1C]">:</span>{' '}
                <span className="font-medium text-[#57534E]">Facility Files</span>
              </span>
              <span className="hidden xl:inline-block h-3.5 w-px bg-[#DDD8D0]" />
              <span className="hidden xl:inline text-xs font-medium text-[#6E6A63]">
                BatStateU Alangilan
              </span>
            </div>
          </button>

          {/* Segmented Mode Switcher */}
          <nav
            aria-label="Workspace mode"
            className="bg-[#EAE6DF] p-1 rounded-lg flex items-center gap-0.5 border border-[#DFDBD2]"
          >
            <button
              type="button"
              onClick={() => setMode('landing')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                mode === 'landing'
                  ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-[#57534E] hover:text-[#141413]'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Overview</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('report')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                mode === 'report'
                  ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-[#57534E] hover:text-[#141413]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="sm:hidden">Capture</span>
              <span className="hidden sm:inline">Field Capture</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('review')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                mode === 'review'
                  ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-[#57534E] hover:text-[#141413]'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Operations</span>
              <span
                className={`ml-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold tabular ${
                  mode === 'review'
                    ? 'bg-[#F1EFEA] text-[#141413]'
                    : 'bg-white/70 text-[#57534E]'
                }`}
              >
                {hasOpenCritical && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C]" aria-hidden="true" />
                )}
                {tickets.length}
              </span>
            </button>
          </nav>

          {/* Device Compute Telemetry */}
          <div
            title={capabilities.runtimeLabel}
            className="hidden sm:flex items-center gap-2 text-[11px] font-mono text-[#57534E] bg-white border border-[#E5E2DC] px-2.5 py-1 rounded-md tabular"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#15803D]" aria-hidden="true" />
            <span>On-Device · {computeBackend}</span>
          </div>
        </div>
      </header>

      {/* Main Stage */}
      <main className="px-4 sm:px-6 py-5 sm:py-6">
        {mode === 'landing' ? (
          <LandingView
            tickets={tickets}
            reports={reports}
            capabilities={capabilities}
            onLaunchCapture={() => setMode('report')}
            onLaunchOperations={(sec) => {
              if (sec) setReviewSection(sec);
              setMode('review');
            }}
            onInspectTicket={(ticketId) => {
              setSelectedTicketId(ticketId);
              setReviewSection('tickets');
              setMode('review');
            }}
          />
        ) : mode === 'report' ? (
          <ReporterView
            setup={setup}
            onSaveSetup={handleSaveSetup}
            tickets={tickets}
            capabilities={capabilities}
            onSubmitReport={handleSubmitReport}
            onOpenReviewTicket={(ticketId) => {
              setSelectedTicketId(ticketId);
              setReviewSection('tickets');
              setMode('review');
            }}
          />
        ) : (
          <ReviewView
            tickets={tickets}
            selectedTicketId={selectedTicketId}
            onSelectTicket={setSelectedTicketId}
            reports={reports}
            capabilities={capabilities}
            datasetCount={1248}
            activeSection={reviewSection}
            onSectionChange={setReviewSection}
            onToggleAction={handleToggleAction}
            onUpdateStatus={handleUpdateStatus}
            onTrigger3D={handleTrigger3D}
            onSelectPINNOption={handleSelectPINNOption}
            onApprovePINN={handleApprovePINN}
            onUpdatePINN={handleUpdatePINN}
            onUploadProof={handleUploadProof}
            onRouteReport={handleRouteReport}
            onVerifyLabel={handleVerifyLabel}
          />
        )}
      </main>
    </div>
  );
}
