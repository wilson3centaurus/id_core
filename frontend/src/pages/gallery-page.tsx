import { useEffect, useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { GeneratedFile } from "@/lib/types";


export function GalleryPage() {
  const [items, setItems] = useState<GeneratedFile[]>([]);

  useEffect(() => {
    api.listOutputs().then(setItems).catch(console.error);
  }, []);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Generated Output Gallery</CardTitle>
        <CardDescription>Rendered PNG cards are available for QA review and archive download.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <div key={item.url} className="overflow-hidden rounded-[26px] border border-border bg-white/60 dark:bg-slate-950/35">
            <img src={`${api.baseUrl}${item.url}`} alt={item.name} className="aspect-[1.62/1] w-full object-cover" />
            <div className="p-4">
              <p className="font-medium">{item.name}</p>
            </div>
          </div>
        ))}
        {!items.length ? <p className="text-sm text-muted-foreground">No outputs generated yet.</p> : null}
      </CardContent>
    </Card>
  );
}
