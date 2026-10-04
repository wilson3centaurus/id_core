export const SPORTS_CARD_WIDTH = 1011;
export const SPORTS_CARD_HEIGHT = 638;
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const CARDS_PER_PAGE = 10;

export type SportsBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type SportsPlayer = {
  id: string;
  fullName: string;
  dob: string;
  club: string;
  photoUrl: string;
  originalPhotoUrl?: string;
  photoBox: SportsBox;
};

export type SportsTextBox = SportsBox & {
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
};

export type SportsCardLayout = {
  baseImage: string;
  photo: SportsBox;
  name: SportsTextBox;
  dob: SportsTextBox;
  club: SportsTextBox;
};

export type SportsSheetSettings = {
  cardWidthMm: number;
  cardHeightMm: number;
  marginLeftMm: number;
  marginTopMm: number;
  gapXmm: number;
  gapYmm: number;
};

export const DEFAULT_SPORTS_LAYOUT: SportsCardLayout = {
  baseImage: "",
  photo: { x: 48, y: 135, width: 306, height: 440 },
  name: { x: 390, y: 225, width: 560, height: 70, fontSize: 38, color: "#0f172a", align: "left" },
  dob: { x: 390, y: 318, width: 560, height: 54, fontSize: 27, color: "#334155", align: "left" },
  club: { x: 390, y: 390, width: 560, height: 58, fontSize: 30, color: "#04733a", align: "left" },
};

export const DEFAULT_SHEET_SETTINGS: SportsSheetSettings = {
  cardWidthMm: A4_WIDTH_MM / 2,
  cardHeightMm: A4_HEIGHT_MM / 5,
  marginLeftMm: 0,
  marginTopMm: 0,
  gapXmm: 0,
  gapYmm: 0,
};

export function createSportsPlayer(index = 1): SportsPlayer {
  return {
    id: crypto.randomUUID(),
    fullName: "",
    dob: "",
    club: "",
    photoUrl: "",
    originalPhotoUrl: "",
    photoBox: { ...DEFAULT_SPORTS_LAYOUT.photo },
  };
}

export function boxPercent(box: SportsBox) {
  return {
    left: `${(box.x / SPORTS_CARD_WIDTH) * 100}%`,
    top: `${(box.y / SPORTS_CARD_HEIGHT) * 100}%`,
    width: `${(box.width / SPORTS_CARD_WIDTH) * 100}%`,
    height: `${(box.height / SPORTS_CARD_HEIGHT) * 100}%`,
  };
}

export function sheetFits(settings: SportsSheetSettings) {
  return {
    width: settings.marginLeftMm + settings.cardWidthMm * 2 + settings.gapXmm <= A4_WIDTH_MM,
    height: settings.marginTopMm + settings.cardHeightMm * 5 + settings.gapYmm * 4 <= A4_HEIGHT_MM,
  };
}

async function loadImage(source: string) {
  const url = source.startsWith("http") || source.startsWith("blob:") || source.startsWith("data:") ? source : `${window.location.origin}${source}`;
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    if (!url.startsWith("blob:") && !url.startsWith("data:")) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image: ${source}`));
    image.src = url;
  });
}

export async function compressSportsPhoto(source: string) {
  const image = await loadImage(source);
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas rendering is unavailable.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => (blob ? resolve(blob) : reject(new Error("Could not prepare the original photo."))),
    "image/jpeg",
    0.84,
  ));
}

function drawDefaultBase(context: CanvasRenderingContext2D) {
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, SPORTS_CARD_WIDTH, SPORTS_CARD_HEIGHT);
  context.fillStyle = "#04733a";
  context.fillRect(0, 0, SPORTS_CARD_WIDTH, 112);
  context.fillStyle = "#f3e91b";
  context.fillRect(0, 112, SPORTS_CARD_WIDTH, 10);
  context.fillStyle = "#ffffff";
  context.font = "700 41px Arial";
  context.fillText("RUSUNUNGUKO ZIMFEP HIGH SCHOOL", 42, 34);
  context.font = "600 20px Arial";
  context.fillText("SPORTS IDENTIFICATION CARD", 44, 79);
  context.fillStyle = "#04733a";
  context.fillRect(0, SPORTS_CARD_HEIGHT - 46, SPORTS_CARD_WIDTH, 46);
}

function fitFont(context: CanvasRenderingContext2D, text: string, preferred: number, maxWidth: number) {
  let size = preferred;
  while (size > 16 && context.measureText(text).width > maxWidth) {
    size -= 1;
    context.font = `700 ${size}px Arial`;
  }
  return size;
}

function drawText(context: CanvasRenderingContext2D, value: string, box: SportsTextBox, bold = false) {
  if (!value) return;
  context.save();
  context.fillStyle = box.color;
  context.textBaseline = "middle";
  context.textAlign = box.align;
  context.font = `${bold ? 700 : 500} ${box.fontSize}px Arial`;
  const size = fitFont(context, value, box.fontSize, box.width);
  context.font = `${bold ? 700 : 500} ${size}px Arial`;
  const x = box.align === "center" ? box.x + box.width / 2 : box.align === "right" ? box.x + box.width : box.x;
  context.fillText(value, x, box.y + box.height / 2, box.width);
  context.restore();
}

export async function renderSportsCard(player: SportsPlayer, layout: SportsCardLayout, apiBaseUrl: string) {
  const canvas = document.createElement("canvas");
  canvas.width = SPORTS_CARD_WIDTH;
  canvas.height = SPORTS_CARD_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas rendering is unavailable.");

  if (layout.baseImage) {
    const baseSource = layout.baseImage.startsWith("http") || layout.baseImage.startsWith("data:") || layout.baseImage.startsWith("blob:")
      ? layout.baseImage
      : `${apiBaseUrl}/${layout.baseImage.replace(/^\/+/, "")}`;
    const base = await loadImage(baseSource);
    context.drawImage(base, 0, 0, canvas.width, canvas.height);
  } else {
    drawDefaultBase(context);
  }

  if (player.photoUrl) {
    const photo = await loadImage(player.photoUrl.startsWith("/") ? `${apiBaseUrl}${player.photoUrl}` : player.photoUrl);
    const box = player.photoBox;
    const scale = Math.max(box.width / photo.naturalWidth, box.height / photo.naturalHeight);
    const width = photo.naturalWidth * scale;
    const height = photo.naturalHeight * scale;
    context.save();
    context.beginPath();
    context.rect(box.x, box.y, box.width, box.height);
    context.clip();
    context.drawImage(photo, box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height);
    context.restore();
  }

  drawText(context, player.fullName.trim() ? `NAME: ${player.fullName.trim().toUpperCase()}` : "", layout.name, true);
  drawText(context, player.dob.trim() ? `DOB: ${player.dob.trim()}` : "", layout.dob);
  drawText(context, player.club.trim() ? `CLUB NAME: ${player.club.trim().toUpperCase()}` : "", layout.club, true);
  return canvas;
}

export async function buildSportsPdf(players: SportsPlayer[], layout: SportsCardLayout, settings: SportsSheetSettings, apiBaseUrl: string) {
  const { jsPDF } = await import("jspdf");
  const validPlayers = players.filter((player) => player.fullName.trim());
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const pageCount = Math.ceil(validPlayers.length / CARDS_PER_PAGE);
  for (let page = 0; page < pageCount; page += 1) {
    if (page > 0) pdf.addPage("a4", "portrait");
    const pagePlayers = validPlayers.slice(page * CARDS_PER_PAGE, (page + 1) * CARDS_PER_PAGE);
    for (let index = 0; index < pagePlayers.length; index += 1) {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const x = settings.marginLeftMm + column * (settings.cardWidthMm + settings.gapXmm);
      const y = settings.marginTopMm + row * (settings.cardHeightMm + settings.gapYmm);
      const card = await renderSportsCard(pagePlayers[index], layout, apiBaseUrl);
      pdf.addImage(card.toDataURL("image/jpeg", 0.92), "JPEG", x, y, settings.cardWidthMm, settings.cardHeightMm, undefined, "FAST");
    }

    pdf.setDrawColor(75, 85, 99);
    pdf.setLineWidth(0.2);
    pdf.setLineDashPattern([1.4, 1.4], 0);
    const middleX = settings.marginLeftMm + settings.cardWidthMm + settings.gapXmm / 2;
    pdf.line(middleX, 0, middleX, A4_HEIGHT_MM);
    for (let row = 1; row < 5; row += 1) {
      const cutY = settings.marginTopMm + row * settings.cardHeightMm + (row - 0.5) * settings.gapYmm;
      pdf.line(0, cutY, A4_WIDTH_MM, cutY);
    }
    pdf.setLineDashPattern([], 0);
  }
  return pdf;
}

export async function cropImage(source: string, crop: { x: number; y: number; width: number; height: number }) {
  const image = await loadImage(source);
  const maxSide = 1000;
  const scale = Math.min(1, maxSide / Math.max(crop.width, crop.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(crop.width * scale));
  canvas.height = Math.max(1, Math.round(crop.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas rendering is unavailable.");
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not crop the photo."))), "image/jpeg", 0.86));
}

export function sportsPdfFilename() {
  return `SPORTS_ID_SHEETS_${new Date().toISOString().slice(0, 10)}.pdf`;
}
