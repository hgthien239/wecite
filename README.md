# WeCite

WeCite is a no-account collaborative reference manager built with Next.js, Firebase Firestore and Citation.js. A project is shared through a long, random URL. Anyone holding that URL can edit the project, and changes are synchronized with Firestore listeners.

## What is included

- Create a project and share its link; no sign-in or member accounts are required.
- Live project metadata and live reference collection using Firestore `onSnapshot`.
- Reference lookup by DOI (Crossref), ISBN (Google Books with Open Library fallback), and public webpage URL (HTML citation/OG/DC metadata).
- Academic metadata search through Crossref.
- Editable metadata: source type, title, authors, date, journal/site, publisher, volume, issue, pages, edition, DOI, URL, access date and abstract.
- CSL citation formatting with APA, MLA, Chicago, Harvard, IEEE, Vancouver, AMA, Nature, ACS, Elsevier and ISO 690 style options. APA, Vancouver and Harvard are bundled with Citation.js; other CSL files are loaded from the CSL styles repository on first use and cached by the browser/server cache.
- Alphabetical, date and added-order sorting.
- In-text citation copy, bibliography copy, Word `.docx` export, BibTeX, RIS and JSON export/import.
- Recent project shortcuts are kept locally in the current browser only.

## Requirements

- Node.js 22 or newer.
- A Firebase project with Cloud Firestore enabled.
- Internet access for package installation, metadata APIs and first-time download of non-bundled CSL styles.

## 1. Install

```bash
npm install
```

Copy `.env.example` to `.env.local` and verify the public Firebase Web App configuration. The supplied WeCite Firebase config is already used as the fallback, so the app can start without creating `.env.local` if you are using that same Firebase project.

PowerShell:

```powershell
Copy-Item .env.example .env.local
```

## 2. Enable Firestore and publish the rules

In Firebase Console:

1. Open project `wecite-452d9`.
2. Open **Build → Firestore Database** and create/enable the **default** database if it does not already exist.
3. Open **Rules**.
4. Replace the current deny-all rules with the complete contents of `firestore.rules` in this repository.
5. Click **Publish**.

The deny-all rules supplied with the original Firebase setup (`allow read, write: if false`) will block every WeCite action. The included rules are required for creating, opening and editing projects.

### Access model — read before publishing

WeCite intentionally has no user accounts. The project URL is a **bearer link**: possession of the 43-character random project ID grants read/write access to that project's name, settings and references. The rules do not allow listing the root `projects` collection, so projects cannot be browsed through a collection query. They also do not provide private per-person permissions, audit identities, invite revocation or protection after a link is leaked. Anyone who receives the link can edit or delete references. Do not put confidential or sensitive sources into a link-shared project.

A holder of a valid project link can modify project metadata; project-root deletion is disabled in the client rules to reduce accidental loss. To revoke a leaked link, migrate the project data to a newly generated project ID and share the new URL; remove the old project manually from Firebase Console after migration if appropriate.

For stronger production protection, enable Firebase App Check (Firestore) and consider adding account-based membership or a server-side invitation layer. App Check is additional abuse protection, not a replacement for access control.

## 3. Run locally

```bash
npm run dev
```

Open `http://localhost:3000`.

## 4. Build for deployment

```bash
npm run typecheck
npm run build
npm start
```

The app uses the Next.js App Router. It can be deployed to Vercel or another Node.js hosting provider. Set the same `NEXT_PUBLIC_FIREBASE_*` variables in the deployment environment. `CROSSREF_MAILTO` is optional but recommended to identify the application when calling Crossref.

## Metadata sources and scope

- DOI resolver: Crossref REST API. DOI metadata completeness depends on the publisher deposit.
- ISBN resolver: Google Books API, then Open Library.
- URL metadata: WeCite reads public HTML metadata (`citation_*`, Dublin Core, Open Graph and standard HTML title/description). Websites that block automated requests, require login, render metadata only in JavaScript, or omit citation metadata may need manual correction.
- Academic search: Crossref bibliographic query. It is not a replacement for licensed databases such as Scopus or Web of Science, and it does not index all academic material. To integrate services such as Semantic Scholar, PubMed, Scopus or Web of Science, check their current API terms, limits and credentials first.
- CSL style support: Citation.js uses the Citation Style Language processor. Three styles are bundled (APA, Vancouver and Harvard). Other selected styles are requested from the public CSL styles repository at runtime. If the style file cannot be loaded, WeCite uses a simplified local fallback for preview rather than claiming exact CSL compliance. Check style name, language and institutional variations before final submission.

WeCite aims to make common reference workflows convenient, but it is not a 100% clone of Scribbr. Scribbr's full commercial catalog, proprietary workflows, source coverage, citation guides and integrations cannot be replicated merely by installing one open-source package. Always review author names, capitalization, publication dates, page ranges, DOI and the final required style guide before submitting academic work.

## Firebase data layout

```text
projects/{projectId}
  name
  style
  sortMode
  createdAt
  updatedAt
  schemaVersion

projects/{projectId}/references/{referenceId}
  type, title, authors, year, month, day, ...
  createdAt
  updatedAt
```

The project ID is generated from 32 cryptographically random bytes and encoded as a 43-character base64url string. The app does not query the top-level projects collection; recent-project shortcuts are local to each browser.

## Troubleshooting

- **`permission-denied` / `Missing or insufficient permissions`:** publish the rules from `firestore.rules` in the correct Firebase project and make sure the project ID in `.env.local` is `wecite-452d9`.
- **A shared link opens “project not found”:** check that the full `/p/{43-character-id}` path was copied and that the creator successfully completed the initial Firestore write.
- **A URL cannot be imported:** some sites block server-side fetches or do not expose metadata. Use the Crossref search or manual editor.
- **A citation style is unavailable:** check the connection to GitHub's CSL styles repository. APA, Vancouver and Harvard are bundled and do not need that download.
- **Word formatting:** Word export uses the currently selected style text and a hanging indent. Always proofread it against your institution's exact edition and language rules.

## Important configuration note

The Firebase Web API key in `.env.example` is a client-side Firebase configuration value, not a server secret. Firestore Rules are the access-control boundary. Never place Firebase Admin SDK credentials or private service-account JSON in a `NEXT_PUBLIC_*` variable or commit them to this repository.
