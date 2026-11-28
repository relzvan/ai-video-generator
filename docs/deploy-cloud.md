# Menjalankan website di cloud (server sendiri, gratis)

Panduan ini menjalankan **seluruh sistem di satu server cloud** dengan Docker:
website, API, Whisper, Remotion, FFmpeg **dan AI lokal (Ollama)**. Tidak ada layanan berbayar
di dalam aplikasinya: semua AI tetap berjalan di server kamu sendiri.

```
Internet ──► Caddy (HTTPS gratis, opsional) ──► app (website + API + render) ──► ollama (AI lokal)
                                                   │
                                                   └── volume "storage" (upload & video, permanen)
```

## Kebutuhan server

| | Minimal | Disarankan |
|---|---|---|
| CPU | 2 core | 4 core atau lebih |
| Memori | 8 GB (dengan swap) | 16–24 GB |
| Disk | 40 GB | 100 GB+ |
| Sistem | Ubuntu 22.04/24.04 atau Debian 12, x86-64 atau ARM64 | |

Tanpa GPU, AI lokal (`qwen3:4b`) tetap jalan, hanya lebih lambat: merencanakan adegan bisa
memakan beberapa menit per video. Render video 1 menit kira-kira 5–15 menit, tergantung jumlah core.

### Pilihan server

- **Oracle Cloud "Always Free"** (gratis): mesin ARM Ampere A1 sampai 4 core dan 24 GB memori, 200 GB disk.
  Cukup untuk menjalankan semuanya. Pendaftaran meminta kartu kredit untuk verifikasi, tetapi tidak ditagih
  selama hanya memakai resource berlabel *Always Free*. Kadang muncul pesan "Out of capacity";
  coba region lain atau coba lagi nanti.
- **Komputer sendiri + link online** (gratis): `Windows/Mac - 3 Start Website (online link)`. Ini bukan cloud;
  website hanya online selama komputer menyala.
- **VPS berbayar** (Hetzner, DigitalOcean, dll.) bisa dipakai dengan langkah yang sama persis,
  tetapi ada biaya bulanan.
- **Hugging Face Spaces** Docker sekarang berbayar (lihat [deploy-huggingface.md](deploy-huggingface.md)).

## 1. Siapkan server

Contoh untuk Oracle Cloud:
1. Buat instance: **Compute → Instances → Create instance**.
   - Image: **Ubuntu 24.04** (Canonical). Shape: **Ampere → VM.Standard.A1.Flex**, 4 OCPU, 24 GB.
   - Boot volume: naikkan ke 100–200 GB (masih termasuk gratis sampai total 200 GB).
   - Simpan SSH key yang diberikan.
2. Buka port di firewall Oracle: **Networking → Virtual Cloud Networks → (VCN) → Security Lists →
   Default → Add Ingress Rules**, source `0.0.0.0/0`, TCP, port **80, 443** (HTTPS) atau **8000** (tanpa HTTPS).
3. Masuk ke server: `ssh ubuntu@IP-SERVER`.

## 2. Ambil kode

Repository publik:
```bash
git clone https://github.com/relzvan/ai-video-generator.git
```
Kalau repository-nya private, buat token GitHub (Settings → Developer settings → Fine-grained tokens,
akses *Contents: Read* untuk repo ini) dan pakai token itu sebagai password saat `git clone` meminta login.
Atau upload folder project dengan `scp`.

```bash
cd ai-video-generator
```

## 3. Install dan jalankan (satu perintah)

Dengan HTTPS gratis, tanpa perlu membeli domain (memakai nama `IP.sslip.io`):
```bash
sudo bash deploy/install-server.sh --https
```
Dengan domain sendiri (arahkan dulu DNS record A domain itu ke IP server):
```bash
sudo bash deploy/install-server.sh --domain video.contoh.com
```
Tanpa HTTPS (http://IP-SERVER:8000):
```bash
sudo bash deploy/install-server.sh
```

Script ini memasang Docker, menambah swap kalau memori kecil, membuat file `.env` dengan
**password acak**, membuka firewall di server, membangun image, lalu menjalankan semuanya.
Di akhir, alamat website dan password ditampilkan. Build pertama butuh 10–20 menit.

Model AI (sekitar 6 GB) diunduh di belakang layar. Pantau dengan:
```bash
docker compose logs -f ollama-pull
```
Selama model belum siap, adegan direncanakan dengan aturan sederhana. Video tetap bisa dibuat.

## Pengaturan

Semua ada di file `.env` di folder project (contoh lengkap: `deploy/.env.example`). Setelah mengubahnya:
```bash
sudo docker compose up -d
```
(tambahkan `--profile https` kalau memakai HTTPS).

| Variabel | Default | Arti |
|---|---|---|
| `APP_PASSWORD` | (wajib) | Password website |
| `DOMAIN` | | Domain untuk HTTPS |
| `WHISPER_LANGUAGE` | otomatis | `id` untuk narasi bahasa Indonesia |
| `JOB_RETENTION_DAYS` | `30` | Video yang selesai dihapus otomatis setelah sekian hari (`0` = tidak pernah) |
| `REMOTION_CONCURRENCY` | jumlah core − 1 | Frame yang dirender bersamaan |
| `RENDER_TIMEOUT_MINUTES` | `90` | Render yang lebih lama dari ini dihentikan |
| `MIN_FREE_DISK_MB` | `2048` | Upload ditolak kalau sisa disk kurang dari ini |
| `OLLAMA_PULL` | `qwen3:4b qwen3-vl:4b` | Model AI yang diunduh. Hapus `qwen3-vl:4b` kalau tidak memakai fitur Styles |

## Perawatan

Update ke versi kode terbaru (video, pengaturan dan model AI tetap aman):
```bash
git pull
```
```bash
sudo bash deploy/install-server.sh --https
```

Melihat log:
```bash
sudo docker compose logs -f app
```

Cadangkan semua video ke file `storage-backup.tar.gz`:
```bash
sudo docker run --rm -v ai-video-generator_storage:/data -v "$PWD":/backup alpine tar czf /backup/storage-backup.tar.gz -C /data .
```

Menghentikan semuanya:
```bash
sudo docker compose --profile https down
```

## Keamanan

- Website, API **dan semua file video/thumbnail** hanya bisa dibuka setelah login dengan password.
  Browser menyimpan login sebagai cookie selama 30 hari (`SESSION_DAYS`).
- Setelah 10 password salah dari satu alamat IP, login dari IP itu ditolak selama 15 menit.
- Mengganti `APP_PASSWORD` otomatis mengeluarkan semua browser yang sudah login.
- Dengan HTTPS, port 8000 hanya terbuka di dalam server (`APP_BIND=127.0.0.1`).
