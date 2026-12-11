import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

from analyse_artwork import analyse, classify_aspect


class ArtworkAnalysisTests(unittest.TestCase):
    def make_image(self, size: tuple[int, int]) -> Path:
        temp = tempfile.NamedTemporaryFile(suffix=".png", delete=False)
        temp.close()
        image = Image.new("RGB", size, (30, 40, 50))
        draw = ImageDraw.Draw(image)
        draw.ellipse(
            (size[0] * 0.58, size[1] * 0.2, size[0] * 0.9, size[1] * 0.65),
            fill=(235, 170, 90),
        )
        image.save(temp.name)
        self.addCleanup(Path(temp.name).unlink, missing_ok=True)
        return Path(temp.name)

    def test_aspect_ratio_classification(self):
        self.assertEqual(classify_aspect(1600, 900), "landscape")
        self.assertEqual(classify_aspect(900, 1600), "portrait")
        self.assertEqual(classify_aspect(1000, 1000), "square")

    def test_profile_contains_renderer_contract(self):
        path = self.make_image((1200, 800))
        result = analyse(path)
        profile = result["visualProfile"]
        self.assertEqual(profile["version"], 1)
        self.assertEqual(profile["composition"], "landscape")
        self.assertIn("focalPoint", profile)
        self.assertIn("safeRegions", profile)
        self.assertIn("confidence", profile)
        self.assertEqual(result["source"]["width"], 1200)
        self.assertEqual(len(result["source"]["sha256"]), 64)

    def test_human_composition_override_is_preserved(self):
        path = self.make_image((1200, 800))
        result = analyse(path, "ensemble")
        self.assertEqual(result["visualProfile"]["composition"], "ensemble")

    def test_small_images_are_rejected(self):
        path = self.make_image((40, 40))
        with self.assertRaises(ValueError):
            analyse(path)


if __name__ == "__main__":
    unittest.main()
