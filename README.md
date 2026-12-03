# Field Frame

A standalone, dependency-free Progressive Web App MVP for capturing and keeping
photos on the current device. It is separate from the Flutter project.

## What it does

- Opens the browser camera after an explicit user action and requests the
  rear-facing camera when available.
- Organizes locations as Sites, Buildings within Sites, and Spaces within
  Buildings.
- Renames locations without changing their hierarchy or photo associations,
  and confirms before deleting a location together with all descendants and
  their photos.
- Captures photos only after a Space is selected and stores them under that
  Space in this site's IndexedDB database.
- Names photos `Building-Space-0001` using a sequence for each Space, and
  assigns the next destination sequence when a photo is moved.
- Keeps the camera open across captures so multiple photos can be taken in one
  session; use the close control to end the session.
- Moves saved photos to another Site, Building, and Space from the photo viewer.
- Browses, views, and deletes saved photos.
- Caches the app shell in a service worker so it opens offline after the first
  successful online visit.
- Can be installed from the browser menu where supported.

## Run locally

Camera access and service workers require a secure context. `localhost` counts
as secure for local development.

```shell
cd site_photo_pwa
python -m http.server 8000
```

Open <http://localhost:8000> in a modern browser. To try it on a phone, deploy
the folder to a static host with HTTPS, then visit the HTTPS URL on the device.

## Deploy with GitHub Pages

Create a GitHub repository with this project at its root, push the `main`
branch, and set **Settings → Pages → Build and deployment → Source** to
**GitHub Actions**. The workflow at `.github/workflows/pages.yml` deploys the
static files on each push to `main`; it can also be started manually from the
Actions tab.

After the first successful deployment, open the Pages URL on your phone while
online, allow camera access, and install it from the browser menu. Visit it once
while online before relying on offline mode.

## Storage and privacy

Photos remain in IndexedDB for this browser origin on this device. Photos from
the first version are migrated into an `Unsorted → Unsorted → Unsorted` location;
that temporary location is removed after its last photo is deleted. Photos are
not uploaded or automatically added to the device's camera roll. Browser data
clearing, private browsing, storage pressure, or changing the site origin can
remove or hide them. This MVP does not include backup, sync, authentication,
or export.

The browser must have granted camera permission for capture. After the app has
loaded once while online, its cached interface and saved photos are available
offline; the camera still depends on browser/device support and permission.
