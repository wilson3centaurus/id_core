"""Run: python -m unittest discover -s backend/tests (with PYTHONPATH=backend)."""
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from app.api.routes import portraits as p


class PortraitTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.assets_patch = patch.object(p, "ASSETS", root / "assets")
        self.templates_patch = patch.object(p, "TEMPLATES", root / "templates")
        self.assets_patch.start(); self.templates_patch.start()
        app = FastAPI(); app.include_router(p.router)
        self.client = TestClient(app)
        self.frame = self.upload(Image.new("RGBA", (400, 500), "blue"))
        self.photo = self.upload(Image.new("RGBA", (100, 100), "red"))
        self.template = {"id": "a" * 32, "name": "School portrait", "frame": self.frame,
                         "background": None, "mode": "embedded",
                         "window": {"x": 0.25, "y": 0.2, "width": 0.5, "height": 0.6}}

    def tearDown(self):
        self.client.close(); self.assets_patch.stop(); self.templates_patch.stop(); self.temp.cleanup()

    def upload(self, image):
        buffer = BytesIO(); image.save(buffer, "PNG")
        response = self.client.post("/portraits/assets", files={"file": ("image.png", buffer.getvalue(), "image/png")})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["name"]

    def save(self):
        response = self.client.post("/portraits/templates", json=self.template)
        self.assertEqual(response.status_code, 200, response.text)

    def export(self, **kwargs):
        return self.client.post("/portraits/export", json={"template_id": self.template["id"], "photo": self.photo, **kwargs})

    def test_template_persistence_and_multiple_templates(self):
        self.save()
        self.template["id"] = "b" * 32; self.template["name"] = "Second frame"; self.save()
        self.assertEqual(len(self.client.get("/portraits/templates").json()), 2)
        self.assertEqual(p.read_template("b" * 32).name, "Second frame")

    def test_clipping_and_embedded_background(self):
        self.save()
        response = self.export(zoom=5)
        self.assertEqual(response.status_code, 200)
        image = Image.open(BytesIO(response.content))
        self.assertEqual(image.size, (2400, 3000))
        self.assertAlmostEqual(image.info["dpi"][0], 300, delta=0.1)
        self.assertEqual(image.getpixel((100, 100)), (0, 0, 255))
        self.assertEqual(image.getpixel((1200, 1500)), (255, 0, 0))
        self.assertEqual(image.getpixel((599, 1500)), (0, 0, 255))

    def test_foreground_logo_above_student_and_separate_background(self):
        overlay = Image.new("RGBA", (400, 500))
        ImageDraw.Draw(overlay).rectangle((190, 240, 210, 260), fill="green")
        self.template.update(frame=self.upload(overlay), mode="transparent", background=self.upload(Image.new("RGB", (40, 40), "yellow")))
        self.save()
        image = Image.open(BytesIO(self.export().content))
        self.assertEqual(image.getpixel((1200, 1500)), (0, 128, 0))
        self.assertEqual(image.getpixel((900, 1500)), (255, 0, 0))
        self.assertEqual(image.getpixel((1200, 650)), (255, 255, 0))

    def test_metric_jpg_and_pdf_dimensions(self):
        self.save()
        image = Image.open(BytesIO(self.export(format="jpg", size="20x25").content))
        self.assertEqual(image.size, (2362, 2953))
        self.assertEqual(image.info["dpi"], (300, 300))
        import fitz
        for size, dimensions in [("8x10", (576, 720)), ("20x25", (20 / 2.54 * 72, 25 / 2.54 * 72))]:
            document = fitz.open(stream=self.export(format="pdf", size=size).content, filetype="pdf")
            self.assertAlmostEqual(document[0].rect.width, dimensions[0], places=3)
            self.assertAlmostEqual(document[0].rect.height, dimensions[1], places=3)
            document.close()

    def test_whole_design_contained(self):
        self.template["frame"] = self.upload(Image.new("RGB", (500, 500), "blue")); self.save()
        image = Image.open(BytesIO(self.export().content))
        self.assertEqual(image.getpixel((10, 10)), (255, 255, 255))
        self.assertEqual(image.getpixel((10, 310)), (0, 0, 255))
        self.assertEqual(image.getpixel((2390, 2690)), (0, 0, 255))

    def test_invalid_inputs_and_retry_after_removal_failure(self):
        self.assertEqual(self.client.post("/portraits/assets", files={"file": ("bad.png", b"bad")}).status_code, 400)
        self.template["window"]["width"] = 1
        self.assertEqual(self.client.post("/portraits/templates", json=self.template).status_code, 422)
        self.template["window"]["width"] = 0.5
        self.template["frame"] = "../secret.png"
        self.assertEqual(self.client.post("/portraits/templates", json=self.template).status_code, 400)
        buffer = BytesIO(); Image.new("RGB", (20, 20), "red").save(buffer, "PNG")
        with patch.object(p, "remove_background_bytes", side_effect=RuntimeError("model unavailable")):
            response = self.client.post("/portraits/assets?cutout=true", files={"file": ("photo.png", buffer.getvalue())})
            self.assertEqual(response.status_code, 503)
            self.assertIn("retry", response.json()["detail"])
        def recovered(contents, path):
            Image.new("RGBA", (20, 20), (255, 0, 0, 128)).save(path)
        with patch.object(p, "remove_background_bytes", side_effect=recovered):
            response = self.client.post("/portraits/assets?cutout=true", files={"file": ("photo.png", buffer.getvalue())})
            self.assertEqual(response.status_code, 200)


if __name__ == "__main__":
    unittest.main()
