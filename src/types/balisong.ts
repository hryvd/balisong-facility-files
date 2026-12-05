export type UserRole = 'Student' | 'Faculty' | 'Staff';

export type DefectCategory = 'Structural' | 'Plumbing' | 'Electrical' | 'Flooring';

export type Severity = 'Critical' | 'High' | 'Medium';

export type TicketStatus = 'New' | '3D Queued' | 'Approved' | 'In Progress' | 'Resolved';

export type ResponsibleOffice =
  | 'Civil & Structural'
  | 'Plumbing & Sanitary'
  | 'Electrical Unit'
  | 'Campus Safety';

export interface UserSetup {
  building: string;
  room: string;
  role: UserRole;
  completed: boolean;
}

export interface DetectionBox {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  confidence: number;
}

export interface SplatPoint {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  size: number;
  isDefect: boolean;
}

export interface Splat3DResult {
  points: SplatPoint[];
  crackLengthCm: number;
  damagedAreaCm2: number;
  maxDepthMm: number;
  splatCount: number;
  computeMs: number;
  method: '3D Gaussian Splat + DepthNet';
  cachedAt: string;
}

export interface PINNOption {
  id: string;
  name: string;
  tier: 'Recommended' | 'Fast' | 'Full Rebuild';
  costPhp: number;
  timeHours: number;
  safetyScore: number;
  durabilityYears: number;
  stressReductionPct: number;
  curve: number[];
}

export interface PINNSimulation {
  options: PINNOption[];
  selectedOptionId: string;
  approvedByEngineer: boolean;
  approvedAt?: string;
  computeMs: number;
  cachedAt: string;
}

export interface LSTMForecast {
  recurrenceRiskPct: number;
  flagged: boolean;
  nextInspectionDays: number;
  monthlyRisk: number[];
  hiddenStateNorm: number;
}

export interface LocalAnalysisResult {
  category: DefectCategory;
  facilityObject: string;
  severity: Severity;
  confidence: number;
  summary: string;
  boxes: DetectionBox[];
  embedding: number[];
  latencyMs: number;
  engineTag: string;
  shortTerm: string[];
  longTerm: string[];
  office: ResponsibleOffice;
  pixelStats: {
    edgeDensity: number;
    moistureIndex: number;
    scorchIndex: number;
    rustIndex: number;
  };
}

export interface Ticket {
  id: string;
  building: string;
  room: string;
  role: UserRole;
  createdAt: string;
  mediaUrl: string;
  mediaType: 'image' | 'clip';
  category: DefectCategory;
  facilityObject: string;
  severity: Severity;
  confidence: number;
  summary: string;
  boxes: DetectionBox[];
  embedding: number[];
  reportCount: number;
  siameseScore?: number;
  status: TicketStatus;
  office: ResponsibleOffice;
  shortTerm: { label: string; done: boolean }[];
  longTerm: { label: string; done: boolean }[];
  latencyMs: number;
  needs3D: boolean;
  splat3D?: Splat3DResult;
  splatLoading?: boolean;
  pinn?: PINNSimulation;
  lstm: LSTMForecast;
  repairProofUrl?: string;
  labeledVerified?: boolean;
}

export interface BuildingReport {
  building: string;
  totalTickets: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  recurringCount: number;
  resolvedCount: number;
  primaryOffice: ResponsibleOffice;
  priorityColor: 'red' | 'orange' | 'yellow';
  plainSummary: string;
  clearAction: string;
  targetDate: string;
  routed: boolean;
}

export interface DeviceCapabilities {
  cores: number;
  webgpu: boolean;
  webgl2: boolean;
  quantization: 'INT8';
  runtimeLabel: string;
}
