import { BrowserRouter, Route as RouterRoute, Routes } from "react-router-dom";

import { Route as HomeRoute } from "@/routes/index";
import { Route as DashboardRoute } from "@/routes/dashboard";
import { Route as SignInRoute } from "@/routes/signin";
import { Route as SignUpRoute } from "@/routes/signup";
import { Route as FeaturesRoute } from "@/routes/features";
import { Route as WorkflowRoute } from "@/routes/workflow";
import { Route as SafetyRoute } from "@/routes/safety";
import { Route as DocsRoute } from "@/routes/docs";
import { VerifyEmailPage } from "@/routes/verify-email";
import { ResetPasswordPage } from "@/routes/reset-password";
import { InvitationPage } from "@/routes/invitations";

function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f1e8] px-4">
      <div className="max-w-md text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-[.2em] text-[#496cff]">404 / route missing</p>
        <h1 className="mt-4 font-display text-7xl font-bold tracking-[-.08em] text-[#0a1020]">Not found.</h1>
        <p className="mt-4 text-sm text-[#687083]">This route is not part of the current AutoQA workspace.</p>
        <a href="/" className="mt-7 inline-flex rounded-xl bg-[#d7ff4f] px-5 py-3 font-mono text-xs font-bold text-[#0a1020] shadow-[4px_4px_0_#496cff]">Return home</a>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <RouterRoute path="/" element={<HomeRoute.component />} />
        <RouterRoute path="/dashboard" element={<DashboardRoute.component />} />
        <RouterRoute path="/signin" element={<SignInRoute.component />} />
        <RouterRoute path="/signup" element={<SignUpRoute.component />} />
        <RouterRoute path="/features" element={<FeaturesRoute.component />} />
        <RouterRoute path="/workflow" element={<WorkflowRoute.component />} />
        <RouterRoute path="/safety" element={<SafetyRoute.component />} />
        <RouterRoute path="/docs" element={<DocsRoute.component />} />
        <RouterRoute path="/verify-email" element={<VerifyEmailPage />} />
        <RouterRoute path="/reset-password" element={<ResetPasswordPage />} />
        <RouterRoute path="/invitations" element={<InvitationPage />} />
        <RouterRoute path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
