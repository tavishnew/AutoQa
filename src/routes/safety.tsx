import { motion } from "motion/react";
import { AlertTriangle, Check, Eye, KeyRound, LockKeyhole, Network, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { PageHero, PageShell, SectionHeading } from "@/components/site/page-shell";
import { Reveal } from "@/components/motion/reveal";
import { Link, createFileRoute } from "@/lib/route-compat";

export const Route = createFileRoute("/safety")({ component: SafetyPage });

type Control = { icon: LucideIcon; title: string; description: string; status: string; color: string };
const controls: Control[] = [
  { icon: LockKeyhole, title: "Sandboxed runs", description: "Every run is isolated from other workspaces with an ephemeral browser and filesystem boundary.", status: "enabled by default", color: "#c8df72" },
  { icon: KeyRound, title: "Scoped credentials", description: "Target-app credentials stay encrypted at rest and are only mounted for the run that needs them.", status: "workspace scoped", color: "#9bcfd2" },
  { icon: Network, title: "Read-only posture", description: "Mutating flows are blocked for non-local targets unless an operator explicitly passes the mutation flag.", status: "safe by default", color: "#d98c84" },
  { icon: Eye, title: "Evidence trail", description: "Screenshots, traces, console logs, and network activity stay attached to the run for review.", status: "auditable", color: "#6f82cf" },
];

function SafetyPage() {
  return <PageShell>
    <PageHero eyebrow="Product surface / safety" title="Autonomous, not reckless." description="Safety is part of the run contract. AutoQA makes the boundary visible before an agent touches a target app.">
      <Link to="/docs" className="inline-flex items-center gap-2 rounded-xl bg-[#0a1020] px-5 py-3 font-mono text-xs font-bold text-[#fffdf8] shadow-[4px_4px_0_#6f82cf]">Read the safety contract <ShieldCheck className="h-4 w-4" /></Link>
    </PageHero>

    <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"><SectionHeading title="Four controls before the first click." description="The default path protects local environments, keeps scope tight, and leaves enough evidence to understand what happened." /><div className="mt-12 grid gap-4 md:grid-cols-2">{controls.map((control, index) => { const Icon = control.icon; return <Reveal key={control.title} delay={index * .06}><motion.article whileHover={{ y: -4 }} className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-6 shadow-[6px_6px_0_var(--control-color)]" style={{ "--control-color": control.color } as React.CSSProperties}><div className="flex items-center justify-between"><span className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-[#0a1020]" style={{ background: control.color }}><Icon className="h-5 w-5 text-[#0a1020]" /></span><span className="flex max-w-[68%] items-center justify-end gap-2 rounded-full border border-[#c8c1b4] bg-[#f5f1e8] px-3 py-1 text-right font-mono text-[10px] font-bold uppercase leading-tight tracking-[.12em] text-[#687083]"><Check className="h-3 w-3 text-[#6f82cf]" />{control.status}</span></div><h3 className="mt-8 font-display text-2xl font-bold tracking-[-.05em] text-[#0a1020]">{control.title}</h3><p className="mt-3 text-sm leading-relaxed text-[#687083]">{control.description}</p></motion.article></Reveal>; })}</div></section>

    <section className="border-y border-[#d5d0c4] bg-[#e7e2d5] px-4 py-16 sm:px-6 lg:px-8"><div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1fr_1fr] lg:items-center"><div><p className="font-mono text-xs font-bold uppercase tracking-[.18em] text-[#6f82cf]">Mutation policy</p><h2 className="mt-4 font-display text-4xl font-bold tracking-[-.06em] text-[#0a1020]">Permission is explicit.</h2><p className="mt-4 max-w-xl text-sm leading-relaxed text-[#687083]">Read-only is the default for anything outside localhost. If a suite needs to create, update, or delete data, the run command must say so.</p></div><div className="min-w-0 rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-5 shadow-[6px_6px_0_#d98c84]"><div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#d98c84]" /><div><p className="font-mono text-xs font-bold uppercase tracking-[.12em] text-[#0a1020]">operator confirmation</p><p className="mt-2 text-sm leading-relaxed text-[#687083]">Pass <code className="rounded bg-[#f5f1e8] px-1.5 py-0.5 font-mono text-xs text-[#0a1020]">--allow-mutations</code> only for a target you own and a suite you have reviewed.</p></div></div></div></div></section>
  </PageShell>;
}

export default SafetyPage;
import type * as React from "react";
