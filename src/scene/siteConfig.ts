/**
 * Konfigurasi arsitektur gedung & tapak Kantor Bersama SAMSAT Kota Semarang I.
 *
 * Seluruh dimensi dalam satuan meter (y ke atas, depan gedung menghadap +z).
 * Sketsa referensi eksternal tidak dimuat sebagai tekstur; seluruh nilai disusun
 * agar dapat diubah dari satu berkas ini.
 */

export interface WallSegmentSpec {
  id: string;
  /** Pusat X segmen (meter) */
  x: number;
  /** Elevasi dasar segmen relatif terhadap lantai 1 aula y = 0 (meter) */
  yBottom: number;
  /** Pusat Z segmen (meter) */
  z: number;
  /** Lebar sumbu X (meter) */
  width: number;
  /** Tinggi sumbu Y (meter) */
  height: number;
  /** Tebal sumbu Z (meter) */
  depth: number;
  /** Bagian atap/elemen yang ikut disembunyikan pada mode "Potong atap" */
  isRoofGroup?: boolean;
  /** Warna aksen opsional (override warna dinding utama) */
  accentColor?: string;
}

export interface AABBCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface DoorSpec {
  id: 'entrance' | 'exit';
  label: string;
  /** Posisi X tengah bukaan pintu (meter) */
  x: number;
  /** Posisi Z bidang pintu (meter) */
  z: number;
  /** Lebar total bukaan pintu (meter) */
  width: number;
  /** Tinggi bukaan pintu (meter) */
  height: number;
  /** Radius deteksi otomatis kamera/karakter (meter) */
  autoOpenRadius: number;
}

export interface WindowOpeningSpec {
  id: string;
  x: number;
  width: number;
  sillY: number;
  height: number;
  panes?: number;
  hasSmallRedCanopy?: boolean;
}

export const REFERENCE_PHOTO_ANALYSIS = {
  photosFound: false,
  note: 'Sketsa/foto referensi tidak dimuat sebagai tekstur; memakai dimensi arsitektur SAMSAT 2 lantai + sayap kanan + kanopi parkir baja.',
} as const;

export const SITE_CONFIG = {
  /** Identitas papan nama di atas tonjolan pintu masuk & papan jalan (tanpa logo resmi instansi) */
  signage: {
    line1: 'SAMSAT',
    line2: 'KOTA SEMARANG I',
    mainTitle: 'SAMSAT KOTA SEMARANG I',
    addressLine: 'Jl. Brigjen Sudiarto No. 428, Palebon, Pedurungan, Semarang',
    streetSignName: 'Jl. Brigjen Sudiarto',
  },

  /** Jumlah lantai blok utama (Lantai 1 pelayanan 4.5 m + pelat 0.4 m + Lantai 2 hiasan 3.6 m) */
  floors: 2,

  /** Dimensi interior wajib agar cocok dengan tata letak simulasi (meter, y ke atas, depan +z) */
  interior: {
    hallMinX: -13,
    hallMaxX: 13,
    hallMinZ: -8,
    hallMaxZ: 10,
    ceilingHeight: 4.5,
    counterPartitionZ: -8,
    backOfficeMinZ: -16,
    backOfficeMaxZ: -8,
    /** Lantai dalam aula berada pada y = 0; halaman luar pada y = -0.30 agar tangga & ramp realistis */
    hallFloorY: 0,
    exteriorGroundY: -0.3,
    /** Posisi kios pengambil nomor & meja informasi sesuai tata letak jalur */
    kioskPos: [-8.0, 7.5] as readonly [number, number],
    infoDeskPos: [-2.0, 8.5] as readonly [number, number],
  },

  /** Blok utama bangunan (x -14.5..14.5, z -16.5..10.5, L1 4.5 m + pelat 0.4 m + L2 3.6 m -> tepi atap y=8.5) */
  building: {
    minX: -14.5,
    maxX: 14.5,
    minZ: -16.5,
    maxZ: 10.5,
    wallThickness: 0.3,
    floor1Height: 4.5,
    slabThickness: 0.4,
    floor2FloorY: 4.9,
    floor2Height: 3.6,
    /** Tepi atap blok utama pada y = 8.5 (4.5 + 0.4 + 3.6) */
    wallHeight: 8.5,
    /** Kemiringan atap perisai ~22 derajat: tinggi nok di atas y=8.5 */
    roofSlopeDeg: 22,
    roofPeakExtraHeight: 5.85,
    roofOverhang: 1.0,
    roofRidgeHalfX: 5.5,
    /** Jarak antar pilaster tipis di dinding blok utama (meter) */
    pilasterSpacing: 6.0,
    /** Pita horizontal merah di ketinggian pelat lantai 2 (tebal 0.25 m) */
    redBandY: 4.7,
    redBandThickness: 0.25,
    /** Tinggi plint gelap di bagian bawah dinding dari groundY (-0.30..+0.30) */
    plinthHeight: 0.6,

    /** Tonjolan pintu masuk tengah: x -7..7, z 10.5..13.0, tinggi sampai y = 10.2 berparapet datar */
    porch: {
      minX: -7.0,
      maxX: 7.0,
      minZ: 10.5,
      maxZ: 13.0,
      topY: 10.2,
      parapetHeight: 0.6,
      canopyProjectZ: 2.2, // Menjorok z=13.0..15.2
      canopyY: 3.85,
      portalOpenHalfX: 6.4, // Bukaan portal antara aula & lobi tonjolan pada z=10.35
      portalOpenHeight: 3.8,
    },

    /** Teras tangga depan tonjolan (z 13.0..14.8 datar, 3 anak tangga z 14.8..15.9) & ramp disabilitas sisi kiri */
    terraceMinX: -7.4,
    terraceMaxX: 7.4,
    terraceMinZ: 13.0,
    terraceMaxZ: 14.8,
    stairsMaxZ: 15.9,
    ramp: {
      /** Ramp berada di sisi kiri tonjolan (x -10.8..-7.4, z 13.0..14.8 turun ke barat, aman dari bedeng taman z 10.5..11.7) */
      minX: -10.8,
      maxX: -7.4,
      minZ: 13.0,
      maxZ: 14.8,
    },
  },

  /** Sayap kanan satu lantai (x 14.5..34, z -6..10.5, tinggi 4.2 m, atap datar berparapet) */
  rightWing: {
    minX: 14.5,
    maxX: 34.0,
    minZ: -6.0,
    maxZ: 10.5,
    height: 4.2,
    parapetHeight: 0.45,
    windowXs: [16.4, 19.6, 22.8, 26.0, 29.2, 32.4] as readonly number[],
    windowWidth: 2.2,
    windowHeight: 2.0,
    windowSillY: 1.0,
  },

  /** Palet warna eksterior sesuai spesifikasi arsitektur */
  colors: {
    wallMain: '#EADFC8', // Cat krem blok utama & sayap
    wallLowerPlinth: '#8A7A66', // Plint gelap 0.6 m
    pilaster: '#DFD2B8', // Pilaster tipis krem batu
    stonePanelTan: '#D9C3A0', // Panel batu tan pada tonjolan pintu masuk
    accentPrimary: '#C7372F', // Pita merah, kanopi besi merah, aksen
    accentSecondary: '#1e3a5f', // List interior / meja informasi
    roofTile: '#B4533A', // Genteng tanah liat merah-bata
    roofRidge: '#913D28', // Nok genteng lebih tua
    gutter: '#475569', // Talang & pipa pembuangan
    aluminumFrame: '#1B1B1B', // Bingkai aluminium hitam pintu & jendela
    glassTint: '#334E68', // Kaca abu-biru gelap berpantulan lembut
    steelTruss: '#27272A', // Rangka baja terbuka hitam-abu kanopi parkir
    galvalumRoof: '#94A3B8', // Seng bergelombang abu-abu galvalum
    asphalt: '#334155', // Aspal jalan raya & akses gerbang
    paving: '#9C5A46', // Paving blok merah-coklat halaman
    pavingWalk: '#B47B68', // Trotoar halaman & jalur tepi
    grass: '#4d7c0f', // Rumput sisi luar & belakang gedung
    fenceWall: '#EADFC8', // Tembok bawah pagar keliling
    fenceIron: '#1B1B1B', // Jeruji besi pagar
  },

  /** Pintu kaca ganda berbingkai hitam di depan tonjolan (z = 12.88): x=-4.8 MASUK, x=0 cadangan tertutup, x=+4.8 KELUAR */
  slidingDoors: [
    {
      id: 'entrance',
      label: 'MASUK',
      x: -4.8,
      z: 12.88,
      width: 2.4,
      height: 2.8,
      autoOpenRadius: 2.5,
    },
    {
      id: 'exit',
      label: 'KELUAR',
      x: 4.8,
      z: 12.88,
      width: 2.4,
      height: 2.8,
      autoOpenRadius: 2.5,
    },
  ] as readonly DoorSpec[],

  /** Pintu tengah cadangan di tonjolan (tetap tertutup) */
  centerClosedDoor: {
    x: 0,
    z: 12.88,
    width: 2.4,
    height: 2.8,
  },

  /** Jendela fasad depan blok utama (sisi kiri & kanan tonjolan, Lantai 1 & Lantai 2) */
  frontWindows: [
    // Lantai 1: kiri & kanan tonjolan masing-masing 1 jendela besar 5 m x 2.2 m, 4 kaca + kanopi kecil merah
    { id: 'f1-win-west', x: -10.75, width: 5.0, sillY: 1.0, height: 2.2, panes: 4, hasSmallRedCanopy: true },
    { id: 'f1-win-east', x: 10.75, width: 5.0, sillY: 1.0, height: 2.2, panes: 4, hasSmallRedCanopy: true },
  ] as readonly WindowOpeningSpec[],

  frontFloor2Windows: [
    // Lantai 2: dua jendela kecil 1.4 m x 1.1 m di tiap sisi tonjolan, tanpa kanopi
    { id: 'f2-win-w1', x: -12.1, width: 1.4, sillY: 5.8, height: 1.1, panes: 2, hasSmallRedCanopy: false },
    { id: 'f2-win-w2', x: -9.4, width: 1.4, sillY: 5.8, height: 1.1, panes: 2, hasSmallRedCanopy: false },
    { id: 'f2-win-e1', x: 9.4, width: 1.4, sillY: 5.8, height: 1.1, panes: 2, hasSmallRedCanopy: false },
    { id: 'f2-win-e2', x: 12.1, width: 1.4, sillY: 5.8, height: 1.1, panes: 2, hasSmallRedCanopy: false },
  ] as readonly WindowOpeningSpec[],

  /** Bukaan pintu samping kaca di sisi kiri (z=4) & pintu darurat sisi belakang */
  sideDoors: {
    staffSideDoor: { x: -14.35, z: 4.0, width: 1.4, height: 2.4 },
    emergencyExitDoor: { x: 14.35, z: -12.0, width: 1.5, height: 2.3 },
  },

  /** Parameter gerak nyata (detik simulasi & meter) serta jeda sinkronisasi 3D */
  motion: {
    /** Jeda tampilan 3D di belakang jam mesin (detik simulasi = 2.5 menit) */
    travelDelaySeconds: 150,
    walkSpeedMps: 1.2,
    motorSpeedMps: 4.0,
    carSpeedMps: 3.0,
    roadSpeedMps: 8.5,
    mountDismountSeconds: 4.0,
    parkManeuverSeconds: 6.0,
    sitStandSeconds: 2.0,
    kioskDwellSeconds: 4.0,
    counterClearSeconds: 2.0,
  },

  /** Lingkungan luar & kapasitas parkir (perluasan ke kiri & belakang agar 260 motor + 50 mobil tertampung rapi) */
  site: {
    /** Batas halaman berpagar: X -62..+47 (109 m) x Z -42..+34 (76 m) */
    lotMinX: -62.0,
    lotMaxX: 47.0,
    lotMinZ: -42.0,
    lotMaxZ: 34.0,
    /** Gerbang masuk x=-12 & gerbang keluar x=+24 pada pagar depan z=34 */
    entryGateX: -12,
    exitGateX: 24,
    gateWidth: 6.2,
    fenceZ: 34.0,
    /** Pos satpam & palang di sebelah kanan gerbang masuk */
    guardPost: { x: -7.8, z: 32.2 },
    /** Tiang bendera Merah Putih tinggi 12 m di tengah halaman (x=0, z=19) */
    flagpole: { x: 0, z: 19.0, height: 12.0 },
    /** Kanopi baja parkir motor di sisi kanan depan sayap (x 14.5..43.2, z 10.5..25.4, 120 slot) */
    motorCanopy: {
      minX: 14.5,
      maxX: 43.2,
      minZ: 10.5,
      maxZ: 25.4,
      backHeight: 5.0,
      frontHeight: 4.2,
      colSize: 0.25,
      colXs: [15.65, 20.9, 26.15, 31.4, 36.65, 41.9] as readonly number[],
      colZs: [11.9, 16.25, 22.75, 25.1] as readonly number[],
    },
    /** Bedeng taman selebar 1.2 m di depan dinding fasad kiri & kanan tonjolan */
    gardenBeds: [
      { minX: -14.5, maxX: -7.1, minZ: 10.5, maxZ: 11.7 },
      { minX: 7.1, maxX: 34.0, minZ: 10.5, maxZ: 11.7 },
    ] as readonly { minX: number; maxX: number; minZ: number; maxZ: number }[],
    /** Jalan raya dua arah Jl. Brigjen Sudiarto di depan pagar (z 36..46) */
    roadMinZ: 36.0,
    roadMaxZ: 46.0,
    roadCenterZ: 41.0,
    roadWidth: 10.0,
  },

  /** Konfigurasi kapasitas & ukuran baku slot parkir (dapat diubah terpusat) */
  parking: {
    canopyMotorCapacity: 120,
    openMotorCapacity: 140,
    carCapacity: 50,
    motorSlotWidth: 0.8,
    motorSlotLength: 2.0,
    motorAisleWidth: 2.5,
    carSlotWidth: 2.5,
    carSlotLength: 5.0,
    carAisleWidth: 6.0,
    /** Proporsi minimum slot kosong per area yang wajib disisakan untuk warga simulasi */
    minFreeFractionPerArea: 0.15,
  },
} as const;

/**
 * Daftar segmen dinding nyata dengan lubang pintu & jendela (untuk render & AABB kolisi).
 */
export function buildBuildingWallSegments(): WallSegmentSpec[] {
  const { building, interior, slidingDoors, centerClosedDoor, frontWindows, frontFloor2Windows, sideDoors } =
    SITE_CONFIG;
  const t = building.wallThickness;
  const h = building.wallHeight;
  const segs: WallSegmentSpec[] = [];

  // 1. FASAD DEPAN BLOK UTAMA (z = 10.35, x = -14.5 .. 14.5)
  // Sayap kiri (-14.5..-7) & sayap kanan (+7..+14.5) memiliki jendela L1 + L2;
  // Bagian tengah (-7..+7) dibuka sebagai portal besar dari lobi tonjolan menuju aula.
  const frontZ = building.maxZ - t / 2;

  // Bangun dinding sayap kiri (-14.5..-7.0) & sayap kanan (7.0..14.5)
  const buildMainWingFront = (wingMinX: number, wingMaxX: number, wingTag: string) => {
    const f1Win = frontWindows.find((w) => w.x >= wingMinX && w.x <= wingMaxX);
    const f2Wins = frontFloor2Windows
      .filter((w) => w.x >= wingMinX && w.x <= wingMaxX)
      .sort((a, b) => a.x - b.x);

    // Bagian bawah (y = -0.3 .. 4.5) dengan 1 jendela besar 5 m x 2.2 m
    if (f1Win) {
      const wMin = f1Win.x - f1Win.width / 2;
      const wMax = f1Win.x + f1Win.width / 2;
      if (wMin > wingMinX + 0.02) {
        segs.push({
          id: `${wingTag}-f1-pier-l`,
          x: (wingMinX + wMin) / 2,
          yBottom: -0.3,
          z: frontZ,
          width: wMin - wingMinX,
          height: 4.8,
          depth: t,
        });
      }
      segs.push({
        id: `${wingTag}-f1-sill`,
        x: f1Win.x,
        yBottom: -0.3,
        z: frontZ,
        width: f1Win.width,
        height: f1Win.sillY + 0.3,
        depth: t,
      });
      segs.push({
        id: `${wingTag}-f1-hdr`,
        x: f1Win.x,
        yBottom: f1Win.sillY + f1Win.height,
        z: frontZ,
        width: f1Win.width,
        height: 4.5 - (f1Win.sillY + f1Win.height),
        depth: t,
      });
      if (wingMaxX > wMax + 0.02) {
        segs.push({
          id: `${wingTag}-f1-pier-r`,
          x: (wMax + wingMaxX) / 2,
          yBottom: -0.3,
          z: frontZ,
          width: wingMaxX - wMax,
          height: 4.8,
          depth: t,
        });
      }
    }

    // Bagian atas Lantai 2 (y = 4.5 .. 8.5) dengan 2 jendela kecil 1.4 m x 1.1 m
    let cursor = wingMinX;
    f2Wins.forEach((w, wi) => {
      const wMin = w.x - w.width / 2;
      const wMax = w.x + w.width / 2;
      if (wMin > cursor + 0.02) {
        segs.push({
          id: `${wingTag}-f2-pier-${wi}`,
          x: (cursor + wMin) / 2,
          yBottom: 4.5,
          z: frontZ,
          width: wMin - cursor,
          height: h - 4.5,
          depth: t,
        });
      }
      segs.push({
        id: `${wingTag}-f2-sill-${wi}`,
        x: w.x,
        yBottom: 4.5,
        z: frontZ,
        width: w.width,
        height: w.sillY - 4.5,
        depth: t,
      });
      segs.push({
        id: `${wingTag}-f2-hdr-${wi}`,
        x: w.x,
        yBottom: w.sillY + w.height,
        z: frontZ,
        width: w.width,
        height: h - (w.sillY + w.height),
        depth: t,
      });
      cursor = wMax;
    });
    if (wingMaxX > cursor + 0.02) {
      segs.push({
        id: `${wingTag}-f2-pier-end`,
        x: (cursor + wingMaxX) / 2,
        yBottom: 4.5,
        z: frontZ,
        width: wingMaxX - cursor,
        height: h - 4.5,
        depth: t,
      });
    }
  };

  buildMainWingFront(building.minX, building.porch.minX, 'front-w');
  buildMainWingFront(building.porch.maxX, building.maxX, 'front-e');

  // Dinding sambungan di atas portal lobi tonjolan (x = -7..+7, y = portalOpenHeight..8.5, z = 10.35)
  const portalHalf = building.porch.portalOpenHalfX;
  segs.push({
    id: 'front-portal-hdr',
    x: 0,
    yBottom: building.porch.portalOpenHeight,
    z: frontZ,
    width: building.porch.maxX - building.porch.minX,
    height: h - building.porch.portalOpenHeight,
    depth: t,
  });
  segs.push({
    id: 'front-portal-jamb-w',
    x: (-7.0 + -portalHalf) / 2,
    yBottom: -0.3,
    z: frontZ,
    width: 7.0 - portalHalf,
    height: building.porch.portalOpenHeight + 0.3,
    depth: t,
  });
  segs.push({
    id: 'front-portal-jamb-e',
    x: (portalHalf + 7.0) / 2,
    yBottom: -0.3,
    z: frontZ,
    width: 7.0 - portalHalf,
    height: building.porch.portalOpenHeight + 0.3,
    depth: t,
  });

  // 1b. TONJOLAN PINTU MASUK (x = -7..7, z = 10.5..13.0, tinggi sampai y = 10.2)
  const porchFrontZ = building.porch.maxZ - t / 2;
  const porchH = building.porch.topY;
  // Sisi kiri & kanan tonjolan (x = -6.85 & +6.85, z = 10.5..13.0)
  segs.push({
    id: 'porch-side-west',
    x: building.porch.minX + t / 2,
    yBottom: -0.3,
    z: (building.porch.minZ + building.porch.maxZ) / 2,
    width: t,
    height: porchH + 0.3,
    depth: building.porch.maxZ - building.porch.minZ,
    accentColor: SITE_CONFIG.colors.stonePanelTan,
  });
  segs.push({
    id: 'porch-side-east',
    x: building.porch.maxX - t / 2,
    yBottom: -0.3,
    z: (building.porch.minZ + building.porch.maxZ) / 2,
    width: t,
    height: porchH + 0.3,
    depth: building.porch.maxZ - building.porch.minZ,
    accentColor: SITE_CONFIG.colors.stonePanelTan,
  });
  // Fasad depan tonjolan (z = 12.85) dengan 3 bukaan pintu 2.4 m (x=-4.8, 0, +4.8) & transom 0.9 m (y = 2.8..3.7)
  const porchDoors = [
    { minX: slidingDoors[0].x - slidingDoors[0].width / 2, maxX: slidingDoors[0].x + slidingDoors[0].width / 2 },
    { minX: centerClosedDoor.x - centerClosedDoor.width / 2, maxX: centerClosedDoor.x + centerClosedDoor.width / 2 },
    { minX: slidingDoors[1].x - slidingDoors[1].width / 2, maxX: slidingDoors[1].x + slidingDoors[1].width / 2 },
  ].sort((a, b) => a.minX - b.minX);

  let pCursor: number = building.porch.minX + t;
  porchDoors.forEach((pd, pi) => {
    if (pd.minX > pCursor + 0.02) {
      segs.push({
        id: `porch-front-pier-${pi}`,
        x: (pCursor + pd.minX) / 2,
        yBottom: -0.3,
        z: porchFrontZ,
        width: pd.minX - pCursor,
        height: 3.1, // hingga y = 2.8; di atas 2.8..3.7 adalah deretan transom sepanjang tonjolan
        depth: t,
        accentColor: SITE_CONFIG.colors.stonePanelTan,
      });
    }
    pCursor = pd.maxX;
  });
  if (building.porch.maxX - t > pCursor + 0.02) {
    segs.push({
      id: 'porch-front-pier-end',
      x: (pCursor + building.porch.maxX - t) / 2,
      yBottom: -0.3,
      z: porchFrontZ,
      width: building.porch.maxX - t - pCursor,
      height: 3.1,
      depth: t,
      accentColor: SITE_CONFIG.colors.stonePanelTan,
    });
  }
  // Pilar ujung kiri & kanan di atas y=2.8..3.7 agar transom x=-6.4..6.4 terbingkai rapi
  segs.push({
    id: 'porch-transom-pier-w',
    x: -6.7,
    yBottom: 2.8,
    z: porchFrontZ,
    width: 0.6,
    height: 0.9,
    depth: t,
    accentColor: SITE_CONFIG.colors.stonePanelTan,
  });
  segs.push({
    id: 'porch-transom-pier-e',
    x: 6.7,
    yBottom: 2.8,
    z: porchFrontZ,
    width: 0.6,
    height: 0.9,
    depth: t,
    accentColor: SITE_CONFIG.colors.stonePanelTan,
  });
  // Panel batu tan atas tonjolan (y = 3.7 .. 10.2) di atas deretan transom
  segs.push({
    id: 'porch-front-upper',
    x: 0,
    yBottom: 3.7,
    z: porchFrontZ,
    width: building.porch.maxX - building.porch.minX,
    height: porchH - 3.7,
    depth: t,
    accentColor: SITE_CONFIG.colors.stonePanelTan,
  });

  // 2. DINDING BELAKANG (z = -16.35) dengan 3 jendela L1 + 3 jendela L2
  const backZ = building.minZ + t / 2;
  const backWins = [-9.0, 0.0, 9.0];
  let bCursor: number = building.minX;
  backWins.forEach((wx, wi) => {
    const wMin = wx - 1.5;
    const wMax = wx + 1.5;
    if (wMin > bCursor) {
      const pw = wMin - bCursor;
      segs.push({
        id: `back-pier-${wi}`,
        x: bCursor + pw / 2,
        yBottom: -0.3,
        z: backZ,
        width: pw,
        height: h + 0.3,
        depth: t,
      });
    }
    segs.push({
      id: `back-sill-${wi}`,
      x: wx,
      yBottom: -0.3,
      z: backZ,
      width: 3.0,
      height: 1.3,
      depth: t,
    });
    segs.push({
      id: `back-mid-${wi}`,
      x: wx,
      yBottom: 3.1,
      z: backZ,
      width: 3.0,
      height: 2.6,
      depth: t,
    });
    segs.push({
      id: `back-hdr-${wi}`,
      x: wx,
      yBottom: 7.0,
      z: backZ,
      width: 3.0,
      height: h - 7.0,
      depth: t,
    });
    bCursor = wMax;
  });
  if (building.maxX > bCursor) {
    const pw = building.maxX - bCursor;
    segs.push({
      id: 'back-pier-end',
      x: bCursor + pw / 2,
      yBottom: -0.3,
      z: backZ,
      width: pw,
      height: h + 0.3,
      depth: t,
    });
  }

  // 3. DINDING BARAT (x = -14.35) dengan pintu samping kaca z = 4.0 & jendela aula/kantor L1+L2
  const westX = building.minX + t / 2;
  const sd = sideDoors.staffSideDoor;
  const westOpenings = [
    { minZ: -12.5, maxZ: -9.5, bottomY: 1.0, topY: 3.1 },
    { minZ: -4.5, maxZ: -0.5, bottomY: 1.0, topY: 3.2 },
    { minZ: sd.z - sd.width / 2, maxZ: sd.z + sd.width / 2, bottomY: 0, topY: sd.height },
  ].sort((a, b) => a.minZ - b.minZ);

  let zCursor = building.minZ + t;
  westOpenings.forEach((op, wi) => {
    if (op.minZ > zCursor) {
      const d = op.minZ - zCursor;
      segs.push({
        id: `west-pier-${wi}`,
        x: westX,
        yBottom: -0.3,
        z: zCursor + d / 2,
        width: t,
        height: h + 0.3,
        depth: d,
      });
    }
    const od = op.maxZ - op.minZ;
    const oc = (op.minZ + op.maxZ) / 2;
    if (op.bottomY > 0.02) {
      segs.push({
        id: `west-sill-${wi}`,
        x: westX,
        yBottom: -0.3,
        z: oc,
        width: t,
        height: op.bottomY + 0.3,
        depth: od,
      });
    }
    segs.push({
      id: `west-hdr-${wi}`,
      x: westX,
      yBottom: op.topY,
      z: oc,
      width: t,
      height: h - op.topY,
      depth: od,
    });
    zCursor = op.maxZ;
  });
  if (building.maxZ - t > zCursor) {
    const d = building.maxZ - t - zCursor;
    segs.push({
      id: 'west-pier-end',
      x: westX,
      yBottom: -0.3,
      z: zCursor + d / 2,
      width: t,
      height: h + 0.3,
      depth: d,
    });
  }

  // 4. DINDING TIMUR (x = +14.35) dengan pintu darurat belakang (-12.0) & jendela di atas atap sayap kanan
  const eastX = building.maxX - t / 2;
  const ed = sideDoors.emergencyExitDoor;
  const eastOpenings = [
    { minZ: ed.z - ed.width / 2, maxZ: ed.z + ed.width / 2, bottomY: 0, topY: ed.height },
  ];

  zCursor = building.minZ + t;
  eastOpenings.forEach((op, ei) => {
    if (op.minZ > zCursor) {
      const d = op.minZ - zCursor;
      segs.push({
        id: `east-pier-${ei}`,
        x: eastX,
        yBottom: -0.3,
        z: zCursor + d / 2,
        width: t,
        height: h + 0.3,
        depth: d,
      });
    }
    const od = op.maxZ - op.minZ;
    const oc = (op.minZ + op.maxZ) / 2;
    segs.push({
      id: `east-hdr-${ei}`,
      x: eastX,
      yBottom: op.topY,
      z: oc,
      width: t,
      height: h - op.topY,
      depth: od,
    });
    zCursor = op.maxZ;
  });
  if (building.maxZ - t > zCursor) {
    const d = building.maxZ - t - zCursor;
    segs.push({
      id: 'east-pier-end',
      x: eastX,
      yBottom: -0.3,
      z: zCursor + d / 2,
      width: t,
      height: h + 0.3,
      depth: d,
    });
  }

  // 5. SEKAT LOKET (z = -8.0) tetap persis pada koordinat interior
  const partZ = interior.counterPartitionZ;
  segs.push({
    id: 'counter-partition-base',
    x: 0,
    yBottom: 0,
    z: partZ,
    width: 24.8,
    height: 1.0,
    depth: 0.42,
    accentColor: SITE_CONFIG.colors.accentSecondary,
  });
  segs.push({
    id: 'counter-partition-top',
    x: 0,
    yBottom: 2.45,
    z: partZ,
    width: 24.8,
    height: interior.ceilingHeight - 2.45,
    depth: 0.22,
  });

  for (const gapX of [-4.375, 4.375]) {
    segs.push({
      id: `counter-zone-infill-${gapX}`,
      x: gapX,
      yBottom: 1.0,
      z: partZ,
      width: 1.75,
      height: 1.45,
      depth: 0.22,
    });
  }
  for (const px of [-12.35, -4.375, 4.375, 12.35]) {
    segs.push({
      id: `counter-pillar-${px}`,
      x: px,
      yBottom: 0,
      z: partZ,
      width: 0.36,
      height: interior.ceilingHeight,
      depth: 0.34,
      accentColor: SITE_CONFIG.colors.accentPrimary,
    });
  }

  // 6. RUANG TERTUTUP BACK-OFFICE (z = -16.2 .. -12.7) tetap persis
  const roomFrontZ = -12.7;
  const roomDepth = 3.5;
  const roomCenterZ = -16.2 + roomDepth / 2;
  const roomWallH = interior.ceilingHeight;

  for (const rx of [-9.8, -7.0, -4.4, 5.4, 9.4]) {
    segs.push({
      id: `backroom-div-${rx}`,
      x: rx,
      yBottom: 0,
      z: roomCenterZ,
      width: 0.16,
      height: roomWallH,
      depth: roomDepth,
    });
  }
  segs.push({
    id: 'backroom-west-front-wall',
    x: -9.3,
    yBottom: 0,
    z: roomFrontZ,
    width: 9.8,
    height: roomWallH,
    depth: 0.16,
  });
  segs.push({
    id: 'backroom-east-front-wall',
    x: 9.8,
    yBottom: 0,
    z: roomFrontZ,
    width: 8.8,
    height: roomWallH,
    depth: 0.16,
  });

  return segs;
}

export const BUILDING_WALL_SEGMENTS: readonly WallSegmentSpec[] = buildBuildingWallSegments();

/**
 * Daftar kotak AABB kolisi dari denah baru (dinding luar, tonjolan kecuali bukaan pintu masuk/keluar,
 * pintu tengah tertutup, sayap kanan non-masuki, sekat loket, meja info/kios, pos satpam, pagar keliling).
 * Kamera Jelajah hanya bisa masuk lewat pintu masuk (-4.8), pintu keluar (+4.8), dan pintu samping (-14.35, z=4).
 */
export function buildWalkColliders(): AABBCollider[] {
  const colliders: AABBCollider[] = [];

  // 1. Segmen dinding & sekat yang menyentuh tinggi badan (yBottom <= 1.75 dan yTop >= 0.4)
  for (const seg of BUILDING_WALL_SEGMENTS) {
    const yTop = seg.yBottom + seg.height;
    if (seg.yBottom <= 1.75 && yTop >= 0.4) {
      colliders.push({
        id: `wall-${seg.id}`,
        minX: seg.x - seg.width / 2,
        maxX: seg.x + seg.width / 2,
        minZ: seg.z - seg.depth / 2,
        maxZ: seg.z + seg.depth / 2,
      });
    }
  }

  // 1b. Pintu tengah tonjolan (x=0) selalu tertutup -> blok kolisi
  const cd = SITE_CONFIG.centerClosedDoor;
  colliders.push({
    id: 'porch-center-closed-door',
    minX: cd.x - cd.width / 2,
    maxX: cd.x + cd.width / 2,
    minZ: cd.z - 0.18,
    maxZ: cd.z + 0.18,
  });

  // 1c. Seluruh area Sayap Kanan (x 14.5..34, z -6..10.5) & back-office tertutup tidak bisa dimasuki
  colliders.push(
    {
      id: 'right-wing-block',
      minX: SITE_CONFIG.rightWing.minX,
      maxX: SITE_CONFIG.rightWing.maxX,
      minZ: SITE_CONFIG.rightWing.minZ,
      maxZ: SITE_CONFIG.rightWing.maxZ,
    },
    { id: 'backroom-west-block', minX: -14.2, maxX: -4.3, minZ: -16.25, maxZ: -12.6 },
    { id: 'backroom-east-block', minX: 5.3, maxX: 14.2, minZ: -16.25, maxZ: -12.6 },
  );

  // 1d. Kolisi kios pengambil nomor (-8, 7.5) & meja informasi (-2, 8.5)
  const [kx, kz] = SITE_CONFIG.interior.kioskPos;
  const [ix, iz] = SITE_CONFIG.interior.infoDeskPos;
  colliders.push(
    { id: 'ticket-kiosk', minX: kx - 0.4, maxX: kx + 0.4, minZ: kz - 0.35, maxZ: kz + 0.35 },
    { id: 'info-desk', minX: ix - 0.95, maxX: ix + 0.95, minZ: iz - 0.45, maxZ: iz + 0.45 },
  );

  // 2. Kaca jendela fasad depan & dinding barat agar tidak tembus jendela
  const frontZ = SITE_CONFIG.building.maxZ - SITE_CONFIG.building.wallThickness / 2;
  for (const w of SITE_CONFIG.frontWindows) {
    colliders.push({
      id: `glass-${w.id}`,
      minX: w.x - w.width / 2,
      maxX: w.x + w.width / 2,
      minZ: frontZ - 0.16,
      maxZ: frontZ + 0.16,
    });
  }
  const westX = SITE_CONFIG.building.minX + SITE_CONFIG.building.wallThickness / 2;
  colliders.push(
    { id: 'west-win-1', minX: westX - 0.16, maxX: westX + 0.16, minZ: -12.5, maxZ: -9.5 },
    { id: 'west-win-2', minX: westX - 0.16, maxX: westX + 0.16, minZ: -4.5, maxZ: -0.5 },
  );

  // 3. Bedeng taman depan sayap kiri & kanan + tiang bendera
  for (let i = 0; i < SITE_CONFIG.site.gardenBeds.length; i++) {
    const gb = SITE_CONFIG.site.gardenBeds[i];
    colliders.push({
      id: `garden-bed-${i}`,
      minX: gb.minX,
      maxX: gb.maxX,
      minZ: gb.minZ,
      maxZ: gb.maxZ,
    });
  }
  const fp = SITE_CONFIG.site.flagpole;
  colliders.push({
    id: 'flagpole-base',
    minX: fp.x - 0.95,
    maxX: fp.x + 0.95,
    minZ: fp.z - 0.95,
    maxZ: fp.z + 0.95,
  });

  // 4. Pos Satpam
  const gp = SITE_CONFIG.site.guardPost;
  colliders.push({
    id: 'guard-post',
    minX: gp.x - 1.35,
    maxX: gp.x + 1.35,
    minZ: gp.z - 1.35,
    maxZ: gp.z + 1.35,
  });

  // 5. Pagar keliling halaman dengan bukaan gerbang masuk (-12) & keluar (+24) di z = 34
  const { lotMinX, lotMaxX, lotMinZ, fenceZ, entryGateX, exitGateX, gateWidth } = SITE_CONFIG.site;
  const gHalf = gateWidth / 2;
  colliders.push(
    { id: 'fence-west', minX: lotMinX - 0.25, maxX: lotMinX + 0.25, minZ: lotMinZ, maxZ: fenceZ },
    { id: 'fence-east', minX: lotMaxX - 0.25, maxX: lotMaxX + 0.25, minZ: lotMinZ, maxZ: fenceZ },
    { id: 'fence-north', minX: lotMinX, maxX: lotMaxX, minZ: lotMinZ - 0.25, maxZ: lotMinZ + 0.25 },
    { id: 'fence-s-1', minX: lotMinX, maxX: entryGateX - gHalf, minZ: fenceZ - 0.2, maxZ: fenceZ + 0.2 },
    { id: 'fence-s-2', minX: entryGateX + gHalf, maxX: exitGateX - gHalf, minZ: fenceZ - 0.2, maxZ: fenceZ + 0.2 },
    { id: 'fence-s-3', minX: exitGateX + gHalf, maxX: lotMaxX, minZ: fenceZ - 0.2, maxZ: fenceZ + 0.2 },
  );

  // 6. Batas pinggir jalan & lahan luar (diperluas mengikuti perluasan halaman ke kiri & belakang)
  colliders.push(
    { id: 'world-south', minX: -72, maxX: 58, minZ: 47.0, maxZ: 48.0 },
    { id: 'world-west', minX: -70, maxX: -69, minZ: -50, maxZ: 48 },
    { id: 'world-east', minX: 55, maxX: 56, minZ: -50, maxZ: 48 },
  );

  return colliders;
}

export interface ParkingSlotSpec {
  id: string;
  mode: 'motor' | 'car';
  zone: 'canopy' | 'left-open' | 'back-open' | 'overflow';
  row: number;
  x: number;
  z: number;
  aisleZ: number;
  rotY: number;
  isOverflow: boolean;
}

/**
 * Menghasilkan daftar slot parkir terstruktur sesuai konfigurasi SITE_CONFIG.parking:
 * - Kanopi baja kanan (x 14.5..43.2, z 10.5..25.4): 120 slot motor (5 bentang x 6 slot x 4 baris, bebas kolom)
 * - Parkir motor terbuka halaman kiri & sisi (x -48..-24.8, z -11.5..+9.5): 140 slot motor (4x25 + 2x20)
 * - Parkir mobil (kiri depan 28 slot + belakang gedung 22 slot): 50 slot mobil (2.5 m x 5.0 m, lorong 6.0 m)
 * - Total reguler: 260 slot motor + 50 slot mobil = 310 slot (+ cadangan tepi bila puncak ekstrem)
 */
export function buildParkingSlots(): ParkingSlotSpec[] {
  const { parking, site } = SITE_CONFIG;
  const slots: ParkingSlotSpec[] = [];

  // 1. KANOPI BAJA PARKIR MOTOR KANAN: 120 slot (0.8 m x 2.0 m, lorong 2.5 m, menghindari seluruh kolom)
  const canopyRows: Array<{ row: number; z: number; aisleZ: number; rotY: number }> = [
    { row: 0, z: 15.25, aisleZ: 13.0, rotY: Math.PI },
    { row: 1, z: 17.25, aisleZ: 19.5, rotY: 0 },
    { row: 2, z: 21.75, aisleZ: 19.5, rotY: Math.PI },
    { row: 3, z: 23.75, aisleZ: 27.6, rotY: 0 },
  ];
  const colXs = site.motorCanopy.colXs;
  let canopyAdded = 0;
  for (let b = 0; b < colXs.length - 1 && canopyAdded < parking.canopyMotorCapacity; b++) {
    const bayStartX = colXs[b] + 0.225 + parking.motorSlotWidth / 2;
    for (let k = 0; k < 6 && canopyAdded < parking.canopyMotorCapacity; k++) {
      const x = Number((bayStartX + k * parking.motorSlotWidth).toFixed(3));
      for (const r of canopyRows) {
        if (canopyAdded >= parking.canopyMotorCapacity) break;
        slots.push({
          id: `motor-c-r${r.row}-b${b}-c${k}`,
          mode: 'motor',
          zone: 'canopy',
          row: r.row,
          x,
          z: r.z,
          aisleZ: r.aisleZ,
          rotY: r.rotY,
          isOverflow: false,
        });
        canopyAdded++;
      }
    }
  }

  // 2. PARKIR MOTOR TERBUKA HALAMAN KIRI & SISI: 140 slot (0.8 m x 2.0 m, lorong 2.5 m)
  // Blok kiri utama (row 10..13): 4 baris x 25 slot (13 barat + jalur jalan kaki 3.2 m + 12 timur) = 100 slot
  const leftMainMotorRows: Array<{ row: number; z: number; aisleZ: number; rotY: number }> = [
    { row: 10, z: 0.0, aisleZ: -2.25, rotY: Math.PI },
    { row: 11, z: 2.0, aisleZ: 4.25, rotY: 0 },
    { row: 12, z: 6.5, aisleZ: 4.25, rotY: Math.PI },
    { row: 13, z: 8.5, aisleZ: 10.75, rotY: 0 },
  ];
  const leftMainXs: number[] = [];
  for (let i = 0; i < 13; i++) leftMainXs.push(Number((-47.6 + i * parking.motorSlotWidth).toFixed(2)));
  for (let i = 0; i < 12; i++) leftMainXs.push(Number((-34.0 + i * parking.motorSlotWidth).toFixed(2)));

  let openMotorAdded = 0;
  for (const r of leftMainMotorRows) {
    for (let i = 0; i < leftMainXs.length && openMotorAdded < parking.openMotorCapacity; i++) {
      slots.push({
        id: `motor-l-r${r.row}-c${i}`,
        mode: 'motor',
        zone: 'left-open',
        row: r.row,
        x: leftMainXs[i],
        z: r.z,
        aisleZ: r.aisleZ,
        rotY: r.rotY,
        isOverflow: false,
      });
      openMotorAdded++;
    }
  }

  // Blok sisi kiri-barat (row 14..15): 2 baris x 20 slot (10 barat + 10 timur) = 40 slot
  const leftSideMotorRows: Array<{ row: number; z: number; aisleZ: number; rotY: number }> = [
    { row: 14, z: -10.5, aisleZ: -13.0, rotY: Math.PI },
    { row: 15, z: -8.5, aisleZ: -5.75, rotY: 0 },
  ];
  const leftSideXs: number[] = [];
  for (let i = 0; i < 10; i++) leftSideXs.push(Number((-47.6 + i * parking.motorSlotWidth).toFixed(2)));
  for (let i = 0; i < 10; i++) leftSideXs.push(Number((-34.0 + i * parking.motorSlotWidth).toFixed(2)));

  for (const r of leftSideMotorRows) {
    for (let i = 0; i < leftSideXs.length && openMotorAdded < parking.openMotorCapacity; i++) {
      slots.push({
        id: `motor-l-r${r.row}-c${i}`,
        mode: 'motor',
        zone: 'left-open',
        row: r.row,
        x: leftSideXs[i],
        z: r.z,
        aisleZ: r.aisleZ,
        rotY: r.rotY,
        isOverflow: false,
      });
      openMotorAdded++;
    }
  }

  // 3. PARKIR MOBIL: 50 slot (2.5 m x 5.0 m, tegak lurus 90°, lorong 6.0 m)
  // 3a. Halaman kiri depan (row 0 & row 1): 2 x 14 = 28 slot (lorong tengah z = 20.0 selebar 6.0 m)
  let carsAdded = 0;
  for (let i = 0; i < 14 && carsAdded < parking.carCapacity; i++) {
    const x = Number((-53.75 + i * parking.carSlotWidth).toFixed(2));
    slots.push({
      id: `car-l-r0-c${i}`,
      mode: 'car',
      zone: 'left-open',
      row: 0,
      x,
      z: 14.5,
      aisleZ: 20.0,
      rotY: 0,
      isOverflow: false,
    });
    carsAdded++;
  }
  for (let i = 0; i < 14 && carsAdded < parking.carCapacity; i++) {
    const x = Number((-53.75 + i * parking.carSlotWidth).toFixed(2));
    slots.push({
      id: `car-l-r1-c${i}`,
      mode: 'car',
      zone: 'left-open',
      row: 1,
      x,
      z: 25.5,
      aisleZ: 20.0,
      rotY: Math.PI,
      isOverflow: false,
    });
    carsAdded++;
  }

  // 3b. Perluasan halaman belakang gedung (row 2 & row 3): 2 x 11 = 22 slot (lorong z=-21 & z=-37 selebar 6.0 m)
  for (let i = 0; i < 11 && carsAdded < parking.carCapacity; i++) {
    const x = Number((-12.5 + i * parking.carSlotWidth).toFixed(2));
    slots.push({
      id: `car-b-r2-c${i}`,
      mode: 'car',
      zone: 'back-open',
      row: 2,
      x,
      z: -26.5,
      aisleZ: -21.0,
      rotY: Math.PI,
      isOverflow: false,
    });
    carsAdded++;
  }
  for (let i = 0; i < 11 && carsAdded < parking.carCapacity; i++) {
    const x = Number((-12.5 + i * parking.carSlotWidth).toFixed(2));
    slots.push({
      id: `car-b-r3-c${i}`,
      mode: 'car',
      zone: 'back-open',
      row: 3,
      x,
      z: -31.5,
      aisleZ: -37.0,
      rotY: 0,
      isOverflow: false,
    });
    carsAdded++;
  }

  // 4. Cadangan tepi halaman depan tengah (bila puncak ekstrem warga melebihi kapasitas reguler)
  for (let i = 0; i < 5; i++) {
    slots.push({
      id: `car-ovf-${i}`,
      mode: 'car',
      zone: 'overflow',
      row: 99,
      x: 2.0 + i * 2.6,
      z: 31.1,
      aisleZ: 27.6,
      rotY: 0,
      isOverflow: true,
    });
  }

  return slots;
}

export const PARKING_SLOTS: readonly ParkingSlotSpec[] = buildParkingSlots();

export const WALK_COLLIDERS: readonly AABBCollider[] = buildWalkColliders();

/**
 * Mengembalikan elevasi permukaan tanah/lantai pada koordinat (x, z)
 * agar karakter & kamera mode Jelajah naik mulus lewat tangga/ramp pintu masuk maupun tangga pintu samping.
 */
export function getGroundHeightAt(x: number, z: number): number {
  const { building, interior, rightWing } = SITE_CONFIG;

  // 1. Dalam blok utama, lobi tonjolan, teras depan, dan sayap kanan: y = 0
  if (
    (x >= building.minX && x <= building.maxX && z >= building.minZ && z <= building.maxZ) ||
    (x >= building.terraceMinX &&
      x <= building.terraceMaxX &&
      z >= building.porch.minZ &&
      z <= building.terraceMaxZ) ||
    (x >= rightWing.minX && x <= rightWing.maxX && z >= rightWing.minZ && z <= rightWing.maxZ)
  ) {
    return interior.hallFloorY;
  }

  // 2. Tangga depan tonjolan (x -7.4..7.4, z 14.8..15.9)
  if (
    x >= building.terraceMinX &&
    x <= building.terraceMaxX &&
    z > building.terraceMaxZ &&
    z <= building.stairsMaxZ
  ) {
    const t = Math.min(1, Math.max(0, (building.stairsMaxZ - z) / (building.stairsMaxZ - building.terraceMaxZ)));
    return interior.exteriorGroundY + t * (interior.hallFloorY - interior.exteriorGroundY);
  }

  // 3. Ramp disabilitas di sisi kiri tonjolan (x -10.8..-7.4, z 13.0..14.8)
  if (
    x >= building.ramp.minX &&
    x < building.ramp.maxX &&
    z >= building.ramp.minZ &&
    z <= building.ramp.maxZ
  ) {
    const t = Math.min(1, Math.max(0, (x - building.ramp.minX) / (building.ramp.maxX - building.ramp.minX)));
    return interior.exteriorGroundY + t * (interior.hallFloorY - interior.exteriorGroundY);
  }

  // 4. Tangga pintu samping kiri (x -15.7..-14.5, z 3.0..5.0)
  if (x >= -15.7 && x < building.minX && z >= 3.0 && z <= 5.0) {
    const t = Math.min(1, Math.max(0, (x - -15.7) / (building.minX - -15.7)));
    return interior.exteriorGroundY + t * (interior.hallFloorY - interior.exteriorGroundY);
  }

  return interior.exteriorGroundY;
}
