import { PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { Download, Grip, ImageUp, Save, Search, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppToast } from "@/components/providers/toast-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { buildReportPngFilename, downloadStudentReportBook, getReportCurvePoints, reportClipPath, REPORT_HEIGHT, REPORT_WIDTH } from "@/lib/report-book";
import type { AppSettings, LayoutBox, ReportLayout, StudentDbRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

const DEFAULT_REPORT_BASE_TEMPLATE_PATH = "templates/assets/report-book-reference.png";
const LEGACY_REPORT_BASE_IMAGE = localStorage.getItem("idCoreReportBaseImage") ?? DEFAULT_REPORT_BASE_TEMPLATE_PATH;

type LayoutKey = keyof ReportLayout;
type ResizeHandle = "nw" | "ne" | "sw" | "se";
type DragState = {
  key: LayoutKey;
  startX: number;
  startY: number;
  originalX: number;
  originalY: number;
  originalWidth: number;
  originalHeight: number;
  mode: "move" | "resize" | "curve";
  handle?: ResizeHandle;
  curvePointIndex?: number;
};

const FIELD_LABELS: Record<LayoutKey, string> = {
  photo: "Photo",
  name: "Student name",
};

function boxStyle(box: LayoutBox) {
  return {
    left: `${(box.x / REPORT_WIDTH) * 100}%`,
    top: `${(box.y / REPORT_HEIGHT) * 100}%`,
    width: `${(box.width / REPORT_WIDTH) * 100}%`,
    height: `${(box.height / REPORT_HEIGHT) * 100}%`,
  };
}

export function ReportBookPage() {
  const { pushToast } = useAppToast();
  const [students, setStudents] = useState<StudentDbRecord[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    base_image: "templates/assets/rusununguko-reference.png",
    report_base_image: LEGACY_REPORT_BASE_IMAGE,
    not_assigned_validity: "2026-2029",
  });
  const [layout, setLayout] = useState<ReportLayout | null>(null);
  const [selectedBox, setSelectedBox] = useState<LayoutKey>("photo");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualPhotoUrl, setManualPhotoUrl] = useState<string | null>(null);
  const [manualPhotoName, setManualPhotoName] = useState("");
  const [query, setQuery] = useState("");
  const [drag, setDrag] = useState<DragState | null>(null);
  const [status, setStatus] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [backgroundFile, setBackgroundFile] = useState<File | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.allSettled([api.listDbStudents(), api.getReportLayout(), api.getAppSettings()])
      .then((results) => {
        const studentsResult = results[0];
        const layoutResult = results[1];
        const settingsResult = results[2];
        if (studentsResult.status !== "fulfilled" || layoutResult.status !== "fulfilled") {
          throw new Error("Could not load report setup.");
        }
        const settings =
          settingsResult.status === "fulfilled"
            ? settingsResult.value
            : { base_image: "templates/assets/rusununguko-reference.png", report_base_image: LEGACY_REPORT_BASE_IMAGE, not_assigned_validity: "2026-2029" };
        setStudents(studentsResult.value);
        setLayout(layoutResult.value);
        setAppSettings(settings);
        setSelectedStudentId(studentsResult.value[0]?.id ?? "");
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : "Could not load report setup.";
        setStatus(message);
        pushToast({ variant: "error", title: "Could not load report book", description: message });
      });
  }, []);

  const baseTemplatePath = appSettings.report_base_image || DEFAULT_REPORT_BASE_TEMPLATE_PATH;
  const baseTemplateUrl = `${api.baseUrl}/${baseTemplatePath}`;
  const filteredStudents = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return students;
    return students.filter((student) => [student.student_name, student.id_number, student.class_name].some((value) => value.toLowerCase().includes(search)));
  }, [query, students]);
  const selectedStudent = students.find((student) => student.id === selectedStudentId) ?? null;
  const selectedLayoutBox = layout?.[selectedBox];
  const previewName = manualName.trim() || selectedStudent?.student_name || "";
  const previewPhotoUrl = manualPhotoUrl || selectedStudent?.photo_url || null;

  function updateBox<K extends LayoutKey>(key: K, patch: Partial<ReportLayout[K]>) {
    setLayout((current) => {
      if (!current) return current;
      return {
        ...current,
        [key]: { ...current[key], ...patch },
      };
    });
  }

  function startDrag(event: PointerEvent<HTMLElement>, key: LayoutKey) {
    if (!layout || !previewRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedBox(key);
    setDrag({
      key,
      startX: event.clientX,
      startY: event.clientY,
      originalX: layout[key].x,
      originalY: layout[key].y,
      originalWidth: layout[key].width,
      originalHeight: layout[key].height,
      mode: "move",
    });
  }

  function startResize(event: PointerEvent<HTMLSpanElement>, key: LayoutKey, handle: ResizeHandle) {
    if (!layout || !previewRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedBox(key);
    setDrag({
      key,
      startX: event.clientX,
      startY: event.clientY,
      originalX: layout[key].x,
      originalY: layout[key].y,
      originalWidth: layout[key].width,
      originalHeight: layout[key].height,
      mode: "resize",
      handle,
    });
  }

  function startCurvePointDrag(event: PointerEvent<HTMLSpanElement>, pointIndex: number) {
    if (!layout || !previewRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedBox("photo");
    setDrag({
      key: "photo",
      startX: event.clientX,
      startY: event.clientY,
      originalX: layout.photo.x,
      originalY: layout.photo.y,
      originalWidth: layout.photo.width,
      originalHeight: layout.photo.height,
      mode: "curve",
      curvePointIndex: pointIndex,
    });
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    if (!drag || !previewRef.current || !layout) return;
    const rect = previewRef.current.getBoundingClientRect();
    const scaleX = REPORT_WIDTH / rect.width;
    const scaleY = REPORT_HEIGHT / rect.height;
    const box = layout[drag.key];
    const deltaX = (event.clientX - drag.startX) * scaleX;
    const deltaY = (event.clientY - drag.startY) * scaleY;

    if (drag.mode === "move") {
      updateBox(drag.key, {
        x: Math.max(0, Math.min(REPORT_WIDTH - box.width, drag.originalX + deltaX)),
        y: Math.max(0, Math.min(REPORT_HEIGHT - box.height, drag.originalY + deltaY)),
      });
      return;
    }

    if (drag.mode === "curve" && drag.key === "photo" && drag.curvePointIndex !== undefined) {
      const relY = Math.max(45, Math.min(100, ((((event.clientY - rect.top) * scaleY) - layout.photo.y) / layout.photo.height) * 100));
      const curvePoints = getReportCurvePoints(layout.photo).map((point, index) =>
        index === drag.curvePointIndex ? { ...point, y: relY } : point,
      );
      updateBox("photo", { curve_points: curvePoints });
      return;
    }

    const minWidth = drag.key === "photo" ? 120 : 140;
    const minHeight = drag.key === "photo" ? 120 : 48;
    let nextX = drag.originalX;
    let nextY = drag.originalY;
    let nextWidth = drag.originalWidth;
    let nextHeight = drag.originalHeight;

    if (drag.handle?.includes("e")) {
      nextWidth = Math.max(minWidth, drag.originalWidth + deltaX);
    }
    if (drag.handle?.includes("s")) {
      nextHeight = Math.max(minHeight, drag.originalHeight + deltaY);
    }
    if (drag.handle?.includes("w")) {
      nextWidth = Math.max(minWidth, drag.originalWidth - deltaX);
      nextX = drag.originalX + (drag.originalWidth - nextWidth);
    }
    if (drag.handle?.includes("n")) {
      nextHeight = Math.max(minHeight, drag.originalHeight - deltaY);
      nextY = drag.originalY + (drag.originalHeight - nextHeight);
    }

    nextX = Math.max(0, Math.min(REPORT_WIDTH - nextWidth, nextX));
    nextY = Math.max(0, Math.min(REPORT_HEIGHT - nextHeight, nextY));

    if (nextX === 0 && drag.handle?.includes("w")) {
      nextWidth = drag.originalX + drag.originalWidth;
    }
    if (nextY === 0 && drag.handle?.includes("n")) {
      nextHeight = drag.originalY + drag.originalHeight;
    }
    if (nextX + nextWidth > REPORT_WIDTH) {
      nextWidth = REPORT_WIDTH - nextX;
    }
    if (nextY + nextHeight > REPORT_HEIGHT) {
      nextHeight = REPORT_HEIGHT - nextY;
    }

    updateBox(drag.key, {
      x: nextX,
      y: nextY,
      width: Math.max(minWidth, nextWidth),
      height: Math.max(minHeight, nextHeight),
    });
  }

  const photoClipPath = layout ? reportClipPath(layout.photo) : undefined;
  const curvePoints = layout ? getReportCurvePoints(layout.photo) : [];

  function updateSelected(field: keyof LayoutBox, value: number) {
    if (!selectedLayoutBox) return;
    updateBox(selectedBox, { [field]: value });
  }

  async function saveLayout() {
    if (!layout) return;
    try {
      await api.saveReportLayout(layout);
      setStatus("Report layout saved.");
      pushToast({ variant: "success", title: "Report layout saved", description: "These measurements will now apply to every report cover." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save report layout.";
      setStatus(message);
      pushToast({ variant: "error", title: "Save failed", description: message });
    }
  }

  async function uploadReportBase() {
    if (!backgroundFile) {
      pushToast({ variant: "info", title: "Base image needed", description: "Choose the report base image first." });
      return;
    }
    try {
      const result = await api.uploadBackground(backgroundFile);
      const settings = await api.saveAppSettings({ report_base_image: result.file_name });
      localStorage.setItem("idCoreReportBaseImage", result.file_name);
      setAppSettings(settings);
      setStatus(`Report base updated to ${result.file_name}.`);
      pushToast({ variant: "success", title: "Report base updated", description: `${result.file_name} is now active.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not upload the report base.";
      setStatus(message);
      pushToast({ variant: "error", title: "Upload failed", description: message });
    }
  }

  async function uploadCutoutPhoto(file: File | null) {
    if (!file) return;
    try {
      setPhotoBusy(true);
      const result = await api.uploadReportPhotoCutout(file);
      setManualPhotoUrl(result.photo_url);
      setManualPhotoName(file.name);
      setStatus("Background removed and report photo ready.");
      pushToast({ variant: "success", title: "Photo ready", description: "Background removed and placed into the report preview." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not remove the background from this photo.";
      setStatus(message);
      pushToast({ variant: "error", title: "Photo processing failed", description: message });
    } finally {
      setPhotoBusy(false);
    }
  }

  async function exportPng() {
    if (!layout || !previewName.trim()) {
      pushToast({ variant: "info", title: "Student name needed", description: "Choose a student or type the report name first." });
      return;
    }
    try {
      await downloadStudentReportBook({
        baseImageUrl: baseTemplateUrl,
        report: { student_name: previewName, photo_url: previewPhotoUrl },
        layout,
        apiBaseUrl: api.baseUrl,
      });
      setStatus(`Report exported as ${buildReportPngFilename(previewName)}.`);
      pushToast({ variant: "success", title: "Report exported", description: `${buildReportPngFilename(previewName)} was prepared for download.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not export the report PNG.";
      setStatus(message);
      pushToast({ variant: "error", title: "Export failed", description: message });
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr),340px] 2xl:grid-cols-[minmax(0,1fr),380px]">
      <Card className="order-1 rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <CardHeader className="p-4">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Report book</p>
              <CardTitle className="mt-2 text-xl font-semibold text-slate-950">Cover preview</CardTitle>
              <p className="mt-1 text-sm text-slate-500">Set one master report-cover layout, then reuse it with a student from the system or a manual name and photo.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-2 rounded-lg" onClick={() => void saveLayout()}>
                <Save className="h-4 w-4" />
                Save measurements
              </Button>
              <Button variant="outline" className="gap-2 rounded-lg" onClick={() => void exportPng()}>
                <Download className="h-4 w-4" />
                Export report PNG
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 p-4 pt-0">
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-[minmax(0,1fr),auto]">
            <Input type="file" accept="image/png,image/jpeg" className="h-11 rounded-lg text-sm" onChange={(event) => setBackgroundFile(event.target.files?.[0] ?? null)} />
            <Button variant="outline" className="gap-2 rounded-lg" onClick={() => void uploadReportBase()}>
              <ImageUp className="h-4 w-4" />
              Upload report base
            </Button>
          </div>

          <div className="preview-stage rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div
              ref={previewRef}
              className="report-book-preview mx-auto rounded-xl"
              style={{ backgroundImage: `url(${baseTemplateUrl})` }}
              onPointerMove={moveDrag}
              onPointerUp={() => setDrag(null)}
              onPointerCancel={() => setDrag(null)}
            >
              {layout ? (
                <>
                  <button
                    type="button"
                    className={cn("report-layout-photo-box", selectedBox === "photo" && "report-layout-photo-selected")}
                    style={boxStyle(layout.photo)}
                    onPointerDown={(event) => startDrag(event, "photo")}
                  >
                    <div className="report-photo-clip-shell" style={{ clipPath: photoClipPath }}>
                      {previewPhotoUrl ? (
                        <img
                          src={previewPhotoUrl.startsWith("blob:") || previewPhotoUrl.startsWith("data:") ? previewPhotoUrl : `${api.baseUrl}${previewPhotoUrl}`}
                          alt=""
                          style={{ transform: `translate(${layout.photo.offset_x}%, ${layout.photo.offset_y}%) scale(${layout.photo.zoom})` }}
                        />
                      ) : (
                        <span>No image</span>
                      )}
                    </div>
                    {selectedBox === "photo"
                      ? (["nw", "ne", "sw", "se"] as const).map((handle) => (
                          <span
                            key={handle}
                            className={cn("layout-resize-handle", `layout-resize-${handle}`)}
                            onPointerDown={(event) => startResize(event, "photo", handle)}
                          />
                        ))
                      : null}
                    {selectedBox === "photo"
                      ? curvePoints.map((point, index) => (
                          <span
                            key={`${point.x}-${index}`}
                            className="layout-slant-handle"
                            title={`Curve point ${index + 1}`}
                            style={{ left: `${point.x}%`, top: `${point.y}%` }}
                            onPointerDown={(event) => startCurvePointDrag(event, index)}
                          />
                        ))
                      : null}
                  </button>
                  <button
                    type="button"
                    className={cn("layout-text-box report-layout-text-box", selectedBox === "name" && "layout-selected")}
                    style={{ ...boxStyle(layout.name), fontSize: `${(((layout.name.font_size ?? 64) / REPORT_WIDTH) * 100).toFixed(3)}cqw` }}
                    onPointerDown={(event) => startDrag(event, "name")}
                  >
                    {previewName || "Student name"}
                  </button>
                </>
              ) : null}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap gap-2">
              {(Object.keys(FIELD_LABELS) as LayoutKey[]).map((key) => (
                <button key={key} type="button" className={cn("layout-tool rounded-lg", selectedBox === key && "layout-tool-active")} onClick={() => setSelectedBox(key)}>
                  <Grip className="h-4 w-4" />
                  {FIELD_LABELS[key]}
                </button>
              ))}
            </div>

            {selectedLayoutBox ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <div className="space-y-2">
                  <Label>X</Label>
                  <Input className="h-10 rounded-lg text-sm" type="number" value={Math.round(selectedLayoutBox.x)} onChange={(event) => updateSelected("x", Number(event.target.value))} />
                </div>
                <div className="space-y-2">
                  <Label>Y</Label>
                  <Input className="h-10 rounded-lg text-sm" type="number" value={Math.round(selectedLayoutBox.y)} onChange={(event) => updateSelected("y", Number(event.target.value))} />
                </div>
                <div className="space-y-2">
                  <Label>Width</Label>
                  <Input className="h-10 rounded-lg text-sm" type="number" value={Math.round(selectedLayoutBox.width)} onChange={(event) => updateSelected("width", Number(event.target.value))} />
                </div>
                <div className="space-y-2">
                  <Label>Height</Label>
                  <Input className="h-10 rounded-lg text-sm" type="number" value={Math.round(selectedLayoutBox.height)} onChange={(event) => updateSelected("height", Number(event.target.value))} />
                </div>
                {selectedBox === "name" ? (
                  <div className="space-y-2">
                    <Label>Font</Label>
                    <Input className="h-10 rounded-lg text-sm" type="number" value={Math.round(selectedLayoutBox.font_size ?? 64)} onChange={(event) => updateSelected("font_size", Number(event.target.value))} />
                  </div>
                ) : null}
                {selectedBox === "photo" && "zoom" in selectedLayoutBox ? (
                  <>
                    <div className="space-y-2">
                      <Label>Zoom</Label>
                      <Input className="h-10 rounded-lg text-sm" type="number" step="0.05" value={selectedLayoutBox.zoom} onChange={(event) => updateBox("photo", { zoom: Number(event.target.value) })} />
                    </div>
                    <div className="space-y-2">
                      <Label>Image X</Label>
                      <Input className="h-10 rounded-lg text-sm" type="number" value={Math.round(selectedLayoutBox.offset_x)} onChange={(event) => updateBox("photo", { offset_x: Number(event.target.value) })} />
                    </div>
                    <div className="space-y-2">
                      <Label>Image Y</Label>
                      <Input className="h-10 rounded-lg text-sm" type="number" value={Math.round(selectedLayoutBox.offset_y)} onChange={(event) => updateBox("photo", { offset_y: Number(event.target.value) })} />
                    </div>
                    <div className="space-y-2 md:col-span-2 xl:col-span-4">
                      <Label>Lower border curve</Label>
                      <p className="text-xs text-slate-500">Drag the seven yellow points on the photo edge to follow the top of the yellow cover border.</p>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            {status ? <p className="mt-3 text-sm text-slate-500">{status}</p> : null}
          </div>
        </CardContent>
      </Card>

      <Card className="order-2 rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:sticky xl:top-3 xl:h-[calc(100vh-1.5rem)]">
        <CardHeader className="p-4 pb-0">
          <CardTitle className="text-base font-semibold text-slate-950">Report details</CardTitle>
        </CardHeader>
        <CardContent className="flex h-full flex-col gap-4 p-4">
          <div className="space-y-2">
            <Label>Student name</Label>
            <Input className="h-11 rounded-lg text-sm" placeholder="Type a name or pick a student below" value={manualName} onChange={(event) => setManualName(event.target.value)} />
          </div>

          <div className="space-y-2">
            <Label>Report photo</Label>
            <Input type="file" accept="image/png,image/jpeg" className="h-11 rounded-lg text-sm" onChange={(event) => void uploadCutoutPhoto(event.target.files?.[0] ?? null)} />
            <p className="text-xs text-slate-500">
              {photoBusy
                ? "Removing photo background. This usually takes a few seconds."
                : manualPhotoName
                  ? `Using ${manualPhotoName}`
                  : "Upload a portrait and the app will try to remove the background automatically."}
            </p>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="h-11 rounded-lg pl-10 text-sm" placeholder="Search student" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            <button
              type="button"
              className={cn(
                "w-full rounded-2xl border px-3 py-3 text-left transition",
                !selectedStudentId ? "border-emerald-700 bg-emerald-50" : "border-slate-200 bg-white hover:border-emerald-700",
              )}
              onClick={() => setSelectedStudentId("")}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-950">
                <UserRound className="h-4 w-4" />
                Manual report only
              </span>
              <span className="mt-1 block text-xs text-slate-500">Use the typed name and uploaded cutout photo without linking to a student record.</span>
            </button>

            {filteredStudents.map((student) => (
              <button
                key={student.id}
                type="button"
                className={cn(
                  "w-full rounded-2xl border px-3 py-3 text-left transition",
                  selectedStudentId === student.id ? "border-emerald-700 bg-emerald-50" : "border-slate-200 bg-white hover:border-emerald-700",
                )}
                onClick={() => {
                  setSelectedStudentId(student.id);
                  if (!manualName.trim()) {
                    setManualName(student.student_name);
                  }
                }}
              >
                <span className="block truncate text-sm font-semibold text-slate-950">{student.student_name || "Unnamed student"}</span>
                <span className="mt-1 block truncate text-xs text-slate-500">{student.class_name} · {student.photo_url ? "Image available" : "No stored image"}</span>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
