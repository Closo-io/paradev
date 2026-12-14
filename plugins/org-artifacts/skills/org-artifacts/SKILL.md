---
name: org-artifacts
description: "Create and publish self-contained interactive HTML artifacts (reports, dashboards, prototypes, diagrams) on your organization's custom domain with org-wide SSO sharing. Use when the user asks for an artifact, an interactive page, a shareable report or dashboard for the team, or to update an artifact already published to the organization."
argument-hint: what the artifact should show, or a page id/slug to update
allowed-tools: Bash(paradev:*) Bash(superset:*)
---

# Organization Artifacts

An organization artifact is a single self-contained HTML page published with
Paradev Pages (`--visibility org`). It opens on your organization's custom
artifact domain (for example `https://artifacts.example.com/<slug>` when the
organization has configured one, or the default Paradev page URL otherwise) and
is visible to teammates in the organization after they sign in with SSO. Once
published, the artifact also appears on the **Artifacts** tab in Paradev.

## 1. Build the HTML

Write the artifact as a single `index.html` file:

- Inline all CSS and JavaScript in the file. Do not load external scripts,
  fonts, trackers, analytics pixels, or CDN stylesheets.
- Make the layout responsive (`max-width: 100%`, fluid grids, readable padding
  on mobile and desktop).
- Support both light and dark color schemes with
  `@media (prefers-color-scheme: dark)` and sufficient contrast.
- Keep interactivity client-side only (filters, tabs, charts drawn with inline
  SVG or Canvas). Do not add login forms or server calls.
- Escape untrusted data rendered into the DOM.

## 2. Publish to the organization

Run from the directory containing `index.html` (or pass its path):

```bash
paradev pages publish ./index.html --title "<clear title>" --visibility org
```

For a multi-file artifact, pass the directory so `index.html` and its local
assets publish together:

```bash
paradev pages publish ./artifact-dir --title "<clear title>" --visibility org
```

If `paradev` is not on `PATH`, use `superset` with the same arguments.

Inside a Paradev session (chat or terminal), the CLI is already authenticated
through the workspace's host, including on self-hosted servers. Publish
directly without asking the user to run `paradev auth login` or set
`PARADEV_API_KEY`. Use `paradev auth whoami` only to diagnose a real error.

## 3. Update an existing artifact

Keep the page id or slug returned by the first publish. To publish a new
version of the same artifact instead of creating a duplicate, pass `--page`:

```bash
paradev pages publish ./index.html --page <page-id> --title "<clear title>" --visibility org
```

## 4. Return the link

Give the user the published URL exactly as returned by the CLI (it uses the
organization's custom artifact domain when configured, such as
`https://artifacts.closo.io/<slug>` for Closo). The artifact is listed on the
**Artifacts** tab in Paradev and is available to the whole team on that domain.
Mention that teammates in the organization can open it after signing in with
SSO, and that they can pin comments on elements for you to address in the next
version.
