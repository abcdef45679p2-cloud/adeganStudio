# AdeganStudio — requirements

AdeganStudio adalah studio video berbasis web berbahasa Indonesia. Pemilik memindahkan aplikasi dari runtime lokal ke Manus Webdev (hosting terkelola), dengan penyedia AI eksternal melalui API key milik pemilik untuk proses generate naskah. Pengguna memilih versi Webdev gratis; tidak ada fitur berbayar tambahan.

## Halaman dan perilaku

| Halaman | Rute | Kebutuhan |
| --- | --- | --- |
| Beranda | `/` | Memperkenalkan studio, akses cepat ke katalog, Prompt Library, generator naskah, dan ringkasan isi katalog (90 item, 19 prompt). |
| Katalog | `/katalog` | Seluruh 90 kartu Contribut dari database, pencarian, filter jenis (prompt, skill, panduan, kursus) dan kategori, serta pengurutan terbaru/A-Z/paling disukai. Kartu berbayar hanya metadata dan thumbnail publik; tidak ada materi berbayar. |
| Detail item | `/katalog/:id` | Pratinjau thumbnail resolusi penuh, deskripsi, kredit, tanggal, kategori, status akses, tautan sumber, lampiran gratis yang tersedia (unduhan storage), tautan prompt jika ada, dan tombol kirim topik ke generator. Tidak ada pemutar video palsu jika data video tidak tersedia. |
| Prompt Library | `/prompt` | 19 prompt lengkap dari database; pencarian teks judul, deskripsi, dan isi prompt; filter kategori/tipe produksi; buka detail. |
| Detail prompt | `/prompt/:id` | Isi prompt lengkap, dapat diedit dan disalin; panel variabel yang mendeteksi placeholder `[ ... ]` untuk disesuaikan; tautan sumber. |
| Generator | `/generator?topic=...` | Form brief: topik manual atau minta AI membuat tepat 10 rekomendasi unik sesuai konteks harian dan referensi jalan cerita (maksimal 3 daftar/IP/jam); pengguna memilih satu lalu AI menulis naskah serta adegannya mengikuti judul dan premis pilihan. Konteks meliputi keluarga, sekolah/kampus, kerja/usaha, teman, tetangga, perjalanan, keuangan, digital, layanan, kebiasaan, hubungan dewasa, atau acak variatif. Hasil terstruktur dapat disunting/disalin; `.md` mencatat brief dan prompt. Tombol paket `.zip` menggabungkan README, naskah, adegan terpisah beserta prompt gambar/video, prompt template lengkap, brief, dan ZIP skill gratis yang dipakai. Jika asset kit gagal diambil, unduhan ZIP dibatalkan dan ditampilkan sebabnya (tidak membuat paket parsial). 503 dicoba ulang sekali; respons non-JSON/skema salah diperbaiki sekali. |
| Admin | `/admin` | Login Manus; hanya email pemilik yang dicocokkan dengan secret `ADMIN_EMAIL` berperan admin. Form base URL OpenAI-compatible, nama model, temperature, jumlah maksimal token, tombol uji koneksi. API key dibaca dari secret `AI_PROVIDER_API_KEY`; nilainya tidak pernah dikirim ke browser, dicatat, atau ditampilkan. Status key hanya "tersedia/belum". |

## Batasan runtime

Render video, upload besar, WhisperX/Piper, dan penyimpanan proyek lokal dari versi sandbox tidak dipindah ke hosting Webdev. Generator menghasilkan naskah dan prompt produksi; aplikasi tidak menjanjikan render video otomatis di cloud. Semua data konten, konfigurasi AI, pengguna admin, dan riwayat generasi disimpan di database terkelola. Thumbnail dan lampiran gratis disajikan dari object storage publik.

Katalog dan prompt awal berasal dari ZIP pengguna. Tanpa duplikasi ID. Pemilik menyatakan memiliki izin penuh atas sumber Contribut.
