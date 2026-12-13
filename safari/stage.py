"""Stage only runtime files, keeping Safari-specific changes out of Chrome."""
import json
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
web = Path(sys.argv[1])
web.mkdir()
manifest = json.loads((root / "manifest.json").read_text())
# Safari supports nonpersistent background pages. Desktop alerts are optional.
worker = manifest["background"]["service_worker"]
manifest["background"] = {"scripts": [worker], "persistent": False}
manifest["permissions"].remove("notifications")
(web / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
for name in [
    worker, manifest["action"]["default_popup"], manifest["options_page"],
    manifest["icons"]["128"], "popup.js", "options.js", "content.js",
    "alert.html", "alert.js", "style.css",
]:
    shutil.copyfile(root / name, web / name)
print(manifest["version"])
