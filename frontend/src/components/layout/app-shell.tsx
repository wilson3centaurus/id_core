import { AnimatePresence, motion } from "framer-motion";
import { BookOpenText, Heart, Home, IdCard, Images, PanelLeftClose, PanelLeftOpen, Settings2, Sheet, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const navItems = [
  { to: "/", label: "Dashboard", icon: Home },
  { to: "/setup", label: "ID Setup Engine", icon: IdCard },
  { to: "/portraits", label: "Portraits", icon: Images },
  { to: "/reports", label: "Report Book", icon: BookOpenText },
  { to: "/sports-sheets", label: "Sports Sheets", icon: Sheet },
  { to: "/students", label: "Students", icon: UsersRound },
  { to: "/images", label: "Images", icon: Images },
  { to: "/settings", label: "Settings", icon: Settings2 },
];

const SIDEBAR_KEY = "idCoreSidebarCollapsed";

export function AppShell() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "true");

  useEffect(() => {
    localStorage.setItem(SIDEBAR_KEY, String(collapsed));
  }, [collapsed]);

  return (
    <div className="min-h-screen bg-[#f5f7fb]">
      <div className="flex min-h-screen w-full gap-4 px-3 py-3 lg:px-4">
        <aside
          className={cn(
            "flex shrink-0 flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200",
            collapsed ? "w-[84px]" : "w-[250px]",
          )}
        >
          <div className="mb-5 flex items-start justify-between gap-2">
            <div className={cn("min-w-0", collapsed && "hidden")}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-emerald-700">IDCore</p>
              <h1 className="font-display text-[24px] font-semibold tracking-tight text-slate-950">IDCore Studio</h1>
              <p className="mt-1 text-xs text-slate-500">School card operations</p>
            </div>
            <div className={cn("flex w-full justify-end", !collapsed && "pt-1")}>
              <Button variant="outline" size="sm" className="h-9 w-9 rounded-lg px-0" onClick={() => setCollapsed((current) => !current)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
                {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <nav className="grid gap-1">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 transition",
                    "hover:bg-slate-50 hover:text-slate-950",
                    isActive && "bg-emerald-700 text-white shadow-sm hover:bg-emerald-700 hover:text-white",
                    collapsed && "justify-center px-0",
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed ? <span className="truncate">{label}</span> : null}
              </NavLink>
            ))}
          </nav>

          {!collapsed ? (
            <div className="mt-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Workspace</p>
              <p className="mt-2 text-sm font-medium text-slate-900">PNG-first student ID production</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Manage student records, align the template once, and export clean print-ready PNG cards.</p>
            </div>
          ) : null}
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="min-h-[calc(100vh-5rem)] flex-1"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
          <footer className="mt-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex flex-wrap items-center justify-center gap-2 text-center font-medium">
              <span>Courtesy of Robokorda Africa</span>
              <span className="text-slate-300">|</span>
              <span className="inline-flex items-center gap-1.5">
                made with
                <Heart className="h-3.5 w-3.5 fill-emerald-600 text-emerald-600" />
                Rusununguko ZIMFEP High School
              </span>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
