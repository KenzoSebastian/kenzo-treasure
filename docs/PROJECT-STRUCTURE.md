# Struktur Proyek — Kenzo Treasury

> **Status: Tersinkronisasi dengan Implementasi Aktual (Fase B1–B13, F1–F18 & R1–R10).** Disusun dan diverifikasi terhadap struktur source code aktual, `PRD.md`, `docs/plans/PLANBACKEND.md`, `docs/plans/PLANFRONTEND.md`, `docs/plans/PLANREVISI.md`, dan `laporan.md`.

## 1. Prinsip organisasi

- **Route-first, feature-oriented:** Next.js App Router menentukan route, sedangkan komponen dan proses bisnis dikelompokkan berdasarkan domain.
- **Batas lapisan yang jelas:** UI tidak mengakses database secara langsung; mutasi server memvalidasi input dan otorisasi; aturan finansial tidak diduplikasi di komponen.
- **Prinsip DRY (Don't Repeat Yourself) & Reusability:** Komponen antarmuka yang memiliki kerangka visual atau pola styling serupa (seperti kartu ringkasan atau kartu hub) wajib diabstraksi menjadi *reusable primitive* dengan memanfaatkan props konfigurasi dan slot `children`, bukan diduplikasi menjadi beberapa file terpisah yang redundan.
- **Prinsip Public Entry Point & Barrel Export:** Setiap direktori atau modul yang menampung banyak berkas sejenis (seperti tipe data, skema validasi, hooks, utilitas, atau komponen fitur) wajib menyediakan berkas `index.ts` sebagai pintu masuk tunggal (*single entry point*). Seluruh pemanggil di luar folder tersebut selalu mengimpor secara bersih via nama modul utama (misal: `@/types`, `@/schemas`) tanpa bergantung pada struktur berkas internal.
- **Ikuti repository:** bila struktur aktual berbeda dari blueprint, periksa alasan dan jangan melakukan pemindahan massal tanpa kebutuhan.

## 2. Peta direktori aktual

```text
kenzo-treasure/
├── AGENTS.md                         # Instruksi agent khusus proyek (ringkas)
├── PRD.md                            # Spesifikasi produk
├── laporan.md                        # Ringkasan status dan checkpoint proyek (Rolling Window <= 5)
├── .changelog/                       # Satu catatan ringkas per tugas/perubahan bermakna
├── .agents/
│   ├── rules/
│   │   ├── financial-domain.md       # Invarian keuangan
│   │   ├── database-access.md        # Auth, akses DB, RLS
│   │   ├── frontend-design.md        # Konvensi implementasi UI
│   │   └── project-architecture.md   # Aturan penempatan file
│   └── skills/
│       ├── phase-delivery/SKILL.md
│       └── financial-integrity/SKILL.md
├── docs/
│   ├── plans/
│   │   ├── PLANBACKEND.md            # Roadmap dan checklist backend (B1–B13)
│   │   ├── PLANFRONTEND.md           # Roadmap dan checklist frontend (F1–F18)
│   │   ├── PLANREVISI.md             # Backlog & rencana kerja revisi terkumpul (Fase R*)
│   │   ├── PLANINTEGRITASUANG.md     # Idempotensi mutasi uang, antrean offline & Batal eksplisit
│   │   ├── PLANWISHLISTWEALTH.md     # Total Simpanan 3 kantong (Tabungan Bebas, Dana Darurat, Dana Impian)
│   │   └── PLANANTISLOP.md           # Perombakan copywriting & UI anti-AI-slop + Opsi B Dashboard
│   ├── PROJECT-STRUCTURE.md          # Dokumentasi arsitektur & struktur direktori ini
│   ├── DESIGN-SYSTEM.md              # Identitas visual yang disepakati
│   ├── REVIEW-AUDIT.md               # Audit teknis
│   └── DECISIONS-NEEDED.md           # Keputusan terbuka
├── public/
│   ├── icons/
│   │   ├── icon-192.svg              # Ikon PWA 192x192
│   │   └── icon-512.svg              # Ikon PWA 512x512
│   ├── manifest.json                 # Web App Manifest PWA (Fase F18)
│   └── sw.js                         # Service Worker caching aset statis PWA
├── src/
│   ├── app/                          # Next.js 16 App Router (Server Component Orchestrators)
│   │   ├── page.tsx                  # Root URL '/' — Public Landing Page (12 seksi)
│   │   ├── onboarding/
│   │   │   ├── page.tsx              # Fase R3 & R10: Guided Onboarding Wizard 3 Langkah
│   │   │   └── error.tsx             # Kartu "coba lagi" bila konfigurasi gagal dibaca (audit No 8)
│   │   ├── (auth)/                   # Zona Autentikasi Publik
│   │   │   ├── layout.tsx            # Metadata rute Auth bebas em-dash (PLANANTISLOP)
│   │   │   ├── login/page.tsx        # Halaman Masuk Akun
│   │   │   └── register/page.tsx     # Halaman Registrasi Akun
│   │   ├── (dashboard)/              # Zona Workspace Privat Terproteksi
│   │   │   ├── layout.tsx            # Wrapper Layout Zona Dashboard Privat
│   │   │   └── dashboard/
│   │   │       ├── (overview)/       # Route group isolasi transisi dashboard utama
│   │   │       │   ├── page.tsx      # Panel Utama (Orchestrator Ikhtisar Bulanan + Suspense)
│   │   │       │   └── loading.tsx   # DashboardSkeleton UI saat transisi rute overview
│   │   │       ├── error.tsx         # Error boundary pemulihan workspace
│   │   │       ├── wishlists/
│   │   │       │   ├── page.tsx      # Sinking Fund & Wishlist Barang Impian
│   │   │       │   └── loading.tsx   # WishlistsSkeleton (1 layout terdedikasi)
│   │   │       ├── analytics/
│   │   │       │   ├── page.tsx      # Grafik Tren Tabungan & Cashflow Recharts
│   │   │       │   └── loading.tsx   # AnalyticsSkeleton (1 layout terdedikasi)
│   │   │       ├── vault/
│   │   │       │   ├── page.tsx      # Brankas Dana Darurat (Safety Months)
│   │   │       │   └── loading.tsx   # VaultSkeleton (1 layout terdedikasi)
│   │   │       └── settings/
│   │   │           ├── page.tsx      # Pengaturan Keuangan, Template Pos & Backup Mandiri
│   │   │           └── loading.tsx   # SettingsSkeleton (1 layout terdedikasi)
│   │   ├── globals.css               # Tailwind v4 / theme / global CSS
│   │   ├── layout.tsx                # Root layout & PWA metadata/viewport
│   │   └── providers.tsx             # Komposisi provider (Theme + VisualViewportSync keyboard HP)
│   ├── actions/                      # Mutasi server terotorisasi (Write Layer)
│   │   ├── auth.ts                   # Fase B2 & R3: login, register, logout
│   │   ├── onboarding.ts             # Fase R3 & R10: completeOnboarding, skipOnboarding, saveOnboardingVaultAndLiability
│   │   ├── settings.ts               # Fase R3, R4 & R10: updateFinanceDefaults, upsertBudgetTemplate, deleteBudgetTemplate
│   │   ├── months.ts                 # Fase B5 & R3: createMonthlyCycle, closeMonth, reopenMonth
│   │   ├── incomes.ts                # Fase B6: addIncome, updateIncome, deleteIncome
│   │   ├── liabilities.ts            # Fase B7 & R8: createLiability, recordInstallmentPayment, updateLiability, deleteLiability (isi transaksi di lib/liability-*)
│   │   ├── categories.ts             # Fase B8 & R4: updateCategoryTarget, addCustomCategory, reorderCategories, deleteCategory (isi transaksi di lib/category-*-tx)
│   │   ├── transactions.ts           # Fase B9, R8 & PLANINTEGRITASUANG: createTransaction, softDeleteTransaction, cancelClientTransaction, restoreTransaction
│   │   ├── wishlists.ts              # Fase B10, R1 & PLANWISHLISTWEALTH: createWishlist, allocateSavings, withdrawFromWishlist, markWishlistAsPurchased (snapshot `wishlist_purchased`), updateWishlist, deleteWishlist
│   │   ├── savings.ts                # Fase B11 & PLANWISHLISTWEALTH: transferToEmergencyFund, withdrawFromEmergencyFund, topUpFreeSavings (3 kantong)
│   │   ├── ai-review.ts              # Fase B13: generateMonthlyReview (Gemini + Deterministic Fallback)
│   │   ├── export.ts                 # Fase B13 & R1: exportFinancialData (CSV & Cadangan JSON; data dibaca lib/queries/export.ts)
│   │   └── __tests__/                # Unit test actions + helpers/integration-env.ts & 13 suite *.integration.test.ts (termasuk wishlist-wealth.integration.test.ts)
│   ├── components/
│   │   ├── ui/                       # Primitif/reusable Shadcn UI
│   │   ├── layout/                   # AppHeader, MobileBottomNav, DashboardLayout, DashboardSkeleton, VaultSkeleton, WishlistsSkeleton, AnalyticsSkeleton, SettingsSkeleton, DashboardErrorBoundary, ThemeToggle, AuthSync (logout lintas tab)
│   │   ├── common/
│   │   │   ├── AppCategoryIcon.tsx   # Fase R1: Komponen ikon pos/cicilan/wishlist berbasis Lucide
│   │   │   ├── DatePicker.tsx        # Pemilih tanggal Shadcn (nilai YYYY-MM-DD)
│   │   │   ├── PaydayField.tsx       # Field tanggal gajian untuk onboarding & Pengaturan
│   │   │   ├── IconPicker.tsx        # Fase R1: Pemilih 36 ikon kurasi Lucide ramah mobile (grid simetris 6x6)
│   │   │   ├── SlidingSegmentedControl.tsx # Fase R6 & R10: Segmented control taktil dengan indikator geser
│   │   │   ├── NetworkStatusBanner.tsx # Fase F18, R10 & PLANINTEGRITASUANG: Banner Offline, antrean tertunda, pembatalan menunggu server, kirim ulang & hapus
│   │   │   └── index.ts
│   │   └── features/
│   │       ├── __tests__/            # frontend-phases-f7-f18.test.tsx, ui-antislop-guard.test.ts
│   │       ├── auth/                 # AuthBackground (DotGrid), PasswordInput (reveal toggle), index.ts
│   │       ├── landing/              # Komponen Halaman Depan Publik + HeroBackground (ShapeGrid), index.ts (Fase F3 & R2)
│   │       ├── onboarding/           # OnboardingWizard (+ recalculatePercentTemplates), OnboardingStepSalary/Templates/Liabilities, use-onboarding-wizard.ts, __tests__/, index.ts (Fase R3, R10 & PLANAUDITUI F7)
│   │       ├── months/               # MonthSelector, CreateMonthDialog, MonthNavigationContext, DashboardMonthShell, index.ts (Fase F5, R5 & R10)
│   │       ├── dashboard/            # DashboardHubCard, CashflowCockpitCard, WealthHeroCard, WealthTrajectoryChart, DashboardOverviewHeader, DashboardHubSection, DashboardSetupNotices, __tests__/, index.ts
│   │       ├── categories/           # BudgetCategoryCard, BudgetCategoryList, index.ts (Fase F7, R4 & R7)
│   │       ├── transactions/         # QuickTransactionDrawer, TransactionSubList, index.ts (Fase F8, F9, R6 & R7)
│   │       ├── incomes/              # IncomeSection, index.ts (Fase F10 & R6)
│   │       ├── liabilities/          # LiabilityTrackerCard, LiabilityItemCard, LiabilityFormFields (isian bersama tambah/ubah), LiabilityAdd/Edit/Pay/DeleteDialog, index.ts (Fase F11, R8 & PLANAUDITUI F7)
│   │       ├── wishlists/            # WishlistCard (+ WishlistGrid), WishlistAdd/Edit/Delete/PurchaseDialog, WishlistPhotoField, AllocateWishlistDrawer, index.ts (Fase F12, F13, R1 & PLANAUDITUI F7)
│   │       ├── savings/              # EmergencyVaultCard, index.ts (Fase F14 & R6)
│   │       ├── analytics/            # AnalyticsDashboard, index.ts (Fase F15 & R6)
│   │       ├── ai/                   # AiMonthlyReviewModal, index.ts (Fase F16 & R1)
│   │       └── settings/             # FinanceDefaultsPanel, BudgetTemplateManager, DataExportPanel, index.ts (Fase F17, R3 & R4)
│   ├── db/
│   │   ├── index.ts                  # Koneksi/klien DB Drizzle + Postgres
│   │   ├── schema.ts                 # Skema 10 Tabel Drizzle ORM (termasuk user_budget_templates)
│   │   └── migrations/               # Migrasi SQL (0000 init, 0001 RLS, 0002 onboarding, 0003 cleanup emojis, 0004 swept_amount, 0005 ensure RLS, 0006 payday cycle, 0007 revoke data api grants & ai quota)
│   ├── hooks/                        # Hook React (Fase F18, R6 & R10)
│   │   ├── use-offline-sync.ts       # Status jaringan & pengiriman otomatis antrean offline
│   │   ├── use-sliding-indicator.ts  # Fase R6 & R10: Kalkulasi indikator geser ResizeObserver
│   │   ├── use-visual-viewport.ts    # Area layar terlihat & deteksi keyboard HP (drawer/dialog, auto-scroll kolom)
│   │   ├── use-auth-sync.ts          # Logout lintas tab (BroadcastChannel) & cek ulang sesi saat tab aktif
│   │   ├── __tests__/                # use-visual-viewport.test.ts, use-auth-sync.test.ts
│   │   └── index.ts
│   ├── lib/
│   │   ├── queries/                  # Read-Only Data Access Layer untuk Server Components
│   │   │   ├── auth.ts               # Fase R10: getCachedAuthenticatedSession & getCachedUserId (React.cache)
│   │   │   ├── settings.ts           # Fase R3 & R10: getUserFinanceSetup & getUserBudgetTemplates
│   │   │   ├── months.ts
│   │   │   ├── month-cycles.ts       # Tanggal gajian & rentang siklus dari DB (getMonthCycle)
│   │   │   ├── assert-loaded.ts      # assertLoaded & assertSessionReadable: gagal baca DB jadi error, bukan Rp 0
│   │   │   ├── incomes.ts
│   │   │   ├── liabilities.ts
│   │   │   ├── categories.ts
│   │   │   ├── transactions.ts
│   │   │   ├── wishlists.ts
│   │   │   ├── savings.ts            # getSavingsAccount (1 query MVCC 3 kantong: bebas, darurat, dana impian)
│   │   │   ├── savings-snapshots.ts  # getAllTimeframeSnapshots & builder time-series 4 timeframe (3 kantong)
│   │   │   ├── export.ts             # getUserExportData: data ekspor CSV & Cadangan JSON milik akun
│   │   │   ├── analytics.ts          # Termasuk resolveAnalyticsCategoryTarget (target Uang Bebas + bonus, sama dengan Dashboard)
│   │   │   ├── __tests__/            # savings-snapshots.test.ts, analytics-target.test.ts, read-failures.test.ts
│   │   │   └── index.ts
│   │   ├── ai/
│   │   │   ├── gemini.ts             # Fase B13 & R1: Google GenAI SDK client & deterministic evaluator
│   │   │   ├── review-quota.ts       # Batas harian WIB evaluasi AI & plafon percobaan provider
│   │   │   └── __tests__/            # gemini.test.ts, review-quota.test.ts
│   │   ├── supabase/                 # Helper SSR Supabase Auth (server.ts)
│   │   ├── category-icons.ts         # Fase R1: Registry 36 ikon kurasi Lucide & fallback emoji historis
│   │   ├── category-transaction-tx.ts# Fase R8: Helper atomik transaksi pos + cicilan dengan FOR UPDATE
│   │   ├── category-target-tx.ts     # Isi transaksi ubah target & tambah pos (dipanggil actions/categories)
│   │   ├── category-delete-tx.ts     # Isi transaksi hapus/hentikan pos (dipanggil actions/categories)
│   │   ├── liability-locks.ts        # Kunci & verifikasi Uang Bebas untuk aksi cicilan
│   │   ├── liability-installment-tx.ts # Isi transaksi bayar cicilan (dipanggil actions/liabilities)
│   │   ├── liability-mutations-tx.ts # Isi transaksi ubah & hapus utang (dipanggil actions/liabilities)
│   │   ├── connection-error.ts       # Membedakan server tidak terjangkau dari data yang ditolak
│   │   ├── csv.ts                    # Escape sel CSV anti-formula injection
│   │   ├── export-builder.ts         # Penyusun berkas CSV & Cadangan JSON
│   │   ├── action-toast.ts           # Toast status aksi: "Menyimpan…" → hasil & info isReplay, satu pintu semua form
│   │   ├── request-id.ts             # Pengelola ID pengiriman anti-dobel per isian (createRequestIdKeeper)
│   │   ├── overlay-guards.ts         # Pengaman dialog/drawer: klik toast & deteksi layar sentuh
│   │   ├── numeric-input.ts          # Kolom angka bulat (tenor/tahun) yang bisa diketik ulang
│   │   ├── month-labels.ts           # Singkatan bulan Indonesia ("Agu") satu sumber
│   │   ├── month-search-param.ts     # Validasi ?month= Dashboard & pemberitahuan bulan tidak ditemukan
│   │   ├── wishlist-milestone.ts     # Deteksi setoran melewati 50% / lunas untuk confetti
│   │   ├── savings-snapshots.ts      # Pencatatan snapshot saldo 3 kantong (`getActiveWishlistSavingsSum`, `clock_timestamp()` WIB)
│   │   ├── offline-transaction-queue.ts # Antrean transaksi offline per akun (localStorage) + status `cancelled` eksplisit & `neverSent`
│   │   ├── row-locks.ts              # Penguncian baris users, months, budget_categories & savings_account dalam transaksi DB
│   │   ├── revalidate.ts             # Fase R10: revalidateDashboardRoutes terpusat 5 rute
│   │   ├── month-cycle.ts            # Rentang tanggal siklus gajian (pure functions)
│   │   ├── month-generator.ts        # Generator pos anggaran bulanan dinamis dari DB, inheritance ZBB & capping cicilan akhir (SC-05)
│   │   ├── financial-calculations.ts # Single Source of Truth rumus finansial murni
│   │   ├── image-compressor.ts       # Fase F12: Kompresor foto HTML5 Canvas ke WebP <200KB
│   │   └── utils.ts
│   ├── schemas/                      # Kontrak validasi Zod (Single Entry Point via index.ts)
│   │   ├── auth.schema.ts
│   │   ├── onboarding.schema.ts      # Fase R3 & R10: Kontrak Zod wizard onboarding
│   │   ├── settings.schema.ts        # Fase R3, R4 & R10: Kontrak Zod pengaturan & template pos
│   │   ├── month.schema.ts
│   │   ├── income.schema.ts
│   │   ├── liability.schema.ts
│   │   ├── category.schema.ts
│   │   ├── transaction.schema.ts
│   │   ├── wishlist.schema.ts
│   │   ├── savings.schema.ts
│   │   ├── money.ts                  # Konstanta batas nominal rupiah (MAX_RUPIAH_AMOUNT = Rp 2 miliar)
│   │   ├── __tests__/                # money-limits.test.ts
│   │   └── index.ts
│   ├── types/                        # Kontrak tipe bersama lintas modul (Single Entry Point via index.ts)
│   │   ├── month.ts
│   │   ├── income.ts
│   │   ├── liability.ts
│   │   ├── category.ts
│   │   ├── transaction.ts
│   │   ├── wishlist.ts
│   │   ├── savings.ts
│   │   ├── analytics.ts
│   │   ├── ai-review.ts
│   │   ├── savings-snapshots.ts
│   │   ├── chart.ts                  # ChartTooltipProps untuk tooltip Recharts
│   │   └── index.ts
│   └── proxy.ts                      # Next.js 16 Edge Proxy (Session Refresh & Route Protection)
├── .oxlintrc.json                    # Konfigurasi lint (bun run lint)
├── drizzle.config.ts
├── next.config.ts
├── package.json
├── bun.lock
├── postcss.config.mjs
├── tsconfig.json
└── .gitignore
```

## 3. Tanggung jawab setiap lapisan

| Lokasi | Isi yang tepat | Hindari |
|---|---|---|
| `src/app/` | Halaman Server Component Orchestrator, layout, boundary loading/error | Query DB langsung atau rumus finansial yang disalin berulang dalam JSX |
| `src/actions/` | Mutasi server (write) yang terautentikasi/terotorisasi | Menaruh query pembacaan panjang atau logika presentasi |
| `src/lib/queries/` | Fungsi pembacaan data (read-only) untuk Server Components | Mutasi database |
| `src/components/ui/` | Komponen UI umum dan adaptasi Shadcn | Aturan khusus cicilan, tabungan, atau ownership |
| `src/components/features/<domain>/` | Komponen dan presentasi khusus satu fitur + `index.ts` barrel | Duplikasi komponen generik lintas fitur |
| `src/components/layout/` | Shell, header, navigasi, layout | Perhitungan atau mutasi data |
| `src/db/` | Skema, koneksi, migrasi dan helper persistensi | UI, secret client, atau asumsi hak akses user |
| `src/schemas/` | Validasi input dan kontrak Zod bersama | Mendefinisikan ulang tipe yang dapat diinferensikan |
| `src/hooks/` | State UI, event handling, offline sync React | Proses keuangan otoritatif yang seharusnya di server |
| `src/lib/` | Kalkulasi finansial murni, generator bulan, kompresor WebP, adaptor AI | File serbaguna tanpa domain yang jelas |
| `src/types/` | Tipe lintas modul per domain | Tipe duplikat dari Drizzle/Zod |
| `public/` | Aset publik, ikon/manifest/service worker PWA | Kredensial, data privat pengguna |
