#!/usr/bin/env python3
"""Propose the published Wrench image through the homelab GitOps repository."""
import os
from pathlib import Path
import re
import subprocess
import tempfile


def git(*args, cwd=None):
    return subprocess.check_output(["git", *args], cwd=cwd, text=True)


def update():
    sha = os.environ["GITHUB_SHA"]
    image = os.environ["IMAGE_REFERENCE"]
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("GITHUB_SHA must be a full Git commit hash")
    if not re.fullmatch(rf"ghcr\.io/davidlesicnik/wrench:sha-{sha}@sha256:[0-9a-f]{{64}}", image):
        raise ValueError("Image reference must contain this build's commit tag and digest")

    def current():
        return git("ls-remote", "--exit-code", "origin", "refs/heads/main").split()[0] == sha

    if not current():
        print("Skipping superseded Wrench build")
        return

    branch = f"codex/deploy-wrench-{sha}"
    pin = re.compile(rf"FROM ghcr\.io/davidlesicnik/wrench:sha-{sha}@sha256:[0-9a-f]{{64}}\n")
    repository = os.environ.get(
        "HOMELAB_NIX_REPOSITORY",
        "ssh://git@ssh.github.com:443/davidlesicnik/homelab-nix.git",
    )
    manifest_path = "stacks/wrench/Dockerfile"

    with tempfile.TemporaryDirectory(prefix="wrench-image-") as directory:
        git("clone", "--branch", "main", "--single-branch", repository, directory)
        manifest = Path(directory) / manifest_path
        deployed = manifest.read_text()
        if pin.fullmatch(deployed) or deployed == f"FROM ghcr.io/davidlesicnik/wrench:sha-{sha}\n":
            print("This Wrench commit is already deployed")
            return

        if git("ls-remote", "origin", f"refs/heads/{branch}", cwd=directory):
            git("fetch", "origin", branch, cwd=directory)
            if not pin.fullmatch(git("show", f"FETCH_HEAD:{manifest_path}", cwd=directory)):
                raise RuntimeError("Existing update branch has a different Wrench commit")
            print(f"Wrench update branch already published: {branch}")
            return

        manifest.write_text(f"FROM {image}\n")
        git("add", manifest_path, cwd=directory)
        git("-c", "user.name=Wrench CI", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
            "commit", "-m", f"Deploy Wrench {sha[:12]}", cwd=directory)
        if not current():
            print("Skipping superseded Wrench build")
            return

        git("push", "origin", f"HEAD:refs/heads/{branch}", cwd=directory)
        print(f"Published {branch}; homelab-nix checks the branch and opens its PR")


if __name__ == "__main__":
    update()
