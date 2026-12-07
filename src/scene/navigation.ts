import {
  ENTRANCE_POS,
  EXIT_POS,
  MAX_COUNTERS_PER_ZONE,
  TICKET_MACHINE_POS,
  ZONE_CENTERS,
  ZONE_WAITING_CHAIRS,
  getCounterServiceSpot,
  getQueueSlotPosition,
} from './layout';
import { PARKING_SLOTS, SITE_CONFIG } from './siteConfig';

export type NavMode = 'walk' | 'vehicle';
export type NavEdgeAccess = 'walk' | 'vehicle' | 'both';

export interface NavNode {
  id: string;
  x: number;
  z: number;
  tag: 'road' | 'lot' | 'parking' | 'exterior-walk' | 'door' | 'hall' | 'chair' | 'queue' | 'counter';
}

export interface NavEdge {
  from: string;
  to: string;
  weight: number;
  access: NavEdgeAccess;
  directed?: boolean;
}

interface AdjEntry {
  to: string;
  weight: number;
  access: NavEdgeAccess;
}

export interface NavigationGraphData {
  nodes: Map<string, NavNode>;
  edges: NavEdge[];
  adjacency: Map<string, AdjEntry[]>;
}

export const NAV_ANCHORS = {
  ROAD_WEST_IN: 'road-west-in',
  ROAD_EAST_IN: 'road-east-in',
  ROAD_ENTRY_JCT_N: 'road-entry-jct-n',
  ROAD_ENTRY_JCT_S: 'road-entry-jct-s',
  ROAD_EXIT_JCT_N: 'road-exit-jct-n',
  ROAD_EXIT_JCT_S: 'road-exit-jct-s',
  ROAD_WEST_OUT: 'road-west-out',
  ROAD_EAST_OUT: 'road-east-out',
  ENTRY_GATE_OUT: 'entry-gate-out',
  ENTRY_GATE_IN: 'entry-gate-in',
  EXIT_GATE_IN: 'exit-gate-in',
  EXIT_GATE_OUT: 'exit-gate-out',
  WALK_ROAD_WEST: 'walk-road-west',
  WALK_ROAD_EAST: 'walk-road-east',
  WALK_ENTRY_PLAZA: 'walk-entry-plaza',
  WALK_EXIT_PLAZA: 'walk-exit-plaza',
  ENTRANCE_OUTER: 'entrance-outer',
  ENTRANCE_DOOR: 'entrance-door',
  ENTRANCE_INNER: 'entrance-inner',
  KIOSK_FRONT: 'kiosk-front',
  EXIT_INNER: 'exit-inner',
  EXIT_DOOR: 'exit-door',
  EXIT_OUTER: 'exit-outer',
} as const;

export function getParkingNodeId(slotId: string): string {
  return `park:${slotId}`;
}

export function getParkingAisleNodeId(slotId: string): string {
  return `park-aisle:${slotId}`;
}

export function getChairNodeId(chairId: string): string {
  return `chair:${chairId}`;
}

export function getChairApproachNodeId(chairId: string): string {
  return `chair-app:${chairId}`;
}

export function getCounterNodeId(stage: number, counterIndex: number): string {
  return `counter:${stage}:${counterIndex}`;
}

export function getQueueSlotNodeId(stage: number, slotIndex: number): string {
  return `qslot:${stage}:${slotIndex}`;
}

export function getZoneEntryNodeId(stage: number): string {
  return `zone-entry:${stage}`;
}

export function getZoneCounterHubNodeId(stage: number): string {
  return `zone-chub:${stage}`;
}

/**
 * Membangun graf navigasi jalur (node & tepi) dari SITE_CONFIG dan layout.ts.
 * Tanpa NavMesh — seluruh tepi dirancang menghindari dinding, tonjolan pintu tengah tertutup,
 * sayap kanan, sekat loket z=-8, tiang kanopi parkir, bedeng taman, tiang bendera, pos satpam,
 * pembatas antrean, kios, dan meja informasi.
 */
export function buildNavigationGraph(): NavigationGraphData {
  const nodes = new Map<string, NavNode>();
  const edges: NavEdge[] = [];
  const adjacency = new Map<string, AdjEntry[]>();

  const addNode = (id: string, x: number, z: number, tag: NavNode['tag']) => {
    nodes.set(id, { id, x, z, tag });
    if (!adjacency.has(id)) adjacency.set(id, []);
  };

  const addEdge = (a: string, b: string, access: NavEdgeAccess = 'both', directed = false) => {
    const na = nodes.get(a);
    const nb = nodes.get(b);
    if (!na || !nb) return;
    const weight = Math.hypot(nb.x - na.x, nb.z - na.z);
    edges.push({ from: a, to: b, weight, access, directed });
    adjacency.get(a)!.push({ to: b, weight, access });
    if (!directed) {
      adjacency.get(b)!.push({ to: a, weight, access });
    }
  };

  const roadZ = SITE_CONFIG.site.roadCenterZ; // 41.0
  const laneN = roadZ - 2.4; // 38.6 -> lajur timur (+X)
  const laneS = roadZ + 2.4; // 43.4 -> lajur barat (-X)
  const entryX = SITE_CONFIG.site.entryGateX; // -12
  const exitX = SITE_CONFIG.site.exitGateX; // +24
  const fenceZ = SITE_CONFIG.site.fenceZ; // 34.0

  // 1. JARINGAN JALAN RAYA & GERBANG (pagar z = 34, diperluas mengikuti halaman -62..+47)
  addNode(NAV_ANCHORS.ROAD_WEST_IN, -74, laneN, 'road');
  addNode(NAV_ANCHORS.ROAD_ENTRY_JCT_N, entryX, laneN, 'road');
  addNode(NAV_ANCHORS.ROAD_EXIT_JCT_N, exitX, laneN, 'road');
  addNode(NAV_ANCHORS.ROAD_EAST_OUT, 60, laneN, 'road');

  addNode(NAV_ANCHORS.ROAD_EAST_IN, 60, laneS, 'road');
  addNode(NAV_ANCHORS.ROAD_EXIT_JCT_S, exitX, laneS, 'road');
  addNode(NAV_ANCHORS.ROAD_ENTRY_JCT_S, entryX, laneS, 'road');
  addNode(NAV_ANCHORS.ROAD_WEST_OUT, -74, laneS, 'road');

  // Lajur timur (+X)
  addEdge(NAV_ANCHORS.ROAD_WEST_IN, NAV_ANCHORS.ROAD_ENTRY_JCT_N, 'vehicle', true);
  addEdge(NAV_ANCHORS.ROAD_ENTRY_JCT_N, NAV_ANCHORS.ROAD_EXIT_JCT_N, 'vehicle', true);
  addEdge(NAV_ANCHORS.ROAD_EXIT_JCT_N, NAV_ANCHORS.ROAD_EAST_OUT, 'vehicle', true);

  // Lajur barat (-X)
  addEdge(NAV_ANCHORS.ROAD_EAST_IN, NAV_ANCHORS.ROAD_EXIT_JCT_S, 'vehicle', true);
  addEdge(NAV_ANCHORS.ROAD_EXIT_JCT_S, NAV_ANCHORS.ROAD_ENTRY_JCT_S, 'vehicle', true);
  addEdge(NAV_ANCHORS.ROAD_ENTRY_JCT_S, NAV_ANCHORS.ROAD_WEST_OUT, 'vehicle', true);

  // Gerbang masuk (-12, 34) & Gerbang keluar (+24, 34)
  addNode(NAV_ANCHORS.ENTRY_GATE_OUT, entryX, fenceZ + 1.8, 'lot');
  addNode(NAV_ANCHORS.ENTRY_GATE_IN, entryX, fenceZ - 1.5, 'lot');
  addNode(NAV_ANCHORS.EXIT_GATE_IN, exitX, fenceZ - 1.5, 'lot');
  addNode(NAV_ANCHORS.EXIT_GATE_OUT, exitX, fenceZ + 1.8, 'lot');

  addEdge(NAV_ANCHORS.ROAD_ENTRY_JCT_N, NAV_ANCHORS.ENTRY_GATE_OUT, 'vehicle', true);
  addEdge(NAV_ANCHORS.ROAD_ENTRY_JCT_S, NAV_ANCHORS.ENTRY_GATE_OUT, 'vehicle', true);
  addEdge(NAV_ANCHORS.ENTRY_GATE_OUT, NAV_ANCHORS.ENTRY_GATE_IN, 'both', true);

  addEdge(NAV_ANCHORS.EXIT_GATE_IN, NAV_ANCHORS.EXIT_GATE_OUT, 'both', true);
  addEdge(NAV_ANCHORS.EXIT_GATE_OUT, NAV_ANCHORS.ROAD_EXIT_JCT_N, 'vehicle', true);
  addEdge(NAV_ANCHORS.EXIT_GATE_OUT, NAV_ANCHORS.ROAD_EXIT_JCT_S, 'vehicle', true);

  // Trotoar pejalan kaki di luar pagar (z = 35.2)
  addNode(NAV_ANCHORS.WALK_ROAD_WEST, -44, fenceZ + 1.2, 'exterior-walk');
  addNode('walk-gate-in', entryX + 2.0, fenceZ + 1.2, 'exterior-walk');
  addNode('walk-side-mid', 6.0, fenceZ + 1.2, 'exterior-walk');
  addNode('walk-gate-out', exitX - 2.0, fenceZ + 1.2, 'exterior-walk');
  addNode(NAV_ANCHORS.WALK_ROAD_EAST, 42, fenceZ + 1.2, 'exterior-walk');

  addEdge(NAV_ANCHORS.WALK_ROAD_WEST, 'walk-gate-in', 'walk');
  addEdge('walk-gate-in', NAV_ANCHORS.ENTRY_GATE_OUT, 'walk');
  addEdge('walk-gate-in', 'walk-side-mid', 'walk');
  addEdge('walk-side-mid', 'walk-gate-out', 'walk');
  addEdge('walk-gate-out', NAV_ANCHORS.EXIT_GATE_OUT, 'walk');
  addEdge('walk-gate-out', NAV_ANCHORS.WALK_ROAD_EAST, 'walk');

  // 2. LORONG PARKIR KENDARAAN HALAMAN YANG DIPERLUAS (-62..+47, -42..+34)
  // Poros utama E-W halaman depan: z = 27.6 (bebas tiang bendera z=19, pos satpam z=32.2, kanopi maxZ=25.4)
  addNode('lot-w58-30', -58.0, 30.6, 'lot');
  addNode('lot-w58-20', -58.0, 20.0, 'lot');
  addNode('lot-w58-10', -58.0, 10.75, 'lot');
  addNode('lot-w58-4', -58.0, 4.25, 'lot');
  addNode('lot-w58-m2', -58.0, -2.25, 'lot');
  addNode('lot-w58-m5', -58.0, -5.75, 'lot');
  addNode('lot-w58-m13', -58.0, -13.0, 'lot');
  addNode('lot-w58-m21', -58.0, -21.0, 'lot');
  addNode('lot-w58-m37', -58.0, -37.0, 'lot');

  addNode('lot-m-30', -17.8, 30.6, 'lot');
  addNode('lot-m-27', -17.8, 27.6, 'lot');
  addNode('lot-m-20', -17.8, 20.0, 'lot');
  addNode('lot-m-10', -17.8, 10.75, 'lot');
  addNode('lot-m-4', -17.8, 4.25, 'lot');
  addNode('lot-m-m2', -17.8, -2.25, 'lot');
  addNode('lot-m-m5', -17.8, -5.75, 'lot');
  addNode('lot-m-m13', -17.8, -13.0, 'lot');
  addNode('lot-m-m21', -17.8, -21.0, 'lot');
  addNode('lot-m-m37', -17.8, -37.0, 'lot');

  // Koridor jalan kaki tengah blok motor terbuka (x = -36.0)
  addNode('ped-gap-10', -36.0, 10.75, 'lot');
  addNode('ped-gap-4', -36.0, 4.25, 'lot');
  addNode('ped-gap-m2', -36.0, -2.25, 'lot');
  addNode('ped-gap-m5', -36.0, -5.75, 'lot');
  addNode('ped-gap-m13', -36.0, -13.0, 'lot');

  addNode('lot-in-hub', entryX, 27.6, 'lot'); // (-12, 27.6)
  addNode('lot-mid-c', 0, 27.6, 'lot');
  addNode('lot-e-ped', 14.8, 27.6, 'lot');
  addNode('lot-exit-hub', exitX, 27.6, 'lot'); // (24, 27.6)

  // Kanopi motor kanan (x 14.8 .. 44.8)
  addNode('lot-can-w-19', 14.8, 19.5, 'lot');
  addNode('lot-can-w-13', 14.8, 13.0, 'lot');

  addNode('lot-e44-27', 44.8, 27.6, 'lot');
  addNode('lot-e44-19', 44.8, 19.5, 'lot');
  addNode('lot-e44-13', 44.8, 13.0, 'lot');
  addNode('lot-e44-m21', 44.8, -21.0, 'lot');
  addNode('lot-e44-m37', 44.8, -37.0, 'lot');

  addEdge(NAV_ANCHORS.ENTRY_GATE_IN, 'lot-in-hub', 'both', true);
  addEdge('lot-exit-hub', NAV_ANCHORS.EXIT_GATE_IN, 'both', true);

  // Koneksi koridor N-S sisi barat & dalam-kiri & lingkar belakang
  addEdge('lot-w58-30', 'lot-m-30', 'both');
  addEdge('lot-m-30', 'lot-m-27', 'both');

  addEdge('lot-w58-30', 'lot-w58-20', 'both');
  addEdge('lot-w58-20', 'lot-w58-10', 'both');
  addEdge('lot-w58-10', 'lot-w58-4', 'both');
  addEdge('lot-w58-4', 'lot-w58-m2', 'both');
  addEdge('lot-w58-m2', 'lot-w58-m5', 'both');
  addEdge('lot-w58-m5', 'lot-w58-m13', 'both');
  addEdge('lot-w58-m13', 'lot-w58-m21', 'both');
  addEdge('lot-w58-m21', 'lot-w58-m37', 'both');

  addEdge('lot-m-27', 'lot-m-20', 'both');
  addEdge('lot-m-20', 'lot-m-10', 'both');
  addEdge('lot-m-10', 'lot-m-4', 'both');
  addEdge('lot-m-4', 'lot-m-m2', 'both');
  addEdge('lot-m-m2', 'lot-m-m5', 'both');
  addEdge('lot-m-m5', 'lot-m-m13', 'both');
  addEdge('lot-m-m13', 'lot-m-m21', 'both');
  addEdge('lot-m-m21', 'lot-m-m37', 'both');

  // Koridor jalan kaki tengah blok motor terbuka
  addEdge('ped-gap-10', 'ped-gap-4', 'walk');
  addEdge('ped-gap-4', 'ped-gap-m2', 'walk');
  addEdge('ped-gap-m2', 'ped-gap-m5', 'walk');
  addEdge('ped-gap-m5', 'ped-gap-m13', 'walk');

  // Koneksi sisi kanan (kanopi motor 120 slot & jalur lingkar timur ke halaman belakang)
  addEdge('lot-e-ped', 'lot-can-w-19', 'both');
  addEdge('lot-can-w-19', 'lot-can-w-13', 'both');
  addEdge('lot-e44-27', 'lot-e44-19', 'both');
  addEdge('lot-e44-19', 'lot-e44-13', 'both');
  addEdge('lot-e44-13', 'lot-e44-m21', 'both');
  addEdge('lot-e44-m21', 'lot-e44-m37', 'both');

  // Hubungkan seluruh slot parkir ke node lorong masing-masing
  const canopyRow0: Array<{ id: string; x: number }> = [];
  const canopyRow12: Array<{ id: string; x: number }> = [];
  const mainAisle27Slots: Array<{ id: string; x: number }> = [];
  const leftCarSlots: Array<{ id: string; x: number }> = [];
  const leftMotorR13: Array<{ id: string; x: number }> = [];
  const leftMotorR1112: Array<{ id: string; x: number }> = [];
  const leftMotorR10: Array<{ id: string; x: number }> = [];
  const leftMotorR15: Array<{ id: string; x: number }> = [];
  const leftMotorR14: Array<{ id: string; x: number }> = [];
  const backCarR2: Array<{ id: string; x: number }> = [];
  const backCarR3: Array<{ id: string; x: number }> = [];

  for (const slot of PARKING_SLOTS) {
    const pId = getParkingNodeId(slot.id);
    const aisleId = getParkingAisleNodeId(slot.id);
    addNode(pId, slot.x, slot.z, 'parking');
    addNode(aisleId, slot.x, slot.aisleZ, 'lot');
    addEdge(aisleId, pId, 'both');

    if (slot.zone === 'canopy') {
      if (slot.row === 0) canopyRow0.push({ id: aisleId, x: slot.x });
      else if (slot.row === 1 || slot.row === 2) canopyRow12.push({ id: aisleId, x: slot.x });
      else mainAisle27Slots.push({ id: aisleId, x: slot.x });
    } else if (slot.zone === 'overflow') {
      mainAisle27Slots.push({ id: aisleId, x: slot.x });
    } else if (slot.zone === 'back-open') {
      if (slot.row === 2) backCarR2.push({ id: aisleId, x: slot.x });
      else backCarR3.push({ id: aisleId, x: slot.x });
    } else if (slot.mode === 'car') {
      leftCarSlots.push({ id: aisleId, x: slot.x });
    } else if (slot.row === 13) {
      leftMotorR13.push({ id: aisleId, x: slot.x });
    } else if (slot.row === 11 || slot.row === 12) {
      leftMotorR1112.push({ id: aisleId, x: slot.x });
    } else if (slot.row === 10) {
      leftMotorR10.push({ id: aisleId, x: slot.x });
    } else if (slot.row === 15) {
      leftMotorR15.push({ id: aisleId, x: slot.x });
    } else {
      leftMotorR14.push({ id: aisleId, x: slot.x });
    }
  }

  const linkChainX = (
    items: Array<{ id: string; x: number }>,
    westCapId: string,
    eastCapId: string,
    extraAnchors: Array<{ id: string; x: number }> = [],
  ) => {
    const merged = [
      { id: westCapId, x: nodes.get(westCapId)!.x },
      ...items,
      ...extraAnchors,
      { id: eastCapId, x: nodes.get(eastCapId)!.x },
    ].sort((a, b) => a.x - b.x);

    for (let i = 0; i < merged.length - 1; i++) {
      if (merged[i].id !== merged[i + 1].id) {
        addEdge(merged[i].id, merged[i + 1].id, 'both');
      }
    }
  };

  linkChainX(canopyRow0, 'lot-can-w-13', 'lot-e44-13');
  linkChainX(canopyRow12, 'lot-can-w-19', 'lot-e44-19');
  linkChainX(mainAisle27Slots, 'lot-m-27', 'lot-e44-27', [
    { id: 'lot-in-hub', x: entryX },
    { id: 'lot-mid-c', x: 0 },
    { id: 'lot-e-ped', x: 14.8 },
    { id: 'lot-exit-hub', x: exitX },
  ]);

  linkChainX(leftCarSlots, 'lot-w58-20', 'lot-m-20');
  linkChainX(leftMotorR13, 'lot-w58-10', 'lot-m-10', [{ id: 'ped-gap-10', x: -36.0 }]);
  linkChainX(leftMotorR1112, 'lot-w58-4', 'lot-m-4', [{ id: 'ped-gap-4', x: -36.0 }]);
  linkChainX(leftMotorR10, 'lot-w58-m2', 'lot-m-m2', [{ id: 'ped-gap-m2', x: -36.0 }]);
  linkChainX(leftMotorR15, 'lot-w58-m5', 'lot-m-m5', [{ id: 'ped-gap-m5', x: -36.0 }]);
  linkChainX(leftMotorR14, 'lot-w58-m13', 'lot-m-m13', [{ id: 'ped-gap-m13', x: -36.0 }]);

  linkChainX(backCarR2, 'lot-w58-m21', 'lot-e44-m21', [{ id: 'lot-m-m21', x: -17.8 }]);
  linkChainX(backCarR3, 'lot-w58-m37', 'lot-e44-m37', [{ id: 'lot-m-m37', x: -17.8 }]);

  // 3. JALUR PEJALAN KAKI LUAR -> TANGGA / RAMP -> PINTU TONJOLAN (-4.8 & +4.8, z = 12.88)
  // Poros plaza E-W aman di z = 16.8 (selatan tangga z=15.9, utara tiang bendera z=18.05)
  addNode('walk-plaza-w', -15.6, 16.8, 'exterior-walk');
  addNode('walk-plaza-ramp-hub', -11.8, 16.8, 'exterior-walk');
  addNode('ramp-bottom', -11.4, 13.9, 'exterior-walk');
  addNode('ramp-top', -7.2, 13.9, 'exterior-walk');

  addNode(NAV_ANCHORS.WALK_ENTRY_PLAZA, -4.8, 16.8, 'exterior-walk');
  addNode('stairs-entry-bottom', -4.8, 16.0, 'exterior-walk');
  addNode('stairs-entry-top', -4.8, 13.9, 'exterior-walk');
  addNode(NAV_ANCHORS.ENTRANCE_OUTER, ENTRANCE_POS[0], 13.4, 'exterior-walk');
  addNode(NAV_ANCHORS.ENTRANCE_DOOR, ENTRANCE_POS[0], ENTRANCE_POS[1], 'door');
  addNode(NAV_ANCHORS.ENTRANCE_INNER, ENTRANCE_POS[0], 10.5, 'hall');

  addNode(NAV_ANCHORS.EXIT_INNER, EXIT_POS[0], 10.5, 'hall');
  addNode(NAV_ANCHORS.EXIT_DOOR, EXIT_POS[0], EXIT_POS[1], 'door');
  addNode(NAV_ANCHORS.EXIT_OUTER, EXIT_POS[0], 13.4, 'exterior-walk');
  addNode('stairs-exit-top', 4.8, 13.9, 'exterior-walk');
  addNode('stairs-exit-bottom', 4.8, 16.0, 'exterior-walk');
  addNode(NAV_ANCHORS.WALK_EXIT_PLAZA, 4.8, 16.8, 'exterior-walk');

  addNode('walk-plaza-e', 13.8, 16.8, 'exterior-walk');
  addNode('walk-can-13', 13.8, 13.0, 'exterior-walk');
  addNode('walk-can-19', 13.8, 19.5, 'exterior-walk');
  addNode('walk-can-27', 13.8, 27.6, 'exterior-walk');

  // Koneksi plaza pejalan kaki
  addEdge('lot-m-10', 'walk-plaza-w', 'walk');
  addEdge('lot-m-20', 'walk-plaza-w', 'walk');
  addEdge('walk-plaza-w', 'walk-plaza-ramp-hub', 'walk');
  addEdge('lot-in-hub', 'walk-plaza-ramp-hub', 'walk'); // pejalan kaki dari gerbang masuk (-12, 27.6)
  addEdge('walk-plaza-ramp-hub', 'ramp-bottom', 'walk');
  addEdge('ramp-bottom', 'ramp-top', 'walk');
  addEdge('ramp-top', 'stairs-entry-top', 'walk');

  addEdge('walk-plaza-ramp-hub', NAV_ANCHORS.WALK_ENTRY_PLAZA, 'walk');
  addEdge(NAV_ANCHORS.WALK_ENTRY_PLAZA, 'stairs-entry-bottom', 'walk');
  addEdge('stairs-entry-bottom', 'stairs-entry-top', 'walk');
  addEdge('stairs-entry-top', NAV_ANCHORS.ENTRANCE_OUTER, 'walk');
  addEdge(NAV_ANCHORS.ENTRANCE_OUTER, NAV_ANCHORS.ENTRANCE_DOOR, 'walk');
  addEdge(NAV_ANCHORS.ENTRANCE_DOOR, NAV_ANCHORS.ENTRANCE_INNER, 'walk');

  addEdge(NAV_ANCHORS.WALK_ENTRY_PLAZA, NAV_ANCHORS.WALK_EXIT_PLAZA, 'walk');
  addEdge(NAV_ANCHORS.WALK_EXIT_PLAZA, 'walk-plaza-e', 'walk');

  // Sambungan pejalan kaki ke kanopi motor kanan & jalur pulang gerbang keluar
  addEdge('walk-plaza-e', 'walk-can-13', 'walk');
  addEdge('walk-can-13', 'lot-can-w-13', 'walk');
  addEdge('walk-plaza-e', 'walk-can-19', 'walk');
  addEdge('walk-can-19', 'lot-can-w-19', 'walk');
  addEdge('walk-plaza-e', 'walk-can-27', 'walk');
  addEdge('walk-can-27', 'lot-e-ped', 'walk');

  // Sambungan keluar gedung
  addEdge(NAV_ANCHORS.EXIT_INNER, NAV_ANCHORS.EXIT_DOOR, 'walk');
  addEdge(NAV_ANCHORS.EXIT_DOOR, NAV_ANCHORS.EXIT_OUTER, 'walk');
  addEdge(NAV_ANCHORS.EXIT_OUTER, 'stairs-exit-top', 'walk');
  addEdge('stairs-exit-top', 'stairs-exit-bottom', 'walk');
  addEdge('stairs-exit-bottom', NAV_ANCHORS.WALK_EXIT_PLAZA, 'walk');

  // 4. JARINGAN DALAM AULA PELAYANAN (kios [-8.0, 7.5], meja info [-2.0, 8.5], 3 zona antrean)
  addNode(NAV_ANCHORS.KIOSK_FRONT, TICKET_MACHINE_POS[0], TICKET_MACHINE_POS[1] + 0.72, 'hall'); // (-8.0, 8.22)
  addNode('hall-kiosk-side', TICKET_MACHINE_POS[0] - 1.15, TICKET_MACHINE_POS[1] + 0.72, 'hall'); // (-9.15, 8.22)
  addNode('hall-kiosk-exit', -9.15, 6.2, 'hall');

  addEdge(NAV_ANCHORS.ENTRANCE_INNER, NAV_ANCHORS.KIOSK_FRONT, 'walk');
  addEdge(NAV_ANCHORS.KIOSK_FRONT, 'hall-kiosk-side', 'walk');
  addEdge('hall-kiosk-side', 'hall-kiosk-exit', 'walk');
  addEdge(NAV_ANCHORS.ENTRANCE_INNER, 'hall-kiosk-exit', 'walk');

  for (let s = 0; s < 3; s++) {
    const cx = ZONE_CENTERS[s] ?? 0;
    const zEntryId = getZoneEntryNodeId(s);
    const zChubId = getZoneCounterHubNodeId(s);
    addNode(zEntryId, cx, 4.15, 'hall');
    addNode(zChubId, cx, -6.1, 'hall');

    const leftEntry = `zone-corr-l-ent:${s}`;
    const rightEntry = `zone-corr-r-ent:${s}`;
    const leftTop = `zone-corr-l-top:${s}`;
    const rightTop = `zone-corr-r-top:${s}`;

    addNode(leftEntry, Number((cx - 1.05).toFixed(2)), 4.15, 'hall');
    addNode(rightEntry, Number((cx + 1.05).toFixed(2)), 4.15, 'hall');
    addNode(leftTop, Number((cx - 1.05).toFixed(2)), -6.1, 'hall');
    addNode(rightTop, Number((cx + 1.05).toFixed(2)), -6.1, 'hall');

    addEdge(zEntryId, leftEntry, 'walk');
    addEdge(zEntryId, rightEntry, 'walk');
    addEdge(zChubId, leftTop, 'walk');
    addEdge(zChubId, rightTop, 'walk');

    const qIds: string[] = [];
    for (let qi = 0; qi < 12; qi++) {
      const [qx, qz] = getQueueSlotPosition(s, qi);
      const qId = getQueueSlotNodeId(s, qi);
      addNode(qId, qx, qz, 'queue');
      qIds.push(qId);
    }
    addEdge(zEntryId, qIds[11], 'walk');
    for (let qi = 11; qi > 0; qi--) {
      addEdge(qIds[qi], qIds[qi - 1], 'walk');
    }
    addEdge(qIds[0], zChubId, 'walk');

    const chairs = ZONE_WAITING_CHAIRS[s] ?? [];
    const leftChairs = chairs.filter((c) => c.side === 'left').sort((a, b) => a.z - b.z);
    const rightChairs = chairs.filter((c) => c.side === 'right').sort((a, b) => a.z - b.z);

    const connectChairSide = (
      sideChairs: typeof leftChairs,
      topCorrId: string,
      entCorrId: string,
    ) => {
      const appIds: string[] = [];
      for (const ch of sideChairs) {
        const cId = getChairNodeId(ch.id);
        const appId = getChairApproachNodeId(ch.id);
        addNode(cId, ch.x, ch.z, 'chair');
        addNode(appId, ch.approachX, ch.approachZ, 'hall');
        addEdge(appId, cId, 'walk');
        appIds.push(appId);
      }
      if (appIds.length > 0) {
        addEdge(topCorrId, appIds[0], 'walk');
        for (let i = 0; i < appIds.length - 1; i++) {
          addEdge(appIds[i], appIds[i + 1], 'walk');
        }
        addEdge(appIds[appIds.length - 1], entCorrId, 'walk');
      } else {
        addEdge(topCorrId, entCorrId, 'walk');
      }
    };

    connectChairSide(leftChairs, leftTop, leftEntry);
    connectChairSide(rightChairs, rightTop, rightEntry);

    for (let cIdx = 0; cIdx < MAX_COUNTERS_PER_ZONE; cIdx++) {
      const [cxSpot, czSpot] = getCounterServiceSpot(s, cIdx + 1);
      const cId = getCounterNodeId(s, cIdx);
      addNode(cId, cxSpot, czSpot, 'counter');
      addEdge(zChubId, cId, 'walk');
    }
  }

  // Tulang punggung Z=4.15 antar Zona 1 <-> Zona 2 <-> Zona 3 serta Kios & Pintu Keluar (+4.8, 10.5)
  addNode('hall-exit-approach', 7.2, 8.2, 'hall');
  addEdge('hall-kiosk-exit', getZoneEntryNodeId(0), 'walk');
  addEdge(getZoneEntryNodeId(0), getZoneEntryNodeId(1), 'walk');
  addEdge(getZoneEntryNodeId(1), getZoneEntryNodeId(2), 'walk');
  addEdge(getZoneEntryNodeId(2), 'hall-exit-approach', 'walk');
  addEdge('hall-exit-approach', NAV_ANCHORS.EXIT_INNER, 'walk');

  return { nodes, edges, adjacency };
}

export const NAVIGATION_GRAPH: NavigationGraphData = buildNavigationGraph();

export function measurePathLength(points: readonly [number, number][]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return total;
}

function isInsideBuildingPoint(x: number, z: number): boolean {
  if (z <= 10.35 && x >= -14.5 && x <= 14.5) return true;
  if (z > 10.35 && z <= 12.88 && Math.abs(x) <= 6.8) return true;
  return false;
}

/**
 * Menentukan zona ruang agar snapping titik [x, z] ke node terdekat tidak menembus dinding gedung,
 * sayap kanan, pagar z=34, maupun sekat loket z=-8.
 */
function canSnapToNode(x: number, z: number, node: NavNode): boolean {
  const inside = isInsideBuildingPoint(x, z);
  const nodeInside = isInsideBuildingPoint(node.x, node.z);
  if (inside !== nodeInside) return false;

  // Jangan melintasi sekat loket z = -8.0
  if ((z > -8.0 && node.z <= -8.0) || (z <= -8.0 && node.z > -8.0)) return false;

  // Jangan melintasi pagar depan z = 34.0 secara langsung saat snap
  const fenceZ = SITE_CONFIG.site.fenceZ;
  if ((z > fenceZ && node.z < fenceZ - 0.2) || (z < fenceZ - 0.2 && node.z > fenceZ)) return false;

  // Jika berada di dalam aula (z <= 10.35), tetap di zona X yang sesuai bila di belakang z = 3.6
  if (inside && z <= 3.6 && node.z <= 3.6) {
    const zoneOfPoint = x < -4.4 ? 0 : x > 4.4 ? 2 : 1;
    const zoneOfNode = node.x < -4.4 ? 0 : node.x > 4.4 ? 2 : 1;
    if (zoneOfPoint !== zoneOfNode) return false;
  }

  return true;
}

function findNearestNodeId(
  graph: NavigationGraphData,
  x: number,
  z: number,
  mode: NavMode,
): string | null {
  let bestId: string | null = null;
  let bestDistSq = Infinity;

  for (const [id, node] of graph.nodes) {
    const adj = graph.adjacency.get(id);
    if (!adj || adj.length === 0) continue;
    if (!canSnapToNode(x, z, node)) continue;

    if (mode === 'vehicle') {
      if (node.tag !== 'road' && node.tag !== 'lot' && node.tag !== 'parking') {
        continue;
      }
    }

    const dSq = (node.x - x) ** 2 + (node.z - z) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestId = id;
    }
  }

  return bestId;
}

export function findPath(
  start: string | readonly [number, number],
  goal: string | readonly [number, number],
  mode: NavMode,
  graph: NavigationGraphData = NAVIGATION_GRAPH,
): [number, number][] {
  const startId =
    typeof start === 'string'
      ? start
      : findNearestNodeId(graph, start[0], start[1], mode);
  const goalId =
    typeof goal === 'string'
      ? goal
      : findNearestNodeId(graph, goal[0], goal[1], mode);

  if (!startId || !goalId) {
    if (Array.isArray(goal)) return [[goal[0], goal[1]]];
    const gNode = typeof goal === 'string' ? graph.nodes.get(goal) : null;
    return gNode ? [[gNode.x, gNode.z]] : [];
  }

  const goalNode = graph.nodes.get(goalId);
  const startNode = graph.nodes.get(startId);
  if (!startNode || !goalNode) return [];

  if (startId === goalId) {
    const pts: [number, number][] = [[goalNode.x, goalNode.z]];
    if (Array.isArray(goal)) {
      const last = pts[pts.length - 1];
      if (Math.hypot(goal[0] - last[0], goal[1] - last[1]) > 0.05) {
        pts.push([goal[0], goal[1]]);
      }
    }
    return pts;
  }

  const openSet = new Set<string>([startId]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startId, 0]]);
  const fScore = new Map<string, number>([
    [startId, Math.hypot(goalNode.x - startNode.x, goalNode.z - startNode.z)],
  ]);

  let found = false;
  while (openSet.size > 0) {
    let current = '';
    let bestF = Infinity;
    for (const candidate of openSet) {
      const f = fScore.get(candidate) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        current = candidate;
      }
    }

    if (current === goalId) {
      found = true;
      break;
    }

    openSet.delete(current);
    const curG = gScore.get(current) ?? Infinity;
    const neighbors = graph.adjacency.get(current) ?? [];

    for (const edge of neighbors) {
      if (edge.access !== 'both' && edge.access !== mode) continue;
      const tentativeG = curG + edge.weight;
      if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
        cameFrom.set(edge.to, current);
        gScore.set(edge.to, tentativeG);
        const nb = graph.nodes.get(edge.to)!;
        const h = Math.hypot(goalNode.x - nb.x, goalNode.z - nb.z);
        fScore.set(edge.to, tentativeG + h);
        openSet.add(edge.to);
      }
    }
  }

  if (!found) {
    return Array.isArray(goal)
      ? [[goal[0], goal[1]]]
      : [[goalNode.x, goalNode.z]];
  }

  const nodePath: string[] = [goalId];
  let curr = goalId;
  while (cameFrom.has(curr)) {
    curr = cameFrom.get(curr)!;
    nodePath.unshift(curr);
  }

  const rawPoints: [number, number][] = nodePath.map((id) => {
    const n = graph.nodes.get(id)!;
    return [n.x, n.z];
  });

  if (Array.isArray(goal)) {
    const last = rawPoints[rawPoints.length - 1];
    if (!last || Math.hypot(goal[0] - last[0], goal[1] - last[1]) > 0.05) {
      rawPoints.push([goal[0], goal[1]]);
    }
  }

  if (Array.isArray(start) && rawPoints.length > 1) {
    const first = rawPoints[0];
    if (Math.hypot(start[0] - first[0], start[1] - first[1]) < 0.12) {
      rawPoints.shift();
    }
  }

  return rawPoints;
}
