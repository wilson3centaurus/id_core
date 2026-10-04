import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { lazy, Suspense } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { DashboardOverviewPage } from "@/pages/dashboard-overview";
import { IdSetupPage } from "@/pages/id-setup-page";
import { ImagesPage } from "@/pages/images-page";
import { ReportBookPage } from "@/pages/report-book-page";
import { SettingsPage } from "@/pages/settings-page";
import { StudentsUploadPage } from "@/pages/students-upload";

const SportsSheetsPage = lazy(() => import("@/pages/sports-sheets-page").then((module) => ({ default: module.SportsSheetsPage })));
const PortraitsPage = lazy(() => import("@/pages/portraits-page").then((module) => ({ default: module.PortraitsPage })));

const sportsSheetsRoute = (
  <Suspense fallback={<div className="grid min-h-[60vh] place-items-center text-sm font-medium text-slate-500">Opening sports sheet workspace...</div>}>
    <SportsSheetsPage />
  </Suspense>
);

const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <DashboardOverviewPage /> },
      { path: "setup", element: <IdSetupPage /> },
      { path: "reports", element: <ReportBookPage /> },
      { path: "sports-sheets", element: sportsSheetsRoute },
      { path: "portraits", element: <Suspense fallback={<div className="p-6">Opening portraits…</div>}><PortraitsPage /></Suspense> },
      { path: "students", element: <StudentsUploadPage /> },
      { path: "images", element: <ImagesPage /> },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
]);


export default function App() {
  return <RouterProvider router={router} />;
}
