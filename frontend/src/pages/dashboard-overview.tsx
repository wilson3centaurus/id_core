import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, FolderKanban, ImageOff, ImageUp, Layers3, Printer, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { ClassRecord, DashboardStats, GeneratedFile } from "@/lib/types";
import { formatPercentage } from "@/lib/utils";

type DashboardState = {
  stats: DashboardStats | null;
  outputs: GeneratedFile[];
  classes: ClassRecord[];
};

const quickActions = [
  { to: "/students", label: "Manage students" },
  { to: "/setup", label: "Open ID setup" },
  { to: "/settings", label: "Edit settings" },
];

export function DashboardOverviewPage() {
  const [state, setState] = useState<DashboardState>({ stats: null, outputs: [], classes: [] });

  useEffect(() => {
    Promise.all([api.getDashboardStats(), api.listOutputs(), api.listClasses()])
      .then(([stats, outputs, classes]) => {
        setState({ stats, outputs: outputs.slice(0, 6), classes });
      })
      .catch(console.error);
  }, []);

  const classPresets = useMemo(() => state.classes.filter((classItem) => classItem.id !== "not_assigned"), [state.classes]);
  const readiness = state.stats?.total_students ? (state.stats.students_with_photos / state.stats.total_students) * 100 : 0;
  const activeBaseImage = localStorage.getItem("idCoreBaseImage") ?? "templates/assets/rusununguko-reference.png";
  const activeBaseImageName = activeBaseImage.split("/").slice(-1)[0] ?? activeBaseImage;

  const topMetrics = [
    {
      label: "Students",
      value: state.stats?.total_students ?? "--",
      detail: `${state.classes.find((item) => item.id === "not_assigned")?.student_count ?? 0} not assigned`,
      icon: UsersRound,
    },
    {
      label: "Photo ready",
      value: state.stats?.students_with_photos ?? "--",
      detail: `${formatPercentage(readiness)} coverage`,
      icon: CheckCircle2,
    },
    {
      label: "Missing images",
      value: state.stats?.students_without_photos ?? "--",
      detail: "Need portrait capture",
      icon: ImageOff,
    },
    {
      label: "Class presets",
      value: classPresets.length,
      detail: "Validity defaults ready",
      icon: Layers3,
    },
    {
      label: "PNG outputs",
      value: state.stats?.generated_cards ?? "--",
      detail: `${state.outputs.length} recent files`,
      icon: Printer,
    },
  ];

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">Dashboard</p>
            <h2 className="mt-2 font-display text-[30px] font-semibold tracking-tight text-slate-950">School ID operations</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">
              Keep student records clean, track photo readiness, and export print-ready PNG cards from one workspace.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {quickActions.map((action) => (
              <Link
                key={action.to}
                to={action.to}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:border-emerald-700 hover:text-emerald-800"
              >
                {action.label}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-3 xl:grid-cols-5">
        {topMetrics.map(({ label, value, detail, icon: Icon }) => (
          <Card key={label} className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <CardContent className="flex items-start justify-between p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
                <p className="mt-3 font-display text-[30px] font-semibold tracking-tight text-slate-950">{value}</p>
                <p className="mt-1 text-xs text-slate-500">{detail}</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
                <Icon className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.2fr,0.8fr]">
        <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <CardHeader className="p-4 pb-0">
            <CardTitle className="text-base font-semibold text-slate-950">Production readiness</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 p-4 md:grid-cols-[1.2fr,0.8fr]">
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">Photo coverage</p>
                  <p className="mt-2 font-display text-[34px] font-semibold tracking-tight text-slate-950">{formatPercentage(readiness)}</p>
                </div>
                <ImageUp className="h-5 w-5 text-emerald-700" />
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-emerald-100">
                <div className="h-full rounded-full bg-emerald-700" style={{ width: `${Math.max(readiness, 4)}%` }} />
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                <span>{state.stats?.students_with_photos ?? 0} with images</span>
                <span>{state.stats?.students_without_photos ?? 0} missing</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Base image</p>
                <p className="mt-2 text-sm font-medium text-slate-900">{activeBaseImageName}</p>
                <p className="mt-1 text-xs text-slate-500">Current template background for print preview and PNG export.</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Student folders</p>
                <p className="mt-2 text-sm font-medium text-slate-900">{state.stats?.photo_collections ?? 0} photo source locations tracked</p>
                <p className="mt-1 text-xs text-slate-500">{state.stats?.datasets ?? 0} uploaded dataset references available.</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <CardHeader className="p-4 pb-0">
            <CardTitle className="text-base font-semibold text-slate-950">Class summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 p-4">
            {state.classes.map((classItem) => (
              <div key={classItem.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{classItem.name}</p>
                  <p className="truncate text-xs text-slate-500">{classItem.validity || "No default validity"}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{classItem.student_count}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <CardHeader className="p-4 pb-0">
          <CardTitle className="text-base font-semibold text-slate-950">Recent PNG exports</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 p-4 md:grid-cols-2 xl:grid-cols-3">
          {state.outputs.length ? (
            state.outputs.map((output) => (
              <a
                key={output.url}
                href={`${api.baseUrl}${output.url}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-slate-200 bg-white p-4 text-sm transition hover:border-emerald-700"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{output.student_name || output.name}</p>
                    <p className="mt-1 truncate text-xs text-slate-500">{output.student_id || output.name}</p>
                  </div>
                  <FolderKanban className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                </div>
              </a>
            ))
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 p-5 text-sm text-slate-500">No PNG exports yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
