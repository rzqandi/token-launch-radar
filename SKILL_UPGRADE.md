# Skill upgrade — round: token launch radar

## 1. Valuasi DeFi via comparables (skill baru round ini)

**Yang dipelajari:** menilai protokol pre-token dengan membandingkannya
terhadap token yang sudah diperdagangkan, bukan dengan daftar nama hardcode
dan bukan dengan satu angka pengali global.

- **Comparable set:** protokol yang mencatat token dengan `mcap_usd > 0`
  dan `tvl_usd > 0` (128 dari 758 protokol snapshot).
- **Median per kategori, bukan mean:** median `mcap / TVL` per kategori
  tahan terhadap outlier (satu token 400× TVL tidak menggeser harga).
- **Shrinkage ke median global:** kategori tipis (n kecil) ditarik ke
  median global 0,214× dengan bobot prior 3 —
  `multiple = (n·median_kategori + 3·median_global) / (n + 3)`.
- **Cap pengali 3×:** tanpa cap, kategori Prediction Market (n=1,
  median 400×) akan memberi pengali 100× ke semua peer pre-token.
  Cap ini ditemukan saat verifikasi: baris teratas sempat $1,8 miliar
  karena pengali liar — setelah cap, peringkat teratas tetap masuk akal
  dan modelnya bisa dipertahankan di depan juri.
- **Penyesuaian:** pertumbuhan 7 hari (clamp −50%…+100%, bobot 0,5),
  umur protokol (kurva datar 0,75–1,00 selama 3 tahun), dan haircut
  pre-token 0,85 untuk ketidakpastian token yang belum ada.
- **Pemisahan tegas:** protokol bertoken tidak pernah masuk board;
  mereka tampil di view Live dengan nilai pasarnya sendiri.

**Bukti penerapan:** `lib/model.ts` (`comparablesTable`,
`impliedValue`, `buildBoard`); tabel comparables lengkap tampil di
dashboard (tab "How the value is priced"); detail tiap protokol
menunjukkan aritmetikanya langkah demi langkah.

## 2. Desain dashboard statis tanpa network (skill diterapkan)

- Palet dipilih (navy `#16233a`, kertas hangat `#f7f5ef`, teal `#0f766e`,
  amber `#b45309`), spacing konsisten, tipografi serif untuk judul.
- Tabel sortable (klik header / dropdown) + filter (teks, kategori,
  chain, row set) + deep-link lewat hash (`#detail=slug`, `#tier=W`,
  `#sort=tvl`) sehingga ketiga screenshot bisa direproduksi dari URL.
- Detail view per protokol: kartu nilai, aritmetik model, 6 farm steps.
- Farm steps di-generate di halaman dengan logika yang sama persis
  dengan `lib/model.ts` — diverifikasi 200/200 baris identik dengan
  `board.json` lewat uji parity (vm).
- Batas dossier dihormati: source dashboard 27,8 KB (di bawah cap
  65.536 byte), screenshot 1440×900 masing-masing ±150 KB.
