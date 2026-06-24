import { useEffect, useMemo, useState } from "react";

import { TemplateCanvas } from "@/components/editor/template-canvas";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { TemplateConfig } from "@/lib/types";


type SelectedTarget = { type: "photo" } | { type: "field"; key: string };


export function TemplateEditorPage() {
  const [templates, setTemplates] = useState<TemplateConfig[]>([]);
  const [selectedId, setSelectedId] = useState<string>("rusununguko_reference");
  const [draft, setDraft] = useState<TemplateConfig | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<SelectedTarget>({ type: "photo" });
  const [status, setStatus] = useState("");

  useEffect(() => {
    api.listTemplates().then((data) => {
      setTemplates(data);
      const active = data.find((item) => item.id === selectedId) ?? data[0];
      if (active) {
        setSelectedId(active.id);
        setDraft(active);
      }
    }).catch(console.error);
  }, []);

  useEffect(() => {
    if (!selectedId) {
      return;
    }
    api.getTemplate(selectedId).then(setDraft).catch(console.error);
  }, [selectedId]);

  const selectedField = useMemo(() => {
    if (!draft || selectedTarget.type !== "field") {
      return null;
    }
    return draft.fields.find((field) => field.key === selectedTarget.key) ?? null;
  }, [draft, selectedTarget]);

  if (!draft) {
    return <div className="glass-card rounded-[32px] p-8">Loading template editor...</div>;
  }

  const updateField = (key: string, patch: Partial<TemplateConfig["fields"][number]>) => {
    setDraft((current) => {
      if (!current) {
        return current;
      }
      return {
        ...current,
        fields: current.fields.map((field) => (field.key === key ? { ...field, ...patch } : field)),
      };
    });
  };

  const saveTemplate = async () => {
    const saved = await api.saveTemplate(draft);
    setDraft(saved);
    setStatus("Template saved successfully.");
    setTemplates((current) => current.map((item) => (item.id === saved.id ? saved : item)));
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1.2fr,0.8fr]">
      <Card>
        <CardHeader>
          <CardTitle>Visual Layout Editor</CardTitle>
          <CardDescription>Drag fields on canvas, adjust typography, resize the photo frame, and persist the layout to JSON.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <select
            title="Select template"
            className="flex h-11 w-full rounded-2xl border border-border bg-white/70 px-4 text-sm dark:bg-slate-950/45"
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
          <TemplateCanvas
            template={draft}
            previewBaseUrl={api.baseUrl}
            selected={selectedTarget}
            onSelect={setSelectedTarget}
            onMoveField={(key, deltaX, deltaY) => {
              const field = draft.fields.find((item) => item.key === key);
              if (!field) {
                return;
              }
              updateField(key, { x: Math.round(field.x + deltaX), y: Math.round(field.y + deltaY) });
            }}
            onMovePhoto={(deltaX, deltaY) =>
              setDraft((current) =>
                current
                  ? {
                      ...current,
                      photo: {
                        ...current.photo,
                        x: Math.round(current.photo.x + deltaX),
                        y: Math.round(current.photo.y + deltaY),
                      },
                    }
                  : current,
              )
            }
          />
          <Button onClick={() => void saveTemplate()}>Save template JSON</Button>
          {status ? <p className="text-sm text-muted-foreground">{status}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Inspector</CardTitle>
          <CardDescription>Edit the selected item precisely for production print layouts.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="template-name">Template name</Label>
            <Input id="template-name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="template-description">Description</Label>
            <Textarea id="template-description" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
          </div>

          {selectedTarget.type === "photo" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Photo width</Label>
                <Input type="number" value={draft.photo.width} onChange={(event) => setDraft({ ...draft, photo: { ...draft.photo, width: Number(event.target.value) } })} />
              </div>
              <div className="space-y-2">
                <Label>Photo height</Label>
                <Input type="number" value={draft.photo.height} onChange={(event) => setDraft({ ...draft, photo: { ...draft.photo, height: Number(event.target.value) } })} />
              </div>
              <div className="space-y-2">
                <Label>Corner radius</Label>
                <Input type="number" value={draft.photo.radius} onChange={(event) => setDraft({ ...draft, photo: { ...draft.photo, radius: Number(event.target.value) } })} />
              </div>
              <div className="space-y-2">
                <Label>Shape</Label>
                <select
                  title="Select photo shape"
                  className="flex h-11 w-full rounded-2xl border border-border bg-white/70 px-4 text-sm dark:bg-slate-950/45"
                  value={draft.photo.shape}
                  onChange={(event) => setDraft({ ...draft, photo: { ...draft.photo, shape: event.target.value as TemplateConfig["photo"]["shape"] } })}
                >
                  <option value="rounded">Rounded</option>
                  <option value="circle">Circle</option>
                  <option value="square">Square</option>
                </select>
              </div>
            </div>
          ) : selectedField ? (
            <div className="grid gap-4">
              <div className="space-y-2">
                <Label>Field label</Label>
                <Input value={selectedField.label} onChange={(event) => updateField(selectedField.key, { label: event.target.value })} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>X</Label>
                  <Input type="number" value={selectedField.x} onChange={(event) => updateField(selectedField.key, { x: Number(event.target.value) })} />
                </div>
                <div className="space-y-2">
                  <Label>Y</Label>
                  <Input type="number" value={selectedField.y} onChange={(event) => updateField(selectedField.key, { y: Number(event.target.value) })} />
                </div>
                <div className="space-y-2">
                  <Label>Width</Label>
                  <Input type="number" value={selectedField.width} onChange={(event) => updateField(selectedField.key, { width: Number(event.target.value) })} />
                </div>
                <div className="space-y-2">
                  <Label>Font size</Label>
                  <Input type="number" value={selectedField.font_size} onChange={(event) => updateField(selectedField.key, { font_size: Number(event.target.value) })} />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Color</Label>
                  <Input type="color" value={selectedField.color} onChange={(event) => updateField(selectedField.key, { color: event.target.value })} className="h-14" />
                </div>
                <div className="space-y-2">
                  <Label>Alignment</Label>
                  <select
                    title="Select text alignment"
                    className="flex h-11 w-full rounded-2xl border border-border bg-white/70 px-4 text-sm dark:bg-slate-950/45"
                    value={selectedField.align}
                    onChange={(event) => updateField(selectedField.key, { align: event.target.value as TemplateConfig["fields"][number]["align"] })}
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
