# Site Assessment Companion

Site Assessment Companion is a private, installable photo log for recording
photos at work sites. It is a standalone, dependency-free Progressive Web App
(PWA) that stores photos and location data only in the current browser on the
current device.

## Features

### Organize locations

- Create a hierarchy of **Sites**, **Buildings**, and **Spaces**.
- Add, rename, and delete locations.
- Deleting a Site or Building removes all of its descendants and their photos.
- The selected location path is remembered between visits.

### Capture photos

- Opens the rear-facing camera where the browser and device support it.
- Can switch between front- and rear-facing cameras when both are available.
- Shows a flash toggle when the active camera supports torch control.
- Shows a vertical zoom slider and 1×/2× presets when the active camera supports
  zoom control.
- Offers a **Tap Anywhere** toggle to capture by tapping the camera preview.
- Requires a complete Site, Building, and Space selection before capture.
- Add one or more photos from the device to the selected Space.
- Keeps the camera open so multiple photos can be captured in one session.
- Uses the on-screen shutter; browsers cannot reliably map phone volume buttons
  to photo capture.
- Saves camera captures as JPEG images and keeps the original format of photos
  added from the device in IndexedDB.
- Names photos using the Building and Space, for example
  `Main Building-Room 101-0001`.
- Assigns a new sequential number within each Space.

### Manage the photo log

- Browse photos for the selected Space.
- View the total size of saved photos relative to the browser storage quota.
- Open photos in a full-screen viewer.
- Move photos to another Site, Building, and Space.
- A moved photo receives the next available sequence number in its destination
  Space.
- Deleting a photo renumbers later photos in that Space to keep the sequence
  continuous.
- Delete individual photos or confirm deletion of an entire location tree.

### Export a Site

- Select a Site, open the photo actions menu, and choose **Export Site Photos**.
- Exports every photo in every Building and Space in that Site; photos from
  other Sites are excluded.
- Places all exported photos together at the root of one ZIP archive, without
  nested folders. Photo names are preserved and receive an appropriate file
  extension; the ZIP is named after the Site.
- Opens the system share dialog when file sharing is supported. Otherwise, or
  if the share dialog cannot be opened, downloads the ZIP to the device.
  Canceling the share dialog does not start a download.

### Import a Site

- Open the photo actions menu, choose **Import Site Photos**, and select a ZIP
  archive from the device.
- Imports Site Assessment Companion ZIP exports with photos stored at the
  archive root.
- Creates a Site from the ZIP filename, then creates Buildings and Spaces from
  photo names in the `Building-Space-0001.jpg` format.
- Restores each photo to its matching Space and preserves the photo sequence
  and archive timestamp.
- The import is validated before saving and written as one transaction, so an
  invalid archive does not create a partial Site.

Site, Building, and Space names may contain letters, numbers, spaces, and
underscores. The underscore is the only permitted special character.

### PWA and offline support

- Can be installed from a supported browser.
- Includes a dedicated Apple touch icon for iOS Home Screen installation.
- Uses a service worker to cache the app shell.
- IndexedDB and cached app files remain available without a network connection
  after the app has been loaded successfully.
- Uses a portrait, standalone layout with responsive controls.

## Requirements

- A modern browser with IndexedDB and service worker support.
- HTTPS or `localhost` for camera access and PWA features.
- Camera permission for photo capture.

Camera access is controlled by the browser and device. The app requests the
environment-facing camera but may fall back to another available camera when
necessary.

## Run locally

From the project directory, start any static HTTP server. The built-in Python
server can be used from the parent directory:

```sh
cd site_photo_pwa
python -m http.server 8000
```

Open `http://localhost:8000` in a modern browser.

For use on a phone, deploy the project to an HTTPS static host and open the
HTTPS URL in a mobile browser.

## Basic usage

1. Create a **Site**.
2. Select the Site, then create a **Building**.
3. Select the Building, then create a **Space**.
4. Choose the complete location path.
5. Open the camera and grant permission when requested.
6. Capture one or more photos.
7. Select a photo in the log to view, move, or delete it.
8. Select a Site, open the photo actions menu, and choose **Export Site Photos**.
9. Choose **Import Site Photos** from the photo actions menu to restore a Site ZIP.

Close the camera with the close control when the capture session is finished.
The app does not connect to a server or share captured photos automatically.

## Storage and privacy

Photos and location records are stored in IndexedDB in the browser origin.
The current location selection is stored in `localStorage`.

Important limitations:

- Photos do not upload to a server.
- Export is user-initiated through the device share dialog or a ZIP download;
  the app does not connect to Google Drive, SharePoint, or another storage
  service itself.
- Photos are not added to the device camera roll.
- Clearing browser data or private-browsing storage can remove saved photos.
- Switching browsers, devices, origins, or HTTPS hosts may make existing data
  unavailable.
- Storage can be affected by browser storage limits or device storage pressure.
- The app has no automatic backup, sync, or authentication.

The app migrates photos from older database versions into an
`Unsorted → Unsorted → Unsorted` location. That temporary location is not shown
after its last photo is removed.

## Project structure

- `index.html` - Application markup and dialogs.
- `styles.css` - Responsive layout and PWA interface styling.
- `app.js` - Camera, location, gallery, IndexedDB, migration, and UI logic.
- `sw.js` - App-shell caching and offline fallback.
- `manifest.webmanifest` - PWA metadata and installation settings.
- `icons/` - PWA application icons.
