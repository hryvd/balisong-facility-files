import { useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Box,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Cpu,
  Database,
  Eye,
  EyeOff,
  GitMerge,
  ImagePlus,
  Send,
  ShieldAlert,
  Sliders,
  Wrench,
} from 'lucide-react';
import type {
  BuildingReport,
  DefectCategory,
  DeviceCapabilities,
  PINNSimulation,
  Severity,
  Ticket,
  TicketStatus,
} from '../types/balisong';
import Splat3DViewer from './Splat3DViewer';
import PINNSimulator from './PINNSimulator';

interface ReviewViewProps {
  tickets: Ticket[];
  selectedTicketId: string;
  onSelectTicket: (id: string) => void;
  reports: BuildingReport[];
  capabilities: DeviceCapabilities;
  datasetCount: number;
  activeSection?: ReviewSection;
  onSectionChange?: (section: ReviewSection) => void;
  onToggleAction: (ticketId: string, bucket: 'shortTerm' | 'longTerm', index: number) => void;
  onUpdateStatus: (ticketId: string, status: TicketStatus) => void;
  onTrigger3D: (ticketId: string) => void;
  onSelectPINNOption: (ticketId: string, optionId: string) => void;
  onApprovePINN: (ticketId: string) => void;
  onUpdatePINN: (ticketId: string, next: PINNSimulation) => void;
  onUploadProof: (ticketId: string, dataUrl: string) => void;
  onRouteReport: (building: string) => void;
  onVerifyLabel: (ticketId: string, category: DefectCategory, severity: Severity) => void;
}

type ReviewSection = 'tickets' | 'reports' | 'eval';
type InspectorTab = 'actions' | '3d' | 'pinn' | 'lstm';
type TicketFilter = 'All' | 'Critical' | 'Recurring' | 'Resolved';

const STATUS_FLOW: TicketStatus[] = ['New', '3D Queued', 'Approved', 'In Progress', 'Resolved'];
const CATEGORIES: DefectCategory[] = ['Structural', 'Plumbing', 'Electrical', 'Flooring'];
const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium'];

function severityBadgeClass(s: Severity): string {
  if (s === 'Critical') return 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]';
  if (s === 'High') return 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]';
  return 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]';
}

function severityDotClass(s: Severity): string {
  if (s === 'Critical') return 'bg-[#B91C1C]';
  if (s === 'High') return 'bg-[#D97706]';
  return 'bg-[#64748B]';
}

function statusBadgeClass(st: TicketStatus): string {
  if (st === 'Resolved') return 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]';
  if (st === 'Approved') return 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]';
  if (st === 'In Progress') return 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]';
  return 'bg-[#F1EFEA] text-[#57534E] border border-[#E5E2DC]';
}

export default function ReviewView({
  tickets,
  selectedTicketId,
  onSelectTicket,
  reports,
  capabilities,
  datasetCount,
  activeSection,
  onSectionChange,
  onToggleAction,
  onUpdateStatus,
  onTrigger3D,
  onSelectPINNOption,
  onApprovePINN,
  onUpdatePINN,
  onUploadProof,
  onRouteReport,
  onVerifyLabel,
}: ReviewViewProps) {
  const [internalSection, setInternalSection] = useState<ReviewSection>('tickets');
  const section = activeSection ?? internalSection;
  const handleSectionChange = (next: ReviewSection) => {
    setInternalSection(next);
    onSectionChange?.(next);
  };
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('actions');
  const [filter, setFilter] = useState<TicketFilter>('All');
  const [showBoxes, setShowBoxes] = useState(true);
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  const filteredTickets = tickets.filter((t) => {
    if (filter === 'Critical') return t.severity === 'Critical';
    if (filter === 'Recurring') return t.reportCount >= 2 || t.lstm.flagged;
    if (filter === 'Resolved') return t.status === 'Resolved';
    return true;
  });

  const selected =
    tickets.find((t) => t.id === selectedTicketId) ?? filteredTickets[0] ?? tickets[0];

  const criticalCount = tickets.filter((t) => t.severity === 'Critical').length;
  const avgLatency = Math.round(
    tickets.reduce((acc, t) => acc + t.latencyMs, 0) / Math.max(1, tickets.length)
  );
  const cached3DCount = tickets.filter((t) => Boolean(t.splat3D)).length;
  const verifiedCount = tickets.filter((t) => t.labeledVerified).length;

  const shortDone = selected ? selected.shortTerm.filter((i) => i.done).length : 0;
  const longDone = selected ? selected.longTerm.filter((i) => i.done).length : 0;
  const totalActions = selected ? selected.shortTerm.length + selected.longTerm.length : 0;
  const totalDone = shortDone + longDone;

  // LSTM chart constants
  const lstmLeft = 36;
  const lstmRight = 438;
  const lstmTop = 16;
  const lstmBottom = 128;
  const lstmHeight = lstmBottom - lstmTop;
  const lstmThresholdY = lstmBottom - (68 / 100) * lstmHeight;

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Top Operations Sub-Nav & Live Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bg-[#EAE6DF] p-1 rounded-lg inline-flex items-center gap-0.5 border border-[#DFDBD2]">
          {(
            [
              ['tickets', 'Defect Queue', ClipboardList, tickets.length],
              ['reports', 'Building Reports', Building2, reports.length],
              ['eval', 'Pipeline & Evaluation', BarChart3, null],
            ] as const
          ).map(([key, label, Icon, count]) => (
            <button
              key={key}
              type="button"
              onClick={() => handleSectionChange(key)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                section === key
                  ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-[#57534E] hover:text-[#141413]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
              {count !== null && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold tabular ${
                    section === key
                      ? 'bg-[#F1EFEA] text-[#141413]'
                      : 'bg-white/70 text-[#57534E]'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center divide-x divide-[#E5E2DC] bg-white border border-[#E5E2DC] rounded-lg py-1 text-[11px] font-mono text-[#57534E] tabular">
          <span className="px-3 inline-flex items-center gap-1.5 text-[#141413] font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C]" />
            {criticalCount} Critical
          </span>
          <span className="px-3">
            {cached3DCount}/{tickets.length} 3D Cached
          </span>
          <span className="px-3 hidden sm:inline">{avgLatency} ms avg</span>
        </div>
      </div>

      {/* SECTION 1: DEFECT QUEUE & ENGINEERING INSPECTOR */}
      {section === 'tickets' && selected && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Ticket Queue */}
          <div className="lg:col-span-4 surface-panel rounded-xl overflow-hidden">
            <div className="px-3 py-2.5 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center gap-1 overflow-x-auto">
              {(['All', 'Critical', 'Recurring', 'Resolved'] as TicketFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition shrink-0 cursor-pointer ${
                    filter === f
                      ? 'bg-[#161615] text-white'
                      : 'text-[#57534E] hover:text-[#141413] hover:bg-[#EAE6DF]/60'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {filteredTickets.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-xs font-medium text-[#6E6A63]">
                  No tickets match the &ldquo;{filter}&rdquo; filter.
                </p>
                <button
                  type="button"
                  onClick={() => setFilter('All')}
                  className="btn-secondary px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Show all tickets
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#EFECE6] max-h-[680px] overflow-y-auto">
                {filteredTickets.map((t) => {
                  const active = t.id === selected.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTicket(t.id)}
                      className={`relative w-full text-left px-3.5 py-3 flex items-center gap-3 transition cursor-pointer ${
                        active ? 'bg-[#FAF9F6]' : 'bg-white hover:bg-[#FAF9F6]/70'
                      }`}
                    >
                      {active && (
                        <span
                          className={`absolute left-0 top-0 bottom-0 w-[3px] ${
                            t.severity === 'Critical' ? 'bg-[#B91C1C]' : 'bg-[#161615]'
                          }`}
                        />
                      )}

                      <div className="relative w-14 h-11 rounded-md overflow-hidden shrink-0 bg-[#111214] border border-[#E5E2DC]">
                        <img
                          src={t.mediaUrl}
                          alt={t.facilityObject}
                          className="w-full h-full object-cover"
                        />
                        <span
                          className={`absolute top-1 left-1 w-2 h-2 rounded-full ring-1 ring-white ${severityDotClass(
                            t.severity
                          )}`}
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#141413]">
                            {t.id}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${statusBadgeClass(
                              t.status
                            )}`}
                          >
                            {t.status}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[#141413] truncate">
                          {t.building} · {t.room}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                          <span className="text-[#6E6A63] font-medium">{t.category}</span>
                          {t.reportCount > 1 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] font-mono font-semibold inline-flex items-center gap-0.5 tabular">
                              <GitMerge className="w-2.5 h-2.5" />×{t.reportCount}
                            </span>
                          )}
                          {t.lstm.flagged && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] font-mono font-semibold tabular">
                              LSTM {t.lstm.recurrenceRiskPct}%
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Engineering Ticket Inspector */}
          <div className="lg:col-span-8 surface-panel rounded-xl overflow-hidden">
            {/* Inspector Header */}
            <div className="px-5 py-4 border-b border-[#E5E2DC] flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#141413]">{selected.id}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${severityBadgeClass(
                      selected.severity
                    )}`}
                  >
                    {selected.severity}
                  </span>
                  <h2 className="text-sm sm:text-base font-semibold text-[#141413]">
                    {selected.facilityObject}
                  </h2>
                </div>
                <p className="text-xs text-[#57534E] leading-relaxed">{selected.summary}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6E6A63] pt-0.5">
                  <span className="font-medium text-[#141413]">
                    {selected.building} · {selected.room}
                  </span>
                  <span>·</span>
                  <span>{selected.office}</span>
                  <span>·</span>
                  <span className="font-mono tabular">
                    Reported {selected.createdAt} ({selected.role})
                  </span>
                  {selected.reportCount > 1 && (
                    <>
                      <span>·</span>
                      <span className="font-mono font-semibold text-[#B45309] inline-flex items-center gap-1 tabular">
                        <GitMerge className="w-3 h-3" />×{selected.reportCount} Merged Reports
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="ticket-status-select" className="sr-only">
                  Ticket status
                </label>
                <select
                  id="ticket-status-select"
                  value={selected.status}
                  onChange={(e) => onUpdateStatus(selected.id, e.target.value as TicketStatus)}
                  className="bg-white border border-[#DDD8D0] hover:border-[#C9C3B8] rounded-lg px-3 py-1.5 text-xs font-semibold text-[#141413] focus:outline-none focus:border-[#161615] cursor-pointer"
                >
                  {STATUS_FLOW.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 space-y-5">
              {/* Visual Evidence + Repair Proof Row */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-8 relative rounded-lg overflow-hidden bg-[#111214] aspect-[16/10] border border-[#27272A]">
                  <img
                    src={selected.mediaUrl}
                    alt={selected.facilityObject}
                    className="w-full h-full object-cover"
                  />
                  {showBoxes &&
                    selected.boxes.map((box, idx) => {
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

                  <button
                    type="button"
                    onClick={() => setShowBoxes((v) => !v)}
                    className="absolute top-2.5 right-2.5 px-2 py-1 rounded bg-[#111214]/85 hover:bg-[#111214] text-white border border-white/15 text-[11px] font-mono flex items-center gap-1 cursor-pointer transition"
                  >
                    {showBoxes ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    <span>Boxes</span>
                  </button>

                  <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded bg-[#111214]/85 border border-white/15 text-white text-[10px] font-mono tabular">
                    {selected.latencyMs} ms · {Math.round(selected.confidence * 100)}% conf
                  </div>
                </div>

                {/* Technician Repair Proof */}
                <div className="sm:col-span-4 surface-inset rounded-lg p-3 flex flex-col justify-between gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                      Repair Proof
                    </span>
                    {selected.repairProofUrl && (
                      <span className="px-2 py-0.5 rounded bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] text-[10px] font-semibold">
                        Verified
                      </span>
                    )}
                  </div>

                  {selected.repairProofUrl ? (
                    <div className="aspect-[4/3] rounded overflow-hidden border border-[#E5E2DC] bg-[#111214]">
                      <img
                        src={selected.repairProofUrl}
                        alt="Finished repair proof"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex-1 rounded border border-dashed border-[#DDD8D0] bg-white flex flex-col items-center justify-center p-3 text-center gap-1.5 min-h-[112px]">
                      <ImagePlus className="w-4 h-4 text-[#6E6A63]" />
                      <span className="text-[11px] font-medium text-[#6E6A63]">
                        No proof uploaded yet
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => proofInputRef.current?.click()}
                    className="w-full btn-secondary py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {selected.repairProofUrl ? 'Replace Proof' : 'Upload Proof'}
                  </button>
                  <input
                    ref={proofInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          onUploadProof(selected.id, reader.result);
                        }
                      };
                      reader.readAsDataURL(file);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              {/* Underline Engineering Sub-Tabs */}
              <div className="flex items-center gap-5 border-b border-[#E5E2DC] overflow-x-auto">
                {(
                  [
                    {
                      key: 'actions',
                      label: 'Action Plan',
                      Icon: Wrench,
                      badge: `${totalDone}/${totalActions}`,
                      badgeType: 'mono',
                    },
                    {
                      key: '3d',
                      label: '3D Reconstruction',
                      Icon: Box,
                      dot: Boolean(selected.splat3D),
                    },
                    {
                      key: 'pinn',
                      label: 'PINN Simulation',
                      Icon: Sliders,
                      check: Boolean(selected.pinn?.approvedByEngineer),
                    },
                    {
                      key: 'lstm',
                      label: 'LSTM Recurrence',
                      Icon: Activity,
                      badge: `${selected.lstm.recurrenceRiskPct}%`,
                      badgeType: selected.lstm.flagged ? 'critical' : 'mono',
                    },
                  ] as const
                ).map((tab) => {
                  const active = inspectorTab === tab.key;
                  const Icon = tab.Icon;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setInspectorTab(tab.key)}
                      className={`pb-2.5 -mb-px border-b-2 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                        active
                          ? 'border-[#161615] text-[#141413]'
                          : 'border-transparent text-[#6E6A63] hover:text-[#141413]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                      {'badge' in tab && tab.badge && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular ${
                            tab.badgeType === 'critical'
                              ? 'bg-[#FEF2F2] text-[#B91C1C]'
                              : 'bg-[#F1EFEA] text-[#57534E]'
                          }`}
                        >
                          {tab.badge}
                        </span>
                      )}
                      {'dot' in tab && tab.dot && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#15803D]" />
                      )}
                      {'check' in tab && tab.check && (
                        <Check className="w-3.5 h-3.5 text-[#15803D]" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* TAB: ACTION PLAN */}
              {inspectorTab === 'actions' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Immediate Containment */}
                  <div className="border border-[#E5E2DC] rounded-lg overflow-hidden bg-white">
                    <div className="px-3.5 py-2.5 bg-[#FEF2F2]/60 border-b border-[#E5E2DC] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#991B1B]">
                        Immediate Containment
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[#B91C1C] tabular">
                        {shortDone}/{selected.shortTerm.length}
                      </span>
                    </div>
                    <div className="divide-y divide-[#EFECE6]">
                      {selected.shortTerm.map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onToggleAction(selected.id, 'shortTerm', idx)}
                          className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs hover:bg-[#FAF9F6] transition cursor-pointer"
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition ${
                              item.done
                                ? 'bg-[#161615] text-white border border-[#161615]'
                                : 'border border-[#C9C3B8] bg-white'
                            }`}
                          >
                            {item.done && <Check className="w-3 h-3" />}
                          </span>
                          <span
                            className={
                              item.done
                                ? 'line-through text-[#9C968E]'
                                : 'text-[#141413] font-medium'
                            }
                          >
                            {item.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Long-Term Remediation */}
                  <div className="border border-[#E5E2DC] rounded-lg overflow-hidden bg-white">
                    <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#141413]">
                        Long-Term Remediation
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[#57534E] tabular">
                        {longDone}/{selected.longTerm.length}
                      </span>
                    </div>
                    <div className="divide-y divide-[#EFECE6]">
                      {selected.longTerm.map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onToggleAction(selected.id, 'longTerm', idx)}
                          className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs hover:bg-[#FAF9F6] transition cursor-pointer"
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition ${
                              item.done
                                ? 'bg-[#161615] text-white border border-[#161615]'
                                : 'border border-[#C9C3B8] bg-white'
                            }`}
                          >
                            {item.done && <Check className="w-3 h-3" />}
                          </span>
                          <span
                            className={
                              item.done
                                ? 'line-through text-[#9C968E]'
                                : 'text-[#141413] font-medium'
                            }
                          >
                            {item.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: 3D RECONSTRUCTION */}
              {inspectorTab === '3d' && (
                <Splat3DViewer
                  key={selected.id}
                  splat={selected.splat3D}
                  loading={selected.splatLoading}
                  onTrigger3D={() => onTrigger3D(selected.id)}
                />
              )}

              {/* TAB: PINN SIMULATION */}
              {inspectorTab === 'pinn' && selected.pinn && (
                <PINNSimulator
                  key={selected.id}
                  pinn={selected.pinn}
                  category={selected.category}
                  severity={selected.severity}
                  areaCm2={selected.splat3D?.damagedAreaCm2}
                  onSelectOption={(optId) => onSelectPINNOption(selected.id, optId)}
                  onApprove={() => onApprovePINN(selected.id)}
                  onUpdateSimulation={(next) => onUpdatePINN(selected.id, next)}
                />
              )}

              {/* TAB: LSTM RECURRENCE */}
              {inspectorTab === 'lstm' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 divide-x divide-[#E5E2DC] border border-[#E5E2DC] rounded-lg bg-[#FAF9F6] overflow-hidden">
                    <div className="px-4 py-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                        Recurrence Risk
                      </div>
                      <div
                        className={`text-xl sm:text-2xl font-mono font-bold mt-0.5 tabular ${
                          selected.lstm.flagged ? 'text-[#B91C1C]' : 'text-[#141413]'
                        }`}
                      >
                        {selected.lstm.recurrenceRiskPct}%
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                        Next Inspection
                      </div>
                      <div className="text-xl sm:text-2xl font-mono font-bold text-[#141413] mt-0.5 tabular">
                        {selected.lstm.nextInspectionDays}{' '}
                        <span className="text-xs font-normal text-[#6E6A63]">days</span>
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                        Hidden State |h|
                      </div>
                      <div className="text-xl sm:text-2xl font-mono font-bold text-[#141413] mt-0.5 tabular">
                        {selected.lstm.hiddenStateNorm}
                      </div>
                    </div>
                  </div>

                  {/* Clean SVG 6-Month Recurrence Trajectory Chart */}
                  <div className="border border-[#E5E2DC] rounded-lg bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#141413]">
                        6-Month Failure Recurrence Trajectory (%)
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 ${
                          selected.lstm.flagged
                            ? 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                            : 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]'
                        }`}
                      >
                        <ShieldAlert className="w-3 h-3" />
                        {selected.lstm.flagged ? 'High Recurrence Flag' : 'Routine Monitor'}
                      </span>
                    </div>

                    <svg viewBox="0 0 460 156" className="w-full h-40 overflow-visible">
                      {/* Horizontal Gridlines */}
                      {[0, 25, 50, 75, 100].map((v) => {
                        const y = lstmBottom - (v / 100) * lstmHeight;
                        return (
                          <g key={v}>
                            <line
                              x1={lstmLeft}
                              y1={y}
                              x2={lstmRight}
                              y2={y}
                              stroke={v === 0 ? '#DDD8D0' : '#EFECE6'}
                              strokeWidth={1}
                            />
                            <text
                              x={lstmLeft - 8}
                              y={y + 3}
                              textAnchor="end"
                              fontSize="9.5"
                              fill="#6E6A63"
                              fontFamily="IBM Plex Mono, monospace"
                            >
                              {v}
                            </text>
                          </g>
                        );
                      })}

                      {/* Dashed 68% Alert Threshold Line */}
                      <line
                        x1={lstmLeft}
                        y1={lstmThresholdY}
                        x2={lstmRight}
                        y2={lstmThresholdY}
                        stroke="#B91C1C"
                        strokeWidth={1.2}
                        strokeDasharray="4 3"
                        strokeOpacity={0.7}
                      />
                      <text
                        x={lstmRight}
                        y={lstmThresholdY - 4}
                        textAnchor="end"
                        fontSize="9"
                        fontWeight="600"
                        fill="#B91C1C"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        Flag threshold (68%)
                      </text>

                      {/* Bars */}
                      {selected.lstm.monthlyRisk.map((val, idx) => {
                        const slotW = (lstmRight - lstmLeft) / 6;
                        const barW = 30;
                        const bx = lstmLeft + idx * slotW + (slotW - barW) / 2;
                        const barH = Math.max(4, (val / 100) * lstmHeight);
                        const by = lstmBottom - barH;
                        const barFill =
                          val >= 75 ? '#DC2626' : val >= 55 ? '#D97706' : '#64748B';

                        return (
                          <g key={idx}>
                            <rect
                              x={bx}
                              y={by}
                              width={barW}
                              height={barH}
                              rx={3}
                              fill={barFill}
                            />
                            <text
                              x={bx + barW / 2}
                              y={by - 5}
                              textAnchor="middle"
                              fontSize="9.5"
                              fontWeight="600"
                              fill="#141413"
                              fontFamily="IBM Plex Mono, monospace"
                            >
                              {val}%
                            </text>
                            <text
                              x={bx + barW / 2}
                              y={lstmBottom + 16}
                              textAnchor="middle"
                              fontSize="10"
                              fill="#6E6A63"
                              fontFamily="IBM Plex Mono, monospace"
                            >
                              M{idx + 1}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: BUILDING REPORTS */}
      {section === 'reports' && (
        <div className="space-y-4">
          {/* Campus Overview Strip */}
          <div className="surface-panel rounded-xl grid grid-cols-3 divide-x divide-[#E5E2DC] overflow-hidden">
            <div className="px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Buildings Reported
              </div>
              <div className="text-lg font-mono font-bold text-[#141413] mt-0.5 tabular">
                {reports.length}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Open Defects
              </div>
              <div className="text-lg font-mono font-bold text-[#141413] mt-0.5 tabular">
                {tickets.filter((t) => t.status !== 'Resolved').length}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Offices Dispatched
              </div>
              <div className="text-lg font-mono font-bold text-[#15803D] mt-0.5 tabular">
                {reports.filter((r) => r.routed).length}/{reports.length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reports.map((rep) => {
              const priorityBadge =
                rep.priorityColor === 'red'
                  ? 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                  : rep.priorityColor === 'orange'
                    ? 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
                    : 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]';
              const priorityLabel =
                rep.priorityColor === 'red'
                  ? 'Urgent'
                  : rep.priorityColor === 'orange'
                    ? 'High'
                    : 'Routine';

              return (
                <div
                  key={rep.building}
                  className="surface-panel rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div className="px-5 py-4 border-b border-[#EFECE6] flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-[#141413]">
                          {rep.building} Building
                        </h3>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${priorityBadge}`}
                        >
                          {priorityLabel}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-[#57534E] mt-0.5">
                        {rep.primaryOffice}
                      </div>
                    </div>

                    <div className="px-2.5 py-1 rounded-md bg-[#FAF9F6] border border-[#E5E2DC] text-[11px] font-mono text-[#57534E] inline-flex items-center gap-1.5 shrink-0 tabular">
                      <Calendar className="w-3 h-3 text-[#B91C1C]" />
                      Target: {rep.targetDate}
                    </div>
                  </div>

                  <div className="p-5 space-y-4">
                    <p className="text-xs text-[#57534E] leading-relaxed">{rep.plainSummary}</p>

                    <div className="grid grid-cols-4 divide-x divide-[#E5E2DC] border border-[#E5E2DC] rounded-lg bg-[#FAF9F6] overflow-hidden text-center">
                      <div className="py-2.5 px-2">
                        <div className="font-mono text-sm font-bold text-[#141413] flex items-center justify-center gap-1.5 tabular">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C]" />
                          {rep.criticalCount}
                        </div>
                        <div className="text-[10px] font-medium text-[#6E6A63] mt-0.5">Critical</div>
                      </div>
                      <div className="py-2.5 px-2">
                        <div className="font-mono text-sm font-bold text-[#141413] flex items-center justify-center gap-1.5 tabular">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
                          {rep.highCount}
                        </div>
                        <div className="text-[10px] font-medium text-[#6E6A63] mt-0.5">High</div>
                      </div>
                      <div className="py-2.5 px-2">
                        <div className="font-mono text-sm font-bold text-[#141413] flex items-center justify-center gap-1.5 tabular">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#64748B]" />
                          {rep.mediumCount}
                        </div>
                        <div className="text-[10px] font-medium text-[#6E6A63] mt-0.5">Medium</div>
                      </div>
                      <div className="py-2.5 px-2">
                        <div className="font-mono text-sm font-bold text-[#141413] flex items-center justify-center gap-1.5 tabular">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
                          {rep.recurringCount}
                        </div>
                        <div className="text-[10px] font-medium text-[#6E6A63] mt-0.5">
                          Recurring
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 py-3 bg-[#FAF9F6] border-t border-[#E5E2DC] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63] block">
                        Recommended Action
                      </span>
                      <span className="text-xs font-semibold text-[#141413] truncate block">
                        {rep.clearAction}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRouteReport(rep.building)}
                      className={`shrink-0 px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                        rep.routed
                          ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] cursor-default'
                          : 'btn-primary cursor-pointer'
                      }`}
                    >
                      {rep.routed ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      {rep.routed ? 'Dispatched' : 'Dispatch Report'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 3: PIPELINE & EVALUATION */}
      {section === 'eval' && (
        <div className="space-y-5">
          {/* Unified Evaluation Benchmark Strip */}
          <div className="surface-panel rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E5E2DC] overflow-hidden">
            <div className="p-4 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Detection Accuracy
              </div>
              <div className="text-2xl font-mono font-bold text-[#141413] tabular">94.8%</div>
              <div className="h-1.5 rounded-full bg-[#EFECE6] overflow-hidden">
                <div className="h-full w-[94.8%] bg-[#161615] rounded-full" />
              </div>
            </div>

            <div className="p-4 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Macro F1-Score
              </div>
              <div className="text-2xl font-mono font-bold text-[#141413] tabular">0.93</div>
              <div className="h-1.5 rounded-full bg-[#EFECE6] overflow-hidden">
                <div className="h-full w-[93%] bg-[#161615] rounded-full" />
              </div>
            </div>

            <div className="p-4 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                3D Measure Error
              </div>
              <div className="text-2xl font-mono font-bold text-[#141413] tabular">±2.1 mm</div>
              <div className="text-[11px] text-[#6E6A63]">Gaussian Splat + DepthNet</div>
            </div>

            <div className="p-4 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A63]">
                Report → Repair
              </div>
              <div className="text-2xl font-mono font-bold text-[#141413] tabular">4.2 h</div>
              <div className="text-[11px] font-semibold text-[#15803D] tabular">
                -89% vs 38 h manual baseline
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Local Runtime & Background Cache */}
            <div className="lg:col-span-5 surface-panel rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#141413]" />
                  <h3 className="text-xs font-semibold text-[#141413]">
                    Local Runtime &amp; Background Cache
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-[#57534E] bg-white border border-[#E5E2DC] px-2 py-0.5 rounded">
                  {capabilities.runtimeLabel}
                </span>
              </div>

              <div className="divide-y divide-[#EFECE6]">
                {[
                  {
                    name: 'YOLO + Classifier (INT8)',
                    mode: 'On-Device Sync',
                    speed: `${avgLatency} ms`,
                    status: 'SYNC',
                  },
                  {
                    name: 'Siamese Deduplicator',
                    mode: '64D Cosine Vector',
                    speed: '6 ms',
                    status: 'SYNC',
                  },
                  {
                    name: '3D Gaussian Splatting',
                    mode: 'Background Cache',
                    speed: `${cached3DCount}/${tickets.length} cached`,
                    status: 'CACHED',
                  },
                  {
                    name: 'PINN + LSTM + Reports',
                    mode: 'Background Cache',
                    speed: '14 ms',
                    status: 'CACHED',
                  },
                ].map((row) => (
                  <div
                    key={row.name}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#141413]">{row.name}</div>
                      <div className="text-[11px] text-[#6E6A63]">{row.mode}</div>
                    </div>
                    <div className="text-right space-y-0.5">
                      <div className="font-mono text-xs font-semibold text-[#141413] tabular">
                        {row.speed}
                      </div>
                      <span
                        className={`inline-block text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                          row.status === 'SYNC'
                            ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                            : 'bg-[#F1EFEA] text-[#57534E] border border-[#E5E2DC]'
                        }`}
                      >
                        {row.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Defect Clip Labeling Queue */}
            <div className="lg:col-span-7 surface-panel rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF9F6] border-b border-[#E5E2DC] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#141413]" />
                  <h3 className="text-xs font-semibold text-[#141413]">
                    Defect Clip Labeling Queue
                  </h3>
                </div>
                <span className="text-[11px] font-mono font-semibold text-[#141413] bg-white border border-[#E5E2DC] px-2.5 py-0.5 rounded tabular">
                  {datasetCount + verifiedCount} labeled clips
                </span>
              </div>

              <div className="divide-y divide-[#EFECE6]">
                {tickets.slice(0, 4).map((t) => (
                  <div
                    key={t.id}
                    className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={t.mediaUrl}
                        alt={t.id}
                        className="w-12 h-10 rounded-md object-cover border border-[#E5E2DC] shrink-0 bg-[#111214]"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#141413] flex items-center gap-1.5">
                          <span className="font-mono">{t.id}</span>
                          <span className="text-[#57534E] font-medium truncate">
                            {t.building} · {t.room}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#6E6A63] tabular">
                          Conf {Math.round(t.confidence * 100)}%
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <select
                        aria-label={`Category for ${t.id}`}
                        value={t.category}
                        onChange={(e) =>
                          onVerifyLabel(t.id, e.target.value as DefectCategory, t.severity)
                        }
                        className="bg-white border border-[#DDD8D0] rounded-md px-2 py-1 text-[11px] font-medium text-[#141413] focus:outline-none focus:border-[#161615] cursor-pointer"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`Severity for ${t.id}`}
                        value={t.severity}
                        onChange={(e) =>
                          onVerifyLabel(t.id, t.category, e.target.value as Severity)
                        }
                        className="bg-white border border-[#DDD8D0] rounded-md px-2 py-1 text-[11px] font-medium text-[#141413] focus:outline-none focus:border-[#161615] cursor-pointer"
                      >
                        {SEVERITIES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => onVerifyLabel(t.id, t.category, t.severity)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                          t.labeledVerified
                            ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                            : 'btn-primary'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                        {t.labeledVerified ? 'Verified' : 'Verify'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
