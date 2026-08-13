import { createFileRoute, Link } from "@/lib/route-compat";
import { AnimatePresence, motion } from "motion/react";
import { Eye, EyeOff, Loader2, LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError, api } from "@/lib/api";
import { AuthLayout, SocialButtons } from "@/components/site/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

export const Route = createFileRoute("/signin")({ component: SignInPage });

function SignInPage() {
  const navigate = useNavigate();
  const [show, setShow] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!email.includes("@") || !password) {
      setMessage("Enter your email and password.");
      setState("error");
      return;
    }
    setState("loading");
    setMessage("");
    try {
      await api("/api/auth/login", { method: "POST", body: { email, password, remember } });
      navigate("/dashboard", { replace: true });
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Sign-in failed. Please try again.");
      setState("error");
    }
  }

  async function onForgotPassword() {
    if (!email.includes("@")) {
      setMessage("Enter your work email first, then request a password reset.");
      setState("error");
      return;
    }
    setState("loading");
    try {
      await api("/api/auth/forgot-password", { method: "POST", body: { email } });
      setMessage("If an account exists for this email, a reset link has been sent.");
      setState("idle");
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Could not request a password reset.");
      setState("error");
    }
  }

  return (
    <AuthLayout eyebrow="Welcome back" title="Sign in to AutoQA" subtitle="Pick up where your last run left off." highlights={["Resume suites, triage failures and re-run flaky specs.", "Every run stays local-first — your source never leaves your machine.", "Single workspace for browser, API and regression coverage."]} footer={<>New to AutoQA? <Link to="/signup" className="font-medium text-foreground underline underline-offset-4">Create an account</Link></>}>
      <SocialButtons action="Continue" />
      <div className="my-6 flex items-center gap-3"><span className="h-px flex-1 bg-border" /><span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">or email</span><span className="h-px flex-1 bg-border" /></div>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-2"><Label htmlFor="email">Work email</Label><Input id="email" type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={(event) => { setEmail(event.target.value); setState("idle"); setMessage(""); }} /></div>
        <div className="space-y-2"><div className="flex items-center justify-between"><Label htmlFor="password">Password</Label><button type="button" onClick={onForgotPassword} disabled={state === "loading"} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Forgot?</button></div><div className="relative"><Input id="password" type={show ? "text" : "password"} autoComplete="current-password" placeholder="••••••••" className="pr-10" value={password} onChange={(event) => { setPassword(event.target.value); setState("idle"); setMessage(""); }} /><button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground"><Checkbox id="remember" checked={remember} onCheckedChange={(value) => setRemember(value === true)} />Keep me signed in for 30 days</label>
        <AnimatePresence initial={false}>{message ? <motion.p role={state === "error" ? "alert" : "status"} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className={`text-sm ${state === "error" ? "text-destructive" : "text-muted-foreground"}`}>{message}</motion.p> : null}</AnimatePresence>
        <Button type="submit" className="w-full font-mono text-xs font-bold" disabled={state === "loading"}>{state === "loading" ? <><Loader2 className="h-4 w-4 animate-spin" /> Signing in…</> : <><LogIn className="h-4 w-4" /> Sign in</>}</Button>
      </form>
      <p className="mt-6 text-center text-xs text-muted-foreground">Prefer the CLI? Run <code className="text-foreground">autoqa login</code> in your terminal.</p>
    </AuthLayout>
  );
}
