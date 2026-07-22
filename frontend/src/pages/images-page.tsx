import { useEffect, useMemo, useState } from "react";
import { ImageIcon, Link2, Search } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import type { ImageAssetRecord, StudentDbRecord } from "@/lib/types";

export function ImagesPage() {
  const { pushToast } = useAppToast();
  const [images, setImages] = useState<ImageAssetRecord[]>([]);
  const [students, setStudents] = useState<StudentDbRecord[]>([]);
  const [search, setSearch] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [status, setStatus] = useState("");

  function refresh() {
    Promise.all([api.listImageAssets(), api.listDbStudents()])
      .then(([imageList, studentList]) => {
        setImages(imageList);
        setStudents(studentList);
        if (!selectedStudentId && studentList.length) {
          setSelectedStudentId(studentList[0].id);
        }
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : "Could not load image library.";
        setStatus(message);
        pushToast({ variant: "error", title: "Could not load images", description: message });
      });
  }

  useEffect(() => {
    refresh();
  }, []);

  const filteredStudents = useMemo(() => {
    const term = studentSearch.trim().toLowerCase();
    if (!term) return students;
    return students.filter((student) => [student.student_name, student.class_name, student.id_number].some((value) => value.toLowerCase().includes(term)));
  }, [studentSearch, students]);

  const filteredImages = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return images;
    return images.filter((image) =>
      [image.student_name, image.class_name, image.original_filename, image.assigned_student_name, image.stored_filename].some((value) => value.toLowerCase().includes(term)),
    );
  }, [images, search]);

  async function assignImage(imageId: string) {
    if (!selectedStudentId) {
      setStatus("Choose a student before assigning an image.");
      return;
    }
    try {
      const student = await api.assignImageToStudent(imageId, selectedStudentId);
      setStatus(`Assigned image to ${student.student_name}.`);
      pushToast({ variant: "success", title: "Image assigned", description: `${student.student_name} now uses the selected image version.` });
      refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not assign the image.";
      setStatus(message);
      pushToast({ variant: "error", title: "Assignment failed", description: message });
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">Images</p>
        <h2 className="mt-2 font-display text-[30px] font-semibold tracking-tight text-slate-950">Image library</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">
          Every uploaded student photo stays here as a reusable version, even after a student switches to another image.
        </p>
      </section>

      <div className="grid gap-4 xl:grid-cols-[320px,minmax(0,1fr)]">
        <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <CardHeader className="p-4 pb-0">
            <CardTitle className="text-base font-semibold text-slate-950">Assign to student</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-4">
            <div className="space-y-2">
              <Label htmlFor="student-search">Find student</Label>
              <Input id="student-search" className="h-11 rounded-lg text-sm" placeholder="Search name, class, ID" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="student-select">Target student</Label>
              <select id="student-select" className="control-select h-11 rounded-lg text-sm" value={selectedStudentId} onChange={(event) => setSelectedStudentId(event.target.value)}>
                {filteredStudents.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.student_name} - {student.class_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Pick any archived photo version below, then assign it to the selected student. The old image stays preserved in the library.
            </div>
            {status ? <p className="text-sm text-slate-500">{status}</p> : null}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <CardHeader className="space-y-4 p-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <CardTitle className="text-base font-semibold text-slate-950">Archived image versions</CardTitle>
                <p className="mt-1 text-sm text-slate-500">{filteredImages.length} images in the searchable library</p>
              </div>
              <div className="relative w-full xl:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input className="h-11 rounded-lg pl-10 text-sm" placeholder="Search student, class, filename" value={search} onChange={(event) => setSearch(event.target.value)} />
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 p-4 pt-0 md:grid-cols-2 2xl:grid-cols-3">
            {filteredImages.map((image) => (
              <div key={image.id} className="rounded-2xl border border-slate-200 bg-white p-3">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                  <div className="aspect-[4/5] w-full">
                    {image.photo_url ? (
                      <img src={`${api.baseUrl}${image.photo_url}`} alt={image.student_name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-400">
                        <ImageIcon className="h-8 w-8" />
                      </div>
                    )}
                  </div>
                </div>
                <div className="mt-3 space-y-1">
                  <p className="truncate text-sm font-semibold text-slate-950">{image.student_name}</p>
                  <p className="truncate text-xs text-slate-500">{image.class_name} - version {image.version_number}</p>
                  <p className="truncate text-xs text-slate-500">{image.original_filename || image.stored_filename}</p>
                  <p className="text-xs text-slate-500">
                    {image.width}x{image.height} - {(image.file_size / 1024).toFixed(0)} KB
                  </p>
                  <p className="truncate text-xs text-slate-500">Assigned: {image.assigned_student_name || "Not currently assigned"}</p>
                </div>
                <Button className="mt-3 w-full gap-2 rounded-lg" onClick={() => void assignImage(image.id)}>
                  <Link2 className="h-4 w-4" />
                  Use on selected student
                </Button>
              </div>
            ))}
            {!filteredImages.length ? <p className="rounded-2xl border border-dashed border-slate-200 p-6 text-sm text-slate-500">No archived images found yet.</p> : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
