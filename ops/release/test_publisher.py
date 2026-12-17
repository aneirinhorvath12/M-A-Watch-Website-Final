import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import publisher as p

SHA = "a" * 40
JOB = {"sha": SHA, "artifact": 123, "deployment": 33, "staged": True}
RUN = {"workflow_id": p.WORKFLOW, "event": "push", "head_repository": {"full_name": p.REPO},
       "head_branch": "main", "head_sha": SHA, "status": "completed", "conclusion": "success"}
PR = {"merged_at": "2026-12-17", "merge_commit_sha": SHA, "base": {"ref": "main", "repo": {"full_name": p.REPO}}}
VERIFY = {"name": "verify", "conclusion": "success", "head_sha": SHA}


class ReleaseTest(unittest.TestCase):
    def test_full_release(self):
        manifest = json.dumps({"project_id": p.PROJECT, "d1": "DB", "r2": "FILES"})
        files = {"source/.openai/hosting.json": manifest, "source/.gitignore": "dist/\n",
                 "source/drizzle/1.sql": "SELECT 1", "dist/.openai/drizzle/1.sql": "SELECT 1",
                 "dist/.openai/hosting.json": manifest, "dist/server/index.js": "export {}",
                 "dist/client/release.json": json.dumps({"sha": SHA})}
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, "w") as z:
            for name, value in files.items():
                z.writestr(name, value)
        data = stream.getvalue()
        statuses = []
        artifact = {"id": 44, "name": f"site-{SHA}-1", "expired": False, "size_in_bytes": len(data),
                    "digest": "sha256:" + hashlib.sha256(data).hexdigest()}

        def github(path, body=None, binary=False):
            if path == "deployments/99/statuses":
                statuses.append(body["state"])
                return {}
            if path == "deployments":
                self.assertEqual(body["ref"], SHA)
                self.assertFalse(body["auto_merge"])
                return {"sha": SHA, "id": 99}
            if path.startswith("git/trees/"):
                tree = [{"path": k[7:], "mode": "100644", "type": "blob",
                         "sha": hashlib.sha1(f"blob {len(v)}\0{v}".encode()).hexdigest()}
                        for k, v in files.items() if k.startswith("source/")]
                return {"tree": tree, "truncated": False}
            return {
                "git/ref/heads/main": {"object": {"sha": SHA}},
                f"actions/workflows/{p.WORKFLOW}/runs?event=push&branch=main&head_sha={SHA}":
                    {"workflow_runs": [dict(RUN, id=5, run_attempt=1)]},
                f"commits/{SHA}/pulls": [PR],
                "actions/runs/5/attempts/1/jobs": {"jobs": [VERIFY]},
                "actions/runs/5/artifacts": {"artifacts": [artifact]},
                "actions/artifacts/44/zip": data,
            }[path]

        with tempfile.TemporaryDirectory() as folder, patch.multiple(
                p, ROOT=Path(folder), STATE=Path(folder)/"state", LOCK=Path(folder)/"lock", api=github):
            p.save(p.STATE, {"version": 1, "live": "b"*40})
            job = p.check()
            self.assertEqual(job["status"], "READY")
            self.assertEqual(p.check(), "BUSY")
            checkout = Path(job["dir"])/".sites-checkout"
            subprocess.run(["git", "init", "-q", str(checkout)], check=True)
            with self.assertRaises(ValueError):
                p.transition("ready", SHA, None)
            self.assertEqual(p.transition("stage", SHA, None), "STAGED")
            self.assertEqual(p.transition("ready", SHA, None), "APPROVED")
            responses = [(checkout/"dist/client/release.json").read_bytes(),
                         b'{"status":"ready"}', *([b"<title>M&amp;A Watch</title>"]*3)]
            with patch.object(p, "fetch", side_effect=responses):
                self.assertEqual(p.transition("finish", SHA, 2), "FINISH")
            self.assertEqual(statuses, ["in_progress", "success"])
            self.assertEqual(p.check(), "CURRENT")
            self.assertFalse(checkout.exists())

    def test_failure_and_superseded_claim(self):
        with tempfile.TemporaryDirectory() as folder, patch.multiple(
                p, ROOT=Path(folder), STATE=Path(folder)/"state", LOCK=Path(folder)/"lock"), \
                patch.object(p, "main_sha", return_value=SHA) as main, \
                patch.object(p, "candidate", return_value=None) as build, patch.object(p, "notify"):
            p.save(p.STATE, {"version": 1})
            self.assertEqual(p.check(), "NO GREEN BUILD")
            p.save(p.LOCK, JOB)
            p.transition("fail", SHA, None)
            build.return_value = dict(JOB)
            self.assertEqual(p.check(), "WAITING FOR CI RE-RUN")
            build.return_value = dict(JOB, artifact=124)
            main.side_effect = [SHA, "b"*40]
            self.assertEqual(p.check(), "SUPERSEDED")
            self.assertFalse(p.LOCK.exists())

    def test_exact_merge(self):
        p.approved(SHA, RUN, [PR], [VERIFY])
        for change in ({"head_sha": "b"*40}, {"event": "pull_request"}, {"head_branch": "feature"},
                       {"conclusion": "failure"}, {"status": "in_progress"}, {"workflow_id": 1}):
            with self.assertRaises(ValueError):
                p.approved(SHA, dict(RUN, **change), [PR], [VERIFY])
        for prs in ([], [dict(PR, merged_at=None)], [dict(PR, merge_commit_sha="b"*40)]):
            with self.assertRaises(ValueError):
                p.approved(SHA, RUN, prs, [VERIFY])
        for jobs in ([], [dict(VERIFY, conclusion="skipped")], [dict(VERIFY, name="other")]):
            with self.assertRaises(ValueError):
                p.approved(SHA, RUN, [PR], jobs)

    def test_integrity_and_paths(self):
        for path in ("../escape", "source/.git/config", "dist/.env", "source/.codex/hooks.json",
                     "source/../../escape", "dist/file"):
            stream = io.BytesIO()
            with zipfile.ZipFile(stream, "w") as z:
                z.writestr(path, "x")
            data = stream.getvalue()
            digest = "sha256:" + hashlib.sha256(data).hexdigest()
            with tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                with self.assertRaises(ValueError):
                    p.unpack(data, "bad", root)
                if path == "dist/file":
                    p.unpack(data, digest, root)
                    self.assertEqual((root / path).read_text(), "x")
                else:
                    with self.assertRaises(ValueError):
                        p.unpack(data, digest, root)

    def test_newer_merge_and_ci_retry(self):
        with patch.object(p, "main_sha", return_value="b"*40), self.assertRaises(ValueError):
            p.current(JOB)
        with patch.object(p, "main_sha", return_value=SHA), patch.object(p, "candidate", return_value={"artifact": 124}):
            with self.assertRaises(ValueError):
                p.current(JOB)

    def test_success_only_after_smoke_checks(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(p, "STATE", Path(folder)/"state"), \
                patch.object(p, "LOCK", Path(folder)/"lock"), patch.object(p, "main_sha", return_value=SHA), \
                patch.object(p, "live_check", side_effect=ValueError("not live")), patch.object(p, "notify") as notify:
            p.save(p.STATE, {"version": 1, "live": SHA})
            self.assertEqual(p.check(), "CURRENT")
            p.save(p.LOCK, JOB)
            self.assertEqual(p.check(), "BUSY")
            with self.assertRaises(ValueError):
                p.transition("finish", SHA, 2)
            notify.assert_not_called()
            self.assertTrue(p.LOCK.exists())
