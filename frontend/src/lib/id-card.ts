import type { IdLayout, StudentDbRecord } from "@/lib/types";

export const CARD_WIDTH = 1050;
export const CARD_HEIGHT = 650;

function sanitizePart(value: string, fallback: string) {
  const cleaned = value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

export function buildStudentPngFilename(student: StudentDbRecord) {
  const classPart = sanitizePart(student.class_name === "Not assigned" ? "NO_CLASS" : student.class_name, "NO_CLASS");
  const namePart = sanitizePart(student.student_name, "STUDENT");
  return `${classPart}_${namePart}.png`;
}

async function loadCanvasImage(src: string) {
  if (src.startsWith("data:") || src.startsWith("blob:")) {
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Could not load image from ${src.slice(0, 40)}...`));
      image.src = src;
    });
  }

  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load image resource: ${src}`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);

  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Could not decode image resource: ${src}`));
      image.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function renderStudentIdCard(args: {
  baseImageUrl: string;
  student: StudentDbRecord;
  layout: IdLayout;
  apiBaseUrl: string;
}) {
  const { baseImageUrl, student, layout, apiBaseUrl } = args;
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas is not available.");
  }

  const baseImage = await loadCanvasImage(baseImageUrl);
  context.drawImage(baseImage, 0, 0, CARD_WIDTH, CARD_HEIGHT);

  if (student.photo_url) {
    const photo = await loadCanvasImage(`${apiBaseUrl}${student.photo_url}`);
    const slot = layout.photo;
    const radius = Math.min(slot.width, slot.height) / 2;
    const fitScale = Math.max(slot.width / photo.naturalWidth, slot.height / photo.naturalHeight) * slot.zoom;
    const drawWidth = photo.naturalWidth * fitScale;
    const drawHeight = photo.naturalHeight * fitScale;
    const drawX = slot.x + (slot.width - drawWidth) / 2 + (slot.offset_x / 100) * slot.width;
    const drawY = slot.y + (slot.height - drawHeight) / 2 + (slot.offset_y / 100) * slot.height;

    context.save();
    context.beginPath();
    context.arc(slot.x + slot.width / 2, slot.y + slot.height / 2, radius - 2, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = slot.background_color || "#F8FAFC";
    context.fillRect(slot.x, slot.y, slot.width, slot.height);
    context.drawImage(photo, drawX, drawY, drawWidth, drawHeight);
    context.restore();
  } else {
    const slot = layout.photo;
    const radius = Math.min(slot.width, slot.height) / 2;
    context.save();
    context.beginPath();
    context.arc(slot.x + slot.width / 2, slot.y + slot.height / 2, radius - 2, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = slot.background_color || "#F8FAFC";
    context.fillRect(slot.x, slot.y, slot.width, slot.height);
    context.restore();
  }

  context.textBaseline = "top";
  (["name", "id_number", "dob"] as const).forEach((key) => {
    const box = layout[key];
    const value = key === "name" ? student.student_name : key === "id_number" ? student.id_number : student.dob;
    context.fillStyle = "#111111";
    context.font = `${box.font_size ?? 25}px Georgia, 'Times New Roman', serif`;
    context.fillText(value || "", box.x, box.y, box.width);
  });
  context.fillStyle = "#04733A";
  context.font = `italic ${layout.validity.font_size ?? 22}px Georgia, 'Times New Roman', serif`;
  context.fillText(student.validity || "", layout.validity.x, layout.validity.y, layout.validity.width);

  return canvas;
}

export async function downloadStudentIdCard(args: {
  baseImageUrl: string;
  student: StudentDbRecord;
  layout: IdLayout;
  apiBaseUrl: string;
}) {
  const canvas = await renderStudentIdCard(args);
  const link = document.createElement("a");
  link.download = buildStudentPngFilename(args.student);
  link.href = canvas.toDataURL("image/png");
  link.click();
}
