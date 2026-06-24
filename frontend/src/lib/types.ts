export type TemplateField = {
  key: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  font_size: number;
  color: string;
  align: "left" | "center" | "right";
  font_family: string;
  uppercase: boolean;
};

export type TemplatePhoto = {
  x: number;
  y: number;
  width: number;
  height: number;
  shape: "rounded" | "circle" | "square";
  radius: number;
  fit: "cover" | "contain";
};

export type TemplateQr = {
  enabled: boolean;
  x: number;
  y: number;
  size: number;
};

export type TemplateConfig = {
  id: string;
  name: string;
  school_id: string;
  description: string;
  canvas_width: number;
  canvas_height: number;
  background_image: string;
  photo: TemplatePhoto;
  qr: TemplateQr;
  fields: TemplateField[];
  output_scale: number;
};

export type DataSourceItem = {
  id: string;
  label: string;
  path: string;
};

export type StudentRecord = {
  row_id: string;
  student_name: string;
  dob: string;
  id_number: string;
  validity: string;
  student_class: string;
  image_filename: string;
  has_photo: boolean;
  photo_url: string | null;
};

export type ClassRecord = {
  id: string;
  name: string;
  validity: string;
  color: string;
  student_count: number;
};

export type StudentDbRecord = {
  id: string;
  student_name: string;
  dob: string;
  id_number: string;
  class_id: string | null;
  class_name: string;
  validity: string;
  comment: string;
  photo_url: string | null;
  created_at: string;
  updated_at: string;
};

export type DuplicateCandidate = {
  id: string;
  student_name: string;
  id_number: string;
  dob: string;
  class_name: string;
  score: number;
};

export type StudentWriteResponse = {
  student: StudentDbRecord;
  duplicate_candidates: DuplicateCandidate[];
};

export type CsvImportResult = {
  created: number;
  skipped_duplicates: number;
  errors: string[];
};

export type LayoutBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  font_size?: number | null;
};

export type LayoutPhotoBox = LayoutBox & {
  zoom: number;
  offset_x: number;
  offset_y: number;
  background_color: string;
};

export type IdLayout = {
  photo: LayoutPhotoBox;
  name: LayoutBox;
  id_number: LayoutBox;
  dob: LayoutBox;
  validity: LayoutBox;
};

export type GeneratedFile = {
  name: string;
  url: string;
  student_name?: string;
  student_id?: string;
};

export type JobStatus = {
  id: string;
  state: "queued" | "running" | "completed" | "failed";
  progress: number;
  total: number;
  completed: number;
  message: string;
  zip_url?: string | null;
  outputs: GeneratedFile[];
  errors: string[];
};

export type DashboardStats = {
  datasets: number;
  photo_collections: number;
  templates: number;
  generated_cards: number;
  total_students: number;
  students_with_photos: number;
  students_without_photos: number;
  recent_jobs: JobStatus[];
};
