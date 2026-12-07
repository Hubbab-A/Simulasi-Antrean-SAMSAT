# Simulasi Antrean SAMSAT (DES + Visualisasi 3D)

Aplikasi simulasi kejadian diskrit (DES) untuk layanan perpanjangan STNK tiga tahap di kantor SAMSAT, dilengkapi visualisasi 3D (`src/scene/`), analisis multi-replikasi (`src/analysis/`), dan sistem manajemen aset (`src/assets/`).

## Struktur Folder Aset (`public/`)

Letakkan berkas aset Anda di dalam folder `public/` sesuai struktur berikut (nama berkas bebas; peran dideteksi otomatis dari folder dan kata kunci nama berkas):

- `public/models/people/citizen/` — Model karakter warga (dipilih deterministik berdasarkan `seed`)
- `public/models/people/staff/` — Model petugas loket
- `public/models/people/guard/` — Model satpam pintu masuk
- `public/models/people/animations/` — Klip animasi Mixamo (`.glb`/`.gltf`) dengan kata kunci: `idle`, `sitIdle`, `walk`, `sit`, `talk`, `type`
- `public/models/props/` — Properti ruangan (`chair`, `wait`/`bench`, `desk`/`table`, `cabinet`/`drawer`, `plant`, `bin`, `ac`, `tv`/`monitor`)
- `public/models/vehicles/` — Kendaraan parkir (`motor`, `car`, atau umum)
- `public/textures/<nama-material>/` — Tekstur PBR per material (`granite`/`floor`, `plaster`/`wall`, `asphalt`, `paving`, `grass`, `roof`, `concrete`). Varian resolusi `1k` dan `nor_gl` diprioritaskan otomatis.
- `public/hdri/` — Peta pencahayaan lingkungan (`.hdr`)

> **Catatan:** Berkas referensi foto di `reference/foto-samsat/` hanya acuan visual dan tidak pernah dimuat ke aplikasi.

## Memperbarui Manifest Aset (`manifest.generated.ts`)

Setiap kali Anda menambah, menghapus, atau memindahkan berkas di dalam folder `public/`, jalankan perintah berikut untuk memindai ulang isi `public/` dan memperbarui `src/assets/manifest.generated.ts`:

```bash
npm run gen:manifest
```

Perintah tersebut menjalankan `node scripts/generate-manifest.mjs` dan menuliskan path serta ukuran berkas asli di `public/`. Perubahan peran manual, transformasi (`skala`, `rotasi Y`, `offset Y`), dan kredit aset (`author`, `lisensi`) dapat diatur langsung melalui **Panel Aset** di antarmuka Simulasi 3D dan tersimpan di `localStorage`.
