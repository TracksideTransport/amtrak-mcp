# Releasing

`@trackside/amtrak-mcp` is published only by [`.github/workflows/release.yml`](.github/workflows/release.yml), using GitHub OIDC trusted publishing and npm provenance. Do not run `npm publish` from a laptop or an agent session, and do not create an npm token.

The GitHub repository is [TracksideTransport/amtrak-mcp](https://github.com/TracksideTransport/amtrak-mcp). The npm scope is `trackside`.

## Trusted publisher

On npm, open the `trackside` organization and the `amtrak-mcp` package. Add a trusted publisher:

- Organization or user: `TracksideTransport`
- Repository: `amtrak-mcp`
- Workflow filename: `release.yml`

The workflow requests `id-token: write`. It does not use `NPM_TOKEN`.

## Cut a release

Bump the version on `main` after the release commit is there. `npm version` updates `package.json` and `package-lock.json` and creates the matching tag. `src/version.ts` reads the version from `package.json`, so leave that file's version line alone.

```bash
npm version patch   # or minor, or major
git push --follow-tags
```

Run those commands from `main`. A tag pushed from a feature branch does not release. Do not move a tag or publish the same version again.

The workflow rejects a tag that is not `v` plus the `package.json` version. It then runs `npm ci`, lint, typecheck, test, and build, publishes with `npm publish --provenance --access public`, and opens a GitHub Release with generated notes.

You can also run the workflow with `workflow_dispatch` and pass the tag (`vX.Y.Z`). The checked-out commit must already contain that version.
