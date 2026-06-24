import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/api";
import type { DataSourceItem, JobStatus, TemplateConfig } from "@/lib/types";
import { formatPercentage } from "@/lib/utils";


export function GeneratePage() {
  const [datasets, setDatasets] = useState<DataSourceItem[]>([]);
  const [collections, setCollections] = useState<DataSourceItem[]>([]);
  const [templates, setTemplates] = useState<TemplateConfig[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [collectionId, setCollectionId] = useState("demo");
  const [templateId, setTemplateId] = useState("rusununguko_reference");
  const [job, setJob] = useState<JobStatus | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    Promise.all([api.listDatasets(), api.listPhotoCollections(), api.listTemplates()])
      .then(([datasetList, collectionList, templateList]) => {
        setDatasets(datasetList);
        setCollections(collectionList);
        setTemplates(templateList);
        setDatasetId(datasetList[0]?.id ?? "");
        setCollectionId(collectionList[0]?.id ?? "demo");
        setTemplateId(templateList.find((template) => template.id === "rusununguko_reference")?.id ?? templateList[0]?.id ?? "rusununguko_reference");
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (!job || !["queued", "running"].includes(job.state)) {
      return;
    }

    const interval = window.setInterval(() => {
      api.getGenerationJob(job.id).then(setJob).catch(console.error);
    }, 1200);

    return () => window.clearInterval(interval);
  }, [job]);

  const handleGenerate = async () => {
    if (!datasetId || !collectionId || !templateId) {
      setStatus("Select a dataset, photo collection, and template.");
      return;
    }

    const nextJob = await api.createGenerationJob({
      dataset_id: datasetId,
      photo_collection_id: collectionId,
      template_id: templateId,
      school_id: "demo",
      include_zip: true,
    });
    setJob(nextJob);
    setStatus("Generation started.");
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[0.85fr,1.15fr]">
      <Card>
        <CardHeader>
          <CardTitle>Generate ID Batch</CardTitle>
          <CardDescription>Run the rendering engine asynchronously and monitor progress in real time.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <select title="Select dataset" className="flex h-11 w-full rounded-2xl border border-border bg-white/70 px-4 text-sm dark:bg-slate-950/45" value={datasetId} onChange={(event) => setDatasetId(event.target.value)}>
            {datasets.map((dataset) => (
              <option key={dataset.id} value={dataset.id}>{dataset.label}</option>
            ))}
          </select>
          <select title="Select photo collection" className="flex h-11 w-full rounded-2xl border border-border bg-white/70 px-4 text-sm dark:bg-slate-950/45" value={collectionId} onChange={(event) => setCollectionId(event.target.value)}>
            {collections.map((collection) => (
              <option key={collection.id} value={collection.id}>{collection.label}</option>
            ))}
          </select>
          <select title="Select template" className="flex h-11 w-full rounded-2xl border border-border bg-white/70 px-4 text-sm dark:bg-slate-950/45" value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>{template.name}</option>
            ))}
          </select>
          <Button onClick={() => void handleGenerate()}>Start batch generation</Button>
          {status ? <p className="text-sm text-muted-foreground">{status}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Job Monitor</CardTitle>
          <CardDescription>Track generation state, progress, errors, and downloadable outputs.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {job ? (
            <>
              <div className="rounded-[24px] border border-border bg-white/60 p-5 dark:bg-slate-950/35">
                <div className="mb-3 flex items-center justify-between">
                  <p className="font-medium">{job.message}</p>
                  <span className="text-sm uppercase tracking-[0.24em] text-cyan-500">{job.state}</span>
                </div>
                <Progress value={job.progress} />
                <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
                  <span>{job.completed}/{job.total || 0} students</span>
                  <span>{formatPercentage(job.progress)}</span>
                </div>
              </div>

              {job.zip_url ? (
                <a href={`${api.baseUrl}${job.zip_url}`} target="_blank" rel="noreferrer" className="inline-flex rounded-full bg-primary px-5 py-3 text-sm font-medium text-primary-foreground">
                  Download ZIP archive
                </a>
              ) : null}

              {job.errors.length ? (
                <div className="rounded-[24px] border border-red-300/40 bg-red-50/70 p-4 text-sm text-red-800 dark:bg-red-950/20 dark:text-red-200">
                  {job.errors.map((error) => (
                    <p key={error}>{error}</p>
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No active job yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
