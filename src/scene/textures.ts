import * as THREE from 'three';

/**
 * Membuat CanvasTexture prosedural untuk label besar zona di lantai/dinding.
 */
export function createZoneSignTexture(label: string, maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture papan penanda area parkir (PARKIR MOTOR / PARKIR MOBIL).
 */
export function createParkingSignTexture(
  title: string,
  subtitle: string,
  accentColor: string,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f2942';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, canvas.width, 32);

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  // Ikon huruf "P" biru khas rambu parkir
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(28, 66, 92, 124);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.strokeRect(28, 66, 92, 124);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 78px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P', 74, 132);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(title, 144, 108);

  ctx.fillStyle = '#fde047';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(subtitle, 144, 162);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture prosedural untuk papan tanda MASUK, KELUAR, atau MESIN NOMOR.
 */
export function createSignTexture(
  title: string,
  bgColor: string,
  fgColor: string,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  ctx.fillStyle = fgColor;
  ctx.font = 'bold 52px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture untuk papan nama besar gedung SAMSAT di kanopi depan + alamat.
 * Mendukung slot logo opsional bila pengguna mengunggah berkas berlabel logo di public/.
 */
export function createBuildingSignTexture(
  mainTitle: string,
  addressLine: string,
  logoImg?: HTMLImageElement | null,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f2942';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#7f1d1d';
  ctx.fillRect(0, 0, canvas.width, 28);
  ctx.fillRect(0, canvas.height - 28, canvas.width, 28);

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 38, canvas.width - 36, canvas.height - 76);

  let textCenterX = canvas.width / 2;
  if (logoImg) {
    const logoSize = 210;
    ctx.drawImage(logoImg, 64, (canvas.height - logoSize) / 2, logoSize, logoSize);
    textCenterX = canvas.width / 2 + 70;
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 74px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(mainTitle, textCenterX, 152);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 40px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(addressLine, textCenterX, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Papan nama putih berbingkai hitam di atas tonjolan pintu masuk (2 baris huruf tebal hitam).
 */
export function createPorchSignboardTexture(
  line1: string,
  line2: string,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#1B1B1B';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, canvas.width - 18, canvas.height - 18);

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 4;
  ctx.strokeRect(26, 26, canvas.width - 52, canvas.height - 52);

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 104px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(line1, canvas.width / 2, 126);

  ctx.font = '800 84px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(line2, canvas.width / 2, 248);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Lambang bulat generik merah-putih (bukan lambang resmi instansi).
 */
export function createGenericEmblemTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const cx = 256;
  const cy = 256;

  // Lingkaran dasar putih
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, 246, 0, Math.PI * 2);
  ctx.fill();

  // Cincin luar merah
  ctx.strokeStyle = '#C7372F';
  ctx.lineWidth = 34;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  // Setengah lingkaran atas merah & bawah putih generik
  ctx.fillStyle = '#C7372F';
  ctx.beginPath();
  ctx.arc(cx, cy, 174, Math.PI, 0);
  ctx.closePath();
  ctx.fill();

  // Lingkaran tengah putih & inti merah kecil
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#C7372F';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#C7372F';
  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Tekstur panel batu tan (#D9C3A0) untuk fasad tonjolan pintu masuk.
 */
export function createStonePanelTexture(
  repeatX = 3,
  repeatY = 4,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#D9C3A0';
  ctx.fillRect(0, 0, 256, 256);

  const shades = ['#D9C3A0', '#D0B791', '#E2CEAE', '#CEB38B'];
  for (let row = 0; row < 4; row++) {
    const y = row * 64;
    const offset = row % 2 === 0 ? 0 : 64;
    for (let col = -1; col < 3; col++) {
      const x = col * 128 + offset;
      ctx.fillStyle = shades[(row + col + 4) % shades.length];
      ctx.fillRect(x + 2, y + 2, 124, 60);
    }
    ctx.strokeStyle = '#B89D76';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Tekstur seng/galvalum bergelombang abu-abu (#94A3B8) untuk atap kanopi parkir motor.
 */
export function createCorrugatedZincTexture(
  repeatX = 12,
  repeatY = 4,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(x, 0, 5, 256);
    ctx.fillStyle = '#64748B';
    ctx.fillRect(x + 8, 0, 5, 256);
  }
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture papan nama jalan hijau khas jalan raya Indonesia.
 */
export function createStreetSignTexture(
  streetName: string,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#14532d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(streetName, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat tekstur kanvas prosedural fallback untuk material bangunan & lingkungan
 * ketika tekstur PBR di public/textures/ belum tersedia.
 */
export function createProceduralSurfaceTexture(
  kind: 'floor' | 'wall' | 'asphalt' | 'paving' | 'grass' | 'roof' | 'concrete',
  repeatX: number,
  repeatY: number,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'floor') {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  } else if (kind === 'asphalt') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      const x = (i * 73) % 256;
      const y = (i * 137) % 256;
      ctx.fillStyle = i % 3 === 0 ? '#475569' : '#1e293b';
      ctx.fillRect(x, y, 2, 2);
    }
  } else if (kind === 'paving') {
    // Paving blok merah-coklat halaman (#9C5A46) dengan pola susun bata rapi
    ctx.fillStyle = '#9C5A46';
    ctx.fillRect(0, 0, 256, 256);
    const brickPalette = ['#9C5A46', '#91513E', '#A7634E', '#894B39'];
    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      const offset = row % 2 === 0 ? 0 : 32;
      for (let col = -1; col < 5; col++) {
        const x = col * 64 + offset;
        ctx.fillStyle = brickPalette[(row * 3 + col + 8) % brickPalette.length];
        ctx.fillRect(x + 2, y + 2, 60, 28);
      }
      ctx.strokeStyle = '#6E3B2D';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  } else if (kind === 'grass') {
    ctx.fillStyle = '#4d7c0f';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const x = (i * 61) % 256;
      const y = (i * 113) % 256;
      ctx.fillStyle = i % 2 === 0 ? '#65a30d' : '#3f6212';
      ctx.fillRect(x, y, 3, 5);
    }
  } else if (kind === 'roof') {
    // Genteng tanah liat merah-bata (#B4533A)
    ctx.fillStyle = '#B4533A';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#8C3B26';
    ctx.lineWidth = 4;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#C8654C';
    ctx.lineWidth = 2;
    for (let x = 0; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
  } else if (kind === 'wall') {
    // Cat krem dinding utama (#EADFC8)
    ctx.fillStyle = '#EADFC8';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 600; i++) {
      const x = (i * 89) % 256;
      const y = (i * 149) % 256;
      ctx.fillStyle = i % 2 === 0 ? '#E3D6BC' : '#F0E7D4';
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 700; i++) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      ctx.fillStyle = i % 2 === 0 ? '#94a3b8' : '#e2e8f0';
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Menggambar ulang layar nomor antrean per zona pada canvas yang sudah ada.
 */
export function drawQueueScreenCanvas(
  canvas: HTMLCanvasElement,
  zoneNumber: number,
  calledNumber: number,
  queueLength: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`LAYAR ANTREAN ZONA ${zoneNumber}`, canvas.width / 2, 42);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 46px "IBM Plex Mono", monospace';
  const calledStr = calledNumber > 0 ? String(calledNumber) : '-';
  ctx.fillText(`Nomor dipanggil: ${calledStr}`, canvas.width / 2, 108);

  ctx.fillStyle = queueLength >= 10 ? '#f87171' : queueLength >= 5 ? '#facc15' : '#4ade80';
  ctx.font = '600 32px "IBM Plex Mono", monospace';
  ctx.fillText(`Antrean menunggu: ${queueLength}`, canvas.width / 2, 166);
}

/**
 * Menggambar ulang papan utilisasi jam puncak per zona pada canvas yang sudah ada.
 */
export function drawPeakUtilCanvas(
  canvas: HTMLCanvasElement,
  zoneNumber: number,
  peakUtil: number,
  frozen: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pct = (peakUtil * 100).toFixed(1);
  let bg = '#ecfdf5';
  let border = '#059669';
  let fg = '#065f46';
  let note = 'Optimal (70%–90%)';

  if (peakUtil > 0.9) {
    bg = '#fef2f2';
    border = '#dc2626';
    fg = '#991b1b';
    note = 'Jenuh (> 90%)';
  } else if (peakUtil < 0.7) {
    bg = '#fffbeb';
    border = '#d97706';
    fg = '#92400e';
    note = 'kapasitas berlebih';
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = bg;
  ctx.fillRect(4, 4, canvas.width - 8, canvas.height - 8);

  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.font = 'bold 25px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `UTILISASI PUNCAK Z${zoneNumber}${frozen ? ' (FINAL)' : ''}`,
    canvas.width / 2,
    46,
  );

  ctx.font = 'bold 72px "IBM Plex Mono", monospace';
  ctx.fillText(`${pct}%`, canvas.width / 2, 128);

  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(note, canvas.width / 2, 196);
}

/**
 * Membuat CanvasTexture prosedural untuk lencana BOTTLENECK.
 */
export function createBottleneckBadgeTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 448;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#fecaca';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BOTTLENECK', canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture nomor loket di atas jendela loket (mis. "T1-01", "T2-03").
 */
export function createCounterBadgeTexture(
  code: string,
  isOpen: boolean,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isOpen ? '#0f172a' : '#1e293b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = isOpen ? '#14b8a6' : '#475569';
  ctx.lineWidth = 8;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  ctx.fillStyle = isOpen ? '#f8fafc' : '#94a3b8';
  ctx.font = 'bold 46px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, canvas.width / 2, 46);

  ctx.fillStyle = isOpen ? '#34d399' : '#94a3b8';
  ctx.font = 'bold 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(isOpen ? 'BUKA' : 'TUTUP', canvas.width / 2, 88);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture poster tata cara perpanjangan STNK (teks generik buatan sendiri, tanpa foto/logo resmi).
 */
export function createStnkProcedurePosterTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 880;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 0, canvas.width, 132);
  ctx.fillStyle = '#7f1d1d';
  ctx.fillRect(0, 132, canvas.width, 14);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TATA CARA PERPANJANGAN', canvas.width / 2, 54);
  ctx.font = 'bold 40px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillStyle = '#fde68a';
  ctx.fillText('STNK TAHUNAN', canvas.width / 2, 102);

  const steps = [
    { num: '1', title: 'Ambil Nomor Antrean', desc: 'Sentuh layar mesin nomor di pintu masuk.' },
    { num: '2', title: 'Zona 1 · Pemeriksaan Berkas', desc: 'Serahkan KTP asli, STNK, dan salinan BPKB.' },
    { num: '3', title: 'Zona 2 · Penetapan & Pembayaran', desc: 'Lakukan verifikasi nilai dan pembayaran pajak.' },
    { num: '4', title: 'Zona 3 · Pengesahan & STNK', desc: 'Terima lembar STNK yang telah disahkan.' },
  ];

  let y = 196;
  for (const st of steps) {
    ctx.fillStyle = '#eff6ff';
    ctx.fillRect(36, y, canvas.width - 72, 134);
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 3;
    ctx.strokeRect(36, y, canvas.width - 72, 134);

    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.arc(88, y + 67, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(st.num, 88, y + 77);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(st.title, 134, y + 50);

    ctx.fillStyle = '#334155';
    ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(st.desc, 134, y + 92);

    y += 156;
  }

  ctx.fillStyle = '#0f766e';
  ctx.fillRect(36, 814, canvas.width - 72, 42);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('JAM LAYANAN: SENIN – JUMAT · 08.00 – 15.00', canvas.width / 2, 842);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture papan informasi umum di aula pelayanan.
 */
export function createInfoBoardTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f2942';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(16, 16, canvas.width - 32, canvas.height - 32);

  ctx.fillStyle = '#7f1d1d';
  ctx.fillRect(16, 16, canvas.width - 32, 88);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 36px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('PAPAN INFORMASI LAYANAN', canvas.width / 2, 72);

  const lines = [
    '• Jam Operasional Loket: 08.00 – 15.00 WIB',
    '• Siapkan e-KTP Asli, STNK Asli, dan Fotokopi BPKB',
    '• Pemohon dengan berkas belum lengkap diarahkan ke loket verifikasi',
    '• Harap duduk di area ruang tunggu sampai nomor dipanggil',
    '• Pengaduan & Informasi: Meja Informasi di depan aula',
  ];
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1e293b';
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  lines.forEach((line, idx) => {
    ctx.fillText(line, 48, 164 + idx * 62);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Menggambar tampilan TV layar datar penampil nomor antrean gabungan 3 zona di ruang tunggu.
 */
export function drawHallTvCanvas(
  canvas: HTMLCanvasElement,
  simMinutes: number,
  calledNumbers: readonly number[],
  queueLengths: readonly number[],
  activeCounters: readonly number[],
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#090f1d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 0, canvas.width, 72);

  const totalMins = Math.max(0, Math.floor(8 * 60 + simMinutes));
  const hh = String(Math.floor(totalMins / 60) % 24).padStart(2, '0');
  const mm = String(totalMins % 60).padStart(2, '0');

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.font = 'bold 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('MONITOR ANTREAN SAMSAT', 24, 46);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 30px "IBM Plex Mono", monospace';
  ctx.fillText(`${hh}:${mm}`, canvas.width - 24, 46);

  const cardW = 232;
  const gap = 16;
  const startX = 24;
  for (let i = 0; i < 3; i++) {
    const cx = startX + i * (cardW + gap);
    const cy = 92;
    ctx.fillStyle = '#111c33';
    ctx.fillRect(cx, cy, cardW, 290);
    ctx.strokeStyle = i === 0 ? '#38bdf8' : i === 1 ? '#34d399' : '#a78bfa';
    ctx.lineWidth = 4;
    ctx.strokeRect(cx, cy, cardW, 290);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`ZONA ${i + 1}`, cx + cardW / 2, cy + 38);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('DIPANGGIL', cx + cardW / 2, cy + 80);

    const called = calledNumbers[i] ?? 0;
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 64px "IBM Plex Mono", monospace';
    ctx.fillText(called > 0 ? String(called) : '-', cx + cardW / 2, cy + 150);

    const qLen = queueLengths[i] ?? 0;
    ctx.fillStyle = qLen >= 10 ? '#f87171' : qLen >= 5 ? '#facc15' : '#4ade80';
    ctx.font = 'bold 24px "IBM Plex Mono", monospace';
    ctx.fillText(`Antre: ${qLen}`, cx + cardW / 2, cy + 216);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${activeCounters[i] ?? 0} Loket Aktif`, cx + cardW / 2, cy + 258);
  }
}

/**
 * Membuat CanvasTexture layar sentuh mesin pengambil nomor antrean.
 */
export function createKioskScreenTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#1e40af';
  ctx.fillRect(0, 0, canvas.width, 96);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('KIOS ANTREAN', canvas.width / 2, 42);
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillStyle = '#bfdbfe';
  ctx.fillText('Perpanjangan STNK', canvas.width / 2, 74);

  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(36, 154, canvas.width - 72, 160);
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 154, canvas.width - 72, 160);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('AMBIL NOMOR', canvas.width / 2, 224);
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Sentuh Layar Ini', canvas.width / 2, 266);

  ctx.fillStyle = '#334155';
  ctx.fillRect(36, 356, canvas.width - 72, 92);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Ambil struk antrean di bawah', canvas.width / 2, 410);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture plakat nama ruangan back-office ("RUANG KEPALA", dll).
 */
export function createRoomPlaqueTexture(
  roomName: string,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roomName, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture dial jam dinding analog.
 */
export function createClockDialTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 8;
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const ang = (i * Math.PI) / 6;
    const rOuter = 112;
    const rInner = i % 3 === 0 ? 92 : 100;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = i % 3 === 0 ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(128 + Math.sin(ang) * rInner, 128 - Math.cos(ang) * rInner);
    ctx.lineTo(128 + Math.sin(ang) * rOuter, 128 - Math.cos(ang) * rOuter);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membuat CanvasTexture tanda EXIT bersinar hijau.
 */
export function createExitSignTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#16a34a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#dcfce7';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

