"""Integration tests for Phase 1 MCP stdio isolation, security guards, and ingestion contracts."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

from conftest import make_report, make_spec
import ingest_playwright_results as ing
import sync_specs
import tobitests_cli as cli
import tobitests_mcp as mcp


SCRIPTS_DIR = Path(__file__).resolve().parent.parent / "scripts"
MCP_SCRIPT = SCRIPTS_DIR / "tobitests_mcp.py"


def test_mcp_stdio_ndjson_only_and_rejects_content_length(tmp_path):
    """serve_stdio must parse NDJSON only and return -32700 for Content-Length frames."""
    stdin_payload = (
        "Content-Length: 42\r\n"
        '{"jsonrpc":"2.0","id":1,"method":"ping"}\n'
    )
    proc = subprocess.run(
        [sys.executable, str(MCP_SCRIPT), "--repo-root", str(tmp_path)],
        input=stdin_payload,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0
    lines = [ln for ln in proc.stdout.splitlines() if ln.strip()]
    assert len(lines) == 2
    first = json.loads(lines[0])
    second = json.loads(lines[1])
    assert first["error"]["code"] == -32700
    assert second["id"] == 1
    assert second["result"] == {}


def test_mcp_stdio_isolates_tool_and_child_stdout_from_jsonrpc(tmp_path):
    """Child process output and Python print() inside tools must go to stderr, never stdout."""
    harness = (
        "import subprocess, sys\n"
        f"sys.path.insert(0, {str(SCRIPTS_DIR)!r})\n"
        "import tobitests_mcp as mcp\n"
        "def fake_run(argv, *, redirect_child_stdout_to_stderr=False):\n"
        "    print('python noisy log')\n"
        "    assert redirect_child_stdout_to_stderr is True\n"
        "    subprocess.run([sys.executable, '-c', 'print(\"child fd1 noise\")'], stdout=sys.stderr, stderr=sys.stderr, check=True)\n"
        "    return {\n"
        "        'exitCode': 0,\n"
        "        'playwrightExitCode': 1,\n"
        "        'hasFailures': True,\n"
        "        'healingWarnings': [],\n"
        "        'stateFile': None,\n"
        "        'liveFile': None,\n"
        "        'screenshots': 0,\n"
        "        'videos': 0,\n"
        "    }\n"
        "mcp.ing.run_audit_and_ingest = fake_run\n"
        "mcp.serve_stdio()\n"
    )
    req = json.dumps({
        "jsonrpc": "2.0",
        "id": 7,
        "method": "tools/call",
        "params": {"name": "tobitests_run_audit", "arguments": {"project": "demo", "workspaceRoot": str(tmp_path)}},
    }) + "\n"
    proc = subprocess.run(
        [sys.executable, "-c", harness],
        input=req,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0
    stdout_lines = [ln for ln in proc.stdout.splitlines() if ln.strip()]
    assert len(stdout_lines) == 1
    resp = json.loads(stdout_lines[0])
    assert resp["id"] == 7
    assert resp["result"]["isError"] is False
    payload = json.loads(resp["result"]["content"][0]["text"])
    assert payload["ok"] is True
    assert payload["playwrightExitCode"] == 1
    assert payload["hasFailures"] is True
    assert "python noisy log" in proc.stderr
    assert "child fd1 noise" in proc.stderr


def test_mcp_is_error_on_ok_false_and_get_digest_is_read_only(repo):
    """Missing state returns isError=True; get_digest never writes agent-digest.json on miss."""
    missing = mcp.handle_request(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": "tobitests_get_digest", "arguments": {"project": "no-such", "workspaceRoot": str(repo)}},
        },
        default_repo_root=repo,
    )
    assert missing is not None
    assert missing["result"]["isError"] is True

    heal_missing = mcp.handle_request(
        {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {"name": "tobitests_heal_selectors", "arguments": {"project": "no-such", "workspaceRoot": str(repo)}},
        },
        default_repo_root=repo,
    )
    assert heal_missing is not None
    assert heal_missing["result"]["isError"] is True

    state_file = ing.state_path(repo, "readonly-proj")
    state_file.parent.mkdir(parents=True, exist_ok=True)
    state_file.write_text(
        json.dumps({"project": {"name": "Readonly", "url": "http://localhost:3000"}, "metrics": {}, "runs": [], "bugs": []}),
        encoding="utf-8",
    )
    digest_file = repo / "workspaces" / "readonly-proj" / "agent-digest.json"
    assert not digest_file.exists()

    res = mcp.dispatch_tool("tobitests_get_digest", {"project": "readonly-proj", "workspaceRoot": str(repo)})
    assert res["schemaVersion"] == "2.0.0"
    assert res["project"] == "readonly-proj"
    assert not digest_file.exists()


@pytest.mark.parametrize(
    "slug",
    ["tobitests", "tobi", "vetconnect", "vetconnect-demo", "tobitests-self-audit"],
)
def test_bootstrap_blocks_all_protected_demo_slugs(tmp_path, slug):
    """generate_workspace_artifacts and MCP tobitests_bootstrap block all 5 demo slugs."""
    with pytest.raises(PermissionError):
        cli.generate_workspace_artifacts(
            repo_root=tmp_path,
            project_name=slug,
            project_slug=slug,
            url="http://localhost:3000",
            target_repo=None,
        )

    resp = mcp.handle_request(
        {
            "jsonrpc": "2.0",
            "id": 9,
            "method": "tools/call",
            "params": {"name": "tobitests_bootstrap", "arguments": {"project": slug, "workspaceRoot": str(tmp_path)}},
        },
        default_repo_root=tmp_path,
    )
    assert resp is not None
    assert resp["result"]["isError"] is True


def test_blackboard_sync_validation_and_call_tool_errors(tmp_path):
    """Reject invalid enums, boolean step, non-object --args, and exit 2/1 accurately."""
    with pytest.raises(ValueError):
        mcp.dispatch_tool("tobitests_blackboard_sync", {"status": "bogus", "workspaceRoot": str(tmp_path)})
    with pytest.raises(ValueError):
        mcp.dispatch_tool("tobitests_blackboard_sync", {"step": True, "workspaceRoot": str(tmp_path)})
    with pytest.raises(ValueError):
        mcp.dispatch_tool("tobitests_blackboard_sync", {"step": 9, "workspaceRoot": str(tmp_path)})
    with pytest.raises(ValueError):
        mcp.dispatch_tool("tobitests_blackboard_sync", {"orchestrator": "unknown-bot", "workspaceRoot": str(tmp_path)})

    bad_args = subprocess.run(
        [sys.executable, str(MCP_SCRIPT), "--repo-root", str(tmp_path), "--call-tool", "tobitests_get_digest", "--args", "[]"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert bad_args.returncode == 2
    err_json = json.loads(bad_args.stderr)
    assert err_json["ok"] is False
    assert err_json["tool"] == "tobitests_get_digest"

    ok_false = subprocess.run(
        [
            sys.executable,
            str(MCP_SCRIPT),
            "--repo-root",
            str(tmp_path),
            "--call-tool",
            "tobitests_get_digest",
            "--args",
            json.dumps({"project": "missing-proj"}),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert ok_false.returncode == 1
    assert json.loads(ok_false.stdout)["ok"] is False


def test_classify_failure_numeric_gateway_without_masking_product_bugs():
    """Numeric 502/503/504 classify as ENV_DRIFT only without concurrent pageErrors or 500."""
    env_502 = {
        "name": "TC-502",
        "spec": "app.spec.ts",
        "error": {"message": "Request failed"},
        "evidence": {"console_log": [], "network_trace": ["GET /api/items -> 502 (80ms)"]},
    }
    assert ing.classify_failure(env_502)["category"] == "ENV_DRIFT"

    env_with_pageerror = {
        "name": "TC-502-PE",
        "spec": "app.spec.ts",
        "error": {"message": "Request failed"},
        "pageErrors": ["TypeError: boom"],
        "evidence": {"console_log": [], "network_trace": ["GET /api/items -> 502 (80ms)"]},
    }
    assert ing.classify_failure(env_with_pageerror)["category"] == "PRODUCT_BUG"

    env_with_500 = {
        "name": "TC-503-500",
        "spec": "app.spec.ts",
        "error": {"message": "Request failed"},
        "evidence": {
            "console_log": [],
            "network_trace": ["GET /api/a -> 503 (50ms)", "POST /api/b -> 500 (100ms)"],
        },
    }
    assert ing.classify_failure(env_with_500)["category"] == "PRODUCT_BUG"


def test_ingest_preserves_manual_and_resolved_bugs_caps_logs_and_skips_src_mirror(repo, capsys):
    """Manual/Resolved bugs stay untouched on upsert, telemetryLogs cap at 200, no web/src mirror."""
    state_file = ing.state_path(repo, "tobitests")
    state_file.parent.mkdir(parents=True, exist_ok=True)
    src_mirror = repo / "web" / "src" / "data" / "tobi-state.json"
    src_mirror.parent.mkdir(parents=True, exist_ok=True)
    src_mirror.write_text('{"frozen": true}\n', encoding="utf-8")

    initial_state = {
        "project": {"name": "TobiTests", "url": "http://localhost:5180"},
        "metrics": {"passRate": "100%", "totalRuns": 1, "failedTests": 0, "openBugs": 1, "totalTests": 2},
        "journeyMap": {"nodes": [], "edges": []},
        "runs": [],
        "liveRun": {
            "telemetryLogs": [{"time": "00:00", "level": "info", "message": f"log-{i}", "source": "CDP"} for i in range(250)]
        },
        "bugs": [
            {
                "id": "BUG-MANUAL-1",
                "title": "Fallo en TC-MANUAL",
                "section": "tobitests-app.spec.ts",
                "status": "Confirmed",
                "autoGenerated": False,
                "notes": "Keep my triage",
            },
            {
                "id": "BUG-AUTO-01",
                "title": "Fallo en TC-RESOLVED",
                "section": "tobitests-app.spec.ts",
                "testKey": "tobitests-app.spec.ts::TC-RESOLVED",
                "status": "Resolved",
                "autoGenerated": True,
                "resolution": "Already fixed",
            },
        ],
        "specs": [],
        "suites": [],
    }
    state_file.write_text(json.dumps(initial_state), encoding="utf-8")

    specs = [
        make_spec("TC-MANUAL", status="failed", test_status="unexpected", errors=({"message": "Boom"},)),
        make_spec("TC-RESOLVED", status="failed", test_status="unexpected", errors=({"message": "Flake"},)),
    ]
    rep = repo / "test-results" / "r.json"
    rep.write_text(json.dumps(make_report(specs, file="specs/tobitests-app.spec.ts")), encoding="utf-8")

    ing.ingest_report_into_state(repo, "tobitests", rep, [], [])
    updated = json.loads(state_file.read_text(encoding="utf-8"))

    assert len(updated["bugs"]) == 2
    assert updated["bugs"][0]["notes"] == "Keep my triage"
    assert updated["bugs"][0]["status"] == "Confirmed"
    assert updated["bugs"][1]["status"] == "Resolved"
    assert updated["bugs"][1]["resolution"] == "Already fixed"
    assert len(updated["liveRun"]["telemetryLogs"]) == 200
    assert updated["liveRun"]["telemetryLogs"][2]["message"] == "log-0"
    assert json.loads(src_mirror.read_text(encoding="utf-8")) == {"frozen": True}


def test_validate_evidence_paths_containment_and_api_node_sentinel(tmp_path):
    public_dir = tmp_path / "public"
    good_shot = public_dir / "evidence" / "ok.png"
    good_shot.parent.mkdir(parents=True, exist_ok=True)
    good_shot.write_bytes(b"png")
    secret = tmp_path / "secret.png"
    secret.write_bytes(b"secret")

    state = {
        "journeyMap": {
            "nodes": [
                {"id": "api", "screenshot": "API_NODE"},
                {"id": "esc", "screenshot": "../secret.png"},
                {"id": "ok", "screenshot": "/evidence/ok.png"},
            ]
        },
        "runs": [
            {
                "tests": [
                    {"screenshot": "../secret.png", "videoUrl": "C:\\Windows\\win.ini"},
                    {"screenshot": "/evidence/ok.png", "videoUrl": "/evidence/missing.webm"},
                ]
            }
        ],
        "bugs": [],
    }
    ing.validate_evidence_paths(state, public_dir)
    assert state["journeyMap"]["nodes"][0]["screenshot"] == "API_NODE"
    assert state["journeyMap"]["nodes"][1]["screenshot"] == ""
    assert state["journeyMap"]["nodes"][2]["screenshot"] == "/evidence/ok.png"
    assert state["runs"][0]["tests"][0]["screenshot"] == ""
    assert state["runs"][0]["tests"][0]["videoUrl"] == ""
    assert state["runs"][0]["tests"][1]["screenshot"] == "/evidence/ok.png"
    assert state["runs"][0]["tests"][1]["videoUrl"] == ""


def test_heal_fragile_selectors_single_occurrence_and_containment(tmp_path, capsys):
    specs_dir = tmp_path / "specs"
    specs_dir.mkdir(parents=True, exist_ok=True)
    spec_file = specs_dir / "target.spec.ts"
    spec_file.write_text(
        "await page.locator('button.dup').click();\n"
        "await page.locator('button.dup').click();\n"
        "// plain button.dup comment\n",
        encoding="utf-8",
    )
    outside = tmp_path.parent / f"{tmp_path.name}_outside.spec.ts"
    outside.write_text("await page.locator('button.dup').click();\n", encoding="utf-8")

    try:
        bugs = [
            {
                "id": "BUG-1",
                "failureCategory": "SELECTOR_FRAGILITY",
                "root_cause_file": "specs/target.spec.ts",
                "diagnostic": {
                    "healingCandidate": {
                        "fragileSelector": "button.dup",
                        "suggestedLocator": "getByRole('button', { name: /dup/i })",
                        "autoHealable": True,
                    }
                },
            },
            {
                "id": "BUG-ESC",
                "failureCategory": "SELECTOR_FRAGILITY",
                "root_cause_file": f"../{outside.name}",
                "diagnostic": {
                    "healingCandidate": {
                        "fragileSelector": "button.dup",
                        "suggestedLocator": "getByRole('button', { name: /dup/i })",
                        "autoHealable": True,
                    }
                },
            },
        ]
        healed = ing.heal_fragile_selectors(tmp_path, bugs, apply_changes=True)
        captured = capsys.readouterr()
        assert len(healed) == 1
        assert healed[0]["fragileSelector"] == "button.dup"
        assert "skipping out-of-root" in captured.err
        text = spec_file.read_text(encoding="utf-8")
        assert text.count("getByRole('button', { name: /dup/i })") == 1
        assert text.count("locator('button.dup')") == 1
        assert "locator('button.dup')" in outside.read_text(encoding="utf-8")
    finally:
        if outside.exists():
            outside.unlink()


def test_matches_project_spec_delimiter_bounded_and_sync_specs(tmp_path):
    assert ing.matches_project_spec("app.spec.ts", "app") is True
    assert ing.matches_project_spec("app-auth.spec.ts", "app") is True
    assert ing.matches_project_spec("custom-app.spec.ts", "app") is True
    assert ing.matches_project_spec("custom-app-login.spec.ts", "app") is True
    assert ing.matches_project_spec("apple.spec.ts", "app") is False
    assert ing.matches_project_spec("custom-apple.spec.ts", "app") is False
    assert ing.matches_project_spec("tobitests-home.spec.ts", "tobi") is True

    specs_dir = tmp_path / "specs"
    specs_dir.mkdir(parents=True, exist_ok=True)
    (specs_dir / "app-home.spec.ts").write_text("test('home', async () => {});\n", encoding="utf-8")
    (specs_dir / "apple.spec.ts").write_text("test('apple', async () => {});\n", encoding="utf-8")
    st = ing.state_path(tmp_path, "app")
    st.parent.mkdir(parents=True, exist_ok=True)
    st.write_text(json.dumps({"project": {"name": "App"}, "specs": []}), encoding="utf-8")
    changed = sync_specs.sync_once(tmp_path, "app")
    assert changed == 1
    synced_names = [s["name"] for s in json.loads(st.read_text(encoding="utf-8"))["specs"]]
    assert synced_names == ["app-home.spec.ts"]


def test_run_audit_rejects_escaped_spec_path(tmp_path):
    res = ing.run_audit_and_ingest(["--project", "demo", "--repo", str(tmp_path), "--spec", "../evil.spec.ts"])
    assert res["exitCode"] == 2


def test_update_blackboard_single_mode_and_solo_swap(tmp_path):
    live_path = cli.update_blackboard(
        repo_root=tmp_path,
        status="standup_meeting",
        step=8,
        mode="single",
        primary_agent="claude-code",
        secondary_agent="opencode",
        swap_agents=True,
    )
    data = json.loads(live_path.read_text(encoding="utf-8"))
    assert data["handoffReady"] is False
    assert data["orchestrationConfig"]["mode"] == "single"
    assert data["orchestrationConfig"]["secondaryAgent"] is None
    assert data["orchestrationConfig"]["primaryAgent"] == "claude-code"

    swapped = cli.update_blackboard(
        repo_root=tmp_path,
        status="writing_specs",
        step=5,
        mode="dual",
        primary_agent="antigravity",
        secondary_agent="opencode",
        swap_agents=True,
    )
    data2 = json.loads(swapped.read_text(encoding="utf-8"))
    assert data2["handoffReady"] is True
    assert data2["orchestrationConfig"]["primaryAgent"] == "opencode"
    assert data2["orchestrationConfig"]["secondaryAgent"] == "antigravity"
    assert data2["activeOrchestrator"] == "opencode"


def test_agent_digest_parity_between_cli_and_ingest(tmp_path):
    cli.generate_workspace_artifacts(
        repo_root=tmp_path,
        project_name="Parity App",
        project_slug="parity-app",
        url="http://127.0.0.1:4100",
        target_repo=None,
    )
    digest_path = tmp_path / "workspaces" / "parity-app" / "agent-digest.json"
    cli_digest = json.loads(digest_path.read_text(encoding="utf-8"))
    state_data = json.loads(ing.state_path(tmp_path, "parity-app").read_text(encoding="utf-8"))
    ing_digest = ing.build_agent_digest("parity-app", state_data)
    cli_digest.pop("generatedAt", None)
    ing_digest.pop("generatedAt", None)
    assert cli_digest == ing_digest


def test_validate_evidence_paths_clears_step_and_liverun_media(tmp_path):
    public_dir = tmp_path / "web" / "public"
    valid_img = public_dir / "evidence" / "ok.png"
    valid_img.parent.mkdir(parents=True, exist_ok=True)
    valid_img.write_bytes(b"png")

    state = {
        "journeyMap": {"nodes": []},
        "runs": [
            {
                "tests": [
                    {
                        "screenshot": "/evidence/ok.png",
                        "videoUrl": "/evidence/missing.webm",
                        "steps": [
                            {"screenshot": "/evidence/ok.png"},
                            {"screenshot": "/evidence/missing-step.png"},
                            {"screenshot": "/../../escape.png"},
                        ],
                    }
                ]
            }
        ],
        "liveRun": {
            "videoUrl": "/evidence/missing-live.webm",
            "steps": [
                {"screenshot": "/evidence/missing-live.png", "videoUrl": "/evidence/missing-live-step.webm"},
                {"screenshot": "/evidence/ok.png"},
            ],
        },
        "bugs": [],
    }

    ing.validate_evidence_paths(state, public_dir)
    test_item = state["runs"][0]["tests"][0]
    assert test_item["screenshot"] == "/evidence/ok.png"
    assert test_item["videoUrl"] == ""
    assert test_item["steps"][0]["screenshot"] == "/evidence/ok.png"
    assert test_item["steps"][1]["screenshot"] == ""
    assert test_item["steps"][2]["screenshot"] == ""
    assert state["liveRun"]["videoUrl"] == ""
    assert state["liveRun"]["steps"][0]["screenshot"] == ""
    assert state["liveRun"]["steps"][0]["videoUrl"] == ""
    assert state["liveRun"]["steps"][1]["screenshot"] == "/evidence/ok.png"
