import type { ReportLayout } from "@/lib/types";

export const REPORT_WIDTH = 3257;
export const REPORT_HEIGHT = 2301;

type ReportPreviewRecord = {
  student_name: string;
  photo_url: string | null;
};

function sanitizePart(value: string, fallback: string) {
  const cleaned = value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

export function buildReportPngFilename(studentName: string) {
  return `REPORT_${sanitizePart(studentName, "STUDENT")}.png`;
}

type CurvePoint = { x: number; y: number };

const DEFAULT_REPORT_CURVE: CurvePoint[] = [
  { x: 0, y: 96 },
  { x: 16, y: 95 },
  { x: 33, y: 93 },
  { x: 50, y: 89 },
  { x: 67, y: 84 },
  { x: 84, y: 79 },
  { x: 100, y: 74 },
];

function clampPercent(value: number) {
  return Math.max(0, Math.min(100, value));
}

export function getReportCurvePoints(photo: ReportLayout["photo"]): CurvePoint[] {
  if (photo.curve_points && photo.curve_points.length >= 3) {
    return photo.curve_points.map((point) => ({ x: clampPercent(point.x), y: clampPercent(point.y) }));
  }

  const leftY = Number.isFinite(photo.slant_left_y) ? photo.slant_left_y : DEFAULT_REPORT_CURVE[0].y;
  const rightY = Number.isFinite(photo.slant_right_y) ? photo.slant_right_y : DEFAULT_REPORT_CURVE.at(-1)!.y;
  return DEFAULT_REPORT_CURVE.map((point) => ({
    x: point.x,
    y: clampPercent(leftY + (rightY - leftY) * (point.x / 100)),
  }));
}

function interpolateReportCurve(photo: ReportLayout["photo"], samplesPerSegment = 10): CurvePoint[] {
  const points = getReportCurvePoints(photo);
  const sampled: CurvePoint[] = [];

  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[Math.max(0, index - 1)];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[Math.min(points.length - 1, index + 2)];

    for (let sample = 0; sample < samplesPerSegment; sample += 1) {
      const t = sample / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const interpolate = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      sampled.push({
        x: clampPercent(interpolate(p0.x, p1.x, p2.x, p3.x)),
        y: clampPercent(interpolate(p0.y, p1.y, p2.y, p3.y)),
      });
    }
  }

  sampled.push(points.at(-1)!);
  return sampled;
}

function reportClipPath(photo: ReportLayout["photo"]) {
  const curve = interpolateReportCurve(photo);
  const lowerEdge = [...curve].reverse().map((point) => `${point.x.toFixed(2)}% ${point.y.toFixed(2)}%`);
  return `polygon(0% 0%, 100% 0%, ${lowerEdge.join(", ")})`;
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

export async function renderStudentReportBook(args: {
  baseImageUrl: string;
  report: ReportPreviewRecord;
  layout: ReportLayout;
  apiBaseUrl: string;
}) {
  const { baseImageUrl, report, layout, apiBaseUrl } = args;
  const canvas = document.createElement("canvas");
  canvas.width = REPORT_WIDTH;
  canvas.height = REPORT_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas is not available.");
  }

  const baseImage = await loadCanvasImage(baseImageUrl);
  context.drawImage(baseImage, 0, 0, REPORT_WIDTH, REPORT_HEIGHT);

  if (report.photo_url) {
    const photoSrc = report.photo_url.startsWith("data:") || report.photo_url.startsWith("blob:") ? report.photo_url : `${apiBaseUrl}${report.photo_url}`;
    const photo = await loadCanvasImage(photoSrc);
    const slot = layout.photo;
    const fitScale = Math.max(slot.width / photo.naturalWidth, slot.height / photo.naturalHeight) * slot.zoom;
    const drawWidth = photo.naturalWidth * fitScale;
    const drawHeight = photo.naturalHeight * fitScale;
    const drawX = slot.x + (slot.width - drawWidth) / 2 + (slot.offset_x / 100) * slot.width;
    const drawY = slot.y + (slot.height - drawHeight) / 2 + (slot.offset_y / 100) * slot.height;

    context.save();
    context.beginPath();
    context.moveTo(slot.x, slot.y);
    context.lineTo(slot.x + slot.width, slot.y);
    const curve = interpolateReportCurve(slot);
    for (let index = curve.length - 1; index >= 0; index -= 1) {
      const point = curve[index];
      context.lineTo(slot.x + (point.x / 100) * slot.width, slot.y + (point.y / 100) * slot.height);
    }
    context.closePath();
    context.clip();
    context.drawImage(photo, drawX, drawY, drawWidth, drawHeight);
    context.restore();
  }

  const nameBox = layout.name;
  context.textBaseline = "top";
  context.fillStyle = "#2A2A2A";
  context.font = `${nameBox.font_size ?? 64}px Georgia, 'Times New Roman', serif`;
  context.fillText(report.student_name || "", nameBox.x, nameBox.y, nameBox.width);

  return canvas;
}

export async function downloadStudentReportBook(args: {
  baseImageUrl: string;
  report: ReportPreviewRecord;
  layout: ReportLayout;
  apiBaseUrl: string;
}) {
  const canvas = await renderStudentReportBook(args);
  const link = document.createElement("a");
  link.download = buildReportPngFilename(args.report.student_name);
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export { reportClipPath };
