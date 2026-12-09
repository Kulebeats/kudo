# How Lelo is versioned

One folder, one git repository, one tag per version. There is no folder per version.

## Why tags and not a folder for each version

A folder per version (kudo-0.1, kudo-0.2 and so on) means ten copies of the code that drift apart, and a fix has to be made in several places. A git tag does the same job without copies: it is a permanent name for the exact state of the code at that version. Any version can be opened, compared or redeployed from its tag at any time.

## The rules

- **Numbers.** Versions are 0.1, 0.2 up to 0.9, then 1.0. Tags are written `v0.1.0`, `v0.2.0` ... `v1.0.0`. A fix to a released version raises the last digit: `v0.3.1`.
- **`main` always works.** It holds the latest released version and is what runs on the server.
- **One branch per version.** Work for 0.2 happens on the branch `v0.2` and is merged into `main` through a pull request when its "done when" line in `docs/BUILD-PLAN.md` is met.
- **Tagging.** After the merge, `main` is tagged and the tag is deployed.
- **Changelog.** `CHANGELOG.md` gets one entry per version, written in plain words: what is new and what was fixed.
- **In the app.** Settings shows the running version number.
- **Rolling back.** Redeploy the previous tag.

## What lives where

```
C:\Dev\kudo
  README.md            what this is and where to start
  CHANGELOG.md         one entry per version
  VERSIONING.md        this file
  docs\
    SPEC.md            what Lelo is and does
    BUILD-PLAN.md      versions 0.1 to 1.0, stack and hosting
  design\
    prototype\         snapshot of the prototype source (reference only, kept out of git)
```

App code lives in `web\`, `server\` and `shared\`, with tests in `e2e\` and hosting examples in `deploy\`.
