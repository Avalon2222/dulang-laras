# 🍽️ Dulang Laras Catering

**Website katering yang menjawab "berapa totalnya?" sebelum pelanggan sempat bertanya.** Pilih paket, hitung estimasi sendiri, cek tanggal, lalu kirim penawaran yang sudah rapi ke WhatsApp admin. Ada asisten chat yang bisa menyusun menu untuk 50 sampai 3.000 tamu.

> **Proyek konsep.** Dulang Laras Catering adalah bisnis fiktif. Website ini dibuat oleh [ADFA STONES](https://adfastones.com) untuk menunjukkan seperti apa website katering yang siap menerima pesanan setiap hari.

🔗 **Live:** https://dulanglaras.adfastones.com

![Halaman utama Dulang Laras](docs/home.webp)

## 🇬🇧 In English

A concept website for a fictional Indonesian caterer in South Jakarta. Visitors browse 32 packages (rice boxes, buffets, tumpeng, snacks, food stalls and add-ons), let the event calculator build a plan from guest count and budget, check which dates are still open, and send a complete quotation to the caterer's WhatsApp: items, delivery fee by area, volume discount, deposit and balance. The quotation can be printed as a one-page PDF or shared as a link. A chat assistant named Laras answers questions, plans menus and fills the quotation for you. Bilingual (Indonesian and English), fast, built with Next.js.

## Masalahnya

Pesan katering biasanya berarti chat panjang: minta daftar harga, tanya minimal order, tanya ongkir, tanya tanggalnya masih kosong atau tidak, lalu menunggu admin menghitung total secara manual. Admin menjawab pertanyaan yang sama puluhan kali sehari, dan calon pelanggan yang tidak sabar pindah ke katering lain.

## Solusinya

| Fitur | Kenapa penting |
|---|---|
| **Katalog 32 paket** dalam 6 kategori, dengan pencarian, label (Paling laris, Pedas, Vegetarian), isi paket, minimal order dan waktu pesan | Pelanggan melihat harga dan aturan tanpa harus minta PDF menu |
| **Kalkulator acara**: jenis acara, jumlah tamu, cara penyajian dan budget per tamu → rencana menu beserta estimasinya | Orang yang belum tahu mau pesan apa tetap sampai ke angka |
| **Penawaran otomatis**: subtotal, diskon volume, ongkir per area (gratis di atas batas tertentu), DP 50% dan pelunasan | Total yang dilihat pelanggan sama dengan yang dihitung admin |
| **Kirim ke WhatsApp** dengan nomor penawaran, detail acara, alamat, cara bayar dan catatan | Admin menerima pesanan yang tinggal dikonfirmasi |
| **Cetak / simpan PDF** dan **tautan penawaran** yang bisa dibagikan | Mudah diteruskan ke atasan, keluarga atau bagian keuangan |
| **Kalender ketersediaan** dan batas waktu pesan per paket (H-2 sampai H-21, cut-off pukul 15.00 WIB) | Tidak ada lagi pesanan mendadak yang mustahil dikerjakan |
| **Booking test food** lewat WhatsApp | Calon pengantin bisa mencicipi dulu sebelum memutuskan |
| **Asisten chat "Laras"**: menyusun menu, mencatat pesanan ("30 nasi box ayam bakar sama 30 teh melati"), cek tanggal, ongkir, pembayaran, pembatalan | Pelanggan dilayani 24 jam, termasuk di luar jam admin |
| **Area antar** dengan ongkir dan estimasi waktu, peta, FAQ | Pertanyaan yang paling sering muncul sudah terjawab |
| **Dua bahasa** (ID / EN) dan **SEO lokal** (`FoodEstablishment` + `FAQPage`) | Ramah ekspatriat dan perusahaan, lebih mudah muncul di pencarian |

![Kalkulator acara](docs/planner.webp)

![Penawaran siap dikirim ke WhatsApp](docs/quote.webp)

![Kalender ketersediaan dan booking test food](docs/calendar.webp)

## Cara pakai untuk katering sungguhan

Semua isi ada di `src/content/`, jadi mengganti bisnis tidak perlu menyentuh komponen:

- `site.ts` untuk nama, alamat dapur, jam admin, jam antar, area dan ongkir, aturan DP, diskon volume, test food, dan **nomor WhatsApp** (`whatsapp: "6281234567890"`). Selama kosong, tombol WhatsApp membuka pilihan kontak (mode demo).
- `menu.ts` untuk kategori, paket, harga, minimal order, kelipatan, waktu pesan dan isi paket.
- `copy.ts` dan `chat.ts` untuk semua teks antarmuka dalam Bahasa Indonesia dan Inggris.
- Foto ada di `src/images/` dan didaftarkan di `src/lib/images.ts`.

Ketersediaan tanggal di demo ini disimulasikan (`src/lib/dates.ts`). Di website sungguhan, fungsi `availability()` tinggal membaca kalender pesanan milik katering, misalnya dari Google Sheets atau sistem kasir.

### Asisten chat

![Laras menyusun rencana menu](docs/chat.webp)

Laras membaca data yang sama dengan website, jadi harga, minimal order dan ongkir tidak pernah beda.

- **Mode cepat** (default, tanpa API key): aturan di `src/lib/chat/quick.ts`. Paham permintaan seperti "acara kantor 50 orang, budget 50 ribu per orang", "30 nasi box ayam bakar sama 30 teh melati", "tanggal 17 Januari bisa?", "ongkir ke Bekasi berapa?", dan pertanyaan soal pembayaran, pembatalan, halal, test food serta jam admin.
- **Mode AI**: isi `GROQ_API_KEY` di environment variable. Model bahasa (Groq `gpt-oss-120b`, dengan cadangan `gpt-oss-20b` dan `qwen3.8-27b`) menjawab lebih luwes dan memanggil tool untuk memasukkan pesanan ke penawaran. Kartu menu, harga dan isi penawaran tetap diambil dari data, bukan dari karangan model. Kalau model sedang sibuk, chat otomatis kembali ke mode cepat.
- Percakapan hanya disimpan di browser pengunjung. API cuma menerima permintaan dari website sendiri dan dibatasi 30 pesan per 10 menit per pengunjung.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · CSS biasa · font self-hosted (Instrument Serif + Plus Jakarta Sans) · tanpa database, tanpa tracker · Content Security Policy ketat · deploy di Vercel.

## Menjalankan di komputer

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # tes harga, diskon, ongkir, DP, tanggal, kalkulator acara, dan chat
npm run typecheck
npm run build
```

## Lisensi

Hak cipta dilindungi, bukan open source. Lihat [LICENSE](LICENSE). Foto dibuat khusus untuk proyek konsep ini.
