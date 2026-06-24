import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import type { DataSourceItem } from "@/lib/types";


export function PhotosUploadPage() {
  const [collectionId, setCollectionId] = useState("demo");
  const [files, setFiles] = useState<File[]>([]);
  const [collections, setCollections] = useState<DataSourceItem[]>([]);
  const [status, setStatus] = useState("");

  const refresh = () => api.listPhotoCollections().then(setCollections).catch(console.error);

  useEffect(() => {
    refresh();
  }, []);

  const handleUpload = async () => {
    if (!files.length) {
      setStatus("Select one or more profile photos.");
      return;
    }

    const result = await api.uploadPhotos(collectionId, files);
    setStatus(`${result.message}: ${result.collection_id}`);
    refresh();
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[0.95fr,1.05fr]">
      <Card>
        <CardHeader>
          <CardTitle>Upload Photo Folder</CardTitle>
          <CardDescription>Use browser directory selection or multi-file upload. Photos are matched by filename or student ID.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="collection-id">Collection ID</Label>
            <Input id="collection-id" value={collectionId} onChange={(event) => setCollectionId(event.target.value)} placeholder="e.g. demo or school-2026" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="photo-files">Photos</Label>
            <Input
              id="photo-files"
              type="file"
              multiple
              onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
            />
          </div>
          <Button onClick={() => void handleUpload()}>Upload photos</Button>
          {status ? <p className="text-sm text-muted-foreground">{status}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Photo Collections</CardTitle>
          <CardDescription>These collections can be selected when rendering IDs.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {collections.map((collection) => (
            <div key={collection.id} className="rounded-[24px] border border-border bg-white/60 p-4 dark:bg-slate-950/35">
              <p className="font-medium">{collection.label}</p>
              <p className="text-sm text-muted-foreground">{collection.path}</p>
            </div>
          ))}
          {!collections.length ? <p className="text-sm text-muted-foreground">No photo collections found.</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}
