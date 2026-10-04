import Cropper, { Area, Point } from "react-easy-crop";
import { ChangeEvent, PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Crop, Download, FileImage, ImagePlus, LoaderCircle, Pencil, Plus, Printer, RotateCcw, Trash2, UsersRound, X } from "lucide-react";

import { useAppToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  boxPercent,
  buildSportsPdf,
  CARDS_PER_PAGE,
  createSportsPlayer,
  compressSportsPhoto,
  cropImage,
  DEFAULT_SHEET_SETTINGS,
  DEFAULT_SPORTS_LAYOUT,
  sheetFits,
  SPORTS_CARD_HEIGHT,
  SPORTS_CARD_WIDTH,
  sportsPdfFilename,
  SportsBox,
  SportsCardLayout,
  SportsPlayer,
  SportsSheetSettings,
} from "@/lib/sports-card";
import { cn } from "@/lib/utils";

const DRAFT_KEY = "idCoreSportsSheetsDraftV1";
const OPERATOR_ID_KEY = "idCoreOperatorId";
const OPERATOR_NAME_KEY = "idCoreOperatorName";
const WORKSPACE_ID = "sports-default";

type SavedDraft = {
  version?: number;
  players: SportsPlayer[];
  layout: SportsCardLayout;
  settings: SportsSheetSettings;
  default_club?: string;
  saved_at?: string;
};

type CropState = {
  playerId: string;
  sourceUrl: string;
  fileName: string;
  originalPhotoUrl?: string;
};

type FrameDrag = {
  mode: "move" | "resize";
  handle?: "nw" | "ne" | "sw" | "se";
  startX: number;
  startY: number;
  original: SportsBox;
};

type SportsTextField = "name" | "dob" | "club";
type CollaborativeField = SportsTextField | "photo";

type SportsFieldLock = {
  workspace_id: string;
  row_id: string;
  field: CollaborativeField;
  owner_id: string;
  owner_name: string;
  expires_at: string;
};

type CollaborationState = {
  draft: SavedDraft;
  locks: SportsFieldLock[];
};

type ActiveCell = {
  rowId: string;
  field: CollaborativeField;
};

function getOperatorId() {
  const existing = localStorage.getItem(OPERATOR_ID_KEY);
  if (existing) return existing;
  const value = crypto.randomUUID();
  localStorage.setItem(OPERATOR_ID_KEY, value);
  return value;
}

const FRAME_HANDLES = [
  { handle: "nw", className: "sports-frame-nw" },
  { handle: "ne", className: "sports-frame-ne" },
  { handle: "sw", className: "sports-frame-sw" },
  { handle: "se", className: "sports-frame-se" },
] as const;

function normalizeDraft(saved: Partial<SavedDraft>): SavedDraft | null {
  if (!Array.isArray(saved.players) || !saved.players.length) return null;
  return {
    version: 2,
    players: saved.players.map((player) => ({ ...player, fullName: player.fullName.toUpperCase(), club: player.club.toUpperCase(), originalPhotoUrl: player.originalPhotoUrl ?? "", photoBox: player.photoBox ?? { ...DEFAULT_SPORTS_LAYOUT.photo } })),
    layout: { ...DEFAULT_SPORTS_LAYOUT, ...saved.layout },
    settings: saved.version === 2 ? { ...DEFAULT_SHEET_SETTINGS, ...saved.settings } : DEFAULT_SHEET_SETTINGS,
    default_club: saved.default_club ?? "",
    saved_at: saved.saved_at ?? "",
  };
}

function readDraft(): SavedDraft {
  try {
    const normalized = normalizeDraft(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "") as Partial<SavedDraft>);
    if (normalized) return normalized;
  } catch {
    // A damaged browser draft should never stop the editor from opening.
  }
  return {
    version: 2,
    players: Array.from({ length: 10 }, (_, index) => createSportsPlayer(index + 1)),
    layout: DEFAULT_SPORTS_LAYOUT,
    settings: DEFAULT_SHEET_SETTINGS,
    default_club: "",
    saved_at: "",
  };
}

function formatDob(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join("/");
}

function cardBaseStyle(layout: SportsCardLayout) {
  if (!layout.baseImage) return undefined;
  const source = layout.baseImage.startsWith("/") ? `${api.baseUrl}${layout.baseImage}` : `${api.baseUrl}/${layout.baseImage}`;
  return { backgroundImage: `url(${source})` };
}

function SportsCardPreview({ player, layout, compact = false }: { player: SportsPlayer; layout: SportsCardLayout; compact?: boolean }) {
  return (
    <div className={cn("sports-card-canvas", !layout.baseImage && "sports-card-default-base", compact && "sports-card-compact")} style={cardBaseStyle(layout)}>
      {!layout.baseImage ? (
        <div className="sports-card-brand">
          <strong>RUSUNUNGUKO ZIMFEP HIGH SCHOOL</strong>
          <span>SPORTS IDENTIFICATION CARD</span>
        </div>
      ) : null}
      <div className="sports-card-photo" style={boxPercent(player.photoBox)}>
        {player.photoUrl ? <img src={`${api.baseUrl}${player.photoUrl}`} alt="" /> : <FileImage className="h-8 w-8 text-slate-300" />}
      </div>
      <div className="sports-card-text font-bold" style={{ ...boxPercent(layout.name), color: layout.name.color, fontSize: `${(layout.name.fontSize / SPORTS_CARD_WIDTH) * 100}cqw`, textAlign: layout.name.align, justifyContent: layout.name.align === "center" ? "center" : layout.name.align === "right" ? "flex-end" : "flex-start" }}>
        {player.fullName ? `NAME: ${player.fullName.toUpperCase()}` : "NAME:"}
      </div>
      <div className="sports-card-text" style={{ ...boxPercent(layout.dob), color: layout.dob.color, fontSize: `${(layout.dob.fontSize / SPORTS_CARD_WIDTH) * 100}cqw`, textAlign: layout.dob.align, justifyContent: layout.dob.align === "center" ? "center" : layout.dob.align === "right" ? "flex-end" : "flex-start" }}>
        {player.dob ? `DOB: ${player.dob}` : "DOB:"}
      </div>
      <div className="sports-card-text font-bold" style={{ ...boxPercent(layout.club), color: layout.club.color, fontSize: `${(layout.club.fontSize / SPORTS_CARD_WIDTH) * 100}cqw`, textAlign: layout.club.align, justifyContent: layout.club.align === "center" ? "center" : layout.club.align === "right" ? "flex-end" : "flex-start" }}>
        {player.club ? `CLUB NAME: ${player.club.toUpperCase()}` : "CLUB NAME:"}
      </div>
    </div>
  );
}

function PhotoCropDialog({ state, aspect, onClose, onFinish }: { state: CropState; aspect: number; onClose: () => void; onFinish: (blob: Blob, fileName: string) => Promise<void> }) {
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [pixels, setPixels] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);

  async function finish() {
    if (!pixels) return;
    setBusy(true);
    try {
      const blob = await cropImage(state.sourceUrl, pixels);
      await onFinish(blob, state.fileName);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Crop player photo">
      <div className="w-full max-w-3xl rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">Fit player photo</h2>
            <p className="text-sm text-slate-500">Move the photo inside the dotted frame and use zoom until it fits.</p>
          </div>
          <Button variant="ghost" size="sm" className="h-9 w-9 px-0" onClick={onClose} aria-label="Close crop editor"><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-5">
          <div className="sports-crop-stage">
            <Cropper
              image={state.sourceUrl}
              crop={crop}
              zoom={zoom}
              aspect={aspect}
              objectFit="contain"
              showGrid
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, areaPixels) => setPixels(areaPixels)}
              style={{ mediaStyle: { opacity: 0.72 }, cropAreaStyle: { border: "2px dashed #04733a", boxShadow: "0 0 0 9999em rgba(248,250,252,0.54)" } }}
            />
          </div>
          <div className="mt-4 flex items-center gap-4">
            <Label htmlFor="sports-photo-zoom" className="shrink-0">Photo size</Label>
            <input id="sports-photo-zoom" type="range" min="1" max="3" step="0.02" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} className="w-full accent-emerald-700" />
            <span className="w-12 text-right text-xs font-medium text-slate-500">{Math.round(zoom * 100)}%</span>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void finish()} disabled={busy || !pixels}>{busy ? "Saving photo..." : "Finish crop"}</Button>
        </div>
      </div>
    </div>
  );
}

function PhotoFrameDialog({ player, layout, onClose, onSave, master = false }: { player: SportsPlayer; layout: SportsCardLayout; onClose: () => void; onSave: (box: SportsBox) => void; master?: boolean }) {
  const previewRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ ...player.photoBox });
  const [drag, setDrag] = useState<FrameDrag | null>(null);

  function start(event: PointerEvent<HTMLElement>, mode: FrameDrag["mode"], handle?: FrameDrag["handle"]) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ mode, handle, startX: event.clientX, startY: event.clientY, original: { ...box } });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag || !previewRef.current) return;
    const bounds = previewRef.current.getBoundingClientRect();
    const dx = (event.clientX - drag.startX) * (SPORTS_CARD_WIDTH / bounds.width);
    const dy = (event.clientY - drag.startY) * (SPORTS_CARD_HEIGHT / bounds.height);
    if (drag.mode === "move") {
      setBox({ ...drag.original, x: Math.max(0, Math.min(SPORTS_CARD_WIDTH - drag.original.width, drag.original.x + dx)), y: Math.max(0, Math.min(SPORTS_CARD_HEIGHT - drag.original.height, drag.original.y + dy)) });
      return;
    }
    const next = { ...drag.original };
    if (drag.handle?.includes("e")) next.width = Math.max(90, Math.min(SPORTS_CARD_WIDTH - next.x, drag.original.width + dx));
    if (drag.handle?.includes("s")) next.height = Math.max(90, Math.min(SPORTS_CARD_HEIGHT - next.y, drag.original.height + dy));
    if (drag.handle?.includes("w")) {
      const x = Math.max(0, Math.min(drag.original.x + drag.original.width - 90, drag.original.x + dx));
      next.width = drag.original.width + (drag.original.x - x);
      next.x = x;
    }
    if (drag.handle?.includes("n")) {
      const y = Math.max(0, Math.min(drag.original.y + drag.original.height - 90, drag.original.y + dy));
      next.height = drag.original.height + (drag.original.y - y);
      next.y = y;
    }
    setBox(next);
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Adjust ID photo area">
      <div className="w-full max-w-4xl rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div><h2 className="text-lg font-semibold">{master ? "Set the photo area for every ID" : "Edit image size and position"}</h2><p className="text-sm text-slate-500">Drag the image to move it. Pull any green corner point to resize it.{master ? " This measurement will be used by all IDs." : ""}</p></div>
          <Button variant="ghost" size="sm" className="h-9 w-9 px-0" onClick={onClose} aria-label="Close photo frame editor"><X className="h-4 w-4" /></Button>
        </div>
        <div className="bg-slate-100 p-5">
          <div ref={previewRef} className={cn("sports-card-canvas mx-auto", !layout.baseImage && "sports-card-default-base")} style={cardBaseStyle(layout)} onPointerMove={move} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
            {!layout.baseImage ? <div className="sports-card-brand"><strong>RUSUNUNGUKO ZIMFEP HIGH SCHOOL</strong><span>SPORTS IDENTIFICATION CARD</span></div> : null}
            <div className="sports-frame-editor" style={boxPercent(box)} onPointerDown={(event) => start(event, "move")}>
              {player.photoUrl ? <img src={`${api.baseUrl}${player.photoUrl}`} alt="" /> : null}
              {FRAME_HANDLES.map(({ handle, className }) => <span key={handle} className={`sports-frame-handle ${className}`} onPointerDown={(event) => start(event, "resize", handle)} />)}
            </div>
            <div className="sports-card-text font-bold" style={{ ...boxPercent(layout.name), color: layout.name.color, fontSize: `${(layout.name.fontSize / SPORTS_CARD_WIDTH) * 100}cqw` }}>{player.fullName}</div>
            <div className="sports-card-text" style={{ ...boxPercent(layout.dob), color: layout.dob.color, fontSize: `${(layout.dob.fontSize / SPORTS_CARD_WIDTH) * 100}cqw` }}>{player.dob ? `D.O.B: ${player.dob}` : ""}</div>
            <div className="sports-card-text font-bold" style={{ ...boxPercent(layout.club), color: layout.club.color, fontSize: `${(layout.club.fontSize / SPORTS_CARD_WIDTH) * 100}cqw` }}>{player.club}</div>
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4">
          <p className="text-xs text-slate-500">X {Math.round(box.x)} · Y {Math.round(box.y)} · W {Math.round(box.width)} · H {Math.round(box.height)}</p>
          <div className="flex gap-2"><Button variant="outline" onClick={() => setBox({ ...DEFAULT_SPORTS_LAYOUT.photo })}><RotateCcw className="mr-2 h-4 w-4" />Reset</Button><Button onClick={() => onSave(box)}>{master ? "Apply to every ID" : "Finish adjustment"}</Button></div>
        </div>
      </div>
    </div>
  );
}

function textFieldValue(field: SportsTextField, player: SportsPlayer) {
  if (field === "name") return player.fullName ? `NAME: ${player.fullName.toUpperCase()}` : "NAME: STUDENT NAME";
  if (field === "dob") return player.dob ? `DOB: ${player.dob}` : "DOB: DD/MM/YYYY";
  return player.club ? `CLUB NAME: ${player.club.toUpperCase()}` : "CLUB NAME: TEAM NAME";
}

function TextFrameDialog({ field, player, layout, onClose, onSave }: { field: SportsTextField; player: SportsPlayer; layout: SportsCardLayout; onClose: () => void; onSave: (value: SportsCardLayout[SportsTextField]) => void }) {
  const previewRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<SportsCardLayout[SportsTextField]>({ ...layout[field] });
  const [drag, setDrag] = useState<FrameDrag | null>(null);
  const hiddenLayout = { ...layout, [field]: { ...layout[field], color: "transparent" } };

  function start(event: PointerEvent<HTMLElement>, mode: FrameDrag["mode"], handle?: FrameDrag["handle"]) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ mode, handle, startX: event.clientX, startY: event.clientY, original: { ...box } });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag || !previewRef.current) return;
    const bounds = previewRef.current.getBoundingClientRect();
    const dx = (event.clientX - drag.startX) * (SPORTS_CARD_WIDTH / bounds.width);
    const dy = (event.clientY - drag.startY) * (SPORTS_CARD_HEIGHT / bounds.height);
    if (drag.mode === "move") {
      setBox((current) => ({ ...current, x: Math.max(0, Math.min(SPORTS_CARD_WIDTH - drag.original.width, drag.original.x + dx)), y: Math.max(0, Math.min(SPORTS_CARD_HEIGHT - drag.original.height, drag.original.y + dy)) }));
      return;
    }
    const next = { ...box, ...drag.original };
    if (drag.handle?.includes("e")) next.width = Math.max(120, Math.min(SPORTS_CARD_WIDTH - next.x, drag.original.width + dx));
    if (drag.handle?.includes("s")) next.height = Math.max(40, Math.min(SPORTS_CARD_HEIGHT - next.y, drag.original.height + dy));
    if (drag.handle?.includes("w")) {
      const x = Math.max(0, Math.min(drag.original.x + drag.original.width - 120, drag.original.x + dx));
      next.width = drag.original.width + (drag.original.x - x);
      next.x = x;
    }
    if (drag.handle?.includes("n")) {
      const y = Math.max(0, Math.min(drag.original.y + drag.original.height - 40, drag.original.y + dy));
      next.height = drag.original.height + (drag.original.y - y);
      next.y = y;
    }
    setBox(next);
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label={`Position ${field} field`}>
      <div className="w-full max-w-4xl rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div><h2 className="text-lg font-semibold">Position {field === "club" ? "club name" : field.toUpperCase()}</h2><p className="text-sm text-slate-500">Drag the text box to move it. Pull a green corner to resize its available space.</p></div>
          <Button variant="ghost" size="sm" className="h-9 w-9 px-0" onClick={onClose} aria-label="Close text position editor"><X className="h-4 w-4" /></Button>
        </div>
        <div className="bg-slate-100 p-5">
          <div ref={previewRef} className="sports-layout-editor mx-auto" onPointerMove={move} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
            <SportsCardPreview player={player} layout={hiddenLayout} compact />
            <div className="sports-text-frame-editor" style={{ ...boxPercent(box), color: box.color, fontSize: `${(box.fontSize / SPORTS_CARD_WIDTH) * 100}cqw`, justifyContent: box.align === "center" ? "center" : box.align === "right" ? "flex-end" : "flex-start", textAlign: box.align }} onPointerDown={(event) => start(event, "move")}>
              <span>{textFieldValue(field, player)}</span>
              {FRAME_HANDLES.map(({ handle, className }) => <i key={handle} className={`sports-frame-handle ${className}`} onPointerDown={(event) => start(event, "resize", handle)} />)}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 px-5 py-4">
          <div className="flex items-end gap-3"><p className="pb-2 text-xs text-slate-500">X {Math.round(box.x)} · Y {Math.round(box.y)} · W {Math.round(box.width)} · H {Math.round(box.height)}</p><label className="grid gap-1 text-[10px] font-semibold uppercase text-slate-500"><span>Font size</span><Input type="number" min="12" max="80" value={box.fontSize} onChange={(event) => setBox((current) => ({ ...current, fontSize: Number(event.target.value) }))} className="h-9 w-24" /></label></div>
          <div className="flex gap-2"><Button variant="outline" onClick={() => setBox({ ...DEFAULT_SPORTS_LAYOUT[field] })}><RotateCcw className="mr-2 h-4 w-4" />Reset</Button><Button onClick={() => onSave(box)}>Apply to every ID</Button></div>
        </div>
      </div>
    </div>
  );
}

function NumberControl({ label, value, onChange, min = 0, max = 300, step = 0.5 }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number }) {
  return <label className="grid gap-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500"><span>{label}</span><Input type="number" value={value} min={min} max={max} step={step} onChange={(event) => onChange(Number(event.target.value))} className="h-9 rounded-lg px-3 text-sm font-normal tracking-normal" /></label>;
}

export function SportsSheetsPage() {
  const initial = useMemo(readDraft, []);
  const { pushToast } = useAppToast();
  const [players, setPlayers] = useState(initial.players);
  const [layout, setLayout] = useState(initial.layout);
  const [settings, setSettings] = useState(initial.settings);
  const [cropState, setCropState] = useState<CropState | null>(null);
  const [framePlayerId, setFramePlayerId] = useState<string | null>(null);
  const [masterFrameOpen, setMasterFrameOpen] = useState(false);
  const [textFrameField, setTextFrameField] = useState<SportsTextField | null>(null);
  const [defaultClub, setDefaultClub] = useState(initial.default_club ?? "");
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"loading" | "saving" | "saved" | "local">("loading");
  const operatorId = useMemo(getOperatorId, []);
  const [operatorName, setOperatorName] = useState(() => localStorage.getItem(OPERATOR_NAME_KEY) || `Operator ${operatorId.slice(0, 4).toUpperCase()}`);
  const [locks, setLocks] = useState<SportsFieldLock[]>([]);
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null);
  const [collaborationOnline, setCollaborationOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [baseFile, setBaseFile] = useState<File | null>(null);
  const sheetsRef = useRef<HTMLDivElement>(null);
  const fieldSaveTimers = useRef(new Map<string, number>());

  useEffect(() => {
    let active = true;
    api.getSportsCollaboration<CollaborationState>()
      .then(async (state) => {
        if (!active) return;
        const normalized = normalizeDraft(state.draft);
        const remoteHasRecords = Boolean(normalized?.players.some((player) => player.fullName || player.dob || player.club || player.photoUrl));
        const localHasRecords = initial.players.some((player) => player.fullName || player.dob || player.club || player.photoUrl);
        if (normalized && (remoteHasRecords || !localHasRecords)) {
          setPlayers(normalized.players);
          setLayout(normalized.layout);
          setSettings(normalized.settings);
          setDefaultClub(normalized.default_club ?? "");
          localStorage.setItem(DRAFT_KEY, JSON.stringify(normalized));
        } else {
          const localDraft: SavedDraft = { ...initial, default_club: initial.default_club ?? "", saved_at: new Date().toISOString() };
          await api.saveSportsSheetDraft(localDraft);
        }
        setLocks(state.locks ?? []);
        setCollaborationOnline(true);
        setSaveStatus("saved");
      })
      .catch(() => {
        if (active) {
          setCollaborationOnline(false);
          setSaveStatus("local");
        }
      })
      .finally(() => {
        if (active) setDraftHydrated(true);
      });
    return () => { active = false; };
  }, [initial]);

  useEffect(() => {
    const draft: SavedDraft = { version: 2, players, layout, settings, default_club: defaultClub, saved_at: new Date().toISOString() };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    if (!draftHydrated || collaborationOnline) return;
    setSaveStatus("saving");
    const timeout = window.setTimeout(() => {
      api.saveSportsSheetDraft<SavedDraft>(draft)
        .then(() => setSaveStatus("saved"))
        .catch(() => setSaveStatus("local"));
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [players, layout, settings, defaultClub, draftHydrated, collaborationOnline]);

  useEffect(() => {
    localStorage.setItem(OPERATOR_NAME_KEY, operatorName);
  }, [operatorName]);

  useEffect(() => {
    if (!draftHydrated || !collaborationOnline) return;
    setSaveStatus("saving");
    const timeout = window.setTimeout(() => {
      api.saveSportsMeta<SavedDraft>({
        workspace_id: WORKSPACE_ID,
        owner_id: operatorId,
        owner_name: operatorName,
        layout,
        settings,
        default_club: defaultClub,
      })
        .then(() => setSaveStatus("saved"))
        .catch(() => setSaveStatus("local"));
    }, 600);
    return () => window.clearTimeout(timeout);
  }, [layout, settings, defaultClub, draftHydrated, collaborationOnline, operatorId, operatorName]);

  useEffect(() => {
    if (!draftHydrated) return;
    let cancelled = false;
    const refresh = () => {
      api.getSportsCollaboration<CollaborationState>()
        .then((state) => {
          if (cancelled) return;
          applyCollaborationState(state);
          setCollaborationOnline(true);
          setSaveStatus((current) => current === "saving" ? current : "saved");
        })
        .catch(() => {
          if (!cancelled) {
            setCollaborationOnline(false);
            setSaveStatus("local");
          }
        });
    };
    refresh();
    const interval = window.setInterval(refresh, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [draftHydrated, activeCell, masterFrameOpen, textFrameField, framePlayerId]);

  useEffect(() => {
    if (!activeCell || !collaborationOnline) return;
    const heartbeat = window.setInterval(() => {
      void api.acquireSportsFieldLock<SportsFieldLock>({
        workspace_id: WORKSPACE_ID,
        row_id: activeCell.rowId,
        field: activeCell.field,
        owner_id: operatorId,
        owner_name: operatorName,
      }).catch(() => setActiveCell(null));
    }, 7000);
    return () => window.clearInterval(heartbeat);
  }, [activeCell, collaborationOnline, operatorId, operatorName]);

  useEffect(() => () => { if (cropState?.sourceUrl.startsWith("blob:")) URL.revokeObjectURL(cropState.sourceUrl); }, [cropState]);

  const completePlayers = players.filter((player) => player.fullName.trim());
  const pageCount = Math.max(1, Math.ceil(completePlayers.length / CARDS_PER_PAGE));
  const fit = sheetFits(settings);
  const framePlayer = players.find((player) => player.id === framePlayerId) ?? null;
  const masterPreviewPlayer: SportsPlayer = { ...(completePlayers[0] ?? players[0] ?? createSportsPlayer()), photoBox: { ...layout.photo } };
  const otherEditors = new Set(locks.filter((lock) => lock.owner_id !== operatorId).map((lock) => lock.owner_id)).size;

  function applyCollaborationState(state: CollaborationState) {
    setLocks(state.locks ?? []);
    const normalized = normalizeDraft(state.draft);
    if (!normalized) return;
    setPlayers((current) => {
      const localById = new Map(current.map((player) => [player.id, player]));
      return normalized.players.map((remotePlayer) => {
        const local = localById.get(remotePlayer.id);
        if (!local || activeCell?.rowId !== remotePlayer.id) return remotePlayer;
        if (activeCell.field === "name") return { ...remotePlayer, fullName: local.fullName };
        if (activeCell.field === "dob") return { ...remotePlayer, dob: local.dob };
        if (activeCell.field === "club") return { ...remotePlayer, club: local.club };
        return {
          ...remotePlayer,
          photoUrl: local.photoUrl,
          originalPhotoUrl: local.originalPhotoUrl,
          photoBox: local.photoBox,
        };
      });
    });
    if (!masterFrameOpen && !textFrameField && !framePlayerId) {
      setLayout((current) => JSON.stringify(current) === JSON.stringify(normalized.layout) ? current : normalized.layout);
      setSettings((current) => JSON.stringify(current) === JSON.stringify(normalized.settings) ? current : normalized.settings);
      setDefaultClub((current) => current === (normalized.default_club ?? "") ? current : (normalized.default_club ?? ""));
    }
  }

  function lockFor(rowId: string, field: CollaborativeField) {
    return locks.find((lock) => lock.row_id === rowId && lock.field === field && lock.owner_id !== operatorId);
  }

  async function acquireField(rowId: string, field: CollaborativeField) {
    if (!collaborationOnline) {
      setActiveCell({ rowId, field });
      return true;
    }
    const blocked = lockFor(rowId, field);
    if (blocked) {
      pushToast({ variant: "info", title: "Field is locked", description: `${blocked.owner_name} is editing this field.` });
      return false;
    }
    try {
      const lock = await api.acquireSportsFieldLock<SportsFieldLock>({
        workspace_id: WORKSPACE_ID,
        row_id: rowId,
        field,
        owner_id: operatorId,
        owner_name: operatorName,
      });
      setLocks((current) => [...current.filter((item) => !(item.row_id === rowId && item.field === field)), lock]);
      setActiveCell({ rowId, field });
      setCollaborationOnline(true);
      return true;
    } catch (error) {
      pushToast({ variant: "error", title: "Could not lock field", description: error instanceof Error ? error.message : "Another operator started editing this field." });
      return false;
    }
  }

  async function releaseField(rowId: string, field: CollaborativeField) {
    if (!collaborationOnline) {
      setActiveCell((current) => current?.rowId === rowId && current.field === field ? null : current);
      return;
    }
    try {
      await api.releaseSportsFieldLock({
        workspace_id: WORKSPACE_ID,
        row_id: rowId,
        field,
        owner_id: operatorId,
        owner_name: operatorName,
      });
    } catch {
      // The server lease will expire automatically if release cannot be delivered.
    } finally {
      setLocks((current) => current.filter((item) => !(item.row_id === rowId && item.field === field && item.owner_id === operatorId)));
      setActiveCell((current) => current?.rowId === rowId && current.field === field ? null : current);
    }
  }

  async function saveField(rowId: string, field: CollaborativeField, value: unknown) {
    if (!collaborationOnline) return;
    setSaveStatus("saving");
    try {
      await api.saveSportsField<SavedDraft>({
        workspace_id: WORKSPACE_ID,
        row_id: rowId,
        field,
        owner_id: operatorId,
        owner_name: operatorName,
        value,
      });
      setSaveStatus("saved");
    } catch (error) {
      setSaveStatus("local");
      pushToast({ variant: "error", title: "Shared autosave failed", description: error instanceof Error ? error.message : "The field remains saved on this computer." });
    }
  }

  function updateCell(rowId: string, field: SportsTextField, value: string) {
    const patch = field === "name" ? { fullName: value } : field === "dob" ? { dob: value } : { club: value };
    updatePlayer(rowId, patch);
    if (activeCell?.rowId !== rowId || activeCell.field !== field) return;
    const timerKey = `${rowId}:${field}`;
    const existing = fieldSaveTimers.current.get(timerKey);
    if (existing) window.clearTimeout(existing);
    fieldSaveTimers.current.set(timerKey, window.setTimeout(() => void saveField(rowId, field, value), 350));
  }

  async function finishCell(rowId: string, field: SportsTextField, value: string) {
    const timerKey = `${rowId}:${field}`;
    const existing = fieldSaveTimers.current.get(timerKey);
    if (existing) window.clearTimeout(existing);
    fieldSaveTimers.current.delete(timerKey);
    await saveField(rowId, field, value);
    await releaseField(rowId, field);
  }

  function updatePlayer(id: string, patch: Partial<SportsPlayer>) {
    setPlayers((current) => current.map((player) => (player.id === id ? { ...player, ...patch } : player)));
  }

  async function addRows(count: number) {
    if (!collaborationOnline) {
      setPlayers((current) => [...current, ...Array.from({ length: count }, (_, index) => ({ ...createSportsPlayer(current.length + index + 1), photoBox: { ...layout.photo } }))]);
      return;
    }
    try {
      const saved = await api.addSportsRows<SavedDraft>({ workspace_id: WORKSPACE_ID, owner_id: operatorId, owner_name: operatorName, count });
      const normalized = normalizeDraft(saved);
      if (normalized) setPlayers(normalized.players);
    } catch (error) {
      pushToast({ variant: "error", title: "Could not add rows", description: error instanceof Error ? error.message : "Try again." });
    }
  }

  async function deleteRow(rowId: string) {
    if (!collaborationOnline) {
      setPlayers((current) => current.filter((item) => item.id !== rowId));
      return;
    }
    try {
      const saved = await api.deleteSportsRow<SavedDraft>({ workspace_id: WORKSPACE_ID, owner_id: operatorId, row_id: rowId });
      const normalized = normalizeDraft(saved);
      if (normalized) setPlayers(normalized.players);
    } catch (error) {
      pushToast({ variant: "error", title: "Could not remove row", description: error instanceof Error ? error.message : "Someone may be editing this row." });
    }
  }

  function applyMasterPhotoBox(photo: SportsBox) {
    setLayout((current) => ({ ...current, photo: { ...photo } }));
    setPlayers((current) => current.map((player) => ({ ...player, photoBox: { ...photo } })));
    setMasterFrameOpen(false);
    pushToast({ variant: "success", title: "Master photo area saved", description: "The same photo size and position now applies to every sports ID." });
  }

  async function selectPhoto(playerId: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!await acquireField(playerId, "photo")) return;
    setCropState({ playerId, sourceUrl: URL.createObjectURL(file), fileName: file.name });
  }

  async function editPhoto(player: SportsPlayer) {
    const source = player.originalPhotoUrl || player.photoUrl;
    if (!source) return;
    if (!await acquireField(player.id, "photo")) return;
    setCropState({
      playerId: player.id,
      sourceUrl: source.startsWith("http") ? source : `${api.baseUrl}${source}`,
      fileName: `${player.fullName.trim() || "player"}-edited.jpg`,
      originalPhotoUrl: source,
    });
  }

  async function openPhotoFrame(playerId: string) {
    if (!await acquireField(playerId, "photo")) return;
    setFramePlayerId(playerId);
  }

  function closeCropEditor() {
    if (cropState) void releaseField(cropState.playerId, "photo");
    setCropState(null);
  }

  async function finishCrop(blob: Blob, originalName: string) {
    if (!cropState) return;
    try {
      let originalPhotoUrl = cropState.originalPhotoUrl;
      if (!originalPhotoUrl) {
        const originalBlob = await compressSportsPhoto(cropState.sourceUrl);
        const sourceName = `${originalName.replace(/\.[^.]+$/, "")}-source.jpg`;
        const originalResponse = await api.uploadSportsPhoto(new File([originalBlob], sourceName, { type: "image/jpeg" }));
        originalPhotoUrl = originalResponse.photo_url;
      }
      const fileName = `${originalName.replace(/\.[^.]+$/, "")}-cropped.jpg`;
      const response = await api.uploadSportsPhoto(new File([blob], fileName, { type: "image/jpeg" }));
      updatePlayer(cropState.playerId, { photoUrl: response.photo_url, originalPhotoUrl });
      await saveField(cropState.playerId, "photo", {
        photoUrl: response.photo_url,
        originalPhotoUrl,
        photoBox: players.find((player) => player.id === cropState.playerId)?.photoBox ?? layout.photo,
      });
      await releaseField(cropState.playerId, "photo");
      setCropState(null);
      pushToast({ variant: "success", title: "Photo ready", description: "You can reopen Edit image at any time to change its crop and zoom." });
    } catch (error) {
      pushToast({ variant: "error", title: "Could not save photo", description: error instanceof Error ? error.message : "The image edit could not be saved." });
    }
  }

  async function uploadBase() {
    if (!baseFile) return;
    setBusy(true);
    try {
      const result = await api.uploadBackground(baseFile);
      setLayout((current) => ({ ...current, baseImage: result.file_name }));
      setBaseFile(null);
      pushToast({ variant: "success", title: "Sports ID base updated", description: "The new base is now used on every sports ID." });
    } catch (error) {
      pushToast({ variant: "error", title: "Base upload failed", description: error instanceof Error ? error.message : "Could not upload the ID base." });
    } finally {
      setBusy(false);
    }
  }

  async function applyClub() {
    if (!defaultClub.trim()) return;
    const club = defaultClub.trim().toUpperCase();
    const targets = players.filter((player) => player.fullName.trim() && !lockFor(player.id, "club"));
    setPlayers((current) => current.map((player) => ({ ...player, club: player.fullName.trim() && !lockFor(player.id, "club") ? club : player.club })));
    if (collaborationOnline) {
      for (const player of targets) {
        if (!await acquireField(player.id, "club")) continue;
        await saveField(player.id, "club", club);
        await releaseField(player.id, "club");
      }
    }
    pushToast({ variant: "success", title: "Club applied", description: `Applied ${club} to ${targets.length} unlocked player row${targets.length === 1 ? "" : "s"}.` });
  }

  function buildSheets() {
    if (!completePlayers.length) {
      pushToast({ variant: "info", title: "Add players first", description: "Enter at least one full name before building sheets." });
      return;
    }
    if (!fit.width || !fit.height) {
      pushToast({ variant: "error", title: "Sheet does not fit", description: "Reduce the margins, gaps, or card size until the A4 warning clears." });
      return;
    }
    sheetsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    pushToast({ variant: "success", title: `${pageCount} sheet${pageCount === 1 ? "" : "s"} ready`, description: `${completePlayers.length} sports IDs arranged 10 per A4 page.` });
  }

  async function makePdf(print = false) {
    if (!completePlayers.length || !fit.width || !fit.height) return buildSheets();
    const printWindow = print ? window.open("about:blank", "_blank") : null;
    setBusy(true);
    try {
      const pdf = await buildSportsPdf(completePlayers, layout, settings, api.baseUrl);
      if (print) {
        const url = pdf.output("bloburl").toString();
        if (printWindow) printWindow.location.href = url;
        else window.open(url, "_blank", "noopener,noreferrer");
        pushToast({ variant: "info", title: "Print file opened", description: "Use the PDF viewer's Print button to print every A4 sheet." });
      } else {
        pdf.save(sportsPdfFilename());
        pushToast({ variant: "success", title: "A4 PDF downloaded", description: `${pageCount} print-ready sheet${pageCount === 1 ? "" : "s"} exported.` });
      }
    } catch (error) {
      printWindow?.close();
      pushToast({ variant: "error", title: "Could not create sheets", description: error instanceof Error ? error.message : "PDF generation failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="rounded-xl border-slate-200">
        <CardHeader className="p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-700">Sports ID production</p><CardTitle className="mt-1 text-xl">A4 ID sheets</CardTitle><p className="mt-1 text-sm text-slate-500">Enter players once, adjust each uneven photo, then print 10 IDs on every A4 sheet.</p></div>
            <div className="flex flex-wrap items-center gap-2"><label className="flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-500"><span>You are</span><Input value={operatorName} maxLength={80} onChange={(event) => setOperatorName(event.target.value || "Operator")} className="h-7 w-32 border-0 bg-slate-50 px-2 text-xs font-semibold shadow-none" /></label><span className={cn("inline-flex h-9 items-center gap-2 rounded-md border px-3 text-xs font-medium", saveStatus === "local" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800")}>{saveStatus === "loading" || saveStatus === "saving" ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{saveStatus === "loading" ? "Restoring..." : saveStatus === "saving" ? "Autosaving..." : saveStatus === "local" ? "Offline · saved locally" : `Live · ${otherEditors} other editor${otherEditors === 1 ? "" : "s"}`}</span><Button variant="outline" onClick={() => void addRows(5)}><Plus className="mr-2 h-4 w-4" />Add 5 rows</Button><Button onClick={buildSheets}><FileImage className="mr-2 h-4 w-4" />Build sheets</Button><Button variant="outline" disabled={busy} onClick={() => void makePdf(false)}><Download className="mr-2 h-4 w-4" />PDF</Button><Button variant="outline" disabled={busy} onClick={() => void makePdf(true)}><Printer className="mr-2 h-4 w-4" />Print all</Button></div>
          </div>
        </CardHeader>
      </Card>

      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr),340px]">
        <Card className="rounded-xl border-slate-200">
          <CardHeader className="border-b border-slate-200 p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><CardTitle className="text-base">Player list</CardTitle><p className="mt-1 text-xs text-slate-500">DOB is optional. Empty rows are ignored when sheets are created.</p></div>
              <div className="flex items-end gap-2"><label className="grid gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500"><span>Club for entered rows</span><Input value={defaultClub} onChange={(event) => setDefaultClub(event.target.value.toUpperCase())} placeholder="e.g. RUSUNUNGUKO FC" className="h-9 w-52 rounded-lg uppercase" /></label><Button size="sm" variant="outline" onClick={applyClub}><Copy className="mr-2 h-4 w-4" />Apply</Button></div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-[610px] overflow-auto">
              <table className="w-full min-w-[980px] border-collapse text-sm">
                <thead className="sticky top-0 z-10 bg-slate-50 text-left text-[10px] uppercase tracking-[0.13em] text-slate-500"><tr><th className="w-12 px-3 py-3">No.</th><th className="min-w-56 px-3 py-3">Full name</th><th className="w-40 px-3 py-3">DOB optional</th><th className="min-w-48 px-3 py-3">Club / team</th><th className="w-80 px-3 py-3">Photo</th><th className="w-12 px-3 py-3" /></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {players.map((player, index) => {
                    const nameLock = lockFor(player.id, "name");
                    const dobLock = lockFor(player.id, "dob");
                    const clubLock = lockFor(player.id, "club");
                    const photoLock = lockFor(player.id, "photo");
                    const nameActive = activeCell?.rowId === player.id && activeCell.field === "name";
                    const dobActive = activeCell?.rowId === player.id && activeCell.field === "dob";
                    const clubActive = activeCell?.rowId === player.id && activeCell.field === "club";
                    return (
                    <tr key={player.id} className={cn("bg-white", player.fullName && "hover:bg-emerald-50/30")}>
                      <td className="px-3 py-2 text-xs font-semibold text-slate-400">{index + 1}</td>
                      <td className="px-3 py-2"><Input value={player.fullName} disabled={Boolean(nameLock)} readOnly={collaborationOnline && !nameActive} onFocus={() => void acquireField(player.id, "name")} onBlur={(event) => { if (nameActive) void finishCell(player.id, "name", event.currentTarget.value); }} onChange={(event) => updateCell(player.id, "name", event.target.value.replace(/[^\p{L}' -]/gu, "").toUpperCase())} placeholder="PLAYER FULL NAME" title={nameLock ? `${nameLock.owner_name} is editing` : "Click to edit"} className={cn("h-9 rounded-lg uppercase", nameLock && "border-rose-500 bg-rose-50", nameActive && "border-emerald-600 ring-2 ring-emerald-100")} />{nameLock ? <span className="mt-1 block text-[10px] font-medium text-rose-600">{nameLock.owner_name} editing</span> : null}</td>
                      <td className="px-3 py-2"><Input value={player.dob} disabled={Boolean(dobLock)} readOnly={collaborationOnline && !dobActive} onFocus={() => void acquireField(player.id, "dob")} onBlur={(event) => { if (dobActive) void finishCell(player.id, "dob", event.currentTarget.value); }} onChange={(event) => updateCell(player.id, "dob", formatDob(event.target.value))} placeholder="28/03/2003" inputMode="numeric" title={dobLock ? `${dobLock.owner_name} is editing` : "Click to edit"} className={cn("h-9 rounded-lg", dobLock && "border-rose-500 bg-rose-50", dobActive && "border-emerald-600 ring-2 ring-emerald-100")} />{dobLock ? <span className="mt-1 block text-[10px] font-medium text-rose-600">{dobLock.owner_name} editing</span> : null}</td>
                      <td className="px-3 py-2"><Input value={player.club} disabled={Boolean(clubLock)} readOnly={collaborationOnline && !clubActive} onFocus={() => void acquireField(player.id, "club")} onBlur={(event) => { if (clubActive) void finishCell(player.id, "club", event.currentTarget.value); }} onChange={(event) => updateCell(player.id, "club", event.target.value.toUpperCase())} placeholder="CLUB OR TEAM" title={clubLock ? `${clubLock.owner_name} is editing` : "Click to edit"} className={cn("h-9 rounded-lg uppercase", clubLock && "border-rose-500 bg-rose-50", clubActive && "border-emerald-600 ring-2 ring-emerald-100")} />{clubLock ? <span className="mt-1 block text-[10px] font-medium text-rose-600">{clubLock.owner_name} editing</span> : null}</td>
                      <td className="px-3 py-2">
                        <div className={cn("flex items-center gap-2 rounded-md border border-transparent p-1", photoLock && "border-rose-500 bg-rose-50")}>
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-50">{player.photoUrl ? <img src={`${api.baseUrl}${player.photoUrl}`} alt="" className="h-full w-full object-cover" /> : null}</div>
                          <label className={cn("inline-flex h-9 cursor-pointer items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium hover:bg-slate-50", photoLock && "pointer-events-none opacity-50")}><ImagePlus className="mr-2 h-4 w-4" />{player.photoUrl ? "Replace" : "Add photo"}<input type="file" accept="image/*" disabled={Boolean(photoLock)} className="sr-only" onChange={(event) => void selectPhoto(player.id, event)} /></label>
                          <Button size="sm" variant="outline" className="h-9 px-3" disabled={!player.photoUrl || Boolean(photoLock)} onClick={() => void editPhoto(player)}><Crop className="mr-2 h-3.5 w-3.5" />Crop</Button>
                          <Button size="sm" variant="outline" className="h-9 px-3" disabled={!player.photoUrl || Boolean(photoLock)} onClick={() => void openPhotoFrame(player.id)}><Pencil className="mr-2 h-3.5 w-3.5" />Edit image</Button>
                        </div>
                        {photoLock ? <span className="mt-1 block text-[10px] font-medium text-rose-600">{photoLock.owner_name} editing photo</span> : null}
                      </td>
                      <td className="px-3 py-2"><Button size="sm" variant="ghost" className="h-9 w-9 px-0 text-red-600" onClick={() => void deleteRow(player.id)} aria-label={`Remove row ${index + 1}`}><Trash2 className="h-4 w-4" /></Button></td>
                    </tr>
                  );})}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3"><span className="text-xs text-slate-500">{completePlayers.length} entered · {players.filter((player) => player.photoUrl).length} with photos</span><Button size="sm" variant="outline" onClick={() => void addRows(1)}><Plus className="mr-2 h-4 w-4" />Add row</Button></div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="rounded-xl border-slate-200"><CardHeader className="p-4 pb-2"><CardTitle className="text-base">Card base</CardTitle></CardHeader><CardContent className="space-y-3 p-4 pt-2"><SportsCardPreview player={masterPreviewPlayer} layout={layout} compact /><Button size="sm" variant="outline" className="w-full" onClick={() => setMasterFrameOpen(true)}><Pencil className="mr-2 h-4 w-4" />Set photo area for every ID</Button><div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Position text on every ID</p><div className="grid grid-cols-3 gap-2">{(["name", "dob", "club"] as SportsTextField[]).map((field) => <Button key={field} size="sm" variant="outline" className="px-2" onClick={() => setTextFrameField(field)}>{field === "club" ? "Club name" : field.toUpperCase()}</Button>)}</div></div><div className="grid gap-2"><Input type="file" accept="image/png,image/jpeg" onChange={(event) => setBaseFile(event.target.files?.[0] ?? null)} className="h-10 rounded-lg p-2" /><Button size="sm" onClick={() => void uploadBase()} disabled={!baseFile || busy}><ImagePlus className="mr-2 h-4 w-4" />Upload sports base</Button>{layout.baseImage ? <Button size="sm" variant="outline" onClick={() => setLayout((current) => ({ ...current, baseImage: "" }))}><RotateCcw className="mr-2 h-4 w-4" />Use clean default</Button> : null}</div><details className="rounded-lg border border-slate-200 bg-slate-50 p-3"><summary className="cursor-pointer text-xs font-semibold text-slate-700">Exact text measurements</summary><div className="mt-3 grid grid-cols-3 gap-2">{(["name", "dob", "club"] as const).map((key) => <div key={key} className="space-y-2"><p className="text-[10px] font-semibold uppercase text-slate-500">{key}</p><NumberControl label="X" value={layout[key].x} max={SPORTS_CARD_WIDTH} step={1} onChange={(value) => setLayout({ ...layout, [key]: { ...layout[key], x: value } })} /><NumberControl label="Y" value={layout[key].y} max={SPORTS_CARD_HEIGHT} step={1} onChange={(value) => setLayout({ ...layout, [key]: { ...layout[key], y: value } })} /><NumberControl label="Font" value={layout[key].fontSize} min={12} max={80} step={1} onChange={(value) => setLayout({ ...layout, [key]: { ...layout[key], fontSize: value } })} /></div>)}</div></details></CardContent></Card>

          <Card className="rounded-xl border-slate-200"><CardHeader className="p-4 pb-2"><CardTitle className="text-base">A4 measurements</CardTitle></CardHeader><CardContent className="p-4 pt-2"><div className="grid grid-cols-2 gap-3"><NumberControl label="Card width mm" value={settings.cardWidthMm} min={50} max={100} onChange={(value) => setSettings({ ...settings, cardWidthMm: value })} /><NumberControl label="Card height mm" value={settings.cardHeightMm} min={35} max={60} onChange={(value) => setSettings({ ...settings, cardHeightMm: value })} /><NumberControl label="Left margin mm" value={settings.marginLeftMm} max={60} onChange={(value) => setSettings({ ...settings, marginLeftMm: value })} /><NumberControl label="Top margin mm" value={settings.marginTopMm} max={40} onChange={(value) => setSettings({ ...settings, marginTopMm: value })} /><NumberControl label="Column gap mm" value={settings.gapXmm} max={20} onChange={(value) => setSettings({ ...settings, gapXmm: value })} /><NumberControl label="Row gap mm" value={settings.gapYmm} max={12} onChange={(value) => setSettings({ ...settings, gapYmm: value })} /></div><div className={cn("mt-3 rounded-lg border px-3 py-2 text-xs", fit.width && fit.height ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700")}>{fit.width && fit.height ? "10 cards fit on A4." : `Layout exceeds A4${!fit.width && !fit.height ? " width and height" : !fit.width ? " width" : " height"}.`}</div></CardContent></Card>
        </div>
      </div>

      <div ref={sheetsRef} className="scroll-mt-4">
      <Card className="rounded-xl border-slate-200">
        <CardHeader className="border-b border-slate-200 p-4"><div className="flex items-center justify-between"><div><CardTitle className="text-base">A4 sheet preview</CardTitle><p className="mt-1 text-xs text-slate-500">{pageCount} page{pageCount === 1 ? "" : "s"} · 10 IDs per page · measurements shown at print proportion</p></div><UsersRound className="h-5 w-5 text-emerald-700" /></div></CardHeader>
        <CardContent className="flex flex-wrap items-start justify-center gap-6 bg-slate-100 p-5">
          {Array.from({ length: pageCount }, (_, pageIndex) => {
            const pagePlayers = completePlayers.slice(pageIndex * CARDS_PER_PAGE, (pageIndex + 1) * CARDS_PER_PAGE);
            const middleX = ((settings.marginLeftMm + settings.cardWidthMm + settings.gapXmm / 2) / A4_WIDTH_MM) * 100;
            return <div key={pageIndex} className="space-y-2"><p className="text-center text-xs font-semibold text-slate-500">Sheet {pageIndex + 1}</p><div className="sports-a4-page">{pagePlayers.map((player, index) => { const column = index % 2; const row = Math.floor(index / 2); return <div key={player.id} className="absolute overflow-hidden" style={{ left: `${((settings.marginLeftMm + column * (settings.cardWidthMm + settings.gapXmm)) / A4_WIDTH_MM) * 100}%`, top: `${((settings.marginTopMm + row * (settings.cardHeightMm + settings.gapYmm)) / A4_HEIGHT_MM) * 100}%`, width: `${(settings.cardWidthMm / A4_WIDTH_MM) * 100}%`, height: `${(settings.cardHeightMm / A4_HEIGHT_MM) * 100}%` }}><SportsCardPreview player={player} layout={layout} compact /></div>; })}<div className="sports-cut-line sports-cut-vertical" style={{ left: `${middleX}%` }} />{Array.from({ length: 4 }, (_, row) => { const cutY = ((settings.marginTopMm + (row + 1) * settings.cardHeightMm + (row + 0.5) * settings.gapYmm) / A4_HEIGHT_MM) * 100; return <div key={row} className="sports-cut-line sports-cut-horizontal" style={{ top: `${cutY}%` }} />; })}</div></div>;
          })}
        </CardContent>
      </Card>
      </div>

      {cropState ? <PhotoCropDialog state={cropState} aspect={(players.find((player) => player.id === cropState.playerId)?.photoBox.width ?? 1) / (players.find((player) => player.id === cropState.playerId)?.photoBox.height ?? 1)} onClose={closeCropEditor} onFinish={finishCrop} /> : null}
      {masterFrameOpen ? <PhotoFrameDialog master player={masterPreviewPlayer} layout={layout} onClose={() => setMasterFrameOpen(false)} onSave={applyMasterPhotoBox} /> : null}
      {textFrameField ? <TextFrameDialog field={textFrameField} player={masterPreviewPlayer} layout={layout} onClose={() => setTextFrameField(null)} onSave={(value) => { setLayout((current) => ({ ...current, [textFrameField]: value })); setTextFrameField(null); pushToast({ variant: "success", title: "Text position saved", description: "This position and size now applies to every sports ID." }); }} /> : null}
      {framePlayer ? <PhotoFrameDialog player={framePlayer} layout={layout} onClose={() => { void releaseField(framePlayer.id, "photo"); setFramePlayerId(null); }} onSave={(photoBox) => { updatePlayer(framePlayer.id, { photoBox }); void saveField(framePlayer.id, "photo", { photoUrl: framePlayer.photoUrl, originalPhotoUrl: framePlayer.originalPhotoUrl, photoBox }).then(() => releaseField(framePlayer.id, "photo")); setFramePlayerId(null); pushToast({ variant: "success", title: "Photo frame saved", description: "Only this player's ID uses these photo measurements." }); }} /> : null}
    </div>
  );
}
