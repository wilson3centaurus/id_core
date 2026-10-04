import { api } from "@/lib/api";

export type PortraitWindow = { x: number; y: number; width: number; height: number };
export type PortraitTemplate = { id: string; name: string; frame: string; background: string | null; mode: "embedded" | "transparent"; window: PortraitWindow };
export type Placement = { x: number; y: number; zoom: number };
export type PortraitAsset = { name: string; width: number; height: number };

export async function portraitRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api.baseUrl}/api/portraits${path}`, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : "Portrait request failed. Please try again.");
  }
  return response.json();
}

export function uploadPortrait(file: File, cutout = false) {
  const body = new FormData();
  body.append("file", file);
  return portraitRequest<PortraitAsset>(`/assets?cutout=${cutout}`, { method: "POST", body });
}

export async function loadPortraitImage(name: string) {
  const response = await fetch(`${api.baseUrl}/uploads/portraits/${name}`);
  if (!response.ok) throw new Error("Could not load portrait image. Please reload or upload it again.");
  const url = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally { URL.revokeObjectURL(url); }
}

export function drawPortrait(canvas: HTMLCanvasElement, template: PortraitTemplate, frame: HTMLImageElement, background: HTMLImageElement | null, photo: HTMLImageElement | null, placement: Placement, size: string) {
  canvas.width = 800;
  canvas.height = 1000; // Both physical paper presets have a 4:5 aspect ratio.
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / frame.width, canvas.height / frame.height);
  const width = frame.width * scale, height = frame.height * scale;
  const offsetX = (canvas.width - width) / 2, offsetY = (canvas.height - height) / 2;
  ctx.save();
  ctx.translate(offsetX, offsetY);
  if (template.mode === "embedded") ctx.drawImage(frame, 0, 0, width, height);
  const w = template.window;
  const x = w.x * width, y = w.y * height, ww = w.width * width, hh = w.height * height;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, ww, hh); ctx.clip();
  if (background) {
    const cover = Math.max(ww / background.width, hh / background.height);
    ctx.clearRect(x, y, ww, hh);
    ctx.fillStyle = "white"; ctx.fillRect(x, y, ww, hh);
    ctx.drawImage(background, x + (ww - background.width * cover) / 2, y + (hh - background.height * cover) / 2, background.width * cover, background.height * cover);
  }
  if (photo) {
    const fit = Math.min(ww / photo.width, hh / photo.height) * placement.zoom;
    ctx.drawImage(photo, x + placement.x * ww - photo.width * fit / 2, y + placement.y * hh - photo.height * fit / 2, photo.width * fit, photo.height * fit);
  }
  ctx.restore();
  if (template.mode === "transparent") ctx.drawImage(frame, 0, 0, width, height);
  ctx.restore();
  return { x: offsetX + x, y: offsetY + y, width: ww, height: hh, designWidth: width, designHeight: height };
}

type SaveHandle = { createWritable: () => Promise<{ write: (blob: Blob) => Promise<void>; close: () => Promise<void> }> };
export async function choosePortraitFile(filename: string, format: string): Promise<SaveHandle | null> {
  const picker = (window as unknown as { showSaveFilePicker?: (options: unknown) => Promise<SaveHandle> }).showSaveFilePicker;
  if (!picker) return null;
  const mime = format === "pdf" ? "application/pdf" : format === "jpg" ? "image/jpeg" : "image/png";
  return picker({ suggestedName: filename, types: [{ description: "Portrait", accept: { [mime]: [`.${format}`] } }] });
}

export async function exportPortrait(payload: Record<string, unknown>, filename: string, handle: SaveHandle | null) {
  const response = await fetch(`${api.baseUrl}/api/portraits/export`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  if (!response.ok) throw new Error("Export failed. Check your connection and try again.");
  const blob = await response.blob();
  if (handle) {
    const writer = await handle.createWritable(); await writer.write(blob); await writer.close();
  } else {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = filename; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
