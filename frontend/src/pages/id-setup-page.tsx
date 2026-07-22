import { PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { Download, Grip, Pipette, Printer, Save, Search } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppToast } from "@/components/providers/toast-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { buildStudentPngFilename, CARD_HEIGHT, CARD_WIDTH, downloadStudentIdCard } from "@/lib/id-card";
import type { AppSettings, IdLayout, LayoutBox, StudentDbRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

const DEFAULT_BASE_TEMPLATE_PATH = "templates/assets/rusununguko-reference.png";
const LEGACY_BASE_IMAGE = localStorage.getItem("idCoreBaseImage") ?? DEFAULT_BASE_TEMPLATE_PATH;
const DEFAULT_REPORT_BASE_TEMPLATE_PATH = "templates/assets/report-book-reference.png";

const FIELD_LABELS: Record<LayoutKey, string> = {
  photo: "Photo",
  name: "Name",
  id_number: "ID number",
  dob: "D.O.B",
  validity: "Validity",
};

type LayoutKey = keyof IdLayout;
type DragState = {
  key: LayoutKey;
  startX: number;
  startY: number;
  originalX: number;
  originalY: number;
};

type EyeDropperResult = {
  sRGBHex: string;
};

type EyeDropperApi = {
  open: () => Promise<EyeDropperResult>;
};

function boxStyle(box: LayoutBox) {
  return {
    left: `${(box.x / CARD_WIDTH) * 100}%`,
    top: `${(box.y / CARD_HEIGHT) * 100}%`,
    width: `${(box.width / CARD_WIDTH) * 100}%`,
    height: `${(box.height / CARD_HEIGHT) * 100}%`,
  };
}

function fieldValue(student: StudentDbRecord | null, key: LayoutKey) {
  if (!student) return "";
  if (key === "name") return student.student_name;
  if (key === "id_number") return student.id_number;
  if (key === "dob") return student.dob;
  if (key === "validity") return student.validity;
  return "";
}

export function IdSetupPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useAppToast();
  const [students, setStudents] = useState<StudentDbRecord[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>({ base_image: LEGACY_BASE_IMAGE, report_base_image: DEFAULT_REPORT_BASE_TEMPLATE_PATH, not_assigned_validity: "2026-2029" });
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [layout, setLayout] = useState<IdLayout | null>(null);
  const [selectedBox, setSelectedBox] = useState<LayoutKey>("photo");
  const [query, setQuery] = useState("");
  const [drag, setDrag] = useState<DragState | null>(null);
  const [status, setStatus] = useState("");
  const previewRef = useRef<HTMLDivElement>(null);

  const requestedStudentId = searchParams.get("student");
  const baseTemplatePath = appSettings.base_image || DEFAULT_BASE_TEMPLATE_PATH;
  const baseTemplateUrl = `${api.baseUrl}/${baseTemplatePath}`;

  useEffect(() => {
    Promise.allSettled([api.listDbStudents(), api.getIdLayout(), api.getAppSettings()])
      .then((results) => {
        const studentsResult = results[0];
        const layoutResult = results[1];
        const settingsResult = results[2];

        if (studentsResult.status !== "fulfilled" || layoutResult.status !== "fulfilled") {
          throw new Error("Could not load setup data.");
        }

        const studentList = studentsResult.value;
        const savedLayout = layoutResult.value;
        const settings =
          settingsResult.status === "fulfilled"
            ? settingsResult.value
            : { base_image: LEGACY_BASE_IMAGE, report_base_image: DEFAULT_REPORT_BASE_TEMPLATE_PATH, not_assigned_validity: "2026-2029" };

        setStudents(studentList);
        setLayout(savedLayout);
        setAppSettings(settings);
        const preferredStudent = requestedStudentId && studentList.some((student) => student.id === requestedStudentId) ? requestedStudentId : studentList[0]?.id ?? "";
        setSelectedStudentId(preferredStudent);
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : "Could not load setup data.";
        setStatus(message);
        pushToast({ variant: "error", title: "Could not load setup", description: message });
      });
  }, [requestedStudentId]);

  const filteredStudents = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return students;
    return students.filter((student) => [student.student_name, student.id_number, student.class_name].some((value) => value.toLowerCase().includes(search)));
  }, [query, students]);

  const selectedStudent = students.find((student) => student.id === selectedStudentId) ?? null;
  const selectedLayoutBox = layout?.[selectedBox];

  function updateBox<K extends LayoutKey>(key: K, patch: Partial<IdLayout[K]>) {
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
    });
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    if (!drag || !previewRef.current) return;
    const rect = previewRef.current.getBoundingClientRect();
    const scaleX = CARD_WIDTH / rect.width;
    const scaleY = CARD_HEIGHT / rect.height;
    const box = layout?.[drag.key];
    if (!box) return;
    updateBox(drag.key, {
      x: Math.max(0, Math.min(CARD_WIDTH - box.width, drag.originalX + (event.clientX - drag.startX) * scaleX)),
      y: Math.max(0, Math.min(CARD_HEIGHT - box.height, drag.originalY + (event.clientY - drag.startY) * scaleY)),
    });
  }

  function updateSelected(field: keyof LayoutBox, value: number) {
    if (!selectedLayoutBox) return;
    updateBox(selectedBox, { [field]: value });
  }

  async function pickPhotoBackgroundColor() {
    if (!layout) return;
    const eyeDropper = (window as Window & { EyeDropper?: new () => EyeDropperApi }).EyeDropper;
    if (!eyeDropper) {
      setStatus("Eyedropper is not available in this browser. Use the color picker instead.");
      pushToast({ variant: "info", title: "Eyedropper unavailable", description: "Use the color picker instead in this browser." });
      return;
    }

    try {
      const picker = new eyeDropper();
      const result = await picker.open();
      updateBox("photo", { background_color: result.sRGBHex });
      setStatus(`Photo background color set to ${result.sRGBHex}.`);
      pushToast({ variant: "success", title: "Background color updated", description: `Photo container color changed to ${result.sRGBHex}.` });
    } catch {
      setStatus("Color pick cancelled.");
    }
  }

  async function saveLayout() {
    if (!layout) return;
    try {
      await api.saveIdLayout(layout);
      setStatus("Measurements saved. All students will use this layout.");
      pushToast({ variant: "success", title: "Layout saved", description: "These measurements will now apply to all students." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save the layout.";
      setStatus(message);
      pushToast({ variant: "error", title: "Layout save failed", description: message });
    }
  }

  async function exportPng() {
    if (!layout || !selectedStudent) {
      setStatus("Select a student first.");
      pushToast({ variant: "info", title: "Student needed", description: "Select a student before exporting a PNG." });
      return;
    }
    try {
      await downloadStudentIdCard({
        baseImageUrl: baseTemplateUrl,
        student: selectedStudent,
        layout,
        apiBaseUrl: api.baseUrl,
      });
      setStatus(`PNG exported as ${buildStudentPngFilename(selectedStudent)}.`);
      pushToast({ variant: "success", title: "PNG exported", description: `${buildStudentPngFilename(selectedStudent)} was prepared for download.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not export PNG.";
      setStatus(message);
      pushToast({ variant: "error", title: "PNG export failed", description: message });
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr),320px] 2xl:grid-cols-[minmax(0,1fr),360px]">
      <Card className="order-1 rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <CardHeader className="p-4">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">ID setup engine</p>
              <CardTitle className="mt-2 text-xl font-semibold text-slate-950">Print preview</CardTitle>
              <p className="mt-1 text-sm text-slate-500">Adjust one master layout, then reuse it for every student export.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-2 rounded-lg" onClick={() => void saveLayout()}>
                <Save className="h-4 w-4" />
                Save measurements
              </Button>
              <Button variant="outline" className="gap-2 rounded-lg" onClick={() => void exportPng()}>
                <Download className="h-4 w-4" />
                Export selected PNG
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 p-4 pt-0">
          <div className="preview-stage rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div
              ref={previewRef}
              className="id-card-preview mx-auto rounded-xl"
              style={{ backgroundImage: `url(${baseTemplateUrl})` }}
              onPointerMove={moveDrag}
              onPointerUp={() => setDrag(null)}
              onPointerCancel={() => setDrag(null)}
            >
              {layout ? (
                <>
                  <button type="button" className={cn("layout-photo-box", selectedBox === "photo" && "layout-selected")} style={boxStyle(layout.photo)} onPointerDown={(event) => startDrag(event, "photo")}>
                    <div className="layout-photo-fill" style={{ backgroundColor: layout.photo.background_color || "#F8FAFC" }} />
                    {selectedStudent?.photo_url ? (
                      <img
                        src={`${api.baseUrl}${selectedStudent.photo_url}`}
                        alt=""
                        style={{ transform: `translate(${layout.photo.offset_x}%, ${layout.photo.offset_y}%) scale(${layout.photo.zoom})` }}
                      />
                    ) : (
                      <span>No image</span>
                    )}
                  </button>
                  {(["name", "id_number", "dob", "validity"] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={cn("layout-text-box", key === "validity" && "layout-validity", selectedBox === key && "layout-selected")}
                      style={{ ...boxStyle(layout[key]), fontSize: `${(((layout[key].font_size ?? 24) / CARD_WIDTH) * 100).toFixed(3)}cqw` }}
                      onPointerDown={(event) => startDrag(event, key)}
                    >
                      {fieldValue(selectedStudent, key) || FIELD_LABELS[key]}
                    </button>
                  ))}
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
                {selectedBox !== "photo" ? (
                  <div className="space-y-2">
                    <Label>Font</Label>
                    <Input className="h-10 rounded-lg text-sm" type="number" value={Math.round(selectedLayoutBox.font_size ?? 24)} onChange={(event) => updateSelected("font_size", Number(event.target.value))} />
                  </div>
                ) : null}
                {selectedBox === "photo" && "zoom" in selectedLayoutBox ? (
                  <>
                    <div className="space-y-2 md:col-span-2 xl:col-span-2">
                      <Label>Background</Label>
                      <div className="photo-color-tools">
                        <input
                          aria-label="Photo background color"
                          className="color-input rounded-lg"
                          type="color"
                          value={selectedLayoutBox.background_color || "#F8FAFC"}
                          onChange={(event) => updateBox("photo", { background_color: event.target.value })}
                        />
                        <Input
                          className="h-10 rounded-lg text-sm"
                          value={selectedLayoutBox.background_color || "#F8FAFC"}
                          onChange={(event) => updateBox("photo", { background_color: event.target.value })}
                        />
                        <Button type="button" variant="outline" className="gap-2 rounded-lg" onClick={() => void pickPhotoBackgroundColor()}>
                          <Pipette className="h-4 w-4" />
                          Pick
                        </Button>
                      </div>
                    </div>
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
                  </>
                ) : null}
              </div>
            ) : null}

            <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
              <Printer className="h-4 w-4" />
              <span>Drag the photo or text fields directly on the preview for alignment.</span>
            </div>
            {status ? <p className="mt-3 text-sm text-slate-500">{status}</p> : null}
          </div>
        </CardContent>
      </Card>

      <Card className="order-2 rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:sticky xl:top-3 xl:h-[calc(100vh-1.5rem)]">
        <CardHeader className="p-4 pb-0">
          <CardTitle className="text-base font-semibold text-slate-950">Students</CardTitle>
        </CardHeader>
        <CardContent className="flex h-full flex-col gap-3 p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="h-11 rounded-lg pl-10 text-sm" placeholder="Search student" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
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
                  setSearchParams(student.id ? { student: student.id } : {});
                }}
              >
                <span className="block truncate text-sm font-semibold text-slate-950">{student.student_name || "Unnamed student"}</span>
                <span className="mt-1 block truncate text-xs text-slate-500">{student.class_name} · {student.id_number || "No ID"}</span>
              </button>
            ))}
            {!filteredStudents.length ? <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">Add students from the Students page first.</p> : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
