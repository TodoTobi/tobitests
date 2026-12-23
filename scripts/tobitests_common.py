"""Shared constants, path/locking helpers, and validation utilities for TobiTests scripts."""

from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple


PROTECTED_DEMO_SLUGS = {
    "tobitests",
    "tobi",
    "vetconnect",
    "vetconnect-demo",
    "tobitests-self-audit",
}

ALLOWED_SEVERITIES = {
    "critical",
    "high",
    "medium",
    "low",
    "Critical",
    "High",
    "Medium",
    "Low",
    "Crítica",
    "Alta",
    "Media",
    "Baja",
}

ALLOWED_STATUSES = {"Confirmed", "Resolved", "Closed"}
ALLOWED_FAILURE_CATEGORIES = {"PRODUCT_BUG", "SELECTOR_FRAGILITY", "ENV_DRIFT"}


def slugify(value: str, fallback: str = "tobitests") -> str:
    """Convert arbitrary project text to a kebab-case slug with configurable fallback."""
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or fallback


def state_path(repo_root: Path, slug: str) -> Path:
    """Return canonical runtime state path under web/public/data/."""
    return repo_root / "web" / "public" / "data" / f"{slug}-state.json"


def atomic_write_text(path: Path, content: str, retries: int = 6, delay: float = 0.05) -> None:
    """Atomic UTF-8 text write with temp file + os.replace and Windows PermissionError retries."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.parent / f".{path.name}.{os.getpid()}.{time.time_ns()}.tmp"
    try:
        tmp_path.write_text(content, encoding="utf-8")
        for attempt in range(retries):
            try:
                os.replace(tmp_path, path)
                break
            except PermissionError:
                if attempt == retries - 1:
                    raise
                time.sleep(delay * (attempt + 1))
    except Exception:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
        raise


def atomic_write_json(path: Path, payload: Dict[str, Any], retries: int = 6, delay: float = 0.05) -> None:
    """Atomic JSON write delegating to atomic_write_text."""
    atomic_write_text(
        path,
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        retries=retries,
        delay=delay,
    )


def locked_update(
    path: Path,
    fn: Callable[[Dict[str, Any]], Dict[str, Any]],
    *,
    retries: int = 8,
    delay: float = 0.1,
    stale_seconds: float = 10.0,
) -> Dict[str, Any]:
    """Read-modify-write a JSON file guarded by a cross-runtime <path>.lock file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    lock_path = Path(f"{str(path)}.lock")

    lock_acquired = False
    for attempt in range(retries):
        try:
            if lock_path.exists() and (time.time() - lock_path.stat().st_mtime > stale_seconds):
                try:
                    lock_path.unlink()
                except OSError:
                    pass
        except OSError:
            pass

        try:
            fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_RDWR)
            os.close(fd)
            lock_acquired = True
            break
        except FileExistsError:
            if attempt < retries - 1:
                time.sleep(delay)

    try:
        data: Dict[str, Any] = {}
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                data = {}

        updated = fn(data)
        atomic_write_json(path, updated)
        return updated
    finally:
        if lock_acquired and lock_path.exists():
            try:
                lock_path.unlink()
            except OSError:
                pass


def matches_project_spec(filename: str, slug: str) -> bool:
    """Delimiter-bounded spec matcher supporting optional 'custom-' prefix and tobi/tobitests alias."""
    if not filename.endswith(".spec.ts") or not slug:
        return False
    slugs = {"tobitests", "tobi"} if slug in ("tobitests", "tobi") else {slug}
    for s in slugs:
        if (
            filename == f"{s}.spec.ts"
            or filename.startswith(f"{s}-")
            or filename == f"custom-{s}.spec.ts"
            or filename.startswith(f"custom-{s}-")
        ):
            return True
    return False


def validate_bug_report(
    bug: Dict[str, Any],
    repo_root: Optional[Path] = None,
) -> Tuple[bool, List[str]]:
    """Validate that a bug report matches the canonical BugItem contract."""
    errors: List[str] = []
    if not isinstance(bug, dict):
        return False, ["Bug report must be a dictionary"]

    mandatory_str_keys = [
        "id",
        "title",
        "severity",
        "status",
        "section",
        "runId",
        "agent",
        "dadoQue",
        "cuando",
        "entonces",
    ]
    for key in mandatory_str_keys:
        if key not in bug:
            errors.append(f"Missing mandatory field: '{key}'")
        else:
            val = bug[key]
            if not isinstance(val, str) or not val.strip():
                errors.append(f"Field '{key}' must be a non-empty string")

    sev = bug.get("severity")
    if sev is not None and sev not in ALLOWED_SEVERITIES:
        errors.append(f"Invalid severity '{sev}'. Allowed: {sorted(ALLOWED_SEVERITIES)}")

    st = bug.get("status")
    if st is not None and st not in ALLOWED_STATUSES:
        errors.append(f"Invalid status '{st}'. Allowed: {sorted(ALLOWED_STATUSES)}")

    fc = bug.get("failureCategory")
    if fc is not None and fc not in ALLOWED_FAILURE_CATEGORIES:
        errors.append(f"Invalid failureCategory '{fc}'. Allowed: {sorted(ALLOWED_FAILURE_CATEGORIES)}")

    if "gherkin" in bug and bug["gherkin"] is not None:
        gh = bug["gherkin"]
        if not isinstance(gh, dict):
            errors.append("Field 'gherkin' must be a dictionary")
        else:
            for g_key in ("given", "when", "then"):
                g_val = gh.get(g_key)
                if not isinstance(g_val, str) or not g_val.strip():
                    errors.append(f"Field 'gherkin.{g_key}' must be a non-empty string")

    if "diagnostic" in bug and bug["diagnostic"] is not None:
        diag = bug["diagnostic"]
        if not isinstance(diag, dict):
            errors.append("Field 'diagnostic' must be a dictionary")
        else:
            for d_key in ("observedFact", "whiteBoxHypothesis", "reproductionSpec", "affectedFile"):
                d_val = diag.get(d_key)
                if not isinstance(d_val, str):
                    errors.append(f"Field 'diagnostic.{d_key}' must be a string")

    line_val = bug.get("root_cause_line")
    if line_val is not None:
        if not isinstance(line_val, int) or isinstance(line_val, bool):
            errors.append("Field 'root_cause_line' must be an integer")
        elif line_val < 0:
            errors.append(f"Field 'root_cause_line' must be >= 0 (got {line_val})")

    rc_file = bug.get("root_cause_file")
    if repo_root is not None and rc_file and isinstance(rc_file, str) and rc_file.strip():
        target_path = Path(repo_root) / rc_file
        if target_path.is_file():
            try:
                total_lines = len(target_path.read_text(encoding="utf-8", errors="replace").splitlines())
            except Exception:
                total_lines = 0

            if line_val is not None and isinstance(line_val, int) and not isinstance(line_val, bool):
                if line_val < 1 or line_val > total_lines:
                    errors.append(
                        f"root_cause_line {line_val} is out of range for existing file '{rc_file}' (1-{total_lines})"
                    )

    return (len(errors) == 0, errors)
