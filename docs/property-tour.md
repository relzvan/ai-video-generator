# AI Cinematic Property Tour

Mode ketiga di website: **foto listing properti → video tur cinematic**, gratis, berjalan di CPU.

## Cara pakai

1. Tab **Create** → **Property tour**.
2. Upload foto (JPG, PNG atau WEBP, sampai 40). Foto landscape memberi hasil paling bagus.
3. Atur **urutan** (drag atau panah ↑↓), **gerakan kamera**, **durasi** dan **kekuatan gerakan** tiap foto.
   "Auto" memilih gerakan berbeda untuk setiap foto.
4. Pilih **format**: Vertical 9:16, Horizontal 16:9, atau keduanya (dua file MP4 dari satu tur).
5. Pilih **look** (Natural, Warm, Cinematic, Bright), **transisi**, **musik**, dan teks opsional
   (judul di foto pertama, keterangan, kartu penutup).
6. Klik **Create property tour**. Video 15 detik selesai dalam sekitar 2 menit per format di 4 core.

Setelah jadi, buka video: urutan, gerakan, durasi, look, musik dan format bisa diubah lalu
dirender sebagai versi baru. Versi lama tetap bisa dipakai lagi.

## Cara kerjanya

| Langkah | Apa yang terjadi | File |
|---|---|---|
| Foto | Diputar sesuai EXIF, diperkecil ke maks. 2560 px | `backend/app/services/tour.py` |
| AI depth | Model **MiDaS v2.1 small** memperkirakan bagian foto yang dekat dan jauh (±0,2–0,6 detik per foto di CPU) | `backend/app/services/depth.py` |
| Gerakan kamera | Push in, pull out, pan, tilt, orbit, crane up, diagonal glide. Auto menyesuaikan bentuk foto dan menghindari gerakan yang sama berturut-turut | `tour.py` (`auto_move`) |
| Render | WebGL: setiap piksel digeser sesuai kedalamannya (parallax 2.5D + dolly), plus colour grade, vignette dan film grain | `renderer/src/tour/` |
| Transisi | Crossfade, whip pan (dengan motion blur dan suara whoosh), dip to black, zoom through, cut | `PropertyTour.tsx` |
| Musik | 3 lagu bawaan yang dibuat sendiri (bebas dipakai komersial), atau upload musik sendiri. Fade in/out otomatis | `scripts/make_music.py` |

Tanpa model depth (misalnya kalau unduhan gagal), tur tetap jadi dengan gerakan kamera 2D biasa.

## Batasan yang perlu diketahui

Ini **bukan** AI video generatif seperti di video contoh (layanan berbayar yang memakai model
image-to-video). Bedanya:

- Kamera bergerak *di dalam* foto dengan efek 3D dari depth map. Kamera tidak bisa "berjalan masuk"
  ke ruangan yang tidak terlihat di foto, dan tidak ada objek yang bergerak sendiri.
- Gerakan dibuat halus dan pendek (2–8 detik per foto) supaya efek 3D-nya tetap meyakinkan.

AI image-to-video sungguhan (misalnya LTX-Video, Wan 2.x, Stable Video Diffusion) butuh **GPU dengan
VRAM 12–24 GB** atau **API berbayar** (Kling, Runway, Luma, fal.ai). Di CPU satu klip bisa memakan
waktu berjam-jam. Kalau nanti ada budget, mode ini bisa ditambah "mesin AI video" sebagai pilihan
tambahan tanpa mengubah UI; keputusan itu perlu persetujuan karena ada biayanya.

## Evaluasi repository referensi

| Repository | Lisensi | Dipakai? | Alasan |
|---|---|---|---|
| [openai/whisper](https://github.com/openai/whisper) | MIT | Sudah (via faster-whisper) | Project sudah memakai faster-whisper (implementasi Whisper yang lebih cepat di CPU). Tidak perlu ditambah. Tur properti tidak memakai suara. |
| [kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) | MIT | Ide | Skill untuk agen AI, bukan library. Polanya dipakai: loudness musik dinormalkan (`loudnorm`), fade in/out musik, crossfade antar klip. |
| [AgriciDaniel/claude-shorts](https://github.com/AgriciDaniel/claude-shorts) | MIT | Ide | Skill Remotion untuk shorts. Spesifikasi platform (9:16 dan 16:9, H.264/AAC) sudah sesuai dengan project. Tidak ada kode yang perlu disalin. |
| [kurbaitaev/ghost-editor](https://github.com/kurbaitaev/ghost-editor) | MIT | Ide | Editor talking-head berbasis skill untuk Mac. Konsep "look" film (preset warna) diadaptasi jadi 4 colour grade di shader. Musiknya dari Mixkit (lisensi pihak ketiga), jadi **tidak** ikut disalin; project memakai musik buatan sendiri. |
| [iart-ai/motion-skills](https://github.com/iart-ai/motion-skills) | MIT | Tidak | Kumpulan skill/showcase motion untuk agen. Tidak ada komponen yang cocok untuk tur foto. |
| [zhuyansen/awesome-claude-video-skills](https://github.com/zhuyansen/awesome-claude-video-skills) | CC0 | Referensi | Daftar skill video. Dari sini terkonfirmasi pendekatan "2.5D parallax" (mis. parallax-doc) sebagai alternatif gratis untuk AI image-to-video. |
| [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | Apache-2.0 | Tidak | Framework video HTML lain (setara Remotion). Memasukkannya berarti dua mesin render, jadi tidak ditambahkan. |
| [LPengYang/MotionClone](https://github.com/LPengYang/MotionClone) | **Tidak ada file lisensi** | Tidak | Kodenya tidak boleh disalin tanpa lisensi. Selain itu butuh GPU besar (AnimateDiff/SVD). Ide "meniru gerakan kamera" dipakai dalam bentuk preset gerakan buatan sendiri. |

Komponen pihak ketiga baru di fitur ini:
- **MiDaS v2.1 small** (Intel ISL), lisensi MIT, diunduh dari GitHub release resmi saat dipakai pertama kali.
- **onnxruntime** (MIT) dan **Pillow** (HPND) sebagai dependency Python.
