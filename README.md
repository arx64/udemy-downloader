# Udemy Lecture Downloader

Chrome Extension Manifest V3 untuk mengunduh lecture Udemy yang memang dapat diakses oleh akun pengguna. Extension mengambil course dari akun yang sedang login, lalu mengunduh lecture satu per satu melalui service worker.

> Gunakan hanya untuk course yang Anda miliki atau berhak akses. Extension ini tidak melewati CAPTCHA, Cloudflare Challenge, DRM, atau pembatasan akses Udemy.

## Fitur

- Memuat daftar course milik akun melalui endpoint GraphQL Udemy.
- Memilih course dari popup; tidak perlu memasukkan `courseId` secara manual.
- Memilih kualitas `720p` atau `360p`.
- Mengambil lecture secara pagination dan memprosesnya berurutan.
- Mengunduh maksimal satu video pada satu waktu.
- Pause, Resume, dan Batalkan dari popup.
- Job dan log disimpan di `chrome.storage.local`; proses dikelola service worker sehingga popup boleh ditutup.
- Melewati file yang berstatus `complete` di riwayat Chrome Downloads.
- Melanjutkan job yang `cancelled` atau `error` jika course dan kualitas yang dipilih sama.
- Menyimpan file ke subfolder berdasarkan judul course.

## Struktur File

```text
.
├── manifest.json    # Konfigurasi Manifest V3 dan permission
├── popup.html       # Tampilan popup
├── popup.js         # Kontrol popup dan status job
├── background.js    # Service worker, API, queue, dan download
└── README.md
```

## Persyaratan

- Google Chrome atau Chromium yang mendukung Manifest V3.
- Akun Udemy sudah login di Chrome dan masih memiliki sesi valid.
- Akun memiliki akses sah ke course target.
- Koneksi internet.

Manifest meminta host permission berikut:

- `https://www.udemy.com/*`
- `https://*.udemy.com/*`

Serta permission Chrome `downloads` dan `storage`. Request API menggunakan sesi browser melalui `credentials: "include"`.

## Instalasi

1. Simpan `manifest.json`, `popup.html`, `popup.js`, dan `background.js` dalam satu folder.
2. Buka `chrome://extensions`.
3. Aktifkan **Developer mode**.
4. Klik **Load unpacked**.
5. Pilih folder yang berisi `manifest.json`.
6. Pin extension bila diperlukan.
7. Setelah mengubah file, klik **Reload** pada halaman `chrome://extensions`.

## Cara Menggunakan

1. Login ke `https://www.udemy.com/` pada Chrome.
2. Buka extension.
3. Klik **Muat course saya**.
4. Pilih course dari daftar.
5. Pilih kualitas video: `720p` atau `360p`.
6. Klik **Mulai download**.
7. Biarkan Chrome memproses queue. Popup boleh ditutup dan dibuka kembali untuk melihat status.

Jika daftar course tidak muncul, periksa sesi login dan log pada popup. Daftar course dibaca dari maksimal 100 enrollment pada satu request.

## Alur API

### Memuat course

Extension mengirim POST ke:

```text
https://www.udemy.com/api/2024-01/graphql/
```

Query mengambil `me.enrollments.courseEnrollments` dengan `page: 0` dan `pageSize: 100`, lalu menggunakan `course.id` dan `course.title` untuk pilihan pada popup.

### Metadata course

Saat job dimulai, extension mengambil:

```text
GET https://www.udemy.com/api-2.0/courses/{courseId}/
```

`object.title` digunakan sebagai judul dan nama folder course.

### Daftar lecture

Request awal:

```text
GET https://www.udemy.com/api-2.0/users/me/subscribed-courses/{courseId}/lectures/
```

Extension membaca `results[]`, `next`, dan `count`. URL `next` digunakan langsung setelah semua item pada halaman saat ini diproses.

### Detail lecture dan URL video

Untuk setiap `results[].id`, extension meminta detail lecture dengan field asset dan download URL. URL video diambil dari:

```text
object.asset.download_urls.Video[0].file  # 720p
object.asset.download_urls.Video[1].file  # 360p
```

Jika indeks kualitas tidak tersedia, lecture dicatat sebagai dilewati. Ekstensi file diambil dari URL; jika tidak dapat dikenali, digunakan `.mp4`.

## Queue dan Progress

Urutan proses:

```text
Muat satu halaman lecture
  ↓
Ambil detail lecture
  ↓
Periksa riwayat Chrome Downloads
  ↓
Download satu file atau lewati file existing
  ↓
Tunggu status download complete
  ↓
Lanjutkan lecture berikutnya
  ↓
Ambil object.next jika masih tersedia
```

State job yang digunakan:

- `running`: queue aktif.
- `paused`: download aktif dijeda dan lecture berikutnya tidak dimulai.
- `done`: seluruh queue selesai.
- `cancelled`: job dibatalkan, tetapi posisi tersimpan untuk dilanjutkan.
- `error`: terjadi error API atau download terinterupsi.

Popup membaca status melalui pesan runtime `{ type: "status" }` dan me-refresh tampilan setiap detik.

### Pause dan Resume

`Pause` memanggil `chrome.downloads.pause(downloadId)` pada download aktif dan mengubah job menjadi `paused`. `Resume` memanggil `chrome.downloads.resume(downloadId)`, mengubah state menjadi `running`, lalu melanjutkan queue.

### Batalkan dan lanjutkan

`Batalkan` membatalkan download aktif, menyimpan state `cancelled`, serta mempertahankan posisi queue. Menekan **Mulai download** dengan course dan kualitas yang sama akan melanjutkan posisi tersimpan. Job aktif tidak dapat diganti sebelum dijeda atau dibatalkan.

## Lokasi dan Nama File

Chrome menentukan folder download utama. Extension mengirim relative path berikut:

```text
Downloads/{Judul Course}/lecture-{nomor tiga digit}-{lectureId}.{extension}
```

Contoh:

```text
Downloads/JavaScript Dasar/lecture-001-987654.mp4
Downloads/JavaScript Dasar/lecture-002-987655.mp4
```

Karakter ilegal pada judul folder (`\\ / : * ? " < > |`) diganti dengan `_`, spasi berulang diringkas, dan judul kosong menjadi `lecture`.

## Pemeriksaan File Existing

Sebelum download, extension memanggil `chrome.downloads.search()` berdasarkan basename file. File dianggap sudah ada hanya jika item pada riwayat Downloads memiliki `state === "complete"` dan basename atau path-nya cocok. File tersebut dilewati dan `completed` tetap bertambah.

Ini bukan pemeriksaan filesystem langsung. File yang dihapus tetapi masih tercatat di riwayat dapat dianggap sudah ada, sedangkan file yang tidak tercatat di riwayat mungkin tidak terdeteksi. Jika tidak ditemukan, download menggunakan `conflictAction: "overwrite"`.

## Error dan Troubleshooting

HTTP error dari Udemy atau download Chrome berstatus `interrupted` mengubah job menjadi `error` dan menulis pesan ke log. Penyebab umum:

- Sesi login kedaluwarsa.
- Akun tidak memiliki akses course.
- URL download bertanda tangan kedaluwarsa.
- Koneksi terputus.
- Kualitas video tidak tersedia.
- Struktur API Udemy berubah.
- Cloudflare atau CAPTCHA meminta verifikasi.

Langkah pemeriksaan:

1. Periksa `chrome://downloads`.
2. Buka popup dan baca log.
3. Pastikan sesi Udemy masih valid.
4. Reload extension dari `chrome://extensions` bila service worker mengalami error.
5. Gunakan **Batalkan**, lalu mulai kembali dengan course dan kualitas yang sama jika job tidak pulih.

Extension tidak mengakali Cloudflare Challenge, CAPTCHA, Turnstile, DRM, atau pembatasan akses. Verifikasi harus diselesaikan secara manual pada browser dengan akun yang sah.

## Pemeriksaan Pengembangan

Periksa sintaks JavaScript:

```bash
node --check background.js
node --check popup.js
```

Periksa manifest:

```bash
node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8')); console.log('manifest valid')"
```

## Lisensi dan Penggunaan

Project ini adalah alat lokal untuk membantu mengelola download content yang memang boleh diakses pengguna. Pengguna bertanggung jawab atas Terms of Service Udemy, hak cipta, lisensi course, dan hukum yang berlaku.
