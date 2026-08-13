import { motion } from "motion/react";
import { ArrowRight, BookOpen, Check, Clipboard, FileText, Terminal } from "lucide-react";

import { PageHero, PageShell, SectionHeading } from "@/components/site/page-shell";
import { Reveal } from "@/components/motion/reveal";
import { Link, createFileRoute } from "@/lib/route-compat";

export const Route = createFileRoute("/docs")({ component: DocsPage });

const quickstarts = [
  { step: "01", title: "Install the CLI", code: "pip install autoqa" },
  { step: "02", title: "Point at a target", code: "autoqa init --target https://demo.app" },
  { step: "03", title: "Run the first suite", code: "autoqa run --target https://demo.app --suite smoke" },
];

const references = [
  { title: "autoqa init", description: "Create a workspace, save a target, and choose a local or cloud model.", command: "autoqa init --target https://demo.app" },
  { title: "autoqa discover", description: "Map pages, forms, auth gates, and API routes without generating tests yet.", command: "autoqa discover --target https://demo.app" },
  { title: "autoqa run", description: "Execute generated coverage and write an HTML report with evidence.", command: "autoqa run --target https://demo.app --report report.html" },
];

function DocsPage() {
  return <PageShell>
    <PageHero eyebrow="Product surface / documentation" title="From first command to useful report." description="A short path to your first autonomous QA run, with a CLI that stays readable for humans and automation alike.">
      <Link to="/signup" className="inline-flex items-center gap-2 rounded-xl bg-[#0a1020] px-5 py-3 font-mono text-xs font-bold text-[#fffdf8] shadow-[4px_4px_0_#6f82cf]">Create a workspace <ArrowRight className="h-4 w-4" /></Link>
    </PageHero>

    <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"><SectionHeading title="Quickstart in three moves." description="The defaults are local-first, read-only, and designed to give you a useful artifact after the first run." /><div className="mt-12 grid gap-4 md:grid-cols-3">{quickstarts.map((item, index) => <Reveal key={item.step} delay={index * .08}><motion.article whileHover={{ y: -4 }} className="h-full rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-6 shadow-[6px_6px_0_var(--quick-color)]" style={{ "--quick-color": ["#c8df72", "#9bcfd2", "#d98c84"][index] } as React.CSSProperties}><span className="font-mono text-xs font-bold text-[#6f82cf]">{item.step}</span><h3 className="mt-8 font-display text-2xl font-bold tracking-[-.05em] text-[#0a1020]">{item.title}</h3><div className="mt-6 flex items-start gap-3 min-w-0 overflow-hidden rounded-xl border border-[#d5d0c4] bg-[#f5f1e8] p-3 font-mono text-xs leading-relaxed text-[#0a1020] break-words"><Terminal className="mt-0.5 h-4 w-4 shrink-0 text-[#6f82cf]" />{item.code}</div></motion.article></Reveal>)}</div></section>

    <section className="border-y border-[#d5d0c4] bg-[#e7e2d5] px-4 py-16 sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl"><SectionHeading title="CLI reference" description="The commands you use most often, with a consistent output contract." /><div className="mt-10 grid gap-4 lg:grid-cols-3">{references.map((reference) => <article key={reference.title} className="rounded-2xl border border-[#c8c1b4] bg-[#fffdf8] p-5"><div className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-[#6f82cf]" /><h3 className="font-mono text-sm font-bold text-[#0a1020]">{reference.title}</h3></div><p className="mt-3 text-sm leading-relaxed text-[#687083]">{reference.description}</p><code className="mt-5 block max-w-full overflow-x-auto rounded-lg bg-[#f5f1e8] p-3 font-mono text-[11px] leading-relaxed text-[#0a1020] break-words">{reference.command}</code></article>)}</div></div></section>

    <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"><div className="grid gap-8 lg:grid-cols-[.8fr_1.2fr] lg:items-start"><div><p className="font-mono text-xs font-bold uppercase tracking-[.18em] text-[#6f82cf]">Report contract</p><h2 className="mt-4 font-display text-4xl font-bold tracking-[-.06em] text-[#0a1020]">Readable output, every time.</h2><p className="mt-4 text-sm leading-relaxed text-[#687083]">The CLI output and report use the same vocabulary, so a failure can move from terminal to dashboard without losing context.</p><Link to="/workflow" className="mt-6 inline-flex items-center gap-2 font-mono text-xs font-bold text-[#6f82cf]">See the workflow <ArrowRight className="h-4 w-4" /></Link></div><div className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-5 shadow-[7px_7px_0_#9bcfd2]"><div className="flex items-center justify-between border-b border-[#d5d0c4] pb-4"><div className="flex items-center gap-2 font-mono text-xs font-bold text-[#0a1020]"><FileText className="h-4 w-4 text-[#6f82cf]" /> report.html</div><Clipboard className="h-4 w-4 text-[#687083]" /></div><div className="space-y-3 py-5 font-mono text-xs leading-relaxed"><p><span className="text-[#6f82cf]">→</span> discovery: 20 pages mapped</p><p><span className="text-[#6f82cf]">→</span> generated: 47 tests</p><p><span className="text-[#d98c84]">→</span> failures: 2 <span className="text-[#687083]">(report.html)</span></p><div className="min-w-0 rounded-xl border border-[#d5d0c4] bg-[#f5f1e8] p-4"><p className="font-bold text-[#0a1020]">2 failures need review</p><p className="mt-2 text-[#687083]">Auth refresh reused an expired nonce. Checkout redirect missed the expected confirmation landmark.</p><div className="mt-3 flex items-center gap-2 text-[#6f82cf]"><Check className="h-3.5 w-3.5" /> suggested fixes attached</div></div></div></div></div></section>
  </PageShell>;
}

export default DocsPage;
import type * as React from "react";
