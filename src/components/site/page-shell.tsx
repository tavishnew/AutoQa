import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowDownRight } from "lucide-react";
import { useEffect, type ReactNode } from "react";

import { Footer } from "@/components/site/footer";
import { Navigation } from "@/components/site/navigation";
import { Reveal } from "@/components/motion/reveal";
import { BackToTop, ScrollProgress } from "@/components/motion/interactions";
import { SpotlightGrid } from "@/components/motion/spotlight";
import { TextGenerate } from "@/components/motion/text-generate";

export function PageShell({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();

  useEffect(() => { window.scrollTo({ top: 0, behavior: "auto" }); }, []);

  return (
    <div className="relative flex min-h-screen flex-col overflow-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-xl focus:bg-[#c8df72] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[#0a1020]">Skip to content</a>
      <div className="noise-overlay" aria-hidden="true" />
      <ScrollProgress />
      <Navigation />
      <AnimatePresence mode="wait" initial={false}>
        <motion.main id="main" className="flex-1" initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }} animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }} transition={{ duration: 0.32, ease: [0.23, 1, 0.32, 1] }}>
          {children}
        </motion.main>
      </AnimatePresence>
      <Footer />
      <BackToTop />
    </div>
  );
}

export function PageHero({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children?: ReactNode }) {
  return (
    <SpotlightGrid className="maxi-grid relative overflow-hidden border-b border-[#c8c1b4] px-4 py-20 sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#c8df72]/60 blur-3xl" />
      <div className="relative mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1.2fr_.8fr] lg:items-end">
        <div className="max-w-3xl">
          <Reveal><span className="inline-flex items-center gap-2 rounded-full border-2 border-[#0a1020] bg-[#c8df72] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[.16em] text-[#0a1020] shadow-[4px_4px_0_#6f82cf]">{eyebrow}<span className="h-1.5 w-1.5 rounded-full bg-[#d98c84]" /></span></Reveal>
          <h1 className="mt-7 max-w-4xl font-display text-5xl font-bold leading-[.96] tracking-[-.07em] text-[#0a1020] sm:text-6xl lg:text-7xl"><TextGenerate text={title} /></h1>
        </div>
        <div className="max-w-md lg:pb-2">
          <Reveal delay={0.12}><p className="text-lg leading-relaxed text-[#687083]">{description}</p></Reveal>
          {children ? <Reveal delay={0.2}><div className="mt-7 flex flex-wrap gap-3">{children}</div></Reveal> : <ArrowDownRight className="mt-7 h-8 w-8 text-[#6f82cf]" />}
        </div>
      </div>
    </SpotlightGrid>
  );
}

export function SectionHeading({ title, description, align = "left" }: { title: string; description?: string; align?: "left" | "center" }) {
  return (
    <Reveal className={align === "center" ? "mx-auto max-w-3xl text-center" : "max-w-3xl"}>
      <h2 className="font-display text-4xl font-bold tracking-[-.06em] text-[#0a1020] sm:text-5xl">{title}</h2>
      {description ? <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#687083]">{description}</p> : null}
    </Reveal>
  );
}
