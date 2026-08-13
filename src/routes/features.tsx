import { motion } from "motion/react";
import { ArrowRight, Bot, Bug, Code2, Database, Gauge, Globe2, Sparkles, Wand2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { PageHero, PageShell, SectionHeading } from "@/components/site/page-shell";
import { Reveal } from "@/components/motion/reveal";
import { Link, createFileRoute } from "@/lib/route-compat";

export const Route = createFileRoute("/features")({ component: FeaturesPage });

type Feature = { icon: LucideIcon; label: string; title: string; description: string; tone: string };

const features: Feature[] = [
  { icon: Globe2, label: "01 / discovery", title: "Map the product before you test it.", description: "AutoQA crawls routes, forms, auth gates, CRUD paths, and API boundaries to create a living coverage map without a sitemap handoff.", tone: "#c8df72" },
  { icon: Wand2, label: "02 / generation", title: "Turn intent into executable coverage.", description: "Generate browser, API, smoke, negative, and regression specs with readable names and stable selectors your team can actually maintain.", tone: "#9bcfd2" },
  { icon: Gauge, label: "03 / execution", title: "Run fast in an isolated sandbox.", description: "Chromium, HTTPX, traces, screenshots, console logs, and network evidence arrive together in one run timeline.", tone: "#d98c84" },
  { icon: Bug, label: "04 / explanation", title: "Get the why, not just the red X.", description: "Every failure is grouped by root cause, severity, affected surface, and suggested fix so triage starts with context.", tone: "#6f82cf" },
];

const integrations = [
  { name: "Playwright", icon: Code2 }, { name: "FastAPI", icon: Database }, { name: "LangGraph", icon: Bot }, { name: "Ollama", icon: Sparkles },
];

function FeaturesPage() {
  return (
    <PageShell>
      <PageHero eyebrow="Product surface / features" title="Coverage that compounds with every run." description="AutoQA is the QA layer between a changing product and a confident release. Discover, generate, run, and explain in one continuous loop.">
        <Link to="/signup" className="inline-flex items-center gap-2 rounded-xl bg-[#0a1020] px-5 py-3 font-mono text-xs font-bold text-[#fffdf8] shadow-[4px_4px_0_#6f82cf] transition-transform hover:-translate-y-0.5">Start free <ArrowRight className="h-4 w-4" /></Link>
        <Link to="/workflow" className="inline-flex items-center gap-2 rounded-xl border-2 border-[#0a1020] bg-[#fffdf8] px-5 py-3 font-mono text-xs font-bold text-[#0a1020] transition-colors hover:bg-[#e7e2d5]">See the workflow</Link>
      </PageHero>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <SectionHeading title="An agentic QA loop, made legible." description="The system feels autonomous because each stage has a clear job, a visible handoff, and evidence you can inspect." />
        <div className="mt-12 grid gap-4 md:grid-cols-2">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return <Reveal key={feature.label} delay={index * 0.06} className="h-full">
              <motion.article whileHover={{ y: -5, rotate: index % 2 ? 0.25 : -0.25 }} className="group h-full rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-6 shadow-[6px_6px_0_var(--card-accent)] transition-shadow hover:shadow-[9px_9px_0_var(--card-accent)]" style={{ "--card-accent": feature.tone } as React.CSSProperties}>
                <div className="flex items-start justify-between"><span className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-[#0a1020]" style={{ background: feature.tone }}><Icon className="h-5 w-5 text-[#0a1020]" /></span><span className="font-mono text-[10px] font-bold uppercase tracking-[.16em] text-[#6f82cf]">{feature.label}</span></div>
                <h3 className="mt-10 max-w-md font-display text-3xl font-bold leading-none tracking-[-.06em] text-[#0a1020]">{feature.title}</h3>
                <p className="mt-4 max-w-md text-sm leading-relaxed text-[#687083]">{feature.description}</p>
                <div className="mt-8 flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[.14em] text-[#0a1020] opacity-60 transition-opacity group-hover:opacity-100">Inspect capability <ArrowRight className="h-3.5 w-3.5" /></div>
              </motion.article>
            </Reveal>;
          })}
        </div>
      </section>

      <section className="border-y border-[#d5d0c4] bg-[#e7e2d5] px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[.75fr_1.25fr] lg:items-center"><div><p className="font-mono text-xs font-bold uppercase tracking-[.18em] text-[#6f82cf]">Works with your stack</p><h2 className="mt-4 font-display text-4xl font-bold tracking-[-.06em] text-[#0a1020]">Keep the tools. Add the missing layer.</h2></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{integrations.map(({ name, icon: Icon }) => <div key={name} className="flex items-center gap-3 rounded-xl border border-[#c8c1b4] bg-[#fffdf8] p-4 font-mono text-xs font-bold text-[#0a1020]"><Icon className="h-4 w-4 text-[#6f82cf]" />{name}</div>)}</div></div>
      </section>
    </PageShell>
  );
}

export default FeaturesPage;
import type * as React from "react";
