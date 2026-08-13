import { Link } from "@/lib/route-compat";
import { motion } from "motion/react";
import { ArrowUpRight, Check, Gauge, Terminal } from "lucide-react";
import type { ReactNode } from "react";

import { Reveal } from "@/components/motion/reveal";
import { SpotlightGrid } from "@/components/motion/spotlight";

export function AuthLayout({ eyebrow, title, subtitle, highlights, children, footer }: { eyebrow: string; title: string; subtitle: string; highlights: string[]; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f5f1e8] lg:grid lg:grid-cols-[1.05fr_.95fr]">
      <SpotlightGrid className="relative hidden overflow-hidden border-r border-[#d5d0c4] bg-[#fffdf8] px-10 py-10 text-[#0a1020] lg:flex lg:flex-col lg:justify-between xl:px-16">
        <div className="pointer-events-none absolute -right-28 top-16 h-80 w-80 rounded-full bg-[#6f82cf]/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 left-12 h-64 w-64 rounded-full bg-[#c8df72]/20 blur-3xl" />
        <Link to="/" className="relative z-10 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#c8df72] text-[#0a1020] shadow-[4px_4px_0_#6f82cf]"><Terminal className="h-4 w-4" strokeWidth={2.6} /></span>
          <span className="font-display text-xl font-bold tracking-[-.06em]">AutoQA<span className="text-[#6f82cf]">/</span></span>
        </Link>

        <div className="relative z-10 max-w-lg">
          <Reveal><p className="font-mono text-xs font-bold uppercase tracking-[.2em] text-[#6f82cf]">{eyebrow}</p></Reveal>
          <Reveal delay={0.08}><h2 className="mt-5 font-display text-5xl font-bold leading-[.92] tracking-[-.08em] text-[#0a1020]">Ship with a QA engineer that never sleeps.</h2></Reveal>
          <ul className="mt-9 space-y-4">
            {highlights.map((item, index) => (
              <motion.li key={item} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: .15 + index * .08, duration: .45 }} className="flex items-start gap-3 text-sm leading-relaxed text-[#687083]">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#c8df72] text-[#0a1020]"><Check className="h-3 w-3" strokeWidth={3} /></span>
                {item}
              </motion.li>
            ))}
          </ul>
        </div>

        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .35 }} className="relative z-10 rounded-2xl border border-[#d5d0c4] bg-[#f5f1e8] p-4 font-mono text-xs text-[#687083] shadow-[6px_6px_0_#d98c84]">
          <div className="mb-3 flex items-center gap-2 text-[#0a1020]"><Gauge className="h-4 w-4 text-[#6f82cf]" /> live workspace signal <span className="ml-auto h-2 w-2 rounded-full bg-[#c8df72]" /></div>
          <span className="text-[#6f82cf]">$ autoqa run --suite smoke</span><br />42 tests · 41 passed · 1 explained failure · 18s
        </motion.div>
      </SpotlightGrid>

      <div className="flex min-h-[100dvh] flex-col justify-start overflow-y-auto px-5 py-8 sm:px-10 lg:justify-center lg:py-8">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .5 }} className="mx-auto w-full max-w-md lg:max-w-lg">
          <Link to="/" className="mb-8 flex items-center gap-3 lg:hidden"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#c8df72] text-[#0a1020] shadow-[3px_3px_0_#6f82cf]"><Terminal className="h-4 w-4" /></span><span className="font-display text-lg font-bold tracking-[-.06em]">AutoQA<span className="text-[#6f82cf]">/</span></span></Link>
          <div className="mb-5 flex items-center justify-between"><div><p className="font-mono text-[10px] font-bold uppercase tracking-[.2em] text-[#6f82cf]">workspace access</p><h1 className="mt-3 font-display text-4xl font-bold tracking-[-.07em] text-[#0a1020]">{title}</h1><p className="mt-2 text-sm text-[#687083]">{subtitle}</p></div><ArrowUpRight className="h-6 w-6 text-[#d98c84]" /></div>
          <div className="rounded-3xl border-2 border-[#0a1020] bg-[#fffdf8] p-5 shadow-[6px_6px_0_#6f82cf] sm:p-6">{children}</div>
          <div className="mt-4 text-center text-sm text-[#687083]">{footer}</div>
        </motion.div>
      </div>
    </div>
  );
}

export function SocialButtons(_props: { action: string }) {
  return <p className="rounded-xl border border-[#d5d0c4] bg-[#f5f1e8] px-3 py-2 text-center text-xs text-[#687083]">OAuth sign-in is not configured for this installation. Use your work email instead.</p>;
}
