import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ApiError, api } from "@/lib/api";
import { AuthLayout } from "@/components/site/auth-layout";
import { Button } from "@/components/ui/button";

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [state, setState] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("Verifying your email address…");

  useEffect(() => {
    const token = params.get("token");
    if (!token) { setState("error"); setMessage("This verification link is missing its token."); return; }
    void api("/api/auth/verify-email", { method: "POST", body: { token } })
      .then(() => { setState("success"); setMessage("Your email address has been verified."); })
      .catch((error) => { setState("error"); setMessage(error instanceof ApiError ? error.message : "Verification could not be completed."); });
  }, [params]);

  return <AuthLayout eyebrow="Account security" title="Verify your email" subtitle="We use verification to protect your workspace." highlights={["Verification links expire after 24 hours.", "You can request a new link from your workspace.", "Your session remains protected by an HTTP-only cookie."]} footer={<>Return to <Link to="/signin" className="font-medium underline underline-offset-4">sign in</Link>.</>}><div className="rounded-lg border border-border bg-card p-6 text-center" role={state === "error" ? "alert" : "status"}>{state === "loading" ? <Loader2 className="mx-auto h-7 w-7 animate-spin" /> : <span className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full ${state === "success" ? "bg-primary text-primary-foreground" : "bg-destructive/10 text-destructive"}`}><Check className="h-5 w-5" /></span>}<h2 className="mt-4 font-mono text-base font-bold text-foreground">{state === "success" ? "Verified" : state === "error" ? "Unable to verify" : "Checking link"}</h2><p className="mt-2 text-sm text-muted-foreground">{message}</p>{state !== "loading" && <Button asChild className="mt-5 w-full font-mono text-xs font-bold"><Link to={state === "success" ? "/dashboard" : "/signin"}>{state === "success" ? "Open workspace" : "Sign in"}</Link></Button>}</div></AuthLayout>;
}
