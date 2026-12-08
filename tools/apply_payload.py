#!/usr/bin/env python3
"""Unpack a publish payload (base64 tar parts + manifest) onto a gh-pages checkout."""
import base64, hashlib, io, json, os, sys, tarfile

payload, dest = sys.argv[1], sys.argv[2]
m = json.load(open(os.path.join(payload, "manifest.json")))
blob = b""
for part in m["parts"]:
    data = open(os.path.join(payload, part["name"]), "rb").read()
    if hashlib.sha256(data).hexdigest() != part["sha256"]:
        sys.exit(f"part checksum mismatch: {part['name']}")
    blob += base64.b64decode(data)
if m["parts"] and hashlib.sha256(blob).hexdigest() != m["tar_sha256"]:
    sys.exit("tar checksum mismatch")
dest_abs = os.path.realpath(dest)
if blob:
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:") as tf:
        for member in tf.getmembers():
            target = os.path.realpath(os.path.join(dest_abs, member.name))
            if not target.startswith(dest_abs + os.sep) or not (member.isfile() or member.isdir()):
                sys.exit(f"unsafe tar member: {member.name}")
        tf.extractall(dest_abs)
for rel in m.get("delete", []):
    target = os.path.realpath(os.path.join(dest_abs, rel))
    if target.startswith(dest_abs + os.sep) and os.path.isfile(target):
        os.remove(target)
        print("deleted", rel)
bad = []
for rel, sha in m.get("files", {}).items():
    p = os.path.join(dest_abs, rel)
    if not os.path.isfile(p) or hashlib.sha256(open(p, "rb").read()).hexdigest() != sha:
        bad.append(rel)
if bad:
    sys.exit(f"{len(bad)} files failed verification, e.g. {bad[:5]}")
print(f"applied build {m['build_id']}: {len(m.get('files', {}))} files checked, {len(m.get('delete', []))} deletions")
