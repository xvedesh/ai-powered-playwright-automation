from __future__ import annotations

import platform
import shutil
import subprocess


def detect_os() -> dict:
    system = platform.system()
    release = platform.release()
    version = platform.version()
    return {
        "os": system,
        "release": release,
        "version": version,
        "is_windows": system == "Windows",
        "is_macos": system == "Darwin",
        "is_linux": system == "Linux",
    }


def check_prerequisite(name: str) -> dict:
    path = shutil.which(name)
    return {
        "name": name,
        "installed": path is not None,
        "path": path,
    }


def get_command_version(command: str, version_arg: str = "--version") -> dict:
    try:
        # Resolve .cmd/.bat shims (npm, npx on Windows) to a full path before spawning.
        result = subprocess.run(
            [shutil.which(command) or command, version_arg],
            capture_output=True,
            text=True,
            timeout=15,
        )
        output = (result.stdout or result.stderr).strip()
        return {
            "command": command,
            "success": result.returncode == 0,
            "output": output,
            "returncode": result.returncode,
        }
    except Exception as exc:
        return {
            "command": command,
            "success": False,
            "output": str(exc),
            "returncode": -1,
        }


def detect_environment() -> dict:
    os_info = detect_os()
    checks = {}
    versions = {}
    prerequisites = ["node", "npm", "npx", "python3", "python"]

    for name in prerequisites:
        check = check_prerequisite(name)
        checks[name] = check
        if check["installed"]:
            versions[name] = get_command_version(name)
        else:
            versions[name] = {
                "command": name,
                "success": False,
                "output": "Not installed",
                "returncode": -1,
            }

    recommended_setup = "ready" if all(checks[name]["installed"] for name in ["node", "npm", "npx"]) else "incomplete"
    # A bare PATH hit is not enough: on Windows `python3` is often the Microsoft Store alias,
    # which is on PATH but fails to run. Prefer an interpreter whose --version succeeded.
    usable = [name for name in ("python3", "python") if checks[name]["installed"] and versions[name].get("success")]
    preferred_python = usable[0] if usable else None

    return {
        "os": os_info,
        "checks": checks,
        "versions": versions,
        "preferred_python": preferred_python,
        "recommended_setup": recommended_setup,
    }
