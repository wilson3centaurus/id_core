import { motion } from "framer-motion";

import type { TemplateConfig } from "@/lib/types";
import { cn } from "@/lib/utils";


type SelectedItem = { type: "photo" } | { type: "field"; key: string };

type TemplateCanvasProps = {
  template: TemplateConfig;
  previewBaseUrl: string;
  selected?: SelectedItem;
  onSelect: (item: SelectedItem) => void;
  onMoveField: (key: string, deltaX: number, deltaY: number) => void;
  onMovePhoto: (deltaX: number, deltaY: number) => void;
};


export function TemplateCanvas({ template, previewBaseUrl, selected, onMoveField, onMovePhoto, onSelect }: TemplateCanvasProps) {
  const scale = 0.6;
  const canvasWidth = template.canvas_width * scale;
  const canvasHeight = template.canvas_height * scale;

  return (
    <div className="overflow-auto rounded-[32px] border border-white/15 bg-slate-950/70 p-4">
      <div className="relative mx-auto rounded-[26px] border border-white/10 shadow-2xl" style={{ width: canvasWidth, height: canvasHeight }}>
        <img
          src={`${previewBaseUrl}/${template.background_image}`}
          alt={template.name}
          className="absolute inset-0 h-full w-full rounded-[26px] object-cover"
        />

        <motion.button
          type="button"
          drag
          dragMomentum={false}
          onClick={() => onSelect({ type: "photo" })}
          onDragEnd={(_, info) => onMovePhoto(info.offset.x / scale, info.offset.y / scale)}
          className={cn(
            "absolute overflow-hidden rounded-[28px] border-2 border-dashed border-white/70 bg-white/20 backdrop-blur-sm",
            selected?.type === "photo" && "ring-4 ring-cyan-300/50",
          )}
          style={{
            left: template.photo.x * scale,
            top: template.photo.y * scale,
            width: template.photo.width * scale,
            height: template.photo.height * scale,
            borderRadius: template.photo.shape === "circle" ? "999px" : `${Math.max(8, template.photo.radius * scale)}px`,
          }}
        >
          <div className="flex h-full items-center justify-center text-xs font-semibold uppercase tracking-[0.2em] text-white">Photo</div>
        </motion.button>

        {template.fields.map((field) => (
          <motion.button
            key={field.key}
            type="button"
            drag
            dragMomentum={false}
            onClick={() => onSelect({ type: "field", key: field.key })}
            onDragEnd={(_, info) => onMoveField(field.key, info.offset.x / scale, info.offset.y / scale)}
            className={cn(
              "absolute rounded-2xl border border-white/20 bg-black/20 px-3 py-2 text-left shadow-lg backdrop-blur-sm",
              selected?.type === "field" && selected.key === field.key && "ring-4 ring-emerald-300/50",
            )}
            style={{
              left: field.x * scale,
              top: field.y * scale,
              width: field.width * scale,
              minHeight: field.height * scale,
              color: field.color,
              fontSize: Math.max(10, field.font_size * scale),
            }}
          >
            {field.label}
          </motion.button>
        ))}
      </div>
    </div>
  );
}
