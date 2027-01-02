import { getCachedAuthenticatedSession } from "@/lib/queries/auth";
import { LandingNavbar } from "@/components/features/landing/LandingNavbar";
import { HeroSection } from "@/components/features/landing/HeroSection";
import { MetricsStrip } from "@/components/features/landing/MetricsStrip";
import { ProblemSolutionSection } from "@/components/features/landing/ProblemSolutionSection";
import { BentoFeatures } from "@/components/features/landing/BentoFeatures";
import { MobileShowcase } from "@/components/features/landing/MobileShowcase";
import { WorkflowSection } from "@/components/features/landing/WorkflowSection";
import { SecuritySection } from "@/components/features/landing/SecuritySection";
import { ComparisonTable } from "@/components/features/landing/ComparisonTable";
import { FaqAccordion } from "@/components/features/landing/FaqAccordion";
import { LandingFooter } from "@/components/features/landing/LandingFooter";

export const metadata = {
  title: "Kenzo Treasury | Atur Anggaran Siklus Gajian",
  description:
    "Aplikasi keuangan pribadi berbasis siklus gajian untuk mencatat pengeluaran harian dari ponsel, mengunci kebutuhan pokok, memantau Analitik, dan mengunduh CSV atau cadangan JSON tanpa iklan.",
};

export default async function LandingPage() {
  const sessionRes = await getCachedAuthenticatedSession();
  const isLoggedIn = sessionRes.success && Boolean(sessionRes.data.userId);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground antialiased selection:bg-foreground selection:text-background">
      {/* 1. Navbar Publik */}
      <LandingNavbar isLoggedIn={isLoggedIn} />

      <main className="flex-1 w-full max-w-full overflow-x-clip">
        {/* 2. Hero Section */}
        <HeroSection isLoggedIn={isLoggedIn} />

        {/* 3. Ringkasan Mekanisme Utama */}
        <MetricsStrip />

        {/* 4. Hambatan vs Cara Kerja Kenzo Treasury */}
        <ProblemSolutionSection />

        {/* 5. Bento Grid Fitur Utama */}
        <BentoFeatures />

        {/* 6. Showcase Pencatatan di Ponsel */}
        <MobileShowcase />

        {/* 7. Alur 4 Langkah Siklus Gajian */}
        <WorkflowSection />

        {/* 8. Privasi & Keamanan Data */}
        <SecuritySection />

        {/* 9. Perbandingan Mekanisme Pencatatan */}
        <ComparisonTable />

        {/* 10. Pertanyaan yang Sering Diajukan */}
        <FaqAccordion />
      </main>

      {/* 11. CTA Penutup & Footer */}
      <LandingFooter isLoggedIn={isLoggedIn} />
    </div>
  );
}
