import { motion } from "motion/react";
import { ArrowRight, Check, Compass, FileCode2, Play, Search, Terminal, Wrench } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { PageHero, PageShell, SectionHeading } from "@/components/site/page-shell";
import { Reveal } from "@/components/motion/reveal";
import { Link, createFileRoute } from "@/lib/route-compat";

export const Route = createFileRoute("/workflow")({ component: WorkflowPage });

type Step = { number: string; title: string; icon: LucideIcon; description: string; output: string; color: string };
const steps: Step[] = [
  { number: "01", title: "Planner sets the mission", icon: Compass, description: "Define coverage goals, risk boundaries, and the surfaces that matter most for this release.", output: "strategy.json · 5 coverage goals", color: "#c8df72" },
  { number: "02", title: "Explorer maps the app", icon: Search, description: "Follow links, forms, auth flows, and API routes to build a structured map of the target.", output: "20 pages · 14 forms · 8 API routes", color: "#9bcfd2" },
  { number: "03", title: "Generator writes the tests", icon: FileCode2, description: "Turn discovered paths into readable Playwright and HTTPX specs with stable intent labels.", output: "47 tests · 31 browser · 16 API", color: "#6f82cf" },
  { number: "04", title: "Runner executes safely", icon: Play, description: "Run in an isolated sandbox with traces, screenshots, console logs, and network evidence attached.", output: "47 tests · 18m 42s · 2 failures", color: "#d98c84" },
  { number: "05", title: "Analysis explains the delta", icon: Wrench, description: "Group failures by root cause, severity, and suggested fix so the report becomes a starting point.", output: "report.html · 2 actionable issues", color: "#c8df72" },
];

function WorkflowPage() {
  return <PageShell>
    <PageHero eyebrow="Product surface / workflow" title="One agent, five focused handoffs." description="Autonomous does not have to mean opaque. Each specialist agent leaves an artifact, a status, and a clear next action for the team.">
      <Link to="/docs" className="inline-flex items-center gap-2 rounded-xl bg-[#0a1020] px-5 py-3 font-mono text-xs font-bold text-[#fffdf8] shadow-[4px_4px_0_#6f82cf]">Read the run contract <ArrowRight className="h-4 w-4" /></Link>
    </PageHero>

    <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
      <SectionHeading title="The run is a chain of evidence." description="Follow the handoff from strategy to fix. Nothing disappears into a black box." />
      <div className="relative mt-12 space-y-4 before:absolute before:left-[1.65rem] before:top-8 before:h-[calc(100%-4rem)] before:w-px before:bg-[#c8c1b4] md:before:left-[3.2rem]">
        {steps.map((step, index) => { const Icon = step.icon; return <Reveal key={step.number} delay={index * .06}><motion.article whileHover={{ x: 4 }} className="relative grid gap-5 rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-5 shadow-[5px_5px_0_var(--step-color)] md:grid-cols-[4.5rem_1fr_auto] md:items-center md:p-7" style={{ "--step-color": step.color } as React.CSSProperties}>
          <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#0a1020] font-mono text-xs font-bold text-[#0a1020] md:h-14 md:w-14" style={{ background: step.color }}>{step.number}</div>
          <div><div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[.15em] text-[#6f82cf]"><Icon className="h-3.5 w-3.5" /> agent handoff</div><h3 className="mt-2 font-display text-2xl font-bold tracking-[-.05em] text-[#0a1020]">{step.title}</h3><p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#687083]">{step.description}</p></div>
          <div className="min-w-0 rounded-xl border border-[#d5d0c4] bg-[#f5f1e8] px-4 py-3 font-mono text-xs font-bold leading-relaxed text-[#0a1020] break-words"><Check className="mr-2 inline h-3.5 w-3.5 text-[#6f82cf]" />{step.output}</div>
        </motion.article></Reveal>; })}
      </div>
    </section>

    <section className="border-y border-[#d5d0c4] bg-[#fffdf8] px-4 py-16 sm:px-6 lg:px-8"><div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[.8fr_1.2fr] lg:items-center"><div><p className="font-mono text-xs font-bold uppercase tracking-[.18em] text-[#6f82cf]">Operator view</p><h2 className="mt-4 font-display text-4xl font-bold tracking-[-.06em] text-[#0a1020]">Every run leaves a trail.</h2><p className="mt-4 max-w-lg text-sm leading-relaxed text-[#687083]">The CLI, dashboard, and HTML report use the same event vocabulary so a local run is as legible as a team review.</p></div><div className="min-w-0 overflow-hidden rounded-2xl border-2 border-[#0a1020] bg-[#f5f1e8] p-5 font-mono text-xs leading-7 text-[#0a1020] shadow-[6px_6px_0_#9bcfd2]"><div className="mb-3 flex items-center gap-2 text-[#6f82cf]"><Terminal className="h-4 w-4" /> autoqa / run 8f21</div><p><span className="text-[#6f82cf]">→</span> discovery: 20 pages mapped</p><p><span className="text-[#6f82cf]">→</span> generated: 47 tests</p><p><span className="text-[#d98c84]">→</span> failures: 2 <span className="text-[#687083]">(report.html)</span></p><p className="mt-3 border-t border-[#d5d0c4] pt-3 text-[#687083]">analysis ready · 2 suggested fixes</p></div></div></section>
  </PageShell>;
}

export default WorkflowPage;
import type * as React from "react";
