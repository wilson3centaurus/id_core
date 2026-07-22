import { ChangeEvent, ReactNode, useDeferredValue, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Download, Eye, FileSpreadsheet, ImageUp, Plus, RefreshCw, Save, Search, Trash2, UploadCloud, X } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppToast } from "@/components/providers/toast-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { downloadStudentIdCard } from "@/lib/id-card";
import type { AppSettings, ClassRecord, DuplicateCandidate, StudentDbRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

type StudentForm = {
  id?: string;
  student_name: string;
  dob: string;
  id_number: string;
  class_id: string;
  validity: string;
  comment: string;
  photo_ref: string;
  photo: File | null;
  photo_preview: string;
};

type ModalFrameProps = {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
};

const emptyForm: StudentForm = {
  student_name: "",
  dob: "",
  id_number: "",
  class_id: "not_assigned",
  validity: "",
  comment: "",
  photo_ref: "",
  photo: null,
  photo_preview: "",
};

const DEFAULT_BASE_TEMPLATE_PATH = "templates/assets/rusununguko-reference.png";
const LEGACY_BASE_IMAGE = localStorage.getItem("idCoreBaseImage") ?? DEFAULT_BASE_TEMPLATE_PATH;
const DEFAULT_REPORT_BASE_IMAGE = "templates/assets/report-book-reference.png";
const SAMPLE_CSV_URL = `${api.baseUrl}/configs/sample_students_db.csv`;

function cleanName(value: string) {
  return value.replace(/[^A-Za-z\s'-]/g, "").replace(/\s{2,}/g, " ");
}

function formatDob(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function formFromStudent(student: StudentDbRecord): StudentForm {
  return {
    id: student.id,
    student_name: student.student_name,
    dob: student.dob,
    id_number: student.id_number,
    class_id: student.class_id ?? "not_assigned",
    validity: student.validity,
    comment: student.comment,
    photo_ref: student.photo_ref,
    photo: null,
    photo_preview: student.photo_url ? `${api.baseUrl}${student.photo_url}` : "",
  };
}

function freshForm() {
  return { ...emptyForm };
}

function ModalFrame({ open, title, description, onClose, children }: ModalFrameProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-3 py-6 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-auto rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_rgba(15,23,42,0.18)]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-950">{title}</h3>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
          </div>
          <Button variant="outline" size="sm" className="h-9 w-9 rounded-lg px-0" onClick={onClose} aria-label="Close modal">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function StudentsUploadPage() {
  const navigate = useNavigate();
  const { pushToast } = useAppToast();
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>({ base_image: LEGACY_BASE_IMAGE, report_base_image: DEFAULT_REPORT_BASE_IMAGE, not_assigned_validity: "2026-2029" });
  const [students, setStudents] = useState<StudentDbRecord[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("all");
  const [sortBy, setSortBy] = useState<"name_asc" | "updated_desc">("name_asc");
  const [form, setForm] = useState<StudentForm>(freshForm());
  const [query, setQuery] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [photoSyncFolder, setPhotoSyncFolder] = useState("");
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [status, setStatus] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [isPhotoSyncModalOpen, setIsPhotoSyncModalOpen] = useState(false);
  const deferredQuery = useDeferredValue(query);

  const baseTemplatePath = appSettings.base_image || DEFAULT_BASE_TEMPLATE_PATH;
  const baseTemplateUrl = `${api.baseUrl}/${baseTemplatePath}`;

  function refresh() {
    Promise.allSettled([api.listClasses(), api.listDbStudents(), api.getAppSettings()])
      .then((results) => {
        const classesResult = results[0];
        const studentsResult = results[1];
        const settingsResult = results[2];

        if (classesResult.status !== "fulfilled" || studentsResult.status !== "fulfilled") {
          throw new Error("Could not load student records.");
        }

        const settings =
          settingsResult.status === "fulfilled"
            ? settingsResult.value
            : { base_image: LEGACY_BASE_IMAGE, report_base_image: DEFAULT_REPORT_BASE_IMAGE, not_assigned_validity: "2026-2029" };

        setClasses(classesResult.value);
        setStudents(studentsResult.value);
        setAppSettings(settings);
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : "Could not load student records.";
        setStatus(message);
        pushToast({ variant: "error", title: "Could not load students", description: message });
      });
  }

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    setSelectedStudentIds((current) => current.filter((studentId) => students.some((student) => student.id === studentId)));
  }, [students]);

  const totalStudents = useMemo(() => classes.reduce((sum, classItem) => sum + classItem.student_count, 0), [classes]);
  const classFilters = useMemo(
    () => [{ id: "all", name: "All students", student_count: totalStudents }, ...classes],
    [classes, totalStudents],
  );

  const filteredStudents = useMemo(() => {
    const search = deferredQuery.trim().toLowerCase();
    const matches = students.filter((student) => {
      const matchesClass =
        selectedClassId === "all" ||
        (selectedClassId === "not_assigned" ? !student.class_id : student.class_id === selectedClassId);
      const matchesSearch =
        !search || [student.student_name, student.id_number, student.dob, student.comment, student.photo_ref, student.class_name, student.validity].some((value) => value.toLowerCase().includes(search));
      return matchesClass && matchesSearch;
    });
    return [...matches].sort((left, right) => {
      if (sortBy === "updated_desc") {
        const rightUpdated = Date.parse(right.updated_at || "") || 0;
        const leftUpdated = Date.parse(left.updated_at || "") || 0;
        if (rightUpdated !== leftUpdated) {
          return rightUpdated - leftUpdated;
        }
      }
      return left.student_name.localeCompare(right.student_name, undefined, { sensitivity: "base" });
    });
  }, [deferredQuery, selectedClassId, sortBy, students]);

  function updateForm(field: keyof StudentForm, value: string) {
    if (field === "student_name") {
      value = cleanName(value);
    }
    if (field === "dob") {
      value = formatDob(value);
    }
    if (field === "class_id") {
      const selectedClass = classes.find((item) => item.id === value);
      setForm((current) => ({
        ...current,
        class_id: value,
        validity: selectedClass?.validity ?? "",
      }));
      return;
    }
    setForm((current) => ({ ...current, [field]: value }));
  }

  function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setForm((current) => ({
      ...current,
      photo: file,
      photo_preview: file ? URL.createObjectURL(file) : current.photo_preview,
    }));
  }

  function openNewStudentModal() {
    setForm(freshForm());
    setDuplicates([]);
    setIsStudentModalOpen(true);
  }

  function openEditStudentModal(student: StudentDbRecord) {
    setForm(formFromStudent(student));
    setDuplicates([]);
    setIsStudentModalOpen(true);
  }

  async function saveStudent() {
    try {
      const response = await api.saveDbStudent({
        id: form.id,
        student_name: form.student_name,
        dob: form.dob,
        id_number: form.id_number,
        class_id: form.class_id,
        validity: form.validity,
        comment: form.comment,
        photo_ref: form.photo_ref,
        photo: form.photo,
      });
      refresh();
      setDuplicates(response.duplicate_candidates);
      setIsStudentModalOpen(false);
      setForm(freshForm());
      const message = response.duplicate_candidates.length
        ? "Student saved. Possible duplicate matches are listed below for checking."
        : "Student saved and ready for the next entry.";
      setStatus(message);
      pushToast({
        variant: "success",
        title: form.id ? "Student updated" : "Student saved",
        description: response.duplicate_candidates.length ? "Saved successfully. Check the duplicate warnings below." : "The record was saved successfully.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save student.";
      setStatus(message);
      pushToast({ variant: "error", title: "Save failed", description: message });
    }
  }

  async function importCsv() {
    if (!csvFile) {
      setStatus("Choose a CSV or Excel file first.");
      pushToast({ variant: "info", title: "File needed", description: "Choose a CSV or Excel file before importing." });
      return;
    }
    try {
      const result = await api.importDbStudentsCsv(csvFile);
      const message = `Imported ${result.created}. Skipped ${result.skipped_duplicates} possible duplicates.${result.errors.length ? ` ${result.errors.length} rows need checking.` : ""}`;
      setStatus(message);
      setCsvFile(null);
      setIsCsvModalOpen(false);
      refresh();
      pushToast({
        variant: "success",
        title: "Import completed",
        description: result.errors.length ? `${result.created} students imported, with ${result.errors.length} rows needing review.` : `${result.created} students imported successfully.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not import the file.";
      setStatus(message);
      pushToast({ variant: "error", title: "Import failed", description: message });
    }
  }

  async function syncPhotosFromFolder() {
    if (!photoSyncFolder.trim()) {
      setStatus("Enter the folder where the camera photos are stored.");
      pushToast({ variant: "info", title: "Folder needed", description: "Paste the folder path that contains the student photos." });
      return;
    }
    try {
      const result = await api.syncStudentPhotos(photoSyncFolder.trim());
      const message = `Photo sync updated ${result.updated}. ${result.not_found.length} not found. ${result.skipped_without_ref} without photo numbers. ${result.skipped_existing} already had images.`;
      setStatus(message);
      setIsPhotoSyncModalOpen(false);
      refresh();
      pushToast({
        variant: result.errors.length || result.not_found.length ? "info" : "success",
        title: "Photo sync complete",
        description: `${result.updated} student image${result.updated === 1 ? "" : "s"} linked from the folder.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not sync photos.";
      setStatus(message);
      pushToast({ variant: "error", title: "Photo sync failed", description: message });
    }
  }

  async function downloadStudentPng(student: StudentDbRecord) {
    try {
      const layout = await api.getIdLayout();
      await downloadStudentIdCard({
        baseImageUrl: baseTemplateUrl,
        student,
        layout,
        apiBaseUrl: api.baseUrl,
      });
      setStatus("PNG downloaded.");
      pushToast({ variant: "success", title: "PNG downloaded", description: `${student.student_name || "Student"} ID export started.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not export PNG.";
      setStatus(message);
      pushToast({ variant: "error", title: "PNG export failed", description: message });
    }
  }

  function toggleStudentSelection(studentId: string) {
    setSelectedStudentIds((current) => (current.includes(studentId) ? current.filter((item) => item !== studentId) : [...current, studentId]));
  }

  function toggleVisibleSelection() {
    const visibleIds = filteredStudents.map((student) => student.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((studentId) => selectedStudentIds.includes(studentId));
    setSelectedStudentIds((current) => {
      if (allVisibleSelected) {
        return current.filter((studentId) => !visibleIds.includes(studentId));
      }
      return Array.from(new Set([...current, ...visibleIds]));
    });
  }

  async function deleteStudent(student: StudentDbRecord) {
    if (!window.confirm(`Delete ${student.student_name || "this student"}?`)) {
      return;
    }
    try {
      await api.deleteDbStudent(student.id);
      setSelectedStudentIds((current) => current.filter((item) => item !== student.id));
      if (form.id === student.id) {
        setForm(freshForm());
      }
      setStatus(`${student.student_name || "Student"} deleted.`);
      refresh();
      pushToast({ variant: "success", title: "Student deleted", description: `${student.student_name || "Student"} was removed.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not delete the student.";
      setStatus(message);
      pushToast({ variant: "error", title: "Delete failed", description: message });
    }
  }

  async function deleteSelectedStudents() {
    const selectedRows = students.filter((student) => selectedStudentIds.includes(student.id));
    if (!selectedRows.length) {
      setStatus("Tick students first.");
      pushToast({ variant: "info", title: "No students selected", description: "Tick one or more students before deleting." });
      return;
    }
    if (!window.confirm(`Delete ${selectedRows.length} selected student${selectedRows.length === 1 ? "" : "s"}?`)) {
      return;
    }
    try {
      await Promise.all(selectedRows.map((student) => api.deleteDbStudent(student.id)));
      setSelectedStudentIds([]);
      if (form.id && selectedRows.some((student) => student.id === form.id)) {
        setForm(freshForm());
      }
      setStatus(`${selectedRows.length} student${selectedRows.length === 1 ? "" : "s"} deleted.`);
      refresh();
      pushToast({ variant: "success", title: "Students deleted", description: `${selectedRows.length} record${selectedRows.length === 1 ? "" : "s"} removed.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not delete the selected students.";
      setStatus(message);
      pushToast({ variant: "error", title: "Bulk delete failed", description: message });
    }
  }

  async function downloadSelectedPngs() {
    const selectedRows = students.filter((student) => selectedStudentIds.includes(student.id));
    if (!selectedRows.length) {
      setStatus("Tick students first.");
      pushToast({ variant: "info", title: "No students selected", description: "Tick one or more students before exporting PNGs." });
      return;
    }
    try {
      const layout = await api.getIdLayout();
      for (const student of selectedRows) {
        await downloadStudentIdCard({
          baseImageUrl: baseTemplateUrl,
          student,
          layout,
          apiBaseUrl: api.baseUrl,
        });
        await new Promise((resolve) => window.setTimeout(resolve, 180));
      }
      setStatus(`Started ${selectedRows.length} PNG download${selectedRows.length === 1 ? "" : "s"}.`);
      pushToast({ variant: "success", title: "PNG downloads started", description: `${selectedRows.length} student ID export${selectedRows.length === 1 ? "" : "s"} started.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not export PNGs.";
      setStatus(message);
      pushToast({ variant: "error", title: "Bulk export failed", description: message });
    }
  }

  const visibleIds = filteredStudents.map((student) => student.id);
  const visibleSelectedCount = visibleIds.filter((studentId) => selectedStudentIds.includes(studentId)).length;
  const allVisibleSelected = visibleIds.length > 0 && visibleSelectedCount === visibleIds.length;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">Students</p>
            <h2 className="mt-2 font-display text-[30px] font-semibold tracking-tight text-slate-950">Student record workspace</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">
              Search, maintain, preview, export, and bulk-manage student ID records from one operational list.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="gap-2 rounded-lg" onClick={openNewStudentModal}>
              <Plus className="h-4 w-4" />
              Add student
            </Button>
            <Button variant="outline" className="gap-2 rounded-lg" onClick={() => setIsCsvModalOpen(true)}>
              <UploadCloud className="h-4 w-4" />
              Bulk CSV
            </Button>
            <Button variant="outline" className="gap-2 rounded-lg" onClick={() => setIsPhotoSyncModalOpen(true)}>
              <RefreshCw className="h-4 w-4" />
              Resync images
            </Button>
          </div>
        </div>
      </section>

      <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <CardHeader className="space-y-4 p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <CardTitle className="text-base font-semibold text-slate-950">All students</CardTitle>
              <p className="mt-1 text-sm text-slate-500">{filteredStudents.length} visible · {students.length} total records</p>
            </div>
            <div className="flex w-full flex-col gap-3 xl:max-w-2xl xl:flex-row xl:items-center xl:justify-end">
              <div className="relative w-full xl:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input className="h-11 rounded-lg pl-10 text-sm" placeholder="Search name, ID, DOB, class, comment" value={query} onChange={(event) => setQuery(event.target.value)} />
              </div>
              <select
                className="control-select h-11 min-w-[220px] rounded-lg text-sm"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as "name_asc" | "updated_desc")}
                aria-label="Sort students"
              >
                <option value="name_asc">Sort: Name A-Z</option>
                <option value="updated_desc">Sort: Latest updated</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {classFilters.map((classItem) => (
              <button
                key={classItem.id}
                type="button"
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-medium transition",
                  selectedClassId === classItem.id ? "border-emerald-700 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-600 hover:border-emerald-700 hover:text-slate-900",
                )}
                onClick={() => setSelectedClassId(classItem.id)}
              >
                <span>{classItem.name}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{classItem.student_count}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 lg:flex-row lg:items-center lg:justify-between">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={allVisibleSelected} onChange={toggleVisibleSelection} />
              {allVisibleSelected ? "Clear visible selection" : "Select visible students"}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-slate-500">{selectedStudentIds.length} selected</span>
              <Button variant="outline" size="sm" className="gap-2 rounded-lg" onClick={() => void downloadSelectedPngs()}>
                <Download className="h-4 w-4" />
                Selected PNGs
              </Button>
              <Button variant="outline" size="sm" className="gap-2 rounded-lg border-red-200 text-red-700 hover:bg-red-50" onClick={() => void deleteSelectedStudents()}>
                <Trash2 className="h-4 w-4" />
                Delete selected
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3 p-4 pt-0">
          {filteredStudents.length ? (
            filteredStudents.map((student) => (
              <div
                key={student.id}
                className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-emerald-700 xl:grid-cols-[28px,56px,minmax(0,1.5fr),120px,140px,210px]"
              >
                <div className="flex items-start pt-1">
                  <input type="checkbox" checked={selectedStudentIds.includes(student.id)} onChange={() => toggleStudentSelection(student.id)} />
                </div>

                <button type="button" className="student-photo-wrap h-14 w-14 rounded-xl" onClick={() => openEditStudentModal(student)}>
                  {student.photo_url ? <img src={`${api.baseUrl}${student.photo_url}`} alt="" className="rounded-xl" /> : <span>No image</span>}
                </button>

                <button type="button" className="min-w-0 text-left" onClick={() => openEditStudentModal(student)}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate text-sm font-semibold text-slate-950">{student.student_name || "Unnamed student"}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{student.class_name}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{student.id_number || "No ID"} · {student.dob || "No DOB"}</p>
                  <p className="mt-1 text-xs text-slate-500">Photo no: {student.photo_ref || "Not set"}</p>
                  <p className="mt-1 truncate text-xs text-slate-500">{student.comment || "No comment"}</p>
                </button>

                <div className="text-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Validity</p>
                  <p className="mt-2 text-slate-900">{student.validity || "Not set"}</p>
                </div>

                <div className="text-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Image</p>
                  <p className="mt-2 text-slate-900">{student.photo_url ? "Available" : "Missing"}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                  <Button variant="outline" size="sm" className="gap-2 rounded-lg" onClick={() => navigate(`/setup?student=${encodeURIComponent(student.id)}`)}>
                    <Eye className="h-3 w-3" />
                    Preview
                  </Button>
                  <Button variant="outline" size="sm" className="gap-2 rounded-lg" onClick={() => void downloadStudentPng(student)}>
                    <Download className="h-2 w-2" />
                    PNG
                  </Button>
                  <Button variant="outline" size="sm" className="gap-2 rounded-lg border-red-200 text-red-700 hover:bg-red-50" onClick={() => void deleteStudent(student)}>
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </Button>
                </div>
              </div>
            ))
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-200 p-6 text-sm text-slate-500">No students match this filter yet.</p>
          )}

          {duplicates.length ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <p className="mb-2 flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4" />
                Possible duplicates to check
              </p>
              <div className="space-y-1 text-xs">
                {duplicates.map((item) => (
                  <p key={item.id}>
                    {item.student_name} · {item.id_number || "No ID"} · {Math.round(item.score * 100)}%
                  </p>
                ))}
              </div>
            </div>
          ) : null}

          {status ? <p className="text-sm text-slate-500">{status}</p> : null}
        </CardContent>
      </Card>

      <ModalFrame
        open={isStudentModalOpen}
        title={form.id ? "Edit student" : "Add student"}
        description="Keep the entry compact: name, dates, class, validity, comment, and portrait all fit in one clean form."
        onClose={() => setIsStudentModalOpen(false)}
      >
        <div className="grid gap-5 lg:grid-cols-[1.15fr,1.15fr,260px]">
          <div className="space-y-4 lg:col-span-2">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="student-name">Name</Label>
                <Input id="student-name" className="h-11 rounded-lg text-sm" value={form.student_name} onChange={(event) => updateForm("student_name", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dob">D.O.B</Label>
                <Input id="dob" className="h-11 rounded-lg text-sm" placeholder="28/03/2003" value={form.dob} onChange={(event) => updateForm("dob", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="id-number">ID number</Label>
                <Input id="id-number" className="h-11 rounded-lg text-sm" value={form.id_number} onChange={(event) => updateForm("id_number", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="photo-ref">Photo number</Label>
                <Input id="photo-ref" className="h-11 rounded-lg text-sm" placeholder="5297 or IMG_5297.JPG" value={form.photo_ref} onChange={(event) => updateForm("photo_ref", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="class">Class</Label>
                <select id="class" className="control-select h-11 rounded-lg text-sm" value={form.class_id} onChange={(event) => updateForm("class_id", event.target.value)}>
                  {classes.map((classItem) => (
                    <option key={classItem.id} value={classItem.id}>
                      {classItem.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="validity">Validity</Label>
                <Input id="validity" className="h-11 rounded-lg text-sm" value={form.validity} onChange={(event) => updateForm("validity", event.target.value)} />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="comment">Comment</Label>
                <Textarea id="comment" className="min-h-28 rounded-lg text-sm" value={form.comment} onChange={(event) => updateForm("comment", event.target.value)} />
              </div>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Portrait</p>
              <div className="mt-3 flex aspect-[4/5] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {form.photo_preview ? <img src={form.photo_preview} alt="" className="h-full w-full object-cover" /> : <span className="text-sm text-slate-400">No image selected</span>}
              </div>
            </div>
            <label className="upload-control h-11 rounded-lg text-sm">
              <ImageUp className="h-4 w-4" />
              <span>{form.photo_preview ? "Replace picture" : "Add picture"}</span>
              <input type="file" accept="image/*" className="sr-only" onChange={handlePhoto} />
            </label>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 rounded-lg" onClick={() => setIsStudentModalOpen(false)}>
                Cancel
              </Button>
              <Button className="flex-1 gap-2 rounded-lg" onClick={() => void saveStudent()}>
                <Save className="h-4 w-4" />
                Save
              </Button>
            </div>
          </div>
        </div>
      </ModalFrame>

      <ModalFrame
        open={isCsvModalOpen}
        title="Bulk import"
        description="Import student records in bulk from CSV or Excel, or download the sample file format first."
        onClose={() => setIsCsvModalOpen(false)}
      >
        <div className="grid gap-4 lg:grid-cols-[1.2fr,0.8fr]">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="space-y-2">
              <Label htmlFor="bulk-file">CSV or Excel file</Label>
              <Input id="bulk-file" type="file" accept=".csv,.xlsx,.xls" className="h-11 rounded-lg text-sm" onChange={(event) => setCsvFile(event.target.files?.[0] ?? null)} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-2 rounded-lg" onClick={() => void importCsv()}>
                <FileSpreadsheet className="h-4 w-4" />
                Import to database
              </Button>
              <a className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:border-emerald-700" href={SAMPLE_CSV_URL} download>
                <Download className="h-4 w-4" />
                Sample CSV
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Expected columns</p>
            <div className="mt-3 space-y-2 text-sm text-slate-600">
              <p>`student name`</p>
              <p>`DOB`</p>
              <p>`ID number`</p>
              <p>`class`</p>
              <p>`validity`</p>
              <p>`image filename/path`</p>
              <p>`photo number`</p>
              <p>`comment`</p>
            </div>
          </div>
        </div>
      </ModalFrame>

      <ModalFrame
        open={isPhotoSyncModalOpen}
        title="Resync camera images"
        description="Paste the folder that contains the camera photos. IDCore will match each student's photo number, copy the file into uploads, and leave students with existing pictures untouched."
        onClose={() => setIsPhotoSyncModalOpen(false)}
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="photo-sync-folder">Photo folder path</Label>
            <Input
              id="photo-sync-folder"
              className="h-11 rounded-lg text-sm"
              placeholder="C:\Users\XO\Desktop\RUSUNUNGUKO\student_id_cards_images"
              value={photoSyncFolder}
              onChange={(event) => setPhotoSyncFolder(event.target.value)}
            />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            <p>Examples that will match photo number `5297`: `5297.JPG`, `IMG_5297.JPG`, or `IMG-5297.png`.</p>
            <p className="mt-2">Only students without a saved picture are updated, so this is safe to run again after copying a new camera folder.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="rounded-lg" onClick={() => setIsPhotoSyncModalOpen(false)}>
              Cancel
            </Button>
            <Button className="gap-2 rounded-lg" onClick={() => void syncPhotosFromFolder()}>
              <RefreshCw className="h-4 w-4" />
              Sync images
            </Button>
          </div>
        </div>
      </ModalFrame>
    </div>
  );
}
