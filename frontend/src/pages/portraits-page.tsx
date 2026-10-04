import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Download, Loader2, Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { choosePortraitFile, drawPortrait, exportPortrait, loadPortraitImage, portraitRequest, uploadPortrait, type Placement, type PortraitTemplate } from "@/lib/portraits";

const initialPlacement = { x: 0.5, y: 0.5, zoom: 1 };
const newTemplate = (): PortraitTemplate => ({ id: crypto.randomUUID().replace(/-/g, ""), name: "", frame: "", background: null, mode: "embedded", window: { x: 0.15, y: 0.15, width: 0.7, height: 0.7 } });
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function PortraitsPage() {
  const [templates, setTemplates] = useState<PortraitTemplate[]>([]);
  const [template, setTemplate] = useState<PortraitTemplate | null>(null);
  const [editing, setEditing] = useState(false);
  const [placement, setPlacement] = useState<Placement>(initialPlacement);
  const [photo, setPhoto] = useState("");
  const [student, setStudent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [photoFailed, setPhotoFailed] = useState(false);
  const [size, setSize] = useState("8x10");
  const [format, setFormat] = useState("png");
  const [images, setImages] = useState<{ frame: HTMLImageElement; background: HTMLImageElement | null; photo: HTMLImageElement | null } | null>(null);
  const [loadingImages, setLoadingImages] = useState(false);
  const [imageRetry, setImageRetry] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; placement: Placement; template: PortraitTemplate; resize: boolean } | null>(null);
  const geometry = useRef<ReturnType<typeof drawPortrait> | null>(null);
  const disabled = !!busy;

  async function refresh() {
    setBusy("Loading templates…"); setError("");
    try { const saved = await portraitRequest<PortraitTemplate[]>("/templates"); setTemplates(saved); setTemplate(saved[0] ?? null); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(""); }
  }
  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    let cancelled = false;
    setImages(null);
    if (!template?.frame) { setLoadingImages(false); return; }
    setLoadingImages(true);
    Promise.all([loadPortraitImage(template.frame), template.background ? loadPortraitImage(template.background) : Promise.resolve(null), photo ? loadPortraitImage(photo) : Promise.resolve(null)])
      .then(([frame, background, studentPhoto]) => { if (!cancelled) setImages({ frame, background, photo: studentPhoto }); })
      .catch((e) => { if (!cancelled) setError((e as Error).message); })
      .finally(() => { if (!cancelled) setLoadingImages(false); });
    return () => { cancelled = true; };
  }, [template?.frame, template?.background, photo, imageRetry]);

  useEffect(() => {
    if (!canvas.current || !template || !images) return;
    geometry.current = drawPortrait(canvas.current, template, images.frame, images.background, editing ? null : images.photo, placement, size);
    if (editing) {
      const ctx = canvas.current.getContext("2d")!;
      const g = geometry.current;
      ctx.strokeStyle = "#059669"; ctx.lineWidth = 4; ctx.setLineDash([10, 6]);
      ctx.strokeRect(g.x, g.y, g.width, g.height); ctx.setLineDash([]);
      ctx.fillStyle = "#059669"; ctx.fillRect(g.x + g.width - 12, g.y + g.height - 12, 24, 24);
    }
  }, [template, images, placement, editing, size]);

  async function asset(file: File, kind: "frame" | "background" | "photo") {
    setError(""); setStatus(""); setBusy(kind === "photo" ? "Removing background… The first use may download the model. Please keep this page open." : "Uploading image…");
    if (kind === "photo") { setFile(file); setPhoto(""); setPhotoFailed(false); setStudent(file.name.replace(/\.[^.]+$/, "")); }
    try {
      const result = await uploadPortrait(file, kind === "photo");
      if (kind === "photo") { setPhoto(result.name); setPlacement(initialPlacement); setStatus("Background removed. Drag the student or adjust the controls below."); }
      else setTemplate(t => t ? { ...t, [kind]: result.name } : t);
    } catch (e) { setError((e as Error).message); if (kind === "photo") setPhotoFailed(true); }
    finally { setBusy(""); }
  }

  async function save() {
    if (!template) return;
    setBusy("Saving template…"); setError("");
    try {
      const saved = await portraitRequest<PortraitTemplate>("/templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...template, name: template.name.trim() }) });
      setTemplates(ts => [...ts.filter(t => t.id !== saved.id), saved]); setTemplate(saved); setEditing(false); setStatus("Template saved. Upload a student photo to begin.");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(""); }
  }

  async function download() {
    if (!template || !photo) return;
    const filename = `${student.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "student"}-portrait-${size}-300dpi.${format}`;
    setError("");
    try {
      const handle = await choosePortraitFile(filename, format);
      setBusy("Preparing print-quality export…");
      await exportPortrait({ template_id: template.id, photo, student_name: student, ...placement, size, format }, filename, handle);
      setStatus(handle ? "Portrait saved." : "Download ready. Your browser controls the save location.");
    } catch (e) { if ((e as Error).name !== "AbortError") setError((e as Error).message); }
    finally { setBusy(""); }
  }

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * 800 / bounds.width, y: (event.clientY - bounds.top) * 1000 / bounds.height };
  }
  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (disabled || !template || !geometry.current || (!editing && !photo)) return;
    const p = point(event), g = geometry.current;
    const resize = editing && Math.abs(p.x - g.x - g.width) < 28 && Math.abs(p.y - g.y - g.height) < 28;
    if (!resize && (p.x < g.x || p.y < g.y || p.x > g.x + g.width || p.y > g.y + g.height)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { ...p, placement, template, resize };
  }
  function pointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current, g = geometry.current;
    if (!d || !g) return;
    const p = point(event), dx = p.x - d.x, dy = p.y - d.y;
    if (editing) {
      const w = d.template.window;
      const window = d.resize ? { ...w, width: clamp(w.width + dx / g.designWidth, 0.02, 1 - w.x), height: clamp(w.height + dy / g.designHeight, 0.02, 1 - w.y) } : { ...w, x: clamp(w.x + dx / g.designWidth, 0, 1 - w.width), y: clamp(w.y + dy / g.designHeight, 0, 1 - w.height) };
      setTemplate({ ...d.template, window });
    } else setPlacement({ ...d.placement, x: clamp(d.placement.x + dx / g.width, -2, 3), y: clamp(d.placement.y + dy / g.height, -2, 3) });
  }

  const selectClass = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm";
  return <div className="space-y-4">
    <header className="rounded-xl border bg-white p-5"><h1 className="text-2xl font-semibold">Portraits</h1><p className="mt-1 text-sm text-slate-500">Select a template, upload a student, adjust and export.</p></header>
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
      <Card className="space-y-4 rounded-xl p-5">
        <h2 className="font-semibold">1. Portrait template</h2>
        {!editing ? <>
          <label className="block text-sm">Saved template<select aria-label="Saved template" className={selectClass} disabled={disabled} value={template?.id ?? ""} onChange={e => { setTemplate(templates.find(t => t.id === e.target.value) ?? null); setPlacement(initialPlacement); }}><option value="" disabled>Select a template</option>{templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <div className="flex gap-2"><Button variant="outline" disabled={disabled} onClick={() => { setTemplate(newTemplate()); setEditing(true); setError(""); setStatus(""); }}><Plus className="mr-2 h-4 w-4" />New</Button><Button variant="outline" disabled={disabled || !template} onClick={() => setEditing(true)}>Edit template</Button></div>
          {!templates.length && <p className="text-sm text-slate-500">Create your first reusable frame with New.</p>}
        </> : template && <>
          <label className="block text-sm">Template name<Input value={template.name} maxLength={100} disabled={disabled} onChange={e => setTemplate({ ...template, name: e.target.value })} /></label>
          <label className="block text-sm">Base frame (PNG recommended)<Input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled} onChange={e => { const f = e.target.files?.[0]; if (f) void asset(f, "frame"); e.target.value = ""; }} /></label>
          <label className="block text-sm">Frame type<select className={selectClass} value={template.mode} disabled={disabled} onChange={e => setTemplate({ ...template, mode: e.target.value as PortraitTemplate["mode"] })}><option value="embedded">Frame includes its background</option><option value="transparent">Transparent PNG overlay</option></select></label>
          <p className="text-xs leading-5 text-slate-500">{template.mode === "embedded" ? "The student appears over the existing background inside the green window. Keep all logos and text outside this window. For details that overlap the student, use a transparent PNG overlay." : "The complete frame stays above the student. Its portrait opening must be transparent; solid pixels cover the student."}</p>
          <label className="block text-sm">Separate background (optional)<Input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled} onChange={e => { const f = e.target.files?.[0]; if (f) void asset(f, "background"); e.target.value = ""; }} /></label>
          {template.background && <Button variant="ghost" disabled={disabled} onClick={() => setTemplate({ ...template, background: null })}>Remove separate background</Button>}
          <p className="text-sm">Drag the green window to move it. Drag its bottom-right handle to resize.</p>
          <div className="grid grid-cols-2 gap-2">{(["x", "y", "width", "height"] as const).map(key => <label key={key} className="text-xs capitalize">{key} (%)<Input type="number" min={key === "width" || key === "height" ? 2 : 0} max={100} step={0.1} disabled={disabled} value={Math.round(template.window[key] * 1000) / 10} onChange={e => {
            const w = { ...template.window }, value = Number(e.target.value) / 100;
            if (key === "x") w.x = clamp(value, 0, 1 - w.width);
            if (key === "y") w.y = clamp(value, 0, 1 - w.height);
            if (key === "width") w.width = clamp(value, 0.02, 1 - w.x);
            if (key === "height") w.height = clamp(value, 0.02, 1 - w.y);
            setTemplate({ ...template, window: w });
          }} /></label>)}</div>
          <div className="flex gap-2"><Button disabled={disabled || !template.frame || !template.name.trim()} onClick={() => void save()}><Save className="mr-2 h-4 w-4" />Save template</Button><Button variant="ghost" disabled={disabled} onClick={() => { setTemplate(templates.find(t => t.id === template.id) ?? templates[0] ?? null); setEditing(false); }}>Cancel</Button></div>
        </>}
        {!editing && <>
          <hr /><h2 className="font-semibold">2. Student photo</h2>
          <label className="block text-sm">Upload one student photo<Input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled || !template} onChange={e => { const f = e.target.files?.[0]; if (f) void asset(f, "photo"); e.target.value = ""; }} /></label>
          {photoFailed && file && <Button variant="outline" disabled={disabled} onClick={() => void asset(file, "photo")}>Retry background removal</Button>}
          <label className="block text-sm">Student name / filename<Input value={student} maxLength={100} disabled={disabled} onChange={e => setStudent(e.target.value)} /></label>
          <hr /><h2 className="font-semibold">3. Print and export</h2>
          <label className="block text-sm">Print dimensions<select className={selectClass} value={size} disabled={disabled} onChange={e => setSize(e.target.value)}><option value="8x10">8 × 10 inches · 2400 × 3000 px</option><option value="20x25">20 × 25 cm · 2362 × 2953 px</option></select></label>
          <label className="block text-sm">Format<select className={selectClass} value={format} disabled={disabled} onChange={e => setFormat(e.target.value)}><option value="png">PNG (recommended)</option><option value="jpg">JPG</option><option value="pdf">PDF</option></select></label>
          <p className="text-xs leading-5 text-slate-500">300 DPI. The whole frame fits the paper; white margins are added when needed. 8 × 10 inches equals 20.32 × 25.4 cm.</p>
          <Button className="w-full" disabled={disabled || !photo || !template || !images || loadingImages} onClick={() => void download()}><Download className="mr-2 h-4 w-4" />Export {format.toUpperCase()}</Button>
          <p className="text-xs text-slate-500">Choose a save location in supported browsers. Otherwise enable “Ask where to save each file” in your browser’s download settings.</p>
        </>}
      </Card>
      <Card className="space-y-4 rounded-xl p-5">
        <div className="flex items-center justify-between"><h2 className="font-semibold">{editing ? "Mark the portrait window" : "Live preview"}</h2><span className="text-xs text-slate-500">Full design · print proportions</span></div>
        <div aria-live="polite" className="text-sm">{busy && <p className="flex items-center gap-2 text-emerald-700"><Loader2 className="h-4 w-4 shrink-0 animate-spin" />{busy}</p>}{!busy && status && <p className="text-emerald-700">{status}</p>}</div>
        {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}<div className="mt-2 flex gap-2">{!template && !editing && <Button variant="outline" disabled={disabled} onClick={() => void refresh()}>Reload templates</Button>}{template?.frame && !images && !loadingImages && <Button variant="outline" onClick={() => { setError(""); setImageRetry(v => v + 1); }}>Retry preview</Button>}</div></div>}
        <div className="flex min-h-[400px] items-center justify-center rounded-lg border bg-slate-100 p-4">
          {images && template ? <canvas ref={canvas} aria-label={editing ? "Portrait window editor" : "Portrait preview; drag student to adjust crop"} className="max-h-[720px] w-auto max-w-full touch-none cursor-move bg-white shadow-md" style={{ aspectRatio: "4 / 5" }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} /> : <p className="max-w-xs text-center text-sm text-slate-500">{loadingImages ? "Loading preview…" : editing ? "Upload your frame to mark the portrait window." : "Choose or create a template to see your portrait here."}</p>}
        </div>
        {!editing && photo && <div className="space-y-3"><p className="text-sm text-slate-500">Drag the student to position them. The window clips the crop automatically.</p><div className="grid gap-4 sm:grid-cols-3">{(["zoom", "x", "y"] as const).map(key => <label key={key} className="text-sm">{key === "zoom" ? `Zoom · ${Math.round(placement.zoom * 100)}%` : key === "x" ? "Horizontal position" : "Vertical position"}<input aria-label={key === "zoom" ? "Student zoom" : key === "x" ? "Student horizontal position" : "Student vertical position"} className="mt-2 block w-full accent-emerald-700" type="range" min={key === "zoom" ? 0.1 : -2} max={key === "zoom" ? 5 : 3} step={0.01} value={placement[key]} disabled={disabled} onChange={e => setPlacement({ ...placement, [key]: Number(e.target.value) })} /></label>)}</div><Button variant="outline" disabled={disabled} onClick={() => setPlacement(initialPlacement)}>Reset position and crop</Button></div>}
      </Card>
    </div>
  </div>;
}
