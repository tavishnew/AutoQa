import { Check, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ApiError, api } from "@/lib/api";
import { AuthLayout } from "@/components/site/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const token = params.get("token");
    if (!token) { setState("error"); setMessage("This reset link is missing its token."); return; }
    setState("loading");
    try {
      await api("/api/auth/reset-password", { method: "POST", body: { token, password } });
      setState("success");
      setMessage("Your password has been reset. You can now sign in.");
    } catch (error) { setState("error"); setMessage(error instanceof ApiError ? error.message : "Could not reset your password."); }
  }

  return <AuthLayout eyebrow="Account recovery" title="Set a new password" subtitle="Use a new, unique password to protect your AutoQA workspace." highlights={["Passwords must contain 8 characters, an uppercase letter, and a number.", "Reset links expire after one hour.", "Previous password reset links are invalidated automatically."]} footer={<>Return to <Link to="/signin" className="font-medium underline underline-offset-4">sign in</Link>.</>}><form onSubmit={submit} className="space-y-4">{state === "success" ? <div className="rounded-lg border border-border bg-card p-6 text-center" role="status"><span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-5 w-5" /></span><p className="mt-4 text-sm text-muted-foreground">{message}</p><Button asChild className="mt-5 w-full"><Link to="/signin">Sign in</Link></Button></div> : <><div className="space-y-2"><Label htmlFor="new-password">New password</Label><Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(event) => { setPassword(event.target.value); setState("idle"); }} required placeholder="••••••••" /></div>{state === "error" && <p role="alert" className="text-sm text-destructive">{message}</p>}<Button type="submit" disabled={state === "loading"} className="w-full font-mono text-xs font-bold">{state === "loading" ? <><Loader2 className="h-4 w-4 animate-spin" /> Updating password…</> : "Reset password"}</Button></>}</form></AuthLayout>;
}
