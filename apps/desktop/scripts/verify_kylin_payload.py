"""Reject ELF payloads incompatible with the Kylin x64 / glibc 2.31 baseline."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def verify_versions(output):
    """Return required glibc tags; reject newer or non-public requirements."""
    # Definitions describe exports, while only the needs section constrains the host.
    needs = output.partition("Version needs section")[2]
    tags = sorted(set(re.findall(r"\bName: (GLIBC_[A-Za-z0-9_.]+)", needs)))
    for tag in tags:
        version = tag[len("GLIBC_"):]
        if not re.fullmatch(r"\d+(?:\.\d+)+", version):
            raise ValueError("unsupported glibc requirement: " + tag)
        if tuple(int(part) for part in version.split(".")) > (2, 31, 0):
            raise ValueError("requires " + tag + ", exceeding glibc 2.31")
    return tags


def verify_directory(root):
    """Inspect regular ELF files in an extracted deb; fail if none are found."""
    report = []
    for path in sorted(root.rglob("*")):
        if path.is_symlink() or not path.is_file():
            continue
        with path.open("rb") as stream:
            header = stream.read(20)
        if header[:4] != b"\x7fELF":
            continue
        if len(header) != 20 or header[4:6] != b"\x02\x01" or int.from_bytes(header[18:20], "little") != 62:
            raise ValueError(str(path) + ": expected little-endian x86_64 ELF")
        output = subprocess.check_output(
            ["readelf", "--version-info", str(path)],
            env={**os.environ, "LC_ALL": "C"}, text=True,
        )
        try:
            versions = verify_versions(output)
        except ValueError as error:
            raise ValueError(str(path) + ": " + str(error)) from error
        report.append({"file": str(path.relative_to(root)), "required_glibc": versions})
    if not report:
        raise ValueError("extracted deb contains no ELF files")
    return {"architecture": "x86_64", "glibc_ceiling": "2.31", "elf_files": report}


if __name__ == "__main__":
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_dir():
        sys.exit("usage: verify_kylin_payload.py <extracted-deb-directory>")
    try:
        print(json.dumps(verify_directory(Path(sys.argv[1])), indent=2))
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        sys.exit("Kylin payload verification failed: " + str(error))
