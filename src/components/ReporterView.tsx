import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  GitMerge,
  MapPin,
  RotateCcw,
  Send,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  DefectCategory,
  DeviceCapabilities,
  LocalAnalysisResult,
  Severity,
  Ticket,
  UserRole,
  UserSetup,
} from '../types/balisong';
import { CAMPUS_BUILDINGS, SAMPLE_PRESETS } from '../data/campusData';
import { analyzeMediaFrame, findSiameseDuplicate } from '../engine/localAI';
import BalisongLogo from './BalisongLogo';

interface ReporterViewProps {
  setup: UserSetup;
  onSaveSetup: (next: UserSetup) => void;
  tickets: Ticket[];
  capabilities: DeviceCapabilities;
  onSubmitReport: (payload: {
    mediaUrl: string;
    mediaType: 'image' | 'clip';
    analysis: LocalAnalysisResult;
    building: string;
    room: string;
    role: UserRole;
    mergedTicketId?: string;
    siameseScore?: number;
  }) => { ticketId: string; merged: boolean; reportCount: number };
  onOpenReviewTicket: (ticketId: string) => void;
}

const ROLES: UserRole[] = ['Student', 'Faculty', 'Staff'];

function severityBadgeStyle(s: Severity) {
  if (s === 'Critical') {
    return 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]';
  }
  if (s === 'High') {
    return 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]';
  }
  return 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]';
}

function severityDotColor(s: Severity) {
  if (s === 'Critical') return 'bg-[#B91C1C]';
  if (s === 'High') return 'bg-[#D97706]';
  return 'bg-[#64748B]';
}

export default function ReporterView({
  setup,
  onSaveSetup,
  tickets,
  capabilities,
  onSubmitReport,
  onOpenReviewTicket,
}: ReporterViewProps) {
  const [editingSetup, setEditingSetup] = useState(!setup.completed);
  const [draftBuilding, setDraftBuilding] = useState(setup.building);
  const [draftRoom, setDraftRoom] = useState(setup.room);
  const [draftRole, setDraftRole] = useState<UserRole>(setup.role);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [recordingClip, setRecordingClip] = useState(false);
  const [clipProgress, setClipProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showBoxes, setShowBoxes] = useState(true);

  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedType, setCapturedType] = useState<'image' | 'clip'>('image');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<LocalAnalysisResult | null>(null);
  const [duplicateInfo, setDuplicateInfo] = useState<{ ticket: Ticket; similarity: number } | null>(
    null
  );
  const [sentResult, setSentResult] = useState<{
    ticketId: string;
    merged: boolean;
    reportCount: number;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeBuildingObj =
    CAMPUS_BUILDINGS.find((b) => b.code === draftBuilding) ?? CAMPUS_BUILDINGS[0];

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setRecordingClip(false);
    setClipProgress(0);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    setSentResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('Camera unavailable on this device. Upload an image/video or choose a sample capture below.');
    }
  };

  const runLocalScan = async (
    url: string,
    type: 'image' | 'clip',
    buildingOverride?: string,
    roomOverride?: string,
    hintCategory?: DefectCategory
  ) => {
    const b = buildingOverride ?? setup.building;
    const r = roomOverride ?? setup.room;
    setCapturedUrl(url);
    setCapturedType(type);
    setAnalyzing(true);
    setAnalysis(null);
    setDuplicateInfo(null);
    setSentResult(null);
    setShowBoxes(true);

    try {
      const result = await analyzeMediaFrame(url, b, r, hintCategory);
      await new Promise((res) => setTimeout(res, 220));
      const dup = findSiameseDuplicate(result.embedding, b, r, result.category, tickets);
      setAnalysis(result);
      setDuplicateInfo(dup.match ? { ticket: dup.match, similarity: dup.similarity } : null);
    } finally {
      setAnalyzing(false);
    }
  };

  const captureCameraFrame = (asClip: boolean) => {
    const video = videoRef.current;
    if (!video) return;

    const snap = () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 960;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      stopCamera();
      void runLocalScan(dataUrl, asClip ? 'clip' : 'image');
    };

    if (!asClip) {
      snap();
      return;
    }

    setRecordingClip(true);
    setClipProgress(0);
    const start = Date.now();
    const duration = 2200;
    const timer = window.setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - start) / duration) * 100));
      setClipProgress(pct);
      if (pct >= 100) {
        window.clearInterval(timer);
        setRecordingClip(false);
        snap();
      }
    }, 60);
  };

  const handleFilePick = (file: File) => {
    stopCamera();
    const isVideo = file.type.startsWith('video/');
    const objUrl = URL.createObjectURL(file);

    if (!isVideo) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          void runLocalScan(reader.result, 'image');
        }
      };
      reader.readAsDataURL(file);
      return;
    }

    // Extract frame from uploaded video clip locally in browser
    const vid = document.createElement('video');
    vid.src = objUrl;
    vid.muted = true;
    vid.playsInline = true;
    vid.onloadeddata = () => {
      vid.currentTime = Math.min(0.6, vid.duration / 2 || 0);
    };
    vid.onseeked = () => {
      const canvas = document.createElement('canvas');
      canvas.width = vid.videoWidth || 960;
      canvas.height = vid.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
        const frameUrl = canvas.toDataURL('image/jpeg', 0.9);
        URL.revokeObjectURL(objUrl);
        void runLocalScan(frameUrl, 'clip');
      }
    };
  };

  const handleSampleClick = (preset: (typeof SAMPLE_PRESETS)[number]) => {
    stopCamera();
    void runLocalScan(preset.mediaUrl, 'clip', setup.building, setup.room, preset.category);
  };

  const handleSend = () => {
    if (!capturedUrl || !analysis) return;
    const res = onSubmitReport({
      mediaUrl: capturedUrl,
      mediaType: capturedType,
      analysis,
      building: setup.building,
      room: setup.room,
      role: setup.role,
      mergedTicketId: duplicateInfo?.ticket.id,
      siameseScore: duplicateInfo?.similarity,
    });
    setSentResult(res);
  };

  const resetCapture = () => {
    setCapturedUrl(null);
    setAnalysis(null);
    setDuplicateInfo(null);
    setSentResult(null);
    setCameraError(null);
  };

  // STATION SETUP VIEW
  if (editingSetup) {
    return (
      <div className="max-w-lg mx-auto pt-3 sm:pt-6">
        <div className="surface-panel rounded-xl overflow-hidden">
          {/* Header */}
          <div className="px-6 py-4 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BalisongLogo size={36} />
              <div>
                <h1 className="text-base font-bold tracking-tight text-[#141413]">Station Setup</h1>
                <p className="text-xs text-[#6E6A63]">
                  BatStateU Alangilan Campus · Saved locally
                </p>
              </div>
            </div>
            {setup.completed && (
              <button
                type="button"
                onClick={() => setEditingSetup(false)}
                className="text-xs font-semibold text-[#57534E] hover:text-[#141413] px-2.5 py-1.5 rounded-md hover:bg-[#EAE6DF] transition cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="p-6 space-y-5">
            {/* Building Grid */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                  Building
                </label>
                <span className="text-[11px] font-mono text-[#6E6A63]">{draftBuilding}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CAMPUS_BUILDINGS.map((b) => {
                  const selected = draftBuilding === b.code;
                  return (
                    <button
                      key={b.code}
                      type="button"
                      onClick={() => {
                        setDraftBuilding(b.code);
                        setDraftRoom(b.rooms[0]);
                      }}
                      className={`px-3 py-2.5 rounded-lg text-left border transition cursor-pointer flex items-center justify-between gap-2 ${
                        selected
                          ? 'bg-[#161615] text-white border-[#161615]'
                          : 'bg-white text-[#141413] border-[#E5E2DC] hover:border-[#C9C3B8]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold">{b.code}</div>
                        <div
                          className={`text-[11px] truncate ${
                            selected ? 'text-neutral-300' : 'text-[#6E6A63]'
                          }`}
                        >
                          {b.label}
                        </div>
                      </div>
                      {selected && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Room Selector */}
            <div className="space-y-2">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63] block">
                Room / Zone
              </label>
              <div className="flex flex-wrap gap-1.5">
                {activeBuildingObj.rooms.map((rm) => {
                  const active = draftRoom === rm;
                  return (
                    <button
                      key={rm}
                      type="button"
                      onClick={() => setDraftRoom(rm)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border transition cursor-pointer ${
                        active
                          ? 'bg-[#161615] text-white border-[#161615]'
                          : 'bg-white text-[#57534E] border-[#E5E2DC] hover:text-[#141413] hover:border-[#C9C3B8]'
                      }`}
                    >
                      {rm}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={draftRoom}
                onChange={(e) => setDraftRoom(e.target.value)}
                placeholder="Or enter a specific room or wing..."
                className="w-full bg-[#FAF9F6] border border-[#DDD8D0] rounded-lg px-3.5 py-2 text-xs font-medium text-[#141413] placeholder:text-[#9C968E] focus:outline-none focus:border-[#161615] focus:bg-white transition"
              />
            </div>

            {/* Reporter Role */}
            <div className="space-y-2">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63] block">
                Reporter Role
              </label>
              <div className="bg-[#EAE6DF] p-1 rounded-lg grid grid-cols-3 gap-1 border border-[#DFDBD2]">
                {ROLES.map((r) => {
                  const active = draftRole === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setDraftRole(r)}
                      className={`py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                          : 'text-[#57534E] hover:text-[#141413]'
                      }`}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onSaveSetup({
                  building: draftBuilding,
                  room: draftRoom.trim() || activeBuildingObj.rooms[0],
                  role: draftRole,
                  completed: true,
                });
                setEditingSetup(false);
              }}
              className="w-full btn-primary py-3 rounded-lg text-sm font-semibold cursor-pointer"
            >
              {setup.completed ? 'Update Station' : 'Save Station & Continue'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const viewfinderStatus = analyzing
    ? 'Scanning frame…'
    : recordingClip
      ? `Recording clip · ${clipProgress}%`
      : cameraActive
        ? 'Camera live'
        : analysis
          ? `Analyzed in ${analysis.latencyMs} ms`
          : 'Ready';

  const pixelMetrics = analysis
    ? [
        { label: 'Edge Density', value: analysis.pixelStats.edgeDensity, color: 'bg-[#161615]' },
        { label: 'Moisture', value: analysis.pixelStats.moistureIndex, color: 'bg-[#2563EB]' },
        { label: 'Scorch / Char', value: analysis.pixelStats.scorchIndex, color: 'bg-[#B91C1C]' },
        { label: 'Oxidation / Rust', value: analysis.pixelStats.rustIndex, color: 'bg-[#D97706]' },
      ]
    : [];

  // MAIN FIELD CAPTURE WORKSPACE
  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT COLUMN: OPTICAL VIEWFINDER & SAMPLE STRIP */}
      <div className="lg:col-span-7 surface-panel rounded-xl overflow-hidden">
        {/* Top Instrument Bar */}
        <div className="px-4 py-2.5 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setDraftBuilding(setup.building);
              setDraftRoom(setup.room);
              setDraftRole(setup.role);
              setEditingSetup(true);
            }}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#141413] hover:text-[#B91C1C] transition cursor-pointer group"
          >
            <MapPin className="w-3.5 h-3.5 text-[#B91C1C] shrink-0" />
            <span>
              {setup.building} · {setup.room}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#EAE6DF] text-[10px] font-mono text-[#57534E]">
              {setup.role}
            </span>
            <span className="text-[11px] font-medium text-[#6E6A63] group-hover:underline">
              Edit
            </span>
          </button>

          <div
            title={capabilities.runtimeLabel}
            className="flex items-center gap-1.5 text-[11px] font-mono text-[#57534E] tabular"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                analyzing || recordingClip
                  ? 'bg-[#B91C1C] animate-pulse'
                  : cameraActive || analysis
                    ? 'bg-[#15803D]'
                    : 'bg-[#9C968E]'
              }`}
            />
            <span>{viewfinderStatus}</span>
          </div>
        </div>

        {/* Viewfinder / Preview Stage */}
        <div className="p-3 sm:p-4">
          <div
            onDragOver={(e) => {
              if (cameraActive || recordingClip) return;
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              if (cameraActive || recordingClip) return;
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFilePick(file);
            }}
            className={`relative rounded-lg overflow-hidden aspect-[4/3] border transition ${
              isDragging
                ? 'border-[#B91C1C] ring-2 ring-[#B91C1C]/20 bg-[#111214]'
                : capturedUrl || cameraActive
                  ? 'border-[#27272A] bg-[#111214]'
                  : 'border-[#E5E2DC] bg-[#FAF9F6]'
            }`}
          >
            {cameraActive ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />

                {/* Minimal Rule-of-Thirds & Hairline Corner Reticles */}
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
                  <div className="absolute inset-5">
                    <span className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-white/75" />
                    <span className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-white/75" />
                    <span className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-white/75" />
                    <span className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-white/75" />
                  </div>
                </div>

                {/* Top Camera Overlay */}
                <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
                  {recordingClip ? (
                    <div className="px-2.5 py-1 rounded-md bg-[#B91C1C] text-white text-[11px] font-mono font-semibold flex items-center gap-2 tabular">
                      <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                      <span>REC {clipProgress}%</span>
                    </div>
                  ) : (
                    <div className="px-2.5 py-1 rounded-md bg-[#111214]/75 text-white/90 border border-white/15 text-[11px] font-mono">
                      LIVE FEED
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-2.5 py-1 rounded-md bg-[#111214]/80 hover:bg-[#111214] text-white border border-white/15 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition"
                  >
                    <X className="w-3.5 h-3.5" />
                    Close
                  </button>
                </div>

                {/* Translucent Shutter Bar */}
                <div className="absolute bottom-3.5 inset-x-0 flex justify-center px-3">
                  <div className="bg-[#111214]/85 backdrop-blur-md border border-white/15 rounded-xl px-3 py-2 flex items-center gap-2.5 shadow-lg">
                    <button
                      type="button"
                      onClick={() => captureCameraFrame(false)}
                      disabled={recordingClip}
                      className="btn-crimson px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Take Photo
                    </button>
                    <button
                      type="button"
                      onClick={() => captureCameraFrame(true)}
                      disabled={recordingClip}
                      className="px-3.5 py-2 rounded-lg bg-white/12 hover:bg-white/20 text-white border border-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
                    >
                      <Video className="w-3.5 h-3.5" />
                      3s Clip
                    </button>
                  </div>
                </div>
              </>
            ) : capturedUrl ? (
              <>
                <img
                  src={capturedUrl}
                  alt="Captured facility defect"
                  className="w-full h-full object-cover"
                />

                {/* Optical Scanning Beam */}
                {analyzing && (
                  <div className="absolute inset-0 bg-[#111214]/30 overflow-hidden">
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-[#EF4444] shadow-[0_0_16px_4px_rgba(239,68,68,0.5)] animate-scan-sweep" />
                    <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-md bg-[#111214]/90 border border-white/15 text-white text-[11px] font-mono flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#EF4444] animate-pulse" />
                      <span>Running local defect &amp; similarity check…</span>
                    </div>
                  </div>
                )}

                {/* Toggleable YOLO Detection Bounding Boxes */}
                {analysis &&
                  showBoxes &&
                  analysis.boxes.map((box, idx) => {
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
                          className={`absolute px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold whitespace-nowrap border border-white/15 bg-[#111214]/90 tabular ${
                            insideTop ? 'top-1.5 left-1.5' : '-top-6 left-0'
                          } ${idx === 0 ? 'text-white' : 'text-[#FCD34D]'}`}
                        >
                          {box.label} {Math.round(box.confidence * 100)}%
                        </span>
                      </div>
                    );
                  })}

                {/* Top-Right Compact Overlay Controls */}
                {analysis && (
                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowBoxes((v) => !v)}
                      className="px-2 py-1 rounded-md bg-[#111214]/85 hover:bg-[#111214] text-white border border-white/15 text-[11px] font-mono flex items-center gap-1 cursor-pointer transition"
                    >
                      {showBoxes ? (
                        <Eye className="w-3 h-3" />
                      ) : (
                        <EyeOff className="w-3 h-3" />
                      )}
                      <span>Boxes</span>
                    </button>
                    <div className="px-2.5 py-1 rounded-md bg-[#111214]/85 text-white border border-white/15 text-[11px] font-mono tabular">
                      {analysis.latencyMs} ms
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* Empty Ready State — Architectural Drafting Surface */
              <div className="w-full h-full cad-bg flex flex-col items-center justify-center p-6 text-center relative">
                {/* Corner alignment brackets */}
                <span className="pointer-events-none absolute top-4 left-4 w-4 h-4 border-t border-l border-[#C9C3B8]" />
                <span className="pointer-events-none absolute top-4 right-4 w-4 h-4 border-t border-r border-[#C9C3B8]" />
                <span className="pointer-events-none absolute bottom-4 left-4 w-4 h-4 border-b border-l border-[#C9C3B8]" />
                <span className="pointer-events-none absolute bottom-4 right-4 w-4 h-4 border-b border-r border-[#C9C3B8]" />

                <div className="w-11 h-11 rounded-lg bg-white border border-[#E5E2DC] flex items-center justify-center mb-3.5 shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
                  <Camera className="w-5 h-5 text-[#141413]" />
                </div>

                <h2 className="text-sm sm:text-base font-semibold text-[#141413]">
                  {isDragging ? 'Drop photo or video to scan' : 'Capture a photo or 3-second clip'}
                </h2>
                <p className="text-xs text-[#6E6A63] max-w-xs mt-1 leading-relaxed">
                  Drop an image or video here, or use your device camera for instant local triage.
                </p>

                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
                  <button
                    type="button"
                    onClick={startCamera}
                    className="btn-primary px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Open Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-secondary px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload File
                  </button>
                </div>

                {cameraError && (
                  <p className="mt-3 px-3 py-1.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[11px] font-medium text-[#B91C1C] max-w-sm">
                    {cameraError}
                  </p>
                )}
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFilePick(f);
              e.target.value = '';
            }}
          />
        </div>

        {/* Sample Campus Captures Strip */}
        {!cameraActive && !recordingClip && (
          <div className="px-4 py-3.5 bg-[#FAF9F6] border-t border-[#E5E2DC] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Sample Campus Captures
              </span>
              <span className="text-[11px] text-[#6E6A63]">Runs live pixel analysis locally</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {SAMPLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSampleClick(preset)}
                  className="group rounded-lg border border-[#E5E2DC] bg-white p-1.5 text-left hover:border-[#161615] transition cursor-pointer"
                >
                  <div className="aspect-[4/3] rounded overflow-hidden bg-[#111214]">
                    <img
                      src={preset.mediaUrl}
                      alt={preset.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-200"
                    />
                  </div>
                  <div className="px-1 pt-1.5 pb-0.5">
                    <div className="text-xs font-semibold text-[#141413] truncate">
                      {preset.title}
                    </div>
                    <div className="text-[10px] font-mono text-[#6E6A63] truncate">
                      {preset.category} · {preset.building}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT COLUMN: LIVE TRIAGE SHEET / CONFIRMATION / RECENT QUEUE */}
      <div className="lg:col-span-5 space-y-4">
        {/* STATE A: SUBMISSION CONFIRMATION */}
        {sentResult ? (
          <div className="surface-panel rounded-xl overflow-hidden">
            <div className="p-6 text-center space-y-4">
              <div className="w-12 h-12 mx-auto rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#15803D]">
                  {sentResult.merged ? 'Merged with Open Ticket' : 'Ticket Submitted'}
                </div>
                <div className="text-2xl font-mono font-bold text-[#141413] tabular">
                  {sentResult.ticketId}
                </div>
                <p className="text-xs text-[#57534E] max-w-xs mx-auto leading-relaxed">
                  {sentResult.merged
                    ? `Siamese similarity verified. Report count incremented to ×${sentResult.reportCount}.`
                    : 'Ticket created. 3D reconstruction and PINN repair evaluation queued in Operations.'}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={resetCapture}
                  className="btn-primary px-4 py-2.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  New Capture
                </button>
                <button
                  type="button"
                  onClick={() => onOpenReviewTicket(sentResult.ticketId)}
                  className="btn-secondary px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Inspect in Operations</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ) : analyzing ? (
          /* STATE B: STRUCTURED SCANNING CHECKLIST */
          <div className="surface-panel rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#141413]">On-Device Triage</span>
              <span className="text-[11px] font-mono text-[#B91C1C] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C] animate-pulse" />
                Processing
              </span>
            </div>
            <div className="divide-y divide-[#EFECE6]">
              {[
                { step: '01', title: 'Feature extraction & Sobel edge map' },
                { step: '02', title: 'INT8 defect & severity inference' },
                { step: '03', title: '64D Siamese duplicate check' },
              ].map((item) => (
                <div key={item.step} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] font-semibold text-[#6E6A63]">
                      {item.step}
                    </span>
                    <span className="text-xs font-medium text-[#141413]">{item.title}</span>
                  </div>
                  <span className="w-2 h-2 rounded-full bg-[#D97706] animate-pulse" />
                </div>
              ))}
            </div>
          </div>
        ) : analysis ? (
          /* STATE C: TRIAGE SUMMARY SHEET */
          <div className="surface-panel rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${severityBadgeStyle(
                    analysis.severity
                  )}`}
                >
                  {analysis.severity}
                </span>
                <span className="text-xs font-semibold text-[#57534E]">{analysis.category}</span>
              </div>
              <span className="text-[11px] font-mono font-semibold text-[#141413] tabular">
                {Math.round(analysis.confidence * 100)}% conf
              </span>
            </div>

            <div className="p-4 space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-[#141413]">
                  {analysis.facilityObject}
                </h3>
                <p className="text-xs text-[#57534E] leading-relaxed">{analysis.summary}</p>
              </div>

              {/* Metadata Hairline Grid */}
              <div className="grid grid-cols-2 border border-[#E5E2DC] rounded-lg divide-x divide-y divide-[#E5E2DC] bg-[#FAF9F6] overflow-hidden">
                <div className="p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                    Assigned Unit
                  </div>
                  <div className="text-xs font-semibold text-[#141413] mt-0.5 truncate">
                    {analysis.office}
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                    Location
                  </div>
                  <div className="text-xs font-semibold text-[#141413] mt-0.5 truncate">
                    {setup.building} · {setup.room}
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                    Media Type
                  </div>
                  <div className="text-xs font-medium text-[#141413] mt-0.5">
                    {capturedType === 'clip' ? 'Video Clip' : 'Still Frame'}
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                    Inference
                  </div>
                  <div className="text-xs font-mono font-medium text-[#141413] mt-0.5 tabular">
                    {analysis.latencyMs} ms · {capabilities.quantization}
                  </div>
                </div>
              </div>

              {/* Pixel Signal Telemetry */}
              <div className="surface-inset rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                    Pixel Signal Telemetry
                  </span>
                  <span className="text-[10px] font-mono text-[#6E6A63]">192×144 Sobel/HSV</span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                  {pixelMetrics.map((m) => (
                    <div key={m.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#57534E] font-medium">{m.label}</span>
                        <span className="font-mono font-semibold text-[#141413] tabular">
                          {m.value}%
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-[#EAE6DF] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${m.color}`}
                          style={{ width: `${Math.min(100, Math.max(4, m.value))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Siamese Duplicate Match Callout */}
              {duplicateInfo && (
                <div className="border border-[#FDE68A] bg-[#FFFBEB] rounded-lg p-3 flex items-start gap-2.5">
                  <GitMerge className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-semibold text-[#92400E] tabular">
                      Visual match ({Math.round(duplicateInfo.similarity * 100)}%) with{' '}
                      <span className="font-mono">{duplicateInfo.ticket.id}</span>
                    </div>
                    <div className="text-[11px] text-[#B45309]">
                      Will merge into open ticket (×{duplicateInfo.ticket.reportCount + 1} reports).
                    </div>
                  </div>
                </div>
              )}

              {/* Immediate Containment Actions Preview */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                  Immediate Actions
                </div>
                <ul className="space-y-1">
                  {analysis.shortTerm.map((act, idx) => (
                    <li
                      key={idx}
                      className="text-xs text-[#141413] flex items-center gap-2"
                    >
                      <span className="font-mono text-[10px] text-[#6E6A63] tabular">
                        0{idx + 1}
                      </span>
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="px-4 py-3 bg-[#FAF9F6] border-t border-[#E5E2DC] flex items-center gap-2.5">
              <button
                type="button"
                onClick={resetCapture}
                className="btn-secondary px-3.5 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retake
              </button>
              <button
                type="button"
                onClick={handleSend}
                className="flex-1 btn-primary py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {duplicateInfo ? 'Merge & Submit' : 'Submit Ticket'}
              </button>
            </div>
          </div>
        ) : (
          /* STATE D: IDLE — RECENT CAMPUS TICKETS & PIPELINE INFO */
          <>
            <div className="surface-panel rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#141413]">Recent Campus Tickets</h3>
                {tickets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenReviewTicket(tickets[0].id)}
                    className="text-[11px] font-semibold text-[#57534E] hover:text-[#141413] flex items-center gap-1 cursor-pointer"
                  >
                    <span>View all</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="divide-y divide-[#EFECE6]">
                {tickets.slice(0, 4).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onOpenReviewTicket(t.id)}
                    className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-[#FAF9F6] transition cursor-pointer"
                  >
                    <div className="relative w-11 h-9 rounded overflow-hidden bg-[#111214] border border-[#E5E2DC] shrink-0">
                      <img
                        src={t.mediaUrl}
                        alt={t.facilityObject}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${severityDotColor(
                            t.severity
                          )}`}
                        />
                        <span className="font-mono text-xs font-semibold text-[#141413]">
                          {t.id}
                        </span>
                        <span className="text-xs text-[#57534E] truncate">
                          {t.building} · {t.room}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6E6A63] truncate mt-0.5">
                        {t.facilityObject}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-[#F1EFEA] text-[#57534E] shrink-0">
                      {t.status}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="surface-panel rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                  On-Device Workflow
                </span>
                <span className="text-[10px] font-mono text-[#6E6A63]">
                  {capabilities.cores}C · {capabilities.quantization}
                </span>
              </div>
              <div className="divide-y divide-[#EFECE6]">
                {[
                  {
                    num: '01',
                    title: 'Capture',
                    desc: 'Snap a photo or short clip from any campus corridor or lab.',
                  },
                  {
                    num: '02',
                    title: 'Local Triage & Dedup',
                    desc: 'YOLO bounding boxes, severity scoring, and Siamese ticket matching.',
                  },
                  {
                    num: '03',
                    title: '3D + PINN Routing',
                    desc: 'Depth reconstruction, repair simulation, and unit dispatch.',
                  },
                ].map((row) => (
                  <div key={row.num} className="px-4 py-2.5 flex items-start gap-3">
                    <span className="font-mono text-[11px] font-semibold text-[#B91C1C] mt-0.5">
                      {row.num}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#141413]">{row.title}</div>
                      <div className="text-[11px] text-[#6E6A63] leading-snug">{row.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
