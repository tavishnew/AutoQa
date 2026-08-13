import { Link } from "@/lib/route-compat";
import { AnimatePresence, motion } from "motion/react";
import { Activity, AlertTriangle, Bell, Check, CheckCircle2, ChevronRight, Clock3, FlaskConical, Gauge, LayoutDashboard, Loader2, Play, Search, Settings, Terminal, TrendingUp, Users, X } from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError, api, apiUrl } from "@/lib/api";
import { deleteAIProvider, getAIProviderModels, getAIProviders, saveAIProvider, setDefaultAIProvider, testAIProvider, updateAIProvider, type AIProviderSettingsData, type ProviderName } from "@/lib/ai-providers";
import { CountUp } from "@/components/motion/interactions";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { GlowCard } from "@/components/motion/spotlight";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { createFileRoute } from "@/lib/route-compat";

export const Route = createFileRoute("/dashboard")({ component: DashboardPage });

type View = "Overview" | "Suites" | "Runs" | "Performance" | "Settings";
type Workspace = { id: string; name: string; role: string };
type Project = { id: string; name: string; baseUrl: string; environment: string; status: string; _count?: { suites: number; runs: number } };
type Suite = { id: string; name: string; type: string; status: string; description?: string | null; _count?: { testCases: number } };
type Analysis = { summary: string; rootCause: string; suggestedFix: string; confidence: number };
type Run = { id: string; status: string; createdAt: string; duration?: number | null; totalTests: number; passedTests: number; failedTests: number; skippedTests: number; suite?: { id: string; name: string } | null; project?: { id: string; name: string }; results?: Array<{ id: string; status: string; error?: string | null; analysis?: Analysis | null }> };
type Overview = { totalTests: number; passingTests: number; failingTests: number; skippedTests: number; totalRuns: number; successRate: number; failureRate: number; averageDuration: number; flakyTests: number };
type Performance = { averageDuration: number; medianDuration: number; p95Duration: number; slowestTests: Array<{ testId: string; name: string; suite: string; duration: number }> };

const nav: { label: View; icon: typeof LayoutDashboard }[] = [{ label: "Overview", icon: LayoutDashboard }, { label: "Suites", icon: FlaskConical }, { label: "Runs", icon: Activity }, { label: "Performance", icon: Gauge }, { label: "Settings", icon: Settings }];

function duration(value?: number | null) { if (!value) return "—"; return value >= 60_000 ? `${Math.floor(value / 60_000)}m ${Math.round((value % 60_000) / 1000)}s` : `${Math.round(value / 1000)}s`; }
function relativeTime(value: string) { const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000)); return seconds < 60 ? `${seconds}s ago` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ago` : seconds < 86_400 ? `${Math.floor(seconds / 3600)}h ago` : `${Math.floor(seconds / 86_400)}d ago`; }
function statusPillClass(status: string) { const normalized = status.toLowerCase(); return normalized === "passed" ? "border-[#a8c832] bg-[#c8df72] text-[#0a1020]" : normalized === "failed" ? "border-[#d98c84] bg-[#d98c84]/15 text-[#b7443c]" : normalized === "cancelled" ? "border-[#d5d0c4] bg-[#f5f1e8] text-[#687083]" : "border-[#9bcfd2] bg-[#9bcfd2]/20 text-[#0a6074]"; }
function StatusPill({ status }: { status: string }) { return <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${statusPillClass(status)}`}>{status}</span>; }

function DashboardPage() {
  const navigate = useNavigate();
  const [active, setActive] = useState<View>("Overview");
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [suites, setSuites] = useState<Suite[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [trend, setTrend] = useState<Array<{ runId: string; passRate: number }>>([]);
  const [performance, setPerformance] = useState<Performance | null>(null);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [providerSettings, setProviderSettings] = useState<AIProviderSettingsData>({ providers: [], defaultProvider: null, fallbackProvider: null, fallbackEnabled: false });

  const selectedProject = projects.find((project) => project.id === projectId) ?? null;
  const selected = runs.find((run) => run.id === selectedRun) ?? null;

  async function refresh(workspaceId = workspace?.id, requestedProjectId = projectId) {
    if (!workspaceId) return;
    const [overviewResponse, runsResponse, projectsResponse, trendsResponse, performanceResponse] = await Promise.all([
      api<{ overview: Overview }>(`/api/analytics/overview?workspaceId=${workspaceId}`),
      api<{ runs: Run[] }>(`/api/runs?workspaceId=${workspaceId}`),
      api<{ projects: Project[] }>(`/api/projects?workspaceId=${workspaceId}`),
      api<{ trends: Array<{ runId: string; passRate: number }> }>(`/api/analytics/trends?workspaceId=${workspaceId}`),
      api<{ performance: Performance }>(`/api/analytics/performance?workspaceId=${workspaceId}`),
    ]);
    const resolvedProjectId = requestedProjectId && projectsResponse.projects.some((project) => project.id === requestedProjectId) ? requestedProjectId : projectsResponse.projects[0]?.id ?? null;
    setOverview(overviewResponse.overview);
    setRuns(runsResponse.runs);
    setProjects(projectsResponse.projects);
    setTrend(trendsResponse.trends);
    setPerformance(performanceResponse.performance);
    setProjectId(resolvedProjectId);
    if (resolvedProjectId) {
      const suitesResponse = await api<{ suites: Suite[] }>(`/api/projects/${resolvedProjectId}/suites`);
      setSuites(suitesResponse.suites);
    } else setSuites([]);
  }

  useEffect(() => {
    let mounted = true;
    async function initialize() {
      try {
        const response = await api<{ user: { name: string }; workspaces: Workspace[] }>("/api/auth/me");
        if (!response.workspaces.length) { setNotice("Your account has no workspace yet."); return; }
        const firstWorkspace = response.workspaces[0];
        if (!mounted) return;
        setWorkspace(firstWorkspace);
        setWorkspaceName(firstWorkspace.name);
        const settings = await getAIProviders(firstWorkspace.id);
        if (mounted) setProviderSettings(settings);
        await refresh(firstWorkspace.id, null);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) navigate("/signin", { replace: true });
        else if (mounted) setNotice(error instanceof Error ? error.message : "Could not load the workspace.");
      } finally { if (mounted) setLoading(false); }
    }
    void initialize();
    return () => { mounted = false; };
  }, [navigate]);

  useEffect(() => {
    if (!workspace?.id) return;
    void (async () => {
      if (!projectId) { setSuites([]); return; }
      try { setSuites((await api<{ suites: Suite[] }>(`/api/projects/${projectId}/suites`)).suites); } catch (error) { setNotice(error instanceof Error ? error.message : "Could not load suites."); }
    })();
  }, [projectId, workspace?.id]);

  async function queueRun(suiteId?: string) {
    if (!projectId) { setNotice("Create a project before starting a run."); return; }
    setMutating(true);
    try {
      const response = await api<{ run: Run }>("/api/runs", { method: "POST", body: { projectId, suiteId } });
      setNotice(`Run ${response.run.id.slice(-6)} queued.`);
      setSelectedRun(response.run.id);
      const events = new EventSource(apiUrl(`/api/runs/${response.run.id}/events`), { withCredentials: true });
      events.addEventListener("run.completed", () => { events.close(); void refresh(); });
      events.addEventListener("run.failed", () => { events.close(); void refresh(); });
      events.onerror = () => { events.close(); void refresh(); };
      await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not start a test run."); }
    finally { setMutating(false); }
  }

  async function createProject() {
    if (!workspace) return;
    const name = window.prompt("Name the new project");
    if (!name?.trim()) return;
    const baseUrl = window.prompt("Application URL to test", "http://localhost:3000");
    if (!baseUrl?.trim()) return;
    setMutating(true);
    try {
      const response = await api<{ project: Project }>("/api/projects", { method: "POST", body: { workspaceId: workspace.id, name, baseUrl, environment: "development" } });
      setProjectId(response.project.id);
      await refresh(workspace.id, response.project.id);
      setNotice("Project created. Add a suite to begin testing.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not create the project."); }
    finally { setMutating(false); }
  }

  async function createSuite() {
    if (!projectId) { setNotice("Create a project before creating a suite."); return; }
    const name = window.prompt("Name the new test suite");
    if (!name?.trim()) return;
    setMutating(true);
    try { await api(`/api/projects/${projectId}/suites`, { method: "POST", body: { name, type: "BROWSER" } }); await refresh(); setNotice("Test suite created."); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Could not create the suite."); }
    finally { setMutating(false); }
  }

  async function saveSettings() {
    if (!workspace) return;
    setMutating(true);
    try {
      await api(`/api/workspaces/${workspace.id}`, { method: "PATCH", body: { name: workspaceName } });
      setWorkspace({ ...workspace, name: workspaceName });
      setNotice("Settings saved.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save settings."); }
    finally { setMutating(false); }
  }

  const stats = useMemo(() => overview ? [
    { label: "Pass rate", value: overview.successRate, suffix: "%", detail: `${overview.passingTests} passing results`, icon: CheckCircle2, color: "#c8df72" },
    { label: "Tests", value: overview.totalTests, suffix: "", detail: "Active test cases", icon: Activity, color: "#9bcfd2" },
    { label: "Avg runtime", value: Math.round(overview.averageDuration / 1000), suffix: "s", detail: "Across recorded results", icon: Clock3, color: "#d98c84" },
    { label: "Flaky specs", value: overview.flakyTests, suffix: "", detail: "Mixed recent outcomes", icon: AlertTriangle, color: "#6f82cf" },
  ] : [], [overview]);
  const filteredSuites = suites.filter((suite) => `${suite.name} ${suite.type}`.toLowerCase().includes(query.toLowerCase()));

  if (loading) return <div className="flex min-h-screen items-center justify-center bg-[#f5f1e8] font-mono text-sm"><Loader2 className="mr-3 h-5 w-5 animate-spin" /> Loading workspace…</div>;
  return <div className="flex min-h-screen bg-[#f5f1e8] text-[#0a1020]">
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-[#d5d0c4] bg-[#fffdf8] px-4 py-6 lg:flex"><Link to="/" className="mb-9 flex items-center gap-3 px-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#c8df72] shadow-[3px_3px_0_#6f82cf]"><Terminal className="h-4 w-4" /></span><span className="font-display text-lg font-bold tracking-[-.05em]">AutoQA<span className="text-[#6f82cf]">/</span></span></Link><div className="mb-4 px-3 font-mono text-[10px] font-bold uppercase tracking-[.18em] text-[#5d6b8b]">workspace / {workspace?.name ?? "unavailable"}</div><nav className="flex flex-1 flex-col gap-1">{nav.map((item) => { const Icon = item.icon; const isActive = item.label === active; return <button key={item.label} onClick={() => setActive(item.label)} className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${isActive ? "text-[#0a1020]" : "text-[#687083] hover:bg-[#f5f1e8] hover:text-[#0a1020]"}`}>{isActive && <motion.span layoutId="active-dashboard-nav" className="absolute inset-0 rounded-xl bg-[#c8df72]" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}<Icon className="relative z-10 h-4 w-4" /><span className="relative z-10">{item.label}</span>{item.label === "Runs" && overview?.failingTests ? <span className="relative z-10 ml-auto rounded-full bg-[#d98c84] px-1.5 py-0.5 font-mono text-[9px] text-[#0a1020]">{overview.failingTests}</span> : null}</button>; })}</nav><div className="rounded-2xl border border-[#d5d0c4] bg-[#f5f1e8] p-4"><p className="font-mono text-xs font-bold text-[#6f82cf]">Workspace role</p><p className="mt-1 text-xs text-[#687083]">{workspace?.role ?? "Viewer"}</p><Progress value={overview?.successRate ?? 0} className="mt-3 h-1.5" /></div></aside>
    <div className="flex min-w-0 flex-1 flex-col"><header className="sticky top-0 z-30 flex min-h-[72px] items-center gap-3 border-b border-[#d5d0c4] bg-[#f5f1e8]/90 px-4 backdrop-blur-xl sm:px-6"><Link to="/" className="flex items-center gap-2 lg:hidden"><Terminal className="h-5 w-5" /></Link><div className="relative hidden max-w-sm flex-1 sm:block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#687083]" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search suites…" className="border-2 border-[#0a1020] bg-[#fffdf8] pl-9" /></div><div className="ml-auto flex items-center gap-2"><Button variant="ghost" size="icon" aria-label="Notifications" className="hover:bg-[#c8df72]"><Bell className="h-4 w-4" /></Button><Button onClick={() => void queueRun()} size="sm" disabled={mutating || !projectId} className="bg-[#fffdf8] font-mono text-xs font-bold text-[#0a1020] shadow-[3px_3px_0_#d98c84] hover:bg-[#f5f1e8]"><Play className="h-4 w-4" /> {mutating ? "Working…" : "Run project"}</Button><span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#6f82cf] font-mono text-xs font-bold text-white">{workspace?.name.slice(0, 2).toUpperCase()}</span></div></header>
      <main className="maxi-grid flex-1 px-4 py-8 sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl"><AnimatePresence>{notice && <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} className="mb-5 flex items-center gap-3 rounded-2xl border-2 border-[#0a1020] bg-[#c8df72] px-4 py-3 font-mono text-xs font-bold shadow-[4px_4px_0_#6f82cf]"><span className="h-2 w-2 animate-pulse rounded-full bg-[#d98c84]" />{notice}<button className="ml-auto" onClick={() => setNotice("")} aria-label="Dismiss"><X className="h-4 w-4" /></button></motion.div>}</AnimatePresence><Reveal><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-mono text-[10px] font-bold uppercase tracking-[.2em] text-[#6f82cf]">{active} / workspace pulse</p><h1 className="mt-2 font-display text-4xl font-bold tracking-[-.07em]">{active === "Overview" ? "Your QA signal" : active}</h1><p className="mt-1 text-sm text-[#687083]">{selectedProject ? `${selectedProject.name} · ${suites.length} suites · live database data` : "Create a project to start recording QA signal."}</p></div><div className="flex items-center gap-2"><Button onClick={() => void createProject()} disabled={mutating} size="sm" className="bg-[#fffdf8] font-mono text-[10px] text-[#0a1020]">+ Project</Button><select value={projectId ?? ""} onChange={(event) => setProjectId(event.target.value || null)} className="rounded-xl border-2 border-[#0a1020] bg-[#fffdf8] px-3 py-2 font-mono text-xs"><option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select><Badge variant="outline" className="border-[#0a1020] bg-[#c8df72] font-mono text-[11px] text-[#0a1020]"><span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[#6f82cf]" /> API online</Badge></div></div></Reveal>
        <AnimatePresence mode="wait"><motion.div key={active} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }} className="mt-8">{active === "Overview" && <OverviewView stats={stats} runs={runs} selected={selected} onSelect={setSelectedRun} trend={trend} />}{active === "Suites" && <SuitesView suites={filteredSuites} query={query} onCreate={() => void createSuite()} onRun={(suiteId) => void queueRun(suiteId)} disabled={mutating} />}{active === "Runs" && <RunsView runs={runs} selected={selected} onSelect={setSelectedRun} />}{active === "Performance" && <PerformanceView performance={performance} trend={trend} />}{active === "Settings" && <SettingsView workspaceId={workspace!.id} workspaceName={workspaceName} setWorkspaceName={setWorkspaceName} settings={providerSettings} onSettingsChange={setProviderSettings} onSave={() => void saveSettings()} busy={mutating} canManage={workspace?.role === "OWNER" || workspace?.role === "ADMIN"} />}</motion.div></AnimatePresence>
      </div></main>
    </div>
  </div>;
}

function Empty({ children }: { children: React.ReactNode }) { return <div className="rounded-2xl border-2 border-dashed border-[#d5d0c4] bg-[#fffdf8] p-8 text-center text-sm text-[#687083]">{children}</div>; }
function OverviewView({ stats, runs, selected, onSelect, trend }: { stats: Array<{ label: string; value: number; suffix: string; detail: string; icon: typeof Activity; color: string }>; runs: Run[]; selected: Run | null; onSelect: (value: string | null) => void; trend: Array<{ runId: string; passRate: number }> }) { return <><Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stats.map((stat) => <StaggerItem key={stat.label}><GlowCard className="h-full rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-5 shadow-[5px_5px_0_var(--stat-color)]" style={{ "--stat-color": stat.color } as CSSProperties}><div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-wide text-[#687083]">{stat.label}</span><stat.icon className="h-4 w-4" style={{ color: stat.color }} /></div><p className="mt-3 font-display text-4xl font-bold tracking-[-.07em]"><CountUp value={stat.value} />{stat.suffix}</p><p className="mt-1 flex items-center gap-1 text-xs text-[#687083]"><TrendingUp className="h-3 w-3" /> {stat.detail}</p></GlowCard></StaggerItem>)}</Stagger><div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]"><RunsCard runs={runs.slice(0, 5)} selected={selected} onSelect={onSelect} /><div className="space-y-6"><TrendCard trend={trend} /><div className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-5"><h2 className="font-display text-xl font-bold tracking-[-.05em]">Current coverage</h2><p className="mt-1 text-xs text-[#687083]">Created test cases are the source of truth.</p><p className="mt-5 font-mono text-xs text-[#687083]">Add suites and tests to begin coverage tracking.</p></div></div></div></>; }
function RunsCard({ runs, selected, onSelect }: { runs: Run[]; selected: Run | null; onSelect: (value: string | null) => void }) { return <div className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] shadow-[6px_6px_0_#6f82cf]"><div className="flex items-center justify-between border-b border-[#d5d0c4] px-5 py-4"><div><h2 className="font-display text-xl font-bold tracking-[-.05em]">Recent runs</h2><p className="mt-1 text-xs text-[#687083]">The latest signal from your suites.</p></div></div>{runs.length ? <ul className="divide-y divide-[#e7e2d5]">{runs.map((run) => <motion.li key={run.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><button onClick={() => onSelect(selected?.id === run.id ? null : run.id)} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-[#f5f1e8]"><StatusPill status={run.status} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{run.suite?.name ?? run.project?.name ?? "Project run"}</span><span className="block font-mono text-xs text-[#687083]">{run.id.slice(-8)} · {run.totalTests} tests · {duration(run.duration)}</span></span><span className="hidden shrink-0 text-xs text-[#687083] sm:block">{relativeTime(run.createdAt)}</span><ChevronRight className={`h-4 w-4 shrink-0 text-[#687083] transition-transform ${selected?.id === run.id ? "rotate-90" : ""}`} /></button>{selected?.id === run.id && <div className="mx-5 mb-4 rounded-xl border border-[#d5d0c4] bg-[#f5f1e8] p-4 font-mono text-xs leading-relaxed text-[#687083]">{run.results?.find((result) => result.analysis)?.analysis ? <><p className="font-bold text-[#0a1020]">› explanation</p><p className="mt-1">{run.results.find((result) => result.analysis)?.analysis?.summary}</p><p className="mt-2 font-bold text-[#0a1020]">› suggested fix</p><p className="mt-1">{run.results.find((result) => result.analysis)?.analysis?.suggestedFix}</p></> : <p>{run.status === "RUNNING" || run.status === "QUEUED" ? "Execution is in progress. This view refreshes when the run completes." : "No AI failure analysis is available for this run."}</p>}</div>}</motion.li>)}</ul> : <Empty>No runs have been recorded yet. Start a suite to create the first real result.</Empty>}</div>; }
function TrendCard({ trend }: { trend: Array<{ runId: string; passRate: number }> }) { return <div className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-5"><h2 className="font-display text-xl font-bold tracking-[-.05em]">Pass rate trend</h2><p className="mt-1 text-xs text-[#687083]">Last 12 completed runs</p>{trend.length ? <div className="mt-5 flex h-32 items-end gap-1.5">{trend.map((item) => <motion.div key={item.runId} initial={{ height: 0 }} animate={{ height: `${item.passRate}%` }} className="flex-1 rounded-t-sm bg-[#6f82cf] hover:bg-[#d98c84]" title={`${item.passRate}%`} />)}</div> : <p className="mt-5 text-sm text-[#687083]">No trend data yet.</p>}</div>; }
function SuitesView({ suites, query, onCreate, onRun, disabled }: { suites: Suite[]; query: string; onCreate: () => void; onRun: (id: string) => void; disabled: boolean }) { return <div className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] shadow-[6px_6px_0_#c8df72]"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d5d0c4] px-5 py-4"><div><h2 className="font-display text-2xl font-bold tracking-[-.06em]">Test suites</h2><p className="mt-1 text-xs text-[#687083]">Persisted coverage packets for the selected project.</p></div><Button onClick={onCreate} disabled={disabled} className="bg-[#fffdf8] font-mono text-xs text-[#0a1020]">+ New suite</Button></div>{suites.length ? <div className="grid gap-3 p-4">{suites.map((suite) => <div key={suite.id} className="grid gap-3 rounded-xl border border-[#d5d0c4] p-4 transition-colors hover:border-[#6f82cf] hover:bg-[#f5f1e8] sm:grid-cols-[1.4fr_.7fr_.7fr_auto] sm:items-center"><div><p className="font-semibold">{suite.name}</p><p className="mt-1 text-xs text-[#687083]">{suite.description ?? "No description"}</p></div><span className="font-mono text-xs text-[#6f82cf]">{suite.type}</span><span className="text-sm">{suite._count?.testCases ?? 0} tests</span><Button variant="outline" size="sm" disabled={disabled} onClick={() => onRun(suite.id)} className="border-[#0a1020] font-mono text-[10px]">Run <Play className="ml-1 h-3 w-3" /></Button></div>)}</div> : <div className="p-4"><Empty>{query ? "No suite matches this search." : "No suites exist for the selected project. Create one to begin."}</Empty></div>}</div>; }
function RunsView({ runs, selected, onSelect }: { runs: Run[]; selected: Run | null; onSelect: (value: string | null) => void }) { return <div><div className="mb-5 grid gap-4 sm:grid-cols-3"><MiniMetric label="Total runs" value={String(runs.length)} icon={Activity} /><MiniMetric label="Passed" value={String(runs.filter((run) => run.status === "PASSED").length)} icon={CheckCircle2} /><MiniMetric label="Needs review" value={String(runs.filter((run) => run.status === "FAILED").length)} icon={AlertTriangle} /></div><RunsCard runs={runs} selected={selected} onSelect={onSelect} /></div>; }
function MiniMetric({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Activity }) { return <div className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-4"><Icon className="h-4 w-4 text-[#6f82cf]" /><p className="mt-3 font-display text-3xl font-bold tracking-[-.06em]">{value}</p><p className="mt-1 text-xs text-[#687083]">{label}</p></div>; }
function PerformanceView({ performance, trend }: { performance: Performance | null; trend: Array<{ runId: string; passRate: number }> }) { return <div className="grid gap-6 lg:grid-cols-[1.2fr_.8fr]"><div className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-6 shadow-[7px_7px_0_#d98c84]"><div className="flex items-center justify-between"><div><p className="font-mono text-[10px] uppercase tracking-[.18em] text-[#6f82cf]">runtime telemetry</p><h2 className="mt-2 font-display text-3xl font-bold tracking-[-.06em]">Measured, not manufactured.</h2></div><Gauge className="h-8 w-8 text-[#6f82cf]" /></div>{trend.length ? <div className="mt-8 flex h-48 items-end gap-2">{trend.map((item) => <motion.div key={item.runId} initial={{ height: 0 }} animate={{ height: `${item.passRate}%` }} className="flex-1 rounded-t-lg bg-[#6f82cf] hover:bg-[#c8df72]" />)}</div> : <p className="mt-8 text-sm text-[#687083]">Run tests to populate performance telemetry.</p>}</div><div className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-6"><h2 className="font-display text-2xl font-bold tracking-[-.06em]">Execution profile</h2><div className="mt-6 space-y-5">{[{ label: "Average duration", value: duration(performance?.averageDuration) }, { label: "Median duration", value: duration(performance?.medianDuration) }, { label: "p95 duration", value: duration(performance?.p95Duration) }, { label: "Slow tests", value: String(performance?.slowestTests.length ?? 0) }].map((item) => <div key={item.label} className="flex items-center justify-between border-b border-[#e7e2d5] pb-4"><span className="text-sm text-[#687083]">{item.label}</span><span className="font-mono text-xs font-bold">{item.value}</span></div>)}</div></div></div>; }
type ProviderDraft = { model: string; apiKey: string; baseUrl: string; enabled: boolean; models: string[]; message: string; testing: boolean };

function SettingsView({ workspaceId, workspaceName, setWorkspaceName, settings, onSettingsChange, onSave, busy, canManage }: { workspaceId: string; workspaceName: string; setWorkspaceName: (value: string) => void; settings: AIProviderSettingsData; onSettingsChange: (value: AIProviderSettingsData) => void; onSave: () => void; busy: boolean; canManage: boolean }) {
  const [drafts, setDrafts] = useState<Record<ProviderName, ProviderDraft>>({
    OPENROUTER: { model: "", apiKey: "", baseUrl: "", enabled: true, models: [], message: "", testing: false },
    NVIDIA: { model: "", apiKey: "", baseUrl: "", enabled: true, models: [], message: "", testing: false },
    OLLAMA: { model: "", apiKey: "", baseUrl: "http://localhost:11434", enabled: true, models: [], message: "", testing: false },
  });
  const providerEntries = settings.providers;
  const configured = providerEntries.filter((provider) => provider.configured && provider.enabled);

  useEffect(() => {
    setDrafts((current) => Object.fromEntries((["OPENROUTER", "NVIDIA", "OLLAMA"] as ProviderName[]).map((provider) => {
      const saved = settings.providers.find((item) => item.provider === provider);
      return [provider, { ...current[provider], model: saved?.model ?? current[provider].model, baseUrl: saved?.baseUrl ?? (provider === "OLLAMA" ? "http://localhost:11434" : ""), enabled: saved?.enabled ?? true }];
    })) as Record<ProviderName, ProviderDraft>);
  }, [settings.providers]);

  const patch = (provider: ProviderName, value: Partial<ProviderDraft>) => setDrafts((current) => ({ ...current, [provider]: { ...current[provider], ...value } }));
  const reload = async () => onSettingsChange(await getAIProviders(workspaceId));

  async function save(provider: ProviderName) {
    const draft = drafts[provider];
    if (!draft.model.trim()) { patch(provider, { message: "Select or enter a model first." }); return; }
    try {
      const body = { provider, model: draft.model.trim(), enabled: draft.enabled, ...(provider === "OLLAMA" ? { baseUrl: draft.baseUrl.trim() } : {}), ...(draft.apiKey.trim() ? { apiKey: draft.apiKey.trim() } : {}) };
      const exists = settings.providers.some((item) => item.provider === provider && item.configured);
      if (exists) await updateAIProvider(workspaceId, provider, body); else await saveAIProvider(workspaceId, body);
      patch(provider, { apiKey: "", message: "Saved securely. The key is now masked." });
      await reload();
    } catch (error) { patch(provider, { message: error instanceof Error ? error.message : "Could not save provider settings." }); }
  }

  async function discover(provider: ProviderName) {
    try {
      const models = await getAIProviderModels(workspaceId, provider);
      patch(provider, { models, message: models.length ? `${models.length} models available.` : "No models found. Enter a model manually." });
    } catch (error) { patch(provider, { message: error instanceof Error ? error.message : "Could not retrieve models. Enter one manually." }); }
  }

  async function test(provider: ProviderName) {
    patch(provider, { testing: true, message: "Testing connection…" });
    try { const result = await testAIProvider(workspaceId, provider); patch(provider, { message: result.message }); await reload(); }
    catch (error) { patch(provider, { message: error instanceof Error ? error.message : "Connection failed. Check the configuration and retry." }); await reload().catch(() => undefined); }
    finally { patch(provider, { testing: false }); }
  }

  async function toggle(provider: ProviderName, enabled: boolean) {
    try { await updateAIProvider(workspaceId, provider, { enabled }); await reload(); }
    catch (error) { patch(provider, { message: error instanceof Error ? error.message : "Could not update provider status." }); }
  }

  async function remove(provider: ProviderName) {
    if (!window.confirm(`Remove ${provider} configuration from this workspace?`)) return;
    try { await deleteAIProvider(workspaceId, provider); patch(provider, { apiKey: "", message: "Configuration removed." }); await reload(); }
    catch (error) { patch(provider, { message: error instanceof Error ? error.message : "Could not remove provider." }); }
  }

  async function updateSelection(input: { defaultProvider?: ProviderName | null; fallbackProvider?: ProviderName | null; fallbackEnabled?: boolean }) {
    try { await setDefaultAIProvider(workspaceId, input); await reload(); }
    catch (error) { const message = error instanceof Error ? error.message : "Could not update AI provider selection."; patch("OPENROUTER", { message }); }
  }

  return <div className="space-y-6"><div className="grid gap-6 lg:grid-cols-[.8fr_1.2fr]"><div className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-6"><Users className="h-6 w-6 text-[#6f82cf]" /><h2 className="mt-5 font-display text-3xl font-bold tracking-[-.06em]">Workspace controls.</h2><p className="mt-3 text-sm leading-relaxed text-[#687083]">Provider credentials are encrypted server-side. Only masked suffixes return to this browser.</p><div className="mt-8 rounded-xl border border-[#d5d0c4] bg-[#f5f1e8] p-4 font-mono text-xs text-[#687083]">role: {canManage ? "owner or admin" : "member"}<br />provider changes: {canManage ? "enabled" : "restricted"}</div></div><div className="space-y-4"><label className="block rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-4"><span className="font-mono text-[10px] font-bold uppercase tracking-[.15em] text-[#6f82cf]">Workspace name</span><Input value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} disabled={!canManage} className="mt-2 border-0 bg-transparent px-0 text-base font-semibold shadow-none focus-visible:ring-0" /></label><Button onClick={onSave} disabled={busy || !canManage} className="bg-[#c8df72] font-mono text-xs font-bold text-[#0a1020] hover:bg-[#d9e7a0]"><Check className="h-4 w-4" /> {busy ? "Saving…" : "Save workspace"}</Button></div></div>
    <section className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-5 shadow-[6px_6px_0_#9bcfd2]"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="font-mono text-[10px] font-bold uppercase tracking-[.16em] text-[#6f82cf]">Settings / AI Providers</p><h2 className="mt-1 font-display text-2xl font-bold tracking-[-.06em]">Choose the intelligence behind AutoQA.</h2><p className="mt-1 text-sm text-[#687083]">Set a default provider and an optional explicit fallback.</p></div></div><div className="mt-5 grid gap-4 md:grid-cols-3"><label className="text-xs font-semibold">Default provider<select value={settings.defaultProvider ?? ""} disabled={!canManage} onChange={(event) => void updateSelection({ defaultProvider: (event.target.value || null) as ProviderName | null })} className="mt-2 w-full rounded-lg border border-[#0a1020] bg-[#f5f1e8] p-2 font-mono text-xs"><option value="">Not selected</option>{configured.map((provider) => <option key={provider.provider} value={provider.provider}>{provider.label}</option>)}</select></label><label className="text-xs font-semibold">Fallback provider<select value={settings.fallbackProvider ?? ""} disabled={!canManage || !settings.fallbackEnabled} onChange={(event) => void updateSelection({ fallbackProvider: (event.target.value || null) as ProviderName | null })} className="mt-2 w-full rounded-lg border border-[#0a1020] bg-[#f5f1e8] p-2 font-mono text-xs"><option value="">Not selected</option>{configured.filter((provider) => provider.provider !== settings.defaultProvider).map((provider) => <option key={provider.provider} value={provider.provider}>{provider.label}</option>)}</select></label><label className="flex items-center gap-3 pt-6 text-xs font-semibold"><input type="checkbox" checked={settings.fallbackEnabled} disabled={!canManage} onChange={(event) => void updateSelection({ fallbackEnabled: event.target.checked })} /> Use fallback only when primary fails</label></div></section>
    <section className="grid gap-5 xl:grid-cols-3">{providerEntries.map((saved) => { const provider = saved.provider; const draft = drafts[provider]; const status = saved.status.replaceAll("_", " ").toLowerCase(); return <article key={provider} className="rounded-2xl border-2 border-[#0a1020] bg-[#fffdf8] p-5 shadow-[5px_5px_0_#d98c84]"><div className="flex items-start justify-between gap-3"><div><p className="font-mono text-[10px] font-bold uppercase tracking-[.16em] text-[#6f82cf]">AI provider</p><h3 className="mt-1 font-display text-2xl font-bold tracking-[-.06em]">{saved.label}</h3></div><StatusPill status={status} /></div><p className="mt-3 text-xs text-[#687083]">{saved.configured ? saved.apiKeyPreview ?? "Configured without an API key" : "Not configured"}</p>{provider === "OLLAMA" && <label className="mt-4 block text-xs font-semibold">Base URL<Input value={draft.baseUrl} disabled={!canManage} onChange={(event) => patch(provider, { baseUrl: event.target.value })} className="mt-1 font-mono text-xs" placeholder="http://localhost:11434" /></label>}<label className="mt-4 block text-xs font-semibold">{provider === "OLLAMA" ? "Model" : "API key"}{provider !== "OLLAMA" ? <Input value={draft.apiKey} disabled={!canManage} onChange={(event) => patch(provider, { apiKey: event.target.value })} type="password" className="mt-1" placeholder={saved.apiKeyPreview ? `${saved.apiKeyPreview} · leave blank to keep` : "Paste a new API key"} autoComplete="new-password" /> : null}</label><label className="mt-3 block text-xs font-semibold">Model<select value={draft.model} disabled={!canManage} onChange={(event) => patch(provider, { model: event.target.value })} className="mt-1 w-full rounded-lg border border-[#0a1020] bg-[#f5f1e8] p-2 font-mono text-xs"><option value="">Select or enter manually</option>{draft.models.map((model) => <option key={model} value={model}>{model}</option>)}</select><Input value={draft.model} disabled={!canManage} onChange={(event) => patch(provider, { model: event.target.value })} className="mt-2 font-mono text-xs" placeholder="Manual model identifier" /></label><div className="mt-4 flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={!canManage} onClick={() => void discover(provider)} className="border-[#0a1020] font-mono text-[10px]">Models</Button><Button size="sm" variant="outline" disabled={!canManage || !saved.configured || draft.testing} onClick={() => void test(provider)} className="border-[#0a1020] font-mono text-[10px]">{draft.testing ? "Testing…" : "Test connection"}</Button><Button size="sm" disabled={!canManage} onClick={() => void save(provider)} className="bg-[#c8df72] font-mono text-[10px] text-[#0a1020]">Save</Button></div>{saved.configured && <div className="mt-3 flex items-center justify-between rounded-lg border border-[#d5d0c4] bg-[#f5f1e8] px-3 py-2"><label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={draft.enabled} disabled={!canManage} onChange={(event) => { patch(provider, { enabled: event.target.checked }); void toggle(provider, event.target.checked); }} /> Enabled</label><button disabled={!canManage} onClick={() => void remove(provider)} className="font-mono text-[10px] font-bold text-[#b7443c] disabled:opacity-40">Remove</button></div>}{draft.message && <p role="status" className="mt-3 rounded-lg bg-[#f5f1e8] p-2 text-xs text-[#687083]">{draft.message}</p>}</article>; })}</section></div>;
}
