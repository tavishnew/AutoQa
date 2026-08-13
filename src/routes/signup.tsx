import { createFileRoute, Link } from "@/lib/route-compat";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Eye, EyeOff, Loader2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

import { ApiError, api } from "@/lib/api";
import { AuthLayout, SocialButtons } from "@/components/site/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

export const Route = createFileRoute("/signup")({ component: SignUpPage });

const rules = [
  { label: "8+ characters", test: (value: string) => value.length >= 8 },
  { label: "One number", test: (value: string) => /\d/.test(value) },
  { label: "One uppercase letter", test: (value: string) => /[A-Z]/.test(value) },
];

function SignUpPage() {
  const [show, setShow] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [terms, setTerms] = useState(false);
  const passed = useMemo(() => rules.filter((rule) => rule.test(form.password)).length, [form.password]);
  const strength = (passed / rules.length) * 100;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!terms) { setMessage("Please agree to the terms of service and privacy policy."); setState("error"); return; }
    setState("loading");
    setMessage("");
    try {
      await api("/api/auth/register", { method: "POST", body: form });
      setState("done");
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Could not create your account.");
      setState("error");
    }
  }

  return (
    <AuthLayout eyebrow="Get started free" title="Create your account" subtitle="No credit card. 500 test runs a month on the free tier." highlights={["Point AutoQA at a URL — it maps routes, forms and API calls itself.", "Generated Playwright specs land in your repo as readable code.", "Failures come with a root-cause explanation, not just a red X."]} footer={<>Already have an account? <Link to="/signin" className="font-medium text-foreground underline underline-offset-4">Sign in</Link></>}>
      <AnimatePresence mode="wait" initial={false}>
        {state === "done" ? <motion.div key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg border border-border bg-card p-6 text-center" role="status"><motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }} className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-5 w-5" strokeWidth={3} /></motion.span><h2 className="mt-4 font-mono text-base font-bold text-foreground">Check your inbox</h2><p className="mt-2 text-sm text-muted-foreground">We sent a verification link to {form.email}.</p><Button asChild className="mt-5 w-full font-mono text-xs font-bold"><Link to="/dashboard">Open your workspace <ArrowRight className="h-4 w-4" /></Link></Button></motion.div> :
          <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><SocialButtons action="Sign up" /><div className="my-6 flex items-center gap-3"><span className="h-px flex-1 bg-border" /><span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">or email</span><span className="h-px flex-1 bg-border" /></div><form onSubmit={onSubmit} className="space-y-4"><div className="space-y-2"><Label htmlFor="name">Full name</Label><Input id="name" autoComplete="name" placeholder="Ada Lovelace" required value={form.name} onChange={(event) => { setForm({ ...form, name: event.target.value }); setState("idle"); }} /></div><div className="space-y-2"><Label htmlFor="email">Work email</Label><Input id="email" type="email" autoComplete="email" placeholder="you@company.com" required value={form.email} onChange={(event) => { setForm({ ...form, email: event.target.value }); setState("idle"); }} /></div><div className="space-y-2"><Label htmlFor="password">Password</Label><div className="relative"><Input id="password" type={show ? "text" : "password"} autoComplete="new-password" placeholder="••••••••" className="pr-10" required value={form.password} onChange={(event) => { setForm({ ...form, password: event.target.value }); setState("idle"); }} /><button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div><div className="h-1 w-full overflow-hidden rounded-full bg-muted"><motion.div className="h-full bg-foreground" animate={{ width: `${strength}%` }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} /></div><ul className="flex flex-wrap gap-x-4 gap-y-1">{rules.map((rule) => { const ok = rule.test(form.password); return <li key={rule.label} className={`flex items-center gap-1.5 text-xs ${ok ? "text-foreground" : "text-muted-foreground"}`}><Check className={`h-3 w-3 ${ok ? "opacity-100" : "opacity-30"}`} strokeWidth={3} />{rule.label}</li>; })}</ul></div><label className="flex items-start gap-2 text-sm text-muted-foreground"><Checkbox id="terms" required checked={terms} onCheckedChange={(value) => setTerms(value === true)} className="mt-0.5" /><span>I agree to the terms of service and privacy policy.</span></label>{state === "error" && <p role="alert" className="text-sm text-destructive">{message}</p>}<Button type="submit" className="w-full font-mono text-xs font-bold" disabled={state === "loading"}>{state === "loading" ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating account…</> : <>Create account <ArrowRight className="h-4 w-4" /></>}</Button></form></motion.div>}
      </AnimatePresence>
    </AuthLayout>
  );
}
