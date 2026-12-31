"""Install local speech synthesis engines with integrity checks and resumable ranges.

The optional design engine is needed only to audition completely new voices.
The desktop runs one speech engine at a time.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil

from scripts.fetch_local import HOME, HERE, checked, fetch


def prepare(item):
    target = HOME / item["target"]
    if target.is_file() and checked(target, item):
        print("Verified", item["target"], flush=True)
        return
    # The official packs share a speech codec and tokenizer. Copy only
    # assets that independently satisfy the destination manifest.
    common = HOME / "speech" / Path(item["target"]).relative_to(Path(item["target"]).parts[0])
    if target.name != "model.safetensors" or target.parent.name == "speech_tokenizer":
        if common.is_file() and checked(common, item):
            target.parent.mkdir(parents=True, exist_ok=True)
            partial = target.with_suffix(target.suffix + ".copy")
            shutil.copyfile(common, partial)
            if checked(partial, item):
                partial.replace(target)
                print("Reused", item["target"], flush=True)
                return
    fetch(item)


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--verify", action="store_true")
    options.add_argument("--design", action="store_true", help="Also get the optional voice-design studio")
    args = options.parse_args()
    files = json.loads((HERE / "voice-files.json").read_text(encoding="utf8"))
    selected = [item for item in files if args.design or item["target"].startswith("actors/")]
    if not args.verify:
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(prepare, selected))
    failed = [f["target"] for f in selected if not checked(HOME / f["target"], f)]
    if failed:
        raise SystemExit("Missing or damaged assets " + ", ".join(failed))
    print("Verified",len(selected),"speech assets")


if __name__ == "__main__":
    main()
