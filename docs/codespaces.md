# Website online tanpa komputer sendiri (GitHub Codespaces, gratis)

Website berjalan di **komputer cloud milik GitHub**. Kamu cukup membuka browser, dari laptop
atau HP. Tidak perlu install apa pun, tidak perlu kartu kredit atau debit.

**Batasan versi gratis (penting):**
- Kuota gratis per bulan: **120 core-jam**. Mesin website ini 4 core, jadi kira-kira **30 jam per bulan**.
  Kuota dihitung hanya saat Codespace menyala.
- Codespace **mati sendiri** kalau tidak dipakai (default 30 menit). Menyalakannya lagi cukup satu klik.
- Penyimpanan gratis 15 GB. Website ini memakai sekitar 10 GB, jadi **download video yang sudah jadi**,
  lalu hapus dari website.
- Kalau kuota habis, Codespace berhenti sampai bulan berikutnya. **Tidak ada tagihan** selama tidak ada
  metode pembayaran di akun GitHub.

## Pertama kali (sekali saja, 15–25 menit)

1. Buka https://github.com/relzvan/ai-video-generator (login ke GitHub).
2. Klik tombol hijau **Code** → tab **Codespaces** → tombol **…** → **New with options**.
3. Isi:
   - **Branch:** `main` (atau `claude/wizardly-rubin-3nn8v3` kalau perubahan ini belum digabung ke `main`)
   - **Machine type:** **4-core**
4. Klik **Create codespace**.
5. Tunggu. Di bawah ada terminal yang menampilkan proses install. Setelah selesai muncul:
   ```
   WEBSITE:  https://xxxx-8000.app.github.dev
   Password: xxxxxxxx
   ```
   Alamat dan password juga tersimpan di file **`LINK-WEBSITE.txt`** (lihat daftar file di kiri).
6. Buka alamat itu di tab baru, masukkan password. Website siap dipakai.

Alamat website bisa dibuka dari perangkat mana pun selama Codespace menyala.
Simpan alamatnya; alamat ini **tetap sama** setiap kali Codespace dinyalakan lagi.

## Pemakaian berikutnya

1. Buka https://github.com/codespaces
2. Klik Codespace **ai-video-generator** yang sudah ada. Tunggu 1–2 menit sampai terbuka.
3. Website menyala otomatis. Buka alamat dari `LINK-WEBSITE.txt`.

Kalau website tidak terbuka, ketik di terminal Codespace lalu tekan Enter:
```bash
bash scripts/codespace-start.sh
```

## Memperbarui ke versi terbaru

Setelah ada perubahan kode baru di GitHub, ketik di terminal Codespace:
```bash
git pull
bash scripts/codespace-start.sh
```
Skrip start otomatis memasang paket baru dan membangun ulang website kalau kodenya berubah
(1–3 menit), lalu menyalakan website lagi.

## Pengaturan yang disarankan

Buka https://github.com/settings/codespaces:
- **Default idle timeout:** `240` menit. Supaya Codespace tidak mati di tengah render video yang panjang.
- **Default retention period:** Codespace yang tidak dibuka selama periode ini **dihapus beserta videonya**
  (default 30 hari). Buka Codespace minimal sekali sebelum periode itu habis.

Password sendiri (opsional): di halaman yang sama, **Secrets → New secret**, nama `APP_PASSWORD`,
pilih repository `ai-video-generator`. Berlaku untuk Codespace yang dibuat setelahnya.

## Menghemat kuota

- Setelah selesai, matikan: https://github.com/codespaces → **…** di Codespace → **Stop codespace**.
- Cek sisa kuota: https://github.com/settings/billing (bagian Codespaces).
- Video pendek (30–60 detik) jauh lebih cepat dirender.

## Catatan

- Upload video talking-head yang sangat besar bisa gagal lewat Codespaces. Kecilkan dulu videonya
  (misalnya 1080p, di bawah 500 MB).
- Kalau Codespace dihapus, semua video di dalamnya ikut terhapus.
