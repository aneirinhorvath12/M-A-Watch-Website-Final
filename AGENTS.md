# M&A Watch releases

Develop on a feature branch based on current GitHub main. Push changes to GitHub
and open a pull request. Leave the merge to the owner unless they explicitly ask
you to merge that PR. Never publish from a development checkout, local changes,
a pull request, a preview or a manually rebuilt bundle.

The local Sites publisher releases only the tested build of a merged main
commit. Never bypass it by deploying directly to Sites or Cloudflare. Follow
[the release guide](ops/release/README.md) for recovery. Keep all production
credentials in Sites and out of commits, logs and build artifacts.
