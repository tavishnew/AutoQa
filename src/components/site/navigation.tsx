import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Menu, Terminal, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink } from "@/lib/route-compat";

import { Button } from "@/components/ui/button";

const links = [
  { label: "Features", to: "/features" },
  { label: "Workflow", to: "/workflow" },
  { label: "Safety", to: "/safety" },
  { label: "Pricing", to: "/pricing" },
  { label: "Docs", to: "/docs" },
] as const;

export function Navigation() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 w-full border-b border-[#d5d0c4] bg-[#fffdf8]/95 text-[#0a1020] shadow-[0_12px_40px_rgba(10,16,32,.14)] backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="group flex items-center gap-3" aria-label="AutoQA home">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#c8df72] text-[#0a1020] shadow-[4px_4px_0_#6f82cf] transition-transform group-hover:-translate-y-0.5 group-hover:rotate-[-5deg]">
            <Terminal className="h-4 w-4" strokeWidth={2.7} />
          </span>
          <span className="font-display text-lg font-bold tracking-[-0.05em]">AutoQA<span className="text-[#c8df72]">/</span></span>
        </Link>

        <nav className="hidden items-center gap-1 rounded-full border border-[#d5d0c4] bg-[#f5f1e8] p-1 md:flex">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => isActive ? "relative rounded-full bg-[#c8df72] px-3 py-2 text-xs font-semibold text-[#0a1020]" : "relative rounded-full px-3 py-2 text-xs font-semibold text-[#687083] transition-colors hover:text-[#0a1020]"}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" className="hidden text-[#0a1020] hover:bg-[#e7e2d5] hover:text-[#c8df72] sm:inline-flex" asChild>
            <Link to="/signin">Sign in</Link>
          </Button>
          <Button size="sm" className="bg-[#c8df72] font-mono text-[11px] font-bold text-[#0a1020] shadow-[3px_3px_0_#6f82cf] hover:bg-[#d9e7a0]" asChild>
            <Link to="/signup">Get started <ArrowUpRight className="h-3.5 w-3.5" /></Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="text-[#0a1020] hover:bg-[#e7e2d5] md:hidden"
            aria-label="Toggle menu"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            className="overflow-hidden border-t border-[#d5d0c4] bg-[#f5f1e8] md:hidden"
          >
            <div className="grid gap-1 px-4 py-4 sm:px-6">
              {links.map((link, index) => (
                <motion.div key={link.to} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.035 }}>
                  <NavLink
                    to={link.to}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) => isActive ? "flex items-center justify-between rounded-xl bg-[#c8df72] px-4 py-3 text-sm font-semibold text-[#0a1020]" : "flex items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold text-[#687083] hover:bg-[#e7e2d5] hover:text-[#c8df72]"}
                  >
                    {link.label}<ArrowUpRight className="h-4 w-4" />
                  </NavLink>
                </motion.div>
              ))}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
