import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { ApiError, api } from "@/lib/api";
import { AuthLayout } from "@/components/site/auth-layout";
import { Button } from "@/components/ui/button";

type Invitation = { email: string; role: string; expiresAt: string; workspaceName: string };

export function InvitationPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [state, setState] = useState<"loading" | "idle" | "working" | "error">("loading");
  const [message, setMessage] = useState("");
  const token = params.get("token");

  useEffect(() => {
    if (!token) { setState("error"); setMessage("This invitation link is missing its token."); return; }
    void api<{ invitation: Invitation }>(`/api/invitations/${encodeURIComponent(token)}`)
      .then((response) => { setInvitation(response.invitation); setState("idle"); })
      .catch((error) => { setState("error"); setMessage(error instanceof ApiError ? error.message : "Could not load this invitation."); });
  }, [token]);

  async function accept() {
    if (!token) return;
    setState("working");
    try { await api(`/api/invitations/${encodeURIComponent(token)}/accept`, { method: "POST" }); navigate("/dashboard", { replace: true }); }
    catch (error) { if (error instanceof ApiError && error.status === 401) navigate(`/signin?next=${encodeURIComponent(`/invitations?token=${token}`)}`); else { setMessage(error instanceof Error ? error.message : "Could not accept the invitation."); setState("error"); } }
  }

  async function decline() {
    if (!token) return;
    setState("working");
    try { await api(`/api/invitations/${encodeURIComponent(token)}/decline`, { method: "POST" }); setMessage("Invitation declined."); setState("error"); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not decline the invitation."); setState("error"); }
  }

  return <AuthLayout eyebrow="Workspace invitation" title="Join an AutoQA workspace" subtitle="Review the workspace details before accepting access." highlights={["Workspace roles control the actions available to each member.", "Invitation tokens are stored only as secure hashes.", "Invitations expire automatically after seven days."]} footer={<>Need an account? <Link to="/signup" className="font-medium underline underline-offset-4">Create one first</Link>.</>}><div className="rounded-lg border border-border bg-card p-6 text-center" role={state === "error" ? "alert" : "status"}>{state === "loading" ? <Loader2 className="mx-auto h-7 w-7 animate-spin" /> : invitation ? <><span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-5 w-5" /></span><h2 className="mt-4 font-mono text-base font-bold">{invitation.workspaceName}</h2><p className="mt-2 text-sm text-muted-foreground">{invitation.email} has been invited as <strong>{invitation.role}</strong>.</p><div className="mt-5 grid gap-2 sm:grid-cols-2"><Button onClick={accept} disabled={state === "working"} className="font-mono text-xs">{state === "working" ? "Processing…" : "Accept invitation"}</Button><Button variant="outline" onClick={decline} disabled={state === "working"} className="font-mono text-xs">Decline</Button></div></> : <><h2 className="font-mono text-base font-bold">Invitation unavailable</h2><p className="mt-2 text-sm text-muted-foreground">{message}</p><Button asChild className="mt-5 w-full"><Link to="/signin">Sign in</Link></Button></>}</div></AuthLayout>;
}
