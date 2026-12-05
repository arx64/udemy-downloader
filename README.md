# Udemy Lecture Downloader

Chrome Extension Manifest V3 untuk mengambil daftar lecture dari Udemy dan mengunduh video lecture yang dapat diakses oleh akun pengguna.

> Gunakan hanya untuk course yang memang Anda miliki atau berhak akses. Extension ini tidak melewati CAPTCHA, Cloudflare Challenge, DRM, atau pembatasan akses Udemy.

## Fitur

- Input `courseId` melalui popup extension.
- Mengambil judul course dari endpoint Udemy.
- Mengambil daftar lecture secara pagination menggunakan `object.next`.
- Mengambil `lectureId` dari `object.results[].id`.
- Memilih kualitas video 720p atau 360p.
- Mengambil URL video dari `asset.download_urls.Video[].file`.
- Download satu video pada satu waktu.
- Tidak lanjut ke lecture atau halaman pagination berikutnya sebelum download aktif berstatus `complete`.
- Progress dan log tersimpan di `chrome.storage.local`.
- Proses tetap dikelola oleh service worker ketika popup ditutup.
- Tombol `Pause`, `Resume`, dan `Batalkan`.
- Mendeteksi item download yang sudah berstatus `complete` di riwayat Chrome berdasarkan nama file, lalu melewatinya.
- Nama file dibuat konsisten berdasarkan judul course, nomor lecture, dan `lectureId`.

## Struktur File

```text
.
├── manifest.json    # Konfigurasi extension Manifest V3
├── popup.html       # Tampilan popup
├── popup.js         # Input, kontrol, dan tampilan progress
├── background.js    # Service worker, API, queue, dan download
└── README.md
```

Extension hanya membutuhkan empat file berikut:

```text
manifest.json
popup.html
popup.js
background.js
```

## Persyaratan

- Google Chrome atau Chromium yang mendukung Manifest V3.
- Akun Udemy yang sudah login di Chrome.
- Akun memiliki akses sah ke course target.
- Sesi login Chrome masih valid.
- Koneksi internet.

Extension menggunakan sesi login Chrome melalui:

```javascript
fetch(url, { credentials: "include" })
```


## Instalasi Extension

1. Simpan semua file extension dalam satu folder.
2. Buka Chrome.
3. Masuk ke:

   ```text
   chrome://extensions
   ```

4. Aktifkan **Developer mode**.
5. Klik **Load unpacked**.
6. Pilih folder yang berisi `manifest.json`.
7. Pin extension jika ingin mudah dibuka dari toolbar.

Setelah mengubah file extension, buka `chrome://extensions` dan klik **Reload** pada extension.

## Cara Menggunakan

1. Pastikan sudah login ke `https://www.udemy.com/` pada Chrome.
2. Buka extension.
3. Masukkan `courseId`, misalnya:

   ```text
   3735470
   ```

4. Pilih kualitas video:
   - `720p` menggunakan `Video[0]`.
   - `360p` menggunakan `Video[1]`.
5. Klik **Mulai download**.
6. Biarkan Chrome memproses queue.
7. Popup boleh ditutup. Buka kembali extension untuk melihat status dan log.

## Cara Menemukan Course ID

Course ID biasanya terdapat pada URL atau endpoint course Udemy. Contoh endpoint:

```text
https://www.udemy.com/api-2.0/courses/3735470/
```

Pada contoh tersebut, `3735470` adalah `courseId`.

## Alur Kerja

### 1. Mengambil metadata course

Extension melakukan request:

```text
GET https://www.udemy.com/api-2.0/courses/{courseId}/
```

Kemudian mengambil:

```text
object.title
```

Judul digunakan sebagai nama folder download setelah karakter yang tidak valid dibersihkan.

### 2. Mengambil daftar lecture

Request pertama:

```text
GET https://www.udemy.com/api-2.0/users/me/subscribed-courses/{courseId}/lectures/
```

Extension membaca:

```text
object.results[]
object.next
```

Setiap:

```text
object.results[].id
```

diperlakukan sebagai `lectureId`.

### 3. Mengambil detail lecture

Untuk setiap lecture, extension melakukan request dengan field berikut:

```text
GET https://www.udemy.com/api-2.0/users/me/subscribed-courses/{courseId}/lectures/{lectureId}/?fields[lecture]=asset,description,download_url,is_free,last_watched_second&fields[asset]=asset_type,length,media_license_token,course_is_drmed,media_sources,captions,thumbnail_sprite,slides,slide_urls,download_urls,external_url&q=0.22342364271298698
```

Kemudian mengambil:

```text
object.asset.download_urls.Video[0].file  # 720p
object.asset.download_urls.Video[1].file  # 360p
```

Jika kualitas yang dipilih tidak tersedia, lecture dicatat sebagai dilewati.

### 4. Queue download satu per satu

Extension tidak memulai semua download sekaligus.

Alurnya:

```text
Ambil satu lecture
  ↓
Ambil detail dan URL video
  ↓
Periksa file yang sudah selesai
  ↓
Mulai satu download atau lewati file existing
  ↓
Tunggu chrome.downloads.onChanged = complete
  ↓
Lanjut ke lecture berikutnya
  ↓
Semua result halaman selesai?
  ├─ Belum: proses result berikutnya
  └─ Sudah: fetch object.next
```

`object.next` hanya diambil setelah semua lecture pada halaman sebelumnya selesai atau dilewati.

### 5. Melanjutkan pagination

Jika halaman saat ini masih memiliki URL:

```text
object.next
```

URL tersebut digunakan langsung untuk halaman berikutnya. Proses kembali membaca `results[]` dan mengulang queue.

Jika `object.next` bernilai `null` atau tidak ada, job berubah menjadi `done`.

## Pause dan Resume

Tombol `Pause` dan `Resume` berlaku untuk **seluruh queue**, bukan hanya status tampilan popup.

### Pause

- Mengubah job menjadi `paused`.
- Menjeda download aktif melalui `chrome.downloads.pause(downloadId)`.
- Mencegah lecture berikutnya dimulai.

### Resume

- Mengubah job menjadi `running`.
- Melanjutkan download aktif melalui `chrome.downloads.resume(downloadId)`.
- Setelah video selesai, queue melanjutkan lecture berikutnya.

### Batalkan

- Membatalkan download aktif jika ada.
- Menghapus job tersimpan dari `chrome.storage.local`.

Pause/resume bukan penyimpanan progress per-file di server Udemy. Progress yang dijeda adalah download Chrome yang sedang aktif.

## Tracking Progress

Status disimpan dalam object `job` pada `chrome.storage.local`.

Informasi yang disimpan meliputi:

- `state`: `running`, `paused`, `done`, atau `error`.
- `courseId`.
- Judul course.
- Kualitas yang dipilih.
- URL pagination berikutnya.
- Posisi result pada halaman saat ini.
- Nomor lecture.
- Jumlah lecture selesai.
- Download ID aktif.
- Nama file aktif.
- Log operasi.

Popup membaca status melalui pesan:

```text
{ type: "status" }
```

dan melakukan refresh berkala agar status terbaru terlihat.

## Pemeriksaan File Existing

Sebelum download dimulai, extension memanggil:

```javascript
chrome.downloads.search({ filename })
```

Kemudian mencari item dengan kondisi:

```text
nama file cocok
state === "complete"
```

Jika ditemukan, lecture dilewati dan dicatat:

```text
file sudah ada, dilewati.
```

### Batasan pemeriksaan file

Chrome Extension API tidak memberikan akses bebas untuk menjalankan `file exists` langsung terhadap folder lokal. Karena itu, pemeriksaan menggunakan riwayat Downloads Chrome, bukan pemindaian filesystem mentah.

Akibatnya:

- File yang benar-benar ada tetapi tidak tercatat di riwayat Chrome mungkin tidak terdeteksi.
- File yang pernah dihapus tetapi masih tercatat sebagai download complete dapat dianggap sudah ada.
- Jika membutuhkan pemeriksaan folder lokal yang benar-benar akurat, diperlukan Native Messaging atau aplikasi pendamping dengan izin filesystem.

Saat nama file belum ditemukan sebagai download complete, extension menggunakan:

```javascript
conflictAction: "overwrite"
```

Nilai `skip` bukan nilai valid untuk `chrome.downloads.download()`.

## Lokasi File

Chrome menentukan folder download utama. Extension mengirimkan relative path seperti:

```text
Judul Course/lecture-001-123456.mp4
```

Dengan demikian, file biasanya tersimpan di:

```text
Downloads/Judul Course/lecture-001-123456.mp4
```

Nama file memiliki format:

```text
lecture-{nomor tiga digit}-{lectureId}.{extension}
```

Contoh:

```text
lecture-001-987654.mp4
lecture-002-987655.mp4
```

## Penanganan Error

Jika API Udemy mengembalikan HTTP error, job masuk ke state `error` dan error dicatat pada log.

Jika download Chrome berstatus `interrupted`, job juga masuk ke state `error` dan tidak melanjutkan ke pagination berikutnya.

Contoh penyebab error:

- Sesi login sudah kedaluwarsa.
- Akun tidak memiliki akses course.
- URL download bertanda tangan sudah kedaluwarsa.
- Cloudflare meminta verifikasi.
- Koneksi terputus.
- Kualitas video yang dipilih tidak tersedia.
- API mengubah struktur respons.

Untuk mencoba lagi setelah error, reload extension lalu mulai job baru. Jika job lama masih tersimpan dengan state `error`, memulai job baru akan menggantinya.

## Cloudflare dan CAPTCHA

Extension tidak mencoba melewati atau mengakali:

- Cloudflare Challenge.
- CAPTCHA.
- Turnstile.
- DRM.
- Pembatasan akses.

Jika verifikasi muncul, selesaikan secara manual pada browser menggunakan akun yang sah. Extension tetap bergantung pada sesi login Chrome dan respons resmi Udemy.



## Pengembangan dan Pemeriksaan

Setelah mengubah JavaScript, periksa sintaks:

```bash
node --check background.js
node --check popup.js
```

Periksa JSON manifest:

```bash
node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8')); console.log('manifest valid')"
```

Setelah perubahan, reload extension dari:

```text
chrome://extensions
```

## Troubleshooting

### `Error ... conflictAction`

Pastikan kode tidak menggunakan:

```javascript
conflictAction: "skip"
```

Nilai yang didukung Chrome hanya:

```text
overwrite
prompt
uniquify
```

### Status berhenti di `running`

1. Buka `chrome://downloads`.
2. Periksa apakah download masih berjalan, paused, atau interrupted.
3. Buka popup extension dan lihat log.
4. Reload extension jika service worker mengalami error.
5. Jika job tidak dapat dipulihkan, gunakan `Batalkan`, lalu mulai ulang.

### Popup ditutup dan progress tidak terlihat

Popup hanya merupakan tampilan. Job utama disimpan oleh service worker dan `chrome.storage.local`. Buka kembali popup untuk mengambil status terbaru.

### Lecture dilewati

Periksa log. Lecture dapat dilewati jika:

- URL kualitas terpilih tidak tersedia.
- File dengan nama yang sama sudah tercatat complete di Chrome Downloads.

### Download terkena Cloudflare atau gagal

Pastikan sesi Chrome masih login dan verifikasi Cloudflare diselesaikan secara manual. Jangan gunakan extension untuk melewati kontrol akses.

## Lisensi dan Penggunaan

Project ini adalah alat lokal untuk membantu pengelolaan download content yang memang boleh diakses oleh pengguna. Pengguna bertanggung jawab atas kepatuhan terhadap Terms of Service Udemy, hak cipta, lisensi course, dan hukum yang berlaku.
