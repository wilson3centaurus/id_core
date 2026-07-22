import { createBrowserRouter, RouterProvider } from "react-router-dom";

import { AppShell } from "@/components/layout/app-shell";
import { DashboardOverviewPage } from "@/pages/dashboard-overview";
import { IdSetupPage } from "@/pages/id-setup-page";
import { ImagesPage } from "@/pages/images-page";
import { ReportBookPage } from "@/pages/report-book-page";
import { SettingsPage } from "@/pages/settings-page";
import { StudentsUploadPage } from "@/pages/students-upload";


const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <DashboardOverviewPage /> },
      { path: "setup", element: <IdSetupPage /> },
      { path: "reports", element: <ReportBookPage /> },
      { path: "students", element: <StudentsUploadPage /> },
      { path: "images", element: <ImagesPage /> },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
]);


export default function App() {
  return <RouterProvider router={router} />;
}
