import { createFileRoute, Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChevronRight,
  Clock,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  Play,
  Search,
  Settings,
  Terminal,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";

import { CountUp } from "@/components/motion/interactions";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { GlowCard } from "@/components/motion/spotlight";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — AutoQA test runs & coverage" },
      { name: "description", content: "Monitor AutoQA suites: pass rate, flaky specs, coverage by surface and explained failures from the latest runs." },
      { property: "og:title", content: "Dashboard — AutoQA test runs & coverage" },
      { property: "og:description", content: "Monitor AutoQA suites: pass rate, flaky specs, coverage by surface and explained failures from the latest runs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DashboardPage,
});

const nav = [
  { label: "Overview", icon: LayoutDashboard, active: true },
  { label: "Suites", icon: FlaskConical, active: false },
  { label: "Runs", icon: Activity, active: false },
  { label: "Performance", icon: Gauge, active: false },
  { label: "Settings", icon: Settings, active: false },
];

const stats = [
  { label: "Pass rate", value: 97, suffix: "%", delta: "+2.1 pts", icon: CheckCircle2 },
  { label: "Tests run (7d)", value: 12480, suffix: "", delta: "+1,204", icon: Activity },
  { label: "Median runtime", value: 18, suffix: "s", delta: "-4s", icon: Clock },
  { label: "Flaky specs", value: 3, suffix: "", delta: "-5", icon: AlertTriangle },
];

const runs = [
  { id: "run_8f21", suite: "Checkout · browser", status: "passed", tests: 64, duration: "22s", when: "3m ago" },
  { id: "run_8f20", suite: "Auth · API", status: "failed", tests: 31, duration: "9s", when: "26m ago" },
  { id: "run_8f1e", suite: "Dashboard · visual", status: "passed", tests: 48, duration: "31s", when: "1h ago" },
  { id: "run_8f1c", suite: "Billing · regression", status: "flaky", tests: 77, duration: "1m 04s", when: "3h ago" },
  { id: "run_8f19", suite: "Onboarding · browser", status: "passed", tests: 25, duration: "14s", when: "5h ago" },
];

const coverage = [
  { surface: "Routes", value: 92 },
  { surface: "Forms", value: 78 },
  { surface: "API endpoints", value: 84 },
  { surface: "Auth flows", value: 61 },
];

const trend = [42, 55, 48, 63, 59, 71, 68, 80, 76, 88, 84, 96];

const statusStyles: Record<string, string> = {
  passed: "border-border bg-muted text-foreground",
  failed: "border-destructive/40 bg-destructive/10 text-destructive",
  flaky: "border-border bg-card text-muted-foreground",
};

function DashboardPage() {
  const [active, setActive] = useState("Overview");
  const [selected, setSelected] = useState<string | null>("run_8f20");

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border/60 bg-card px-4 py-6 lg:flex">
        <Link to="/" className="mb-8 flex items-center gap-2 px-2 text-foreground">
          <Terminal className="h-5 w-5" strokeWidth={2.5} />
          <span className="font-mono text-lg font-bold tracking-tight">AutoQA</span>
        </Link>

        <nav className="flex flex-1 flex-col gap-1">
          {nav.map((item) => {
            const isActive = item.label === active;
            return (
              <button
                key={item.label}
                onClick={() => setActive(item.label)}
                className="relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isActive ? (
                  <motion.span
                    layoutId="sidebar-active"
                    className="absolute inset-0 rounded-md bg-muted"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                ) : null}
                <item.icon className={`relative z-10 h-4 w-4 ${isActive ? "text-foreground" : ""}`} />
                <span className={`relative z-10 ${isActive ? "text-foreground" : ""}`}>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="rounded-lg border border-border bg-background p-4">
          <p className="font-mono text-xs font-bold text-foreground">Free plan</p>
          <p className="mt-1 text-xs text-muted-foreground">312 / 500 runs used</p>
          <Progress value={62} className="mt-3 h-1.5" />
          <Button asChild size="sm" className="mt-4 w-full font-mono text-[11px] font-bold">
            <Link to="/pricing">Upgrade</Link>
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/60 bg-background/80 px-4 backdrop-blur-md sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-foreground lg:hidden">
            <Terminal className="h-5 w-5" strokeWidth={2.5} />
          </Link>
          <div className="relative hidden max-w-xs flex-1 sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search suites, runs, specs…" className="pl-9" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="icon" aria-label="Notifications">
              <Bell className="h-4 w-4" />
            </Button>
            <Button size="sm" className="font-mono text-xs font-bold">
              <Play className="h-4 w-4" /> Run suite
            </Button>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary font-mono text-xs font-bold text-primary-foreground">
              AL
            </span>
          </div>
        </header>

        <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-mono text-2xl font-bold tracking-tight text-foreground">
                  Good afternoon, Ada
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  5 suites watched · last run 3 minutes ago · 1 failure needs review
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[11px]">
                <span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-foreground" />
                Agents idle
              </Badge>
            </div>
          </Reveal>

          {/* Stats */}
          <Stagger className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map((stat) => (
              <StaggerItem key={stat.label}>
                <GlowCard className="h-full rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {stat.label}
                    </span>
                    <stat.icon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <p className="mt-3 font-mono text-3xl font-bold text-foreground">
                    <CountUp value={stat.value} />
                    {stat.suffix}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <TrendingUp className="h-3 w-3" /> {stat.delta} vs last week
                  </p>
                </GlowCard>
              </StaggerItem>
            ))}
          </Stagger>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            {/* Runs table */}
            <Reveal className="rounded-xl border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <h2 className="font-mono text-sm font-bold text-foreground">Recent runs</h2>
                <button className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground">
                  View all <ChevronRight className="h-3 w-3" />
                </button>
              </div>
              <ul className="divide-y divide-border">
                {runs.map((run, index) => (
                  <motion.li
                    key={run.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05, duration: 0.4 }}
                  >
                    <button
                      onClick={() => setSelected(selected === run.id ? null : run.id)}
                      className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${statusStyles[run.status]}`}>
                        {run.status}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{run.suite}</span>
                        <span className="block font-mono text-xs text-muted-foreground">
                          {run.id} · {run.tests} tests · {run.duration}
                        </span>
                      </span>
                      <span className="hidden shrink-0 text-xs text-muted-foreground sm:block">{run.when}</span>
                      <ChevronRight
                        className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${selected === run.id ? "rotate-90" : ""}`}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {selected === run.id ? (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="mx-5 mb-4 rounded-lg border border-border bg-background p-4 font-mono text-xs leading-relaxed text-muted-foreground">
                            <p className="text-foreground">› explanation</p>
                            <p className="mt-1">
                              POST /api/session returned 500 after the token refresh middleware ran twice.
                              The retry re-used an expired nonce — likely a race in refreshSession().
                            </p>
                            <p className="mt-2 text-foreground">› suggested fix</p>
                            <p className="mt-1">Guard refreshSession() with an in-flight promise cache.</p>
                          </div>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </motion.li>
                ))}
              </ul>
            </Reveal>

            <div className="space-y-6">
              {/* Trend */}
              <Reveal className="rounded-xl border border-border bg-card p-5">
                <h2 className="font-mono text-sm font-bold text-foreground">Pass rate trend</h2>
                <p className="mt-1 text-xs text-muted-foreground">Last 12 runs</p>
                <div className="mt-5 flex h-32 items-end gap-1.5">
                  {trend.map((value, index) => (
                    <motion.div
                      key={index}
                      initial={{ height: 0 }}
                      whileInView={{ height: `${value}%` }}
                      viewport={{ once: true }}
                      transition={{ delay: index * 0.04, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                      className="flex-1 rounded-sm bg-foreground/80 transition-colors hover:bg-foreground"
                      title={`${value}%`}
                    />
                  ))}
                </div>
              </Reveal>

              {/* Coverage */}
              <Reveal className="rounded-xl border border-border bg-card p-5">
                <h2 className="font-mono text-sm font-bold text-foreground">Coverage by surface</h2>
                <ul className="mt-5 space-y-4">
                  {coverage.map((item, index) => (
                    <li key={item.surface}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{item.surface}</span>
                        <span className="font-mono text-xs text-foreground">{item.value}%</span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <motion.div
                          className="h-full rounded-full bg-foreground"
                          initial={{ width: 0 }}
                          whileInView={{ width: `${item.value}%` }}
                          viewport={{ once: true }}
                          transition={{ delay: 0.1 + index * 0.08, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}