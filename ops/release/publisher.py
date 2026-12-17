"""M&A Watch release gate. Run an installed copy, never code from a downloaded build."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import zipfile

REPO = "aneirinhorvath12/M-A-Watch-Website-Final"
SITE = "https://ma-watch-research.aneirin12.chatgpt.site"
PROJECT = "appgprj_6a71fe062d948191953ab114e5b15eed"
WORKFLOW = 327120702
ROOT = Path(__file__).resolve().parent
STATE = ROOT / "state.json"
LOCK = ROOT / "active.json"
GH = shutil.which("gh") or str(Path.home() / ".local/bin/gh")
ENV = "production"
SHA = re.compile("[0-9a-f]{40}")
MAX_BYTES = 200 * 1024 * 1024


def require(ok, message):
    if not ok:
        raise ValueError(message)


def save(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, mode="w", delete=False) as f:
        json.dump(data, f)
    os.replace(f.name, path)


def api(path, body=None, binary=False):
    args = [GH, "api", "--hostname", "github.com", "repos/" + REPO + "/" + path]
    if body is not None:
        args += ["--method", "POST", "--input", "-"]
    data = subprocess.run(args, input=json.dumps(body).encode() if body else None,
                          stdout=subprocess.PIPE, check=True, timeout=90).stdout
    return data if binary else json.loads(data)


def main_sha():
    sha = api("git/ref/heads/main")["object"]["sha"]
    require(SHA.fullmatch(sha), "Invalid main commit")
    return sha


def approved(sha, run, pulls, jobs):
    require(run["workflow_id"] == WORKFLOW and run["event"] == "push"
            and run["head_repository"]["full_name"] == REPO and run["head_branch"] == "main"
            and run["head_sha"] == sha and run["status"] == "completed"
            and run["conclusion"] == "success", "Expected successful main CI")
    require(any(j["name"] == "verify" and j["conclusion"] == "success"
                and j["head_sha"] == sha for j in jobs), "Missing successful verify job")
    require(any(p["merged_at"] and p["base"]["ref"] == "main"
                and p["base"]["repo"]["full_name"] == REPO and p["merge_commit_sha"] == sha
                for p in pulls), "No merged PR matches this exact commit")


def candidate(sha):
    runs = api(f"actions/workflows/{WORKFLOW}/runs?event=push&branch=main&head_sha={sha}")["workflow_runs"]
    if not runs or runs[0]["status"] != "completed":
        return None
    run = runs[0]
    if run["conclusion"] != "success":
        return None
    rid = run["id"]
    attempt = run["run_attempt"]
    approved(sha, run, api(f"commits/{sha}/pulls"),
             api(f"actions/runs/{rid}/attempts/{attempt}/jobs")["jobs"])
    items = [a for a in api(f"actions/runs/{rid}/artifacts")["artifacts"]
             if a["name"] == f"site-{sha}-{attempt}" and not a["expired"]]
    require(len(items) == 1, "Missing release artifact. Re-run all CI jobs on main.")
    artifact = items[0]
    require(0 < artifact["size_in_bytes"] < MAX_BYTES and
            re.fullmatch("sha256:[0-9a-f]{64}", artifact["digest"]), "Invalid release artifact")
    return dict(sha=sha, run=rid, attempt=attempt, artifact=artifact["id"], digest=artifact["digest"])


def safe_name(name):
    parts = name.split("/")
    return (not re.search(r"[\x00-\x1f\\:]", name)
            and all(p and p.casefold() not in (".", "..", ".git", ".codex", ".agents",
                                               "node_modules", ".dev.vars")
                    and (not p.casefold().startswith(".env") or p == ".env.example")
                    for p in parts))


def unpack(data, digest, folder):
    require("sha256:" + hashlib.sha256(data).hexdigest() == digest, "Release digest mismatch")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        require(len(entries) < 10000 and sum(e.file_size for e in entries) < MAX_BYTES,
                "Unexpected archive size")
        for entry in entries:
            name = entry.filename.rstrip("/")
            require(safe_name(name) and name.split("/")[0] in ("source", "dist")
                    and stat.S_IFMT(entry.external_attr >> 16) in (0, stat.S_IFREG, stat.S_IFDIR),
                    "Unsafe archive entry")
            path = folder / name
            if not entry.is_dir():
                path.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(entry) as src, path.open("xb") as dest:
                    shutil.copyfileobj(src, dest)


def files(root):
    paths = {}
    for p in root.rglob("*"):
        name = p.relative_to(root).as_posix()
        require(safe_name(name) and not p.is_symlink(), "Invalid file path")
        if not p.is_dir():
            require(p.is_file(), "Special files are unsupported")
            paths[name] = p
    return paths


def validate(folder, sha):
    require(SHA.fullmatch(sha), "Invalid SHA")
    source = files(folder / "source")
    dist = files(folder / "dist")
    for tree in (source, dist):
        manifest = json.loads(tree[".openai/hosting.json"].read_text())
        require(manifest == {"project_id": PROJECT, "d1": "DB", "r2": "FILES"},
                "Hosting configuration changed. Review bindings before releasing.")
    require(dist["server/index.js"].stat().st_size > 0 and
            json.loads(dist["client/release.json"].read_text()) == {"sha": sha}, "Incorrect build")
    migrations = {".openai/" + k: p.read_bytes() for k, p in source.items() if k.startswith("drizzle/")}
    require(migrations and migrations == {k: p.read_bytes() for k, p in dist.items()
                                          if k.startswith(".openai/drizzle/")}, "Migration mismatch")
    return source


def blob(p):
    data = p.read_bytes()
    return hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()


def crosscheck(source, tree):
    require(not tree["truncated"], "Incomplete Git tree")
    expected = {}
    for entry in tree["tree"]:
        if entry["type"] != "tree":
            require(entry["mode"] in ("100644", "100755"), "No submodules or symlinks")
            expected[entry["path"]] = entry["sha"]
    require({k: blob(p) for k, p in source.items()} == expected, "Source differs from GitHub")
    return {e["path"] for e in tree["tree"] if e["mode"] == "100755"}


def website(path):
    return path.split("/")[0] not in (".github", "ops", "AGENTS.md", "CLAUDE.md", "README.md")


def sync(source, built, checkout, executable):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(checkout), *args]).decode()
    require((checkout / ".git").is_dir() and not checkout.is_symlink()
            and not (checkout / "dist").exists() and not git("status", "--porcelain", "--ignored"),
            "Only a fresh Sites checkout can be staged")
    tracked = set(git("ls-files", "-z").split("\0")) - {""}
    require(all(safe_name(k) and not (checkout / k).is_symlink() for k in tracked), "Unsafe checkout")
    for k in tracked:
        if website(k) and k not in source:
            (checkout / k).unlink()
    for k, p in source.items():
        if website(k):
            target = checkout / k
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(p, target)
            target.chmod(0o755 if k in executable else 0o644)
    shutil.copytree(built, checkout / "dist")
    require(not git("ls-files", "--others", "--exclude-standard", "dist"), "Build must remain ignored")
    git("add", "--all", "--", ".")
    index = {line.split("\t", 1)[1]: line.split(" ")[1]
             for line in git("ls-files", "-s", "-z").split("\0") if line}
    require({k: blob(p) for k, p in source.items() if website(k)} ==
            {k: digest for k, digest in index.items() if website(k)}, "Staged site differs from source")


def notify(job, status, description):
    api(f"deployments/{job['deployment']}/statuses", {
        "state": status, "description": description,
        "log_url": f"https://github.com/{REPO}/actions/runs/{job['run']}",
        "environment_url": SITE, "auto_inactive": status == "success",
    })


def check():
    if LOCK.exists():
        require(time.time() - LOCK.stat().st_mtime < 1800, "Release incomplete. Inspect active.json and Sites.")
        return "BUSY"
    state = json.loads(STATE.read_text())
    sha = main_sha()
    if sha == state.get("live"):
        return "CURRENT"
    job = candidate(sha)
    if job is None:
        return "NO GREEN BUILD"
    if state.get("failed") == job["artifact"]:
        return "WAITING FOR CI RE-RUN"
    job["dir"] = str(ROOT / f"release-{job['artifact']}")
    with LOCK.open("x") as f:
        json.dump(job, f)
    try:
        if sha != main_sha():
            LOCK.unlink()
            return "SUPERSEDED"
        Path(job["dir"]).mkdir()
    except Exception:
        LOCK.unlink(missing_ok=True)
        raise
    # The verify job is a check run. Validate the workflow/attempt above rather
    # than looking up a legacy commit status with the same display name.
    result = api("deployments", {"ref": sha, "environment": ENV, "auto_merge": False,
                                 "required_contexts": [], "production_environment": True,
                                 "description": "Publish tested website to ChatGPT Sites"})
    require(result.get("sha") == sha, "Unexpected deployment commit")
    job["deployment"] = result["id"]
    save(LOCK, job)
    notify(job, "in_progress", "Preparing the checked GitHub build for Sites")
    return {"status": "READY", **job}


def current(job):
    require(main_sha() == job["sha"], "Superseded by a new main commit")
    latest = candidate(job["sha"])
    require(latest and all(job[k] == v for k, v in latest.items()), "CI changed during release")


def stage(job):
    current(job)
    data = api(f"actions/artifacts/{job['artifact']}/zip", binary=True)
    checkout = Path(job["dir"]) / ".sites-checkout"
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        folder = Path(tmp)
        unpack(data, job["digest"], folder)
        source = validate(folder, job["sha"])
        executable = crosscheck(source, api(f"git/trees/{job['sha']}?recursive=1"))
        sync(source, folder / "dist", checkout, executable)
    job["staged"] = True
    save(LOCK, job)
    return "STAGED"


def fetch(path):
    # Use macOS's system trust store, retaining certificate and hostname checks.
    result = subprocess.check_output([
        "/usr/bin/curl", "-q", "--fail", "--silent", "--show-error", "--max-time", "30",
        "--header", "Cache-Control: no-cache", "--write-out", "%{http_code}", SITE + path,
    ], timeout=35)
    require(result[-3:] == b"200", "Unexpected response " + path)
    return result[:-3]


def live_check(sha):
    for path in ("/release.json?commit=" + sha, "/api/health", "/", "/reports/strategic", "/apply"):
        body = fetch(path)
        if path.startswith("/release.json"):
            require(json.loads(body) == {"sha": sha}, "Unexpected live commit")
        elif path == "/api/health":
            require(json.loads(body)["status"] == "ready", "Production health failed")
        else:
            require(b"<title>" in body, "Missing page title " + path)


def transition(action, sha, version):
    require(SHA.fullmatch(sha), "Invalid release commit")
    job = json.loads(LOCK.read_text())
    require(job["sha"] == sha, "Release lock changed")
    if action == "stage":
        return stage(job)
    if action == "ready":
        require(job.get("staged"), "Build not staged")
        current(job)
        return "APPROVED"
    state = json.loads(STATE.read_text())
    if action == "finish":
        require(job.get("staged") and version and version > state["version"], "Check Sites version")
        live_check(sha)
        notify(job, "success", f"Sites v{version} live and checked")
        save(STATE, {"live": sha, "version": version, "deployment": job["deployment"]})
    else:
        if "deployment" in job:
            notify(job, "failure", "Release stopped. Check the local publisher before retrying.")
        save(STATE, dict(state, failed=job["artifact"]))
    LOCK.unlink()
    if action == "finish":
        # Clean only this publisher's disposable checkout. Keep failed attempts for diagnosis.
        work = ROOT / f"release-{job['artifact']}"
        if work == Path(job["dir"]) and not work.is_symlink():
            shutil.rmtree(work)
    return action.upper()


def cli():
    parser = argparse.ArgumentParser()
    subs = parser.add_subparsers(dest="action", required=True)
    v = subs.add_parser("validate")
    v.add_argument("folder", type=Path)
    v.add_argument("sha")
    subs.add_parser("check")
    for name in ("stage", "ready", "finish", "fail"):
        cmd = subs.add_parser(name)
        cmd.add_argument("sha")
        if name == "finish":
            cmd.add_argument("version", type=int)
    args = parser.parse_args()
    if args.action == "validate":
        validate(args.folder, args.sha)
        print("Build layout OK")
    elif args.action == "check":
        print(json.dumps(check()))
    else:
        print(transition(args.action, args.sha, getattr(args, "version", None)))


if __name__ == "__main__":
    try:
        cli()
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
