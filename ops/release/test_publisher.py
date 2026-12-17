import hashlib
import io
from pathlib import Path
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
