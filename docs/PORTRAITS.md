# Portraits

Open **Portraits** in the sidebar. Create a template, upload a PNG frame, name it, and position the green portrait window by dragging it or entering percentages. Drag its bottom-right handle to resize. Save the template for reuse.

- **Frame includes its background:** retains the existing background and places the student inside the marked window. Keep logos and text outside this window. A flattened image cannot distinguish foreground lettering from its background.
- **Transparent PNG overlay:** keeps all frame pixels above the student, including decorations overlapping the window. The portrait opening must be transparent.
- Add an optional separate background; it fills the window without stretching. With no background, transparency exports on white.

Select the saved template and upload one student photo. Background removal runs locally on the backend using the existing rembg model. First use needs internet to download the model; subsequent uses can run offline. Processing shows a busy state and failures offer retry. Drag the cutout and use zoom/position controls to adjust its crop. Everything outside the window stays protected. Use a sharp, high-resolution original; 300 DPI output cannot restore detail absent in the uploaded image or cutout.

PNG is the default. JPG and PDF are also available. Exports fit the entire design onto the selected paper, adding white margins if necessary:

| Paper | Raster size at 300 DPI |
| --- | --- |
| 8 × 10 inches (20.32 × 25.4 cm) | 2400 × 3000 |
| 20 × 25 cm | 2362 × 2953 |

PDF pages use the exact physical dimensions. Print at actual size / 100%. Supported secure-context browsers offer a Save As picker. Other browsers use normal downloads; enable the browser setting to ask where to save each download.

Templates are stored in `data/portrait_templates`; uploaded frames, backgrounds and cutouts are in `uploads/portraits`, under the app's configured runtime folder. Include both folders in backups. Portraits are local to that workspace and are not included in the existing cloud-sync implementation. Exports go directly to the user-selected file or browser download location. Existing ID card settings and layouts are separate.

## Verification

Install `backend/requirements-test.txt` in the Python environment. From the repository root in PowerShell:

```powershell
$env:PYTHONPATH = 'backend'
python -m unittest discover -s backend/tests -v
```

Run `npm run build` from `frontend` for TypeScript and production build checks.
