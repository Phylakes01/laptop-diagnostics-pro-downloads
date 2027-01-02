"""Launch test of the pinned, unmodified public app without automation flags."""
import os
from pathlib import Path
import subprocess
import time

binary = Path(os.environ["BUNDLE"]).resolve() / "Contents/MacOS/Electron"
with subprocess.Popen([str(binary)], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE) as p:
    try:
        for _ in range(12):
            if p.poll() is not None:
                stderr = p.stderr.read(1500).decode(errors="replace")
                for marker in ("Library not loaded", "wrong architecture", "code signature", "SIGABRT", "FATAL", "Unable to find"):
                    if marker in stderr:
                        print("Startup diagnostic:", marker)
                raise SystemExit(f"Application exited early with status {p.returncode}")
            time.sleep(1)
        children = subprocess.run(["ps", "-axo", "ppid=,args="], capture_output=True, text=True, check=True)
        if not any(line.lstrip().startswith(str(p.pid) + " ") and "--type=renderer" in line for line in children.stdout.splitlines()):
            raise SystemExit("No app renderer found")
        print("PASS: original binary and renderer running after 12 seconds")
    finally:
        if p.poll() is None:
            p.terminate()
            try:
                p.wait(timeout=10)
            except subprocess.TimeoutExpired:
                p.kill()
