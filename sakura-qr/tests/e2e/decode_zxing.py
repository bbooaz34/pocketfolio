"""Decode QR codes in PNG screenshots with zxing-cpp (the ZXing C++ port).

Usage: python3 -I decode_zxing.py a.png b.png ...
Prints one JSON object per line: {"file": ..., "texts": [...]}.
Exits 3 if zxing-cpp or Pillow is missing, so the caller can report it as skipped.
"""
import json
import sys

try:
    import zxingcpp
    from PIL import Image
except ImportError:
    sys.exit(3)

for path in sys.argv[1:]:
    with Image.open(path) as img:
        results = zxingcpp.read_barcodes(img.convert("RGB"))
    texts = [r.text for r in results if r.format.name in ("QRCode", "QR_CODE")]
    print(json.dumps({"file": path, "texts": texts}), flush=True)
