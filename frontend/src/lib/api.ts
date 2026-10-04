import type {
  AppSettings,
  ClassRecord,
  CloudSyncStatus,
  CsvImportResult,
  DashboardStats,
  DataSourceItem,
  DuplicateCandidate,
  GeneratedFile,
  IdLayout,
  ImageAssetRecord,
  JobStatus,
  PhotoSyncResult,
  ProcessedPhotoResponse,
  ReportLayout,
  StudentDbRecord,
  StudentRecord,
  StudentWriteResponse,
  TemplateConfig,
} from "@/lib/types";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.PROD ? "" : "http://localhost:8000");


async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`Could not reach the backend at ${API_BASE}. Start the FastAPI server and try again.`);
    }
    throw error;
  }
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || "Request failed");
  }
  return response.json() as Promise<T>;
}


export const api = {
  baseUrl: API_BASE,
  getAppSettings: () => request<AppSettings>("/api/records/app-settings"),
  saveAppSettings: (payload: { base_image?: string; report_base_image?: string; not_assigned_validity?: string }) =>
    request<AppSettings>("/api/records/app-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getSportsSheetDraft: <T>() => request<T>("/api/records/sports-sheet-draft"),
  saveSportsSheetDraft: <T>(payload: T) =>
    request<T>("/api/records/sports-sheet-draft", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getSportsCollaboration: <T>(workspaceId = "sports-default") =>
    request<T>(`/api/records/sports-collaboration?workspace_id=${encodeURIComponent(workspaceId)}`),
  acquireSportsFieldLock: <T>(payload: { workspace_id?: string; row_id: string; field: string; owner_id: string; owner_name: string }) =>
    request<T>("/api/records/sports-collaboration/locks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  releaseSportsFieldLock: (payload: { workspace_id?: string; row_id: string; field: string; owner_id: string; owner_name: string }) =>
    request<{ status: string }>("/api/records/sports-collaboration/locks/release", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  saveSportsField: <T>(payload: { workspace_id?: string; row_id: string; field: string; owner_id: string; owner_name: string; value: unknown }) =>
    request<T>("/api/records/sports-collaboration/field", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  addSportsRows: <T>(payload: { workspace_id?: string; owner_id: string; owner_name: string; count: number }) =>
    request<T>("/api/records/sports-collaboration/rows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  deleteSportsRow: <T>(payload: { workspace_id?: string; owner_id: string; row_id: string }) =>
    request<T>("/api/records/sports-collaboration/rows", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  saveSportsMeta: <T>(payload: { workspace_id?: string; owner_id: string; owner_name: string; layout?: unknown; settings?: unknown; default_club?: string }) =>
    request<T>("/api/records/sports-collaboration/meta", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getCloudSyncStatus: () => request<CloudSyncStatus>("/api/records/cloud-sync-status"),
  runCloudSyncNow: () => request<CloudSyncStatus>("/api/records/cloud-sync/run", { method: "POST" }),
  getDashboardStats: () => request<DashboardStats>("/api/dashboard/stats"),
  listClasses: () => request<ClassRecord[]>("/api/records/classes"),
  saveClass: (payload: { id?: string; name: string; validity: string; color: string }) =>
    request<ClassRecord>(payload.id ? `/api/records/classes/${payload.id}` : "/api/records/classes", {
      method: payload.id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: payload.name, validity: payload.validity, color: payload.color }),
    }),
  deleteClass: (classId: string) => request<{ status: string }>(`/api/records/classes/${classId}`, { method: "DELETE" }),
  listDbStudents: (classId?: string) => request<StudentDbRecord[]>(`/api/records/students${classId ? `?class_id=${encodeURIComponent(classId)}` : ""}`),
  listImageAssets: () => request<ImageAssetRecord[]>("/api/records/images"),
  assignImageToStudent: (imageId: string, studentId: string) =>
    request<StudentDbRecord>(`/api/records/images/${encodeURIComponent(imageId)}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ student_id: studentId }),
    }),
  deleteDbStudent: (studentId: string) => request<{ status: string }>(`/api/records/students/${studentId}`, { method: "DELETE" }),
  saveDbStudent: (payload: {
    id?: string;
    student_name?: string;
    dob?: string;
    id_number?: string;
    class_id?: string | null;
    validity?: string;
    comment?: string;
    photo_ref?: string;
    photo?: File | null;
  }) => {
    const formData = new FormData();
    formData.append("student_name", payload.student_name ?? "");
    formData.append("dob", payload.dob ?? "");
    formData.append("id_number", payload.id_number ?? "");
    formData.append("class_id", payload.class_id ?? "");
    formData.append("validity", payload.validity ?? "");
    formData.append("comment", payload.comment ?? "");
    formData.append("photo_ref", payload.photo_ref ?? "");
    if (payload.photo) {
      formData.append("photo", payload.photo);
    }
    return request<StudentWriteResponse>(payload.id ? `/api/records/students/${payload.id}` : "/api/records/students", {
      method: payload.id ? "PUT" : "POST",
      body: formData,
    });
  },
  findDuplicates: (studentName: string, idNumber = "", excludeId?: string) =>
    request<DuplicateCandidate[]>(
      `/api/records/duplicates?student_name=${encodeURIComponent(studentName)}&id_number=${encodeURIComponent(idNumber)}${excludeId ? `&exclude_id=${encodeURIComponent(excludeId)}` : ""}`,
    ),
  importDbStudentsCsv: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<CsvImportResult>("/api/records/students/import-csv", { method: "POST", body: formData });
  },
  syncStudentPhotos: (folderPath: string) =>
    request<PhotoSyncResult>("/api/records/students/sync-photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder_path: folderPath }),
    }),
  getIdLayout: () => request<IdLayout>("/api/records/layout"),
  saveIdLayout: (layout: IdLayout) =>
    request<IdLayout>("/api/records/layout", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(layout),
    }),
  getReportLayout: () => request<ReportLayout>("/api/records/report-layout"),
  saveReportLayout: (layout: ReportLayout) =>
    request<ReportLayout>("/api/records/report-layout", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(layout),
    }),
  listDatasets: () => request<DataSourceItem[]>("/api/uploads/datasets"),
  listStudents: (datasetId: string, photoCollectionId = "demo") =>
    request<StudentRecord[]>(`/api/uploads/datasets/${encodeURIComponent(datasetId)}/students?photo_collection_id=${encodeURIComponent(photoCollectionId)}`),
  listPhotoCollections: () => request<DataSourceItem[]>("/api/uploads/photo-collections"),
  listBackgrounds: () => request<DataSourceItem[]>("/api/uploads/backgrounds"),
  uploadStudents: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<{ message: string; file_name: string }>("/api/uploads/students", { method: "POST", body: formData });
  },
  uploadPhotos: async (collectionId: string, files: File[]) => {
    const formData = new FormData();
    formData.append("collection_id", collectionId);
    files.forEach((file) => formData.append("files", file));
    return request<{ message: string; collection_id: string }>("/api/uploads/photos", { method: "POST", body: formData });
  },
  uploadBackground: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<{ message: string; file_name: string }>("/api/uploads/background", { method: "POST", body: formData });
  },
  uploadReportPhotoCutout: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<ProcessedPhotoResponse>("/api/uploads/report-photo-cutout", { method: "POST", body: formData });
  },
  uploadSportsPhoto: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<ProcessedPhotoResponse>("/api/uploads/sports-photo", { method: "POST", body: formData });
  },
  importTemplate: async (payload: { file: File; templateName: string; templateId?: string; schoolId?: string }) => {
    const formData = new FormData();
    formData.append("file", payload.file);
    formData.append("template_name", payload.templateName);
    if (payload.templateId) {
      formData.append("template_id", payload.templateId);
    }
    if (payload.schoolId) {
      formData.append("school_id", payload.schoolId);
    }
    return request<{ message: string; file_name: string; template_id?: string }>("/api/templates/import", { method: "POST", body: formData });
  },
  listTemplates: () => request<TemplateConfig[]>("/api/templates"),
  getTemplate: (templateId: string) => request<TemplateConfig>(`/api/templates/${templateId}`),
  saveTemplate: (template: TemplateConfig) =>
    request<TemplateConfig>("/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(template),
    }),
  createGenerationJob: (payload: Record<string, unknown>) =>
    request<JobStatus>("/api/generation/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getGenerationJob: (jobId: string) => request<JobStatus>(`/api/generation/jobs/${jobId}`),
  listOutputs: () => request<GeneratedFile[]>("/api/generation/outputs"),
};
