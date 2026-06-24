import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import type { DataSourceItem, TemplateConfig } from "@/lib/types";


export function TemplatesPage() {
  const [templates, setTemplates] = useState<TemplateConfig[]>([]);
  const [backgrounds, setBackgrounds] = useState<DataSourceItem[]>([]);
  const [backgroundFile, setBackgroundFile] = useState<File | null>(null);
  const [templateFile, setTemplateFile] = useState<File | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [schoolId, setSchoolId] = useState("default-school");
  const [status, setStatus] = useState("");

  const refresh = async () => {
    const [templateData, backgroundData] = await Promise.all([api.listTemplates(), api.listBackgrounds()]);
    setTemplates(templateData);
    setBackgrounds(backgroundData);
  };

  useEffect(() => {
    refresh().catch(console.error);
  }, []);

  const handleBackgroundUpload = async () => {
    if (!backgroundFile) {
      setStatus("Choose a PNG or JPG background first.");
      return;
    }

    const result = await api.uploadBackground(backgroundFile);
    setStatus(`${result.message}: ${result.file_name}`);
    refresh().catch(console.error);
  };

  const handleTemplateImport = async () => {
    if (!templateFile || !templateName.trim()) {
      setStatus("Choose a PDF/image file and enter a template name.");
      return;
    }

    const result = await api.importTemplate({
      file: templateFile,
      templateName,
      templateId: templateId || undefined,
      schoolId,
    });

    setStatus(`${result.message}: ${result.template_id}`);
    setTemplateFile(null);
    refresh().catch(console.error);
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr,1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Templates</CardTitle>
          <CardDescription>JSON-driven layouts with background image mapping and draggable field positions. Imported PDF templates appear here automatically.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {templates.map((template) => (
            <div key={template.id} className="rounded-[24px] border border-border bg-white/60 p-5 dark:bg-slate-950/35">
              <div className="mb-2 flex items-center justify-between">
                <p className="font-display text-lg font-semibold">{template.name}</p>
                <span className="text-xs uppercase tracking-[0.24em] text-cyan-500">{template.school_id}</span>
              </div>
              <p className="mb-2 text-sm text-muted-foreground">{template.description}</p>
              <p className="text-xs text-muted-foreground">Background: {template.background_image}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Import PDF Template</CardTitle>
            <CardDescription>Upload the same PDF you export from CorelDRAW. The system converts page 1 into a background PNG and creates an editable starter template.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="template-name">Template name</Label>
              <Input id="template-name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} placeholder="Rusununguko 2026 Front" />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="template-id">Template ID</Label>
                <Input id="template-id" value={templateId} onChange={(event) => setTemplateId(event.target.value)} placeholder="optional_custom_id" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="school-id">School ID</Label>
                <Input id="school-id" value={schoolId} onChange={(event) => setSchoolId(event.target.value)} />
              </div>
            </div>
            <Input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(event) => setTemplateFile(event.target.files?.[0] ?? null)} />
            <Button onClick={() => void handleTemplateImport()}>Import template PDF/image</Button>
            <p className="text-sm text-muted-foreground">Best workflow: finish the static artwork in CorelDRAW, export as PDF, import it here, then use the editor to place dynamic fields.</p>
            {status ? <p className="text-sm text-muted-foreground">{status}</p> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Manage Backgrounds</CardTitle>
            <CardDescription>Upload standalone image assets when you only need a raw background instead of a full imported template.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input type="file" accept=".png,.jpg,.jpeg" onChange={(event) => setBackgroundFile(event.target.files?.[0] ?? null)} />
            <Button variant="outline" onClick={() => void handleBackgroundUpload()}>Upload background only</Button>
            <div className="space-y-3 pt-4">
              {backgrounds.map((background) => (
                <div key={background.id} className="rounded-[22px] border border-border bg-white/60 p-4 text-sm dark:bg-slate-950/35">
                  <p className="font-medium">{background.label}</p>
                  <p className="text-muted-foreground">{background.path}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
