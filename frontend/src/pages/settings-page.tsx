import { useEffect, useMemo, useState } from "react";
import { ImageUp, Plus, Save, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppToast } from "@/components/providers/toast-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import type { ClassRecord } from "@/lib/types";

const DEFAULT_BASE_IMAGE = "templates/assets/rusununguko-reference.png";

export function SettingsPage() {
  const { pushToast } = useAppToast();
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [editingClass, setEditingClass] = useState<{ id?: string; name: string; validity: string; color: string }>({
    name: "",
    validity: "2026-2027",
    color: "#04733A",
  });
  const [backgroundFile, setBackgroundFile] = useState<File | null>(null);
  const [activeBaseImage, setActiveBaseImage] = useState(() => localStorage.getItem("idCoreBaseImage") ?? DEFAULT_BASE_IMAGE);
  const [status, setStatus] = useState("");

  const sessionBasePreview = sessionStorage.getItem("idCoreBaseImagePreview");
  const basePreviewUrl =
    sessionBasePreview ??
    (activeBaseImage.startsWith("blob:") || activeBaseImage.startsWith("data:") ? activeBaseImage : `${api.baseUrl}/${activeBaseImage}`);
  const activeBaseImageName = activeBaseImage.split("/").slice(-1)[0] ?? activeBaseImage;

  function refresh() {
    api
      .listClasses()
      .then(setClasses)
      .catch((error) => {
        const message = error instanceof Error ? error.message : "Could not load class presets.";
        setStatus(message);
        pushToast({ variant: "error", title: "Could not load settings", description: message });
      });
  }

  useEffect(() => {
    refresh();
  }, []);

  const presetCount = useMemo(() => classes.filter((classItem) => classItem.id !== "not_assigned").length, [classes]);
  const notAssignedCount = classes.find((classItem) => classItem.id === "not_assigned")?.student_count ?? 0;

  async function uploadBackground() {
    if (!backgroundFile) {
      setStatus("Choose a PNG background first.");
      pushToast({ variant: "info", title: "Image needed", description: "Choose a PNG or JPG base image first." });
      return;
    }
    try {
      const result = await api.uploadBackground(backgroundFile);
      if (result.file_name) {
        localStorage.setItem("idCoreBaseImage", result.file_name);
        sessionStorage.removeItem("idCoreBaseImagePreview");
        setActiveBaseImage(result.file_name);
      }
      setStatus(`${result.message}: ${result.file_name}`);
      pushToast({ variant: "success", title: "Base image updated", description: `${result.file_name} is now active.` });
    } catch (error) {
      const reader = new FileReader();
      reader.onload = () => {
        const previewValue = typeof reader.result === "string" ? reader.result : "";
        if (previewValue) {
          sessionStorage.setItem("idCoreBaseImagePreview", previewValue);
          setActiveBaseImage(`${backgroundFile.name} (session preview)`);
          setStatus(`${error instanceof Error ? error.message : "Upload failed."} Using the selected image locally for this browser session.`);
          pushToast({
            variant: "info",
            title: "Using local preview",
            description: "Upload failed, but the selected image is being used in this browser session.",
          });
        } else {
          setStatus(error instanceof Error ? error.message : "Upload failed.");
          pushToast({ variant: "error", title: "Upload failed", description: error instanceof Error ? error.message : "Upload failed." });
        }
      };
      reader.readAsDataURL(backgroundFile);
    }
  }

  async function saveClass() {
    if (!editingClass.name.trim()) {
      setStatus("Class name is required.");
      pushToast({ variant: "info", title: "Class name required", description: "Enter a class name before saving the preset." });
      return;
    }
    try {
      const record = await api.saveClass(editingClass);
      setEditingClass({ id: record.id, name: record.name, validity: record.validity, color: record.color });
      setStatus("Class preset saved.");
      refresh();
      pushToast({ variant: "success", title: "Class preset saved", description: `${record.name} is ready to use.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save the class preset.";
      setStatus(message);
      pushToast({ variant: "error", title: "Save failed", description: message });
    }
  }

  async function deleteClass(classId: string) {
    try {
      await api.deleteClass(classId);
      setEditingClass({ name: "", validity: "2026-2027", color: "#04733A" });
      setStatus("Class deleted. Students moved to Not assigned.");
      refresh();
      pushToast({ variant: "success", title: "Class deleted", description: "Students were moved to Not assigned." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not delete the class.";
      setStatus(message);
      pushToast({ variant: "error", title: "Delete failed", description: message });
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">Settings</p>
        <h2 className="mt-2 font-display text-[30px] font-semibold tracking-tight text-slate-950">Production defaults</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">
          Maintain the active card base image and the class presets that automatically fill validity periods during student entry.
        </p>
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Base image</p>
            <p className="mt-2 text-lg font-semibold text-slate-950">{activeBaseImageName}</p>
            <p className="mt-1 text-xs text-slate-500">Used by preview and PNG export.</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Class presets</p>
            <p className="mt-2 text-lg font-semibold text-slate-950">{presetCount}</p>
            <p className="mt-1 text-xs text-slate-500">Named classes with saved validity defaults.</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Not assigned</p>
            <p className="mt-2 text-lg font-semibold text-slate-950">{notAssignedCount}</p>
            <p className="mt-1 text-xs text-slate-500">Students still waiting for class assignment.</p>
          </CardContent>
        </Card>
      </section>

      <div className="grid gap-4 xl:grid-cols-[0.9fr,1.1fr]">
        <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <CardHeader className="p-4 pb-0">
            <CardTitle className="text-base font-semibold text-slate-950">ID base image</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
              <div className="aspect-[1050/650] w-full bg-white">
                <img src={basePreviewUrl} alt="Active ID base preview" className="h-full w-full object-contain" />
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr),auto]">
              <Input type="file" accept="image/png,image/jpeg" className="h-11 rounded-lg text-sm" onChange={(event) => setBackgroundFile(event.target.files?.[0] ?? null)} />
              <Button className="gap-2 rounded-lg" onClick={() => void uploadBackground()}>
                <ImageUp className="h-4 w-4" />
                Upload base image
              </Button>
            </div>
            {status ? <p className="text-sm text-slate-500">{status}</p> : null}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <CardHeader className="flex-row items-center justify-between p-4 pb-0">
            <CardTitle className="text-base font-semibold text-slate-950">Class presets</CardTitle>
            <Button variant="outline" size="sm" className="gap-2 rounded-lg" onClick={() => setEditingClass({ name: "", validity: "2026-2027", color: "#04733A" })}>
              <Plus className="h-4 w-4" />
              New preset
            </Button>
          </CardHeader>
          <CardContent className="grid gap-4 p-4 lg:grid-cols-[0.88fr,1.12fr]">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="class-name">Class name</Label>
                  <Input
                    id="class-name"
                    className="h-11 rounded-lg text-sm"
                    placeholder="Form 1 A / GREEN / APPLE"
                    value={editingClass.name}
                    onChange={(event) => setEditingClass((current) => ({ ...current, name: event.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="class-validity">Default validity</Label>
                  <Input
                    id="class-validity"
                    className="h-11 rounded-lg text-sm"
                    value={editingClass.validity}
                    onChange={(event) => setEditingClass((current) => ({ ...current, validity: event.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="class-color">Color</Label>
                  <div className="grid grid-cols-[56px,minmax(0,1fr)] gap-2">
                    <Input
                      id="class-color"
                      type="color"
                      className="h-11 rounded-lg border border-slate-200 p-1"
                      value={editingClass.color}
                      onChange={(event) => setEditingClass((current) => ({ ...current, color: event.target.value }))}
                    />
                    <Input className="h-11 rounded-lg text-sm" value={editingClass.color} onChange={(event) => setEditingClass((current) => ({ ...current, color: event.target.value }))} />
                  </div>
                </div>
                <Button className="w-full gap-2 rounded-lg" onClick={() => void saveClass()}>
                  <Save className="h-4 w-4" />
                  Save preset
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              {classes.map((classItem) => (
                <div key={classItem.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3">
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => classItem.id !== "not_assigned" && setEditingClass({ id: classItem.id, name: classItem.name, validity: classItem.validity, color: classItem.color })}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full border border-slate-200" style={{ backgroundColor: classItem.color }} />
                      <span className="truncate font-medium text-slate-900">{classItem.name}</span>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {classItem.validity || "No default validity"} · {classItem.student_count} students
                    </p>
                  </button>
                  {classItem.id !== "not_assigned" ? (
                    <button type="button" className="icon-button" onClick={() => void deleteClass(classItem.id)} aria-label={`Delete ${classItem.name}`}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
