import type { BuildingReport, DefectCategory, ResponsibleOffice, Ticket } from '../types/balisong';
import { predictLSTMRecurrence, runPINNSimulation } from '../engine/localAI';

export interface CampusBuilding {
  code: string;
  label: string;
  rooms: string[];
}

export const CAMPUS_BUILDINGS: CampusBuilding[] = [
  { code: 'CEAFA', label: 'CEAFA Bldg', rooms: ['101', '204', '304', 'Lab 2', '2F Hall'] },
  { code: 'CICS', label: 'CICS Bldg', rooms: ['102', '205', '301', 'NetLab', 'Lobby'] },
  { code: 'CIT', label: 'CIT Bldg', rooms: ['104', '201', 'Shop A', 'Shop B', '1F CR'] },
  { code: 'COE', label: 'COE Annex', rooms: ['108', '210', 'EE Lab', 'CpE Lab', 'Stairs'] },
  { code: 'RGR', label: 'RGR Bldg', rooms: ['105', '208', '302', 'Hall B', '2F CR'] },
  { code: 'STC', label: 'Student Ctr', rooms: ['Main Hall', 'Stage', 'Canteen', 'East Wing'] },
];

export interface SampleClipPreset {
  id: string;
  title: string;
  category: DefectCategory;
  mediaUrl: string;
  building: string;
  room: string;
}

export const SAMPLE_PRESETS: SampleClipPreset[] = [
  {
    id: 'sample-crack',
    title: 'Wall Crack',
    category: 'Structural',
    mediaUrl: '/samples/wall-crack.png',
    building: 'CEAFA',
    room: '2F Hall',
  },
  {
    id: 'sample-leak',
    title: 'Ceiling Leak',
    category: 'Plumbing',
    mediaUrl: '/samples/ceiling-leak.png',
    building: 'CICS',
    room: '301',
  },
  {
    id: 'sample-elec',
    title: 'Conduit Fault',
    category: 'Electrical',
    mediaUrl: '/samples/electrical-hazard.png',
    building: 'COE',
    room: 'EE Lab',
  },
  {
    id: 'sample-floor',
    title: 'Pipe & Tile',
    category: 'Flooring',
    mediaUrl: '/samples/pipe-tile.png',
    building: 'CIT',
    room: '1F CR',
  },
];

export function createInitialTickets(): Ticket[] {
  const t1Pinn = runPINNSimulation('Structural', 'Critical', 1.0, 520);
  const t2Pinn = runPINNSimulation('Plumbing', 'High', 1.0, 410);
  const t3Pinn = runPINNSimulation('Electrical', 'Critical', 1.0, 290);
  t3Pinn.approvedByEngineer = true;
  t3Pinn.approvedAt = '09:42';
  const t4Pinn = runPINNSimulation('Flooring', 'Medium', 1.0, 260);

  return [
    {
      id: 'BL-101',
      building: 'CEAFA',
      room: '2F Hall',
      role: 'Student',
      createdAt: '08:14',
      mediaUrl: '/samples/wall-crack.png',
      mediaType: 'clip',
      category: 'Structural',
      facilityObject: 'Concrete Corridor Wall',
      severity: 'Critical',
      confidence: 0.96,
      summary: 'Diagonal concrete fracture (~44% span) in CEAFA 2F Hall.',
      boxes: [
        { x: 0.28, y: 0.12, w: 0.64, h: 0.82, label: 'Wall Crack', confidence: 0.96 },
        { x: 0.56, y: 0.52, w: 0.26, h: 0.28, label: 'Peak Core', confidence: 0.92 },
      ],
      embedding: [],
      reportCount: 3,
      siameseScore: 0.94,
      status: '3D Queued',
      office: 'Civil & Structural',
      shortTerm: [
        { label: 'Safety barricade tape', done: true },
        { label: 'Hazard signage', done: true },
        { label: 'Temporary epoxy seal', done: false },
      ],
      longTerm: [
        { label: 'Rebar & load audit', done: false },
        { label: 'Pressure-grout injection', done: false },
        { label: 'Quarterly crack gauge', done: false },
      ],
      latencyMs: 38,
      needs3D: true,
      pinn: t1Pinn,
      lstm: predictLSTMRecurrence('Critical', 3, 'Structural', 18),
      labeledVerified: true,
    },
    {
      id: 'BL-102',
      building: 'COE',
      room: 'EE Lab',
      role: 'Faculty',
      createdAt: '09:05',
      mediaUrl: '/samples/electrical-hazard.png',
      mediaType: 'image',
      category: 'Electrical',
      facilityObject: 'Wall Conduit & Outlet Box',
      severity: 'Critical',
      confidence: 0.95,
      summary: 'Loose conduit & thermal scorch at outlet in COE EE Lab.',
      boxes: [{ x: 0.44, y: 0.14, w: 0.28, h: 0.58, label: 'Conduit Hazard', confidence: 0.95 }],
      embedding: [],
      reportCount: 2,
      siameseScore: 0.91,
      status: 'Approved',
      office: 'Electrical Unit',
      shortTerm: [
        { label: 'Trip branch breaker', done: true },
        { label: 'Lockout/tagout box', done: true },
        { label: 'Electrical hazard cone', done: true },
      ],
      longTerm: [
        { label: 'Rewire & ground conduit', done: false },
        { label: 'Thermal IR panel audit', done: false },
        { label: 'Upgrade GFCI breaker', done: false },
      ],
      latencyMs: 31,
      needs3D: true,
      pinn: t3Pinn,
      lstm: predictLSTMRecurrence('Critical', 2, 'Electrical', 15),
      labeledVerified: true,
    },
    {
      id: 'BL-103',
      building: 'CICS',
      room: '301',
      role: 'Student',
      createdAt: '10:22',
      mediaUrl: '/samples/ceiling-leak.png',
      mediaType: 'clip',
      category: 'Plumbing',
      facilityObject: 'Ceiling Tile & Drain Line',
      severity: 'High',
      confidence: 0.93,
      summary: 'Active moisture stain & ceiling leak (~36% zone) in CICS 301.',
      boxes: [{ x: 0.26, y: 0.08, w: 0.58, h: 0.62, label: 'Moisture Leak', confidence: 0.93 }],
      embedding: [],
      reportCount: 2,
      siameseScore: 0.89,
      status: 'In Progress',
      office: 'Plumbing & Sanitary',
      shortTerm: [
        { label: 'Shut branch valve', done: true },
        { label: 'Drip catch & wet sign', done: true },
        { label: 'Isolate light fixture', done: false },
      ],
      longTerm: [
        { label: 'Replace pipe joint', done: false },
        { label: 'Swap ceiling panels', done: false },
        { label: '6-month pressure scan', done: false },
      ],
      latencyMs: 42,
      needs3D: true,
      pinn: t2Pinn,
      lstm: predictLSTMRecurrence('High', 2, 'Plumbing', 12),
      labeledVerified: false,
    },
    {
      id: 'BL-104',
      building: 'CIT',
      room: '1F CR',
      role: 'Staff',
      createdAt: '11:10',
      mediaUrl: '/samples/pipe-tile.png',
      mediaType: 'image',
      category: 'Flooring',
      facilityObject: 'Floor Tile & Riser Pipe',
      severity: 'Medium',
      confidence: 0.91,
      summary: 'Lifted tiles with corroded pipe base (28% zone) in CIT 1F CR.',
      boxes: [{ x: 0.24, y: 0.26, w: 0.52, h: 0.52, label: 'Tile / Pipe Damage', confidence: 0.91 }],
      embedding: [],
      reportCount: 1,
      status: 'New',
      office: 'Civil & Structural',
      shortTerm: [
        { label: 'Tape loose edges', done: false },
        { label: 'Slip/trip warning sign', done: true },
        { label: 'Seal moisture gap', done: false },
      ],
      longTerm: [
        { label: 'Re-level & replace tiles', done: false },
        { label: 'Swap corroded collar', done: false },
        { label: 'Preventive floor check', done: false },
      ],
      latencyMs: 29,
      needs3D: false,
      pinn: t4Pinn,
      lstm: predictLSTMRecurrence('Medium', 1, 'Flooring', 16),
      labeledVerified: false,
    },
  ];
}

export function compileBuildingReports(
  tickets: Ticket[],
  routedMap: Record<string, boolean>
): BuildingReport[] {
  const grouped = new Map<string, Ticket[]>();
  for (const t of tickets) {
    const list = grouped.get(t.building) ?? [];
    list.push(t);
    grouped.set(t.building, list);
  }

  const reports: BuildingReport[] = [];
  grouped.forEach((list, building) => {
    const criticalCount = list.filter((t) => t.severity === 'Critical').length;
    const highCount = list.filter((t) => t.severity === 'High').length;
    const mediumCount = list.filter((t) => t.severity === 'Medium').length;
    const recurringCount = list.filter((t) => t.reportCount >= 2 || t.lstm.flagged).length;
    const resolvedCount = list.filter((t) => t.status === 'Resolved').length;

    const officeCounts = new Map<ResponsibleOffice, number>();
    for (const t of list) {
      officeCounts.set(t.office, (officeCounts.get(t.office) ?? 0) + (t.severity === 'Critical' ? 3 : 1));
    }
    let primaryOffice: ResponsibleOffice = 'Civil & Structural';
    let maxScore = -1;
    officeCounts.forEach((score, office) => {
      if (score > maxScore) {
        maxScore = score;
        primaryOffice = office;
      }
    });

    const priorityColor: 'red' | 'orange' | 'yellow' =
      criticalCount > 0 ? 'red' : highCount > 0 ? 'orange' : 'yellow';

    const topTicket =
      list.find((t) => t.severity === 'Critical') ??
      list.find((t) => t.severity === 'High') ??
      list[0];

    const daysOut = criticalCount > 0 ? 2 : highCount > 0 ? 5 : 10;
    const target = new Date();
    target.setDate(target.getDate() + daysOut);
    const targetDate = target.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    const plainSummary =
      criticalCount > 0
        ? `${criticalCount} urgent defect${criticalCount > 1 ? 's' : ''} (${topTicket.room}: ${topTicket.category.toLowerCase()}). Immediate safety & repair needed.`
        : highCount > 0
          ? `${highCount} high-priority issue${highCount > 1 ? 's' : ''} in ${topTicket.room}. Schedule repair before recurrence.`
          : `${list.length} active maintenance item${list.length > 1 ? 's' : ''}. Routine fix queued.`;

    const clearAction =
      topTicket.pinn?.options[0]?.name ?? topTicket.longTerm[0]?.label ?? 'Inspect & repair defect';

    reports.push({
      building,
      totalTickets: list.length,
      criticalCount,
      highCount,
      mediumCount,
      recurringCount,
      resolvedCount,
      primaryOffice,
      priorityColor,
      plainSummary,
      clearAction,
      targetDate,
      routed: Boolean(routedMap[building]),
    });
  });

  const order = { red: 0, orange: 1, yellow: 2 };
  return reports.sort((a, b) => order[a.priorityColor] - order[b.priorityColor]);
}
