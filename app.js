"use strict";

const DATABASE_NAME = "field-frame";
const DATABASE_VERSION = 3;
const PHOTO_STORE = "photos";
const FOLDER_STORE = "folders";
const DEFAULT_CAMERA_RESOLUTION = { width: 1280, height: 960 };

const video = document.querySelector("#camera-video");
const cameraStage = document.querySelector("#camera-stage");
const cameraControls = document.querySelector("#camera-controls");
const cameraHiResButton = document.querySelector("#camera-hi-res-button");
const cameraFlashButton = document.querySelector("#camera-flash-button");
const cameraTapAnywhereButton = document.querySelector("#camera-tap-anywhere-button");
const cameraZoom = document.querySelector("#camera-zoom");
const cameraZoomSlider = document.querySelector("#camera-zoom-slider");
const cameraZoomValue = document.querySelector("#camera-zoom-value");
const cameraZoomOneButton = document.querySelector("#camera-zoom-1x");
const cameraZoomTwoButton = document.querySelector("#camera-zoom-2x");
const cameraFlipButton = document.querySelector("#camera-flip-button");
const openCameraButton = document.querySelector("#open-camera-button");
const addPhotosButton = document.querySelector("#add-photos-button");
const addPhotosFile = document.querySelector("#add-photos-file");
const storageUsageMeter = document.querySelector("#storage-usage-meter");
const storageUsageFill = document.querySelector("#storage-usage-fill");
const storageUsageValues = document.querySelector("#storage-usage-values");
const closeCameraButton = document.querySelector("#close-camera-button");
const captureButton = document.querySelector("#capture-button");
const cameraError = document.querySelector("#camera-error");
const storageError = document.querySelector("#storage-error");
const gallery = document.querySelector("#gallery");
const emptyState = document.querySelector("#empty-state");
const photoCount = document.querySelector("#photo-count");
const locationStatus = document.querySelector("#location-status");
const siteSelect = document.querySelector("#site-select");
const buildingSelect = document.querySelector("#building-select");
const spaceSelect = document.querySelector("#space-select");
const importSiteButton = document.querySelector("#import-site-button");
const importSiteFile = document.querySelector("#import-site-file");
const exportSiteButton = document.querySelector("#export-site-button");
const photoActionsMenu = document.querySelector("#photo-actions-menu");
const photoActionsSummary = photoActionsMenu.querySelector("summary");
const folderDialog = document.querySelector("#folder-dialog");
const folderForm = document.querySelector("#folder-form");
const folderNameInput = document.querySelector("#folder-name-input");
const folderError = document.querySelector("#folder-error");
const saveFolderButton = document.querySelector("#save-folder-button");
const manageDialog = document.querySelector("#manage-dialog");
const manageContent = document.querySelector("#manage-content");
const manageTitle = document.querySelector("#manage-dialog-title");
const renameForm = document.querySelector("#rename-form");
const renameNameInput = document.querySelector("#rename-name-input");
const renameButton = document.querySelector("#rename-button");
const beginDeleteButton = document.querySelector("#begin-delete-button");
const manageError = document.querySelector("#manage-error");
const deleteConfirmation = document.querySelector("#delete-confirmation");
const deleteConfirmationTitle = document.querySelector("#delete-confirmation-title");
const deleteWarning = document.querySelector("#delete-warning");
const confirmDeleteButton = document.querySelector("#confirm-delete-button");
const photoDialog = document.querySelector("#photo-dialog");
const photoDialogImage = document.querySelector("#photo-dialog-image");
const closePhotoButton = document.querySelector("#close-photo-button");
const deletePhotoButton = document.querySelector("#delete-photo-button");
const photoDialogName = document.querySelector("#photo-dialog-name");
const photoDialogDate = document.querySelector("#photo-dialog-date");
const photoDialogLocation = document.querySelector("#photo-dialog-location");
const movePhotoButton = document.querySelector("#move-photo-button");
const movePhotoForm = document.querySelector("#move-photo-form");
const movePhotoError = document.querySelector("#move-photo-error");
const moveSiteSelect = document.querySelector("#move-site-select");
const moveBuildingSelect = document.querySelector("#move-building-select");
const moveSpaceSelect = document.querySelector("#move-space-select");
const saveMoveButton = document.querySelector("#save-move-button");
const toast = document.querySelector("#toast");

let databasePromise;
let cameraStream;
let cameraStarting = false;
let cameraFacingMode = "environment";
let cameraSwitching = false;
let highResolutionEnabled = false;
let cameraZoomTimeout;
let activePhotoId;
let activePhotoSpaceId;
let moveSiteId = "";
let moveBuildingId = "";
let moveSpaceId = "";
let moveInProgress = false;
let pendingFolderType;
let pendingManageType;
let pendingManageFolderId;
let selectedSiteId = "";
let selectedBuildingId = "";
let selectedSpaceId = "";
let folders = [];
let toastTimeout;
let didMigrateLegacyPhotos = false;
let siteImportInProgress = false;
let siteExportInProgress = false;
let photoImportInProgress = false;
let storageEstimateRequest = 0;
const objectUrls = new Set();
const crc32Table = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < table.length; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();
const folderTypes = {
  site: { label: "Site", parentType: null },
  building: { label: "Building", parentType: "site" },
  space: { label: "Space", parentType: "building" },
};
const INVALID_LOCATION_NAME_MESSAGE =
  "Oops! The only special character allowed in Site / Building / Space names is the mighty underscore ('_')";
const PHOTO_EXTENSIONS = {
  "image/gif": ".gif",
  "image/heic": ".heic",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};
const PHOTO_MIME_TYPES = {
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

function createId() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
cameraStarting = false;

function formatPhotoName(buildingName, spaceName, index) {
  return `${buildingName}-${spaceName}-${String(index).padStart(4, "0")}`;
}

function validateLocationName(name) {
  if (!/^[\p{L}\p{M}\p{N}_ ]+$/u.test(name)) {
    throw new Error(INVALID_LOCATION_NAME_MESSAGE);
  }
}

function photoIndex(name) {
  const match = typeof name === "string" && name.match(/-(\d+)$/);
  const index = match ? Number(match[1]) : undefined;
  return Number.isSafeInteger(index) && index > 0 ? index : undefined;
}

function createLegacyFolders() {
  const site = { id: createId(), type: "site", name: "Unsorted", parentId: null, legacy: true };
  const building = { id: createId(), type: "building", name: "Unsorted", parentId: site.id, legacy: true };
  const space = { id: createId(), type: "space", name: "Unsorted", parentId: building.id, legacy: true };
  return { site, building, space };
}

function openDatabase() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = (event) => {
        const database = request.result;
        const transaction = request.transaction;
        const photos = database.objectStoreNames.contains(PHOTO_STORE)
          ? transaction.objectStore(PHOTO_STORE)
          : database.createObjectStore(PHOTO_STORE, { keyPath: "id" });
        const folderStore = database.objectStoreNames.contains(FOLDER_STORE)
          ? transaction.objectStore(FOLDER_STORE)
          : database.createObjectStore(FOLDER_STORE, { keyPath: "id" });

        if (!photos.indexNames.contains("bySpace")) {
          photos.createIndex("bySpace", "spaceId", { unique: false });
        }
        if (!photos.indexNames.contains("bySpaceCreatedAt")) {
          photos.createIndex("bySpaceCreatedAt", ["spaceId", "createdAt"], { unique: false });
        }

        const migratePhotoNames = () => {
          const foldersRequest = folderStore.getAll();
          foldersRequest.onsuccess = () => {
            const folderRecords = foldersRequest.result;
            const foldersById = new Map(folderRecords.map((folder) => [folder.id, folder]));
            const nextIndexes = new Map();
            const cursorRequest = photos.index("bySpaceCreatedAt").openCursor();
            cursorRequest.onsuccess = () => {
              const cursor = cursorRequest.result;
              if (!cursor) {
                for (const folder of folderRecords) {
                  if (folder.type !== "space") continue;
                  folder.nextPhotoIndex = nextIndexes.get(folder.id) || 1;
                  folderStore.put(folder);
                }
                return;
              }
              const photo = cursor.value;
              const space = foldersById.get(photo.spaceId);
              const building = space && foldersById.get(space.parentId);
              if (space?.type === "space" && building?.type === "building") {
                const index = nextIndexes.get(space.id) || 1;
                photo.name = formatPhotoName(building.name, space.name, index);
                cursor.update(photo);
                nextIndexes.set(space.id, index + 1);
              }
              cursor.continue();
            };
          };
        };

        if (event.oldVersion < 2) {
          let legacyFolders;
          const cursorRequest = photos.openCursor();
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) {
              migratePhotoNames();
              return;
            }
            if (!legacyFolders) {
              legacyFolders = createLegacyFolders();
              folderStore.add(legacyFolders.site);
              folderStore.add(legacyFolders.building);
              folderStore.add(legacyFolders.space);
              didMigrateLegacyPhotos = true;
            }
            cursor.update({ ...cursor.value, spaceId: legacyFolders.space.id });
            cursor.continue();
          };
        } else if (event.oldVersion < 3) {
          migratePhotoNames();
        }
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          databasePromise = undefined;
        };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not open photo storage."));
      request.onblocked = () => reject(new Error("Photo storage is blocked by another open tab."));
    });
  }
  return databasePromise;
}

async function transact(storeNames, mode, action) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeNames, mode);
    const stores = Object.fromEntries(
      storeNames.map((name) => [name, transaction.objectStore(name)]),
    );
    const request = action(stores);
    let result;
    request.onsuccess = () => {
      result = request.result;
    };
    request.onerror = () => reject(request.error ?? new Error("Photo storage request failed."));
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error ?? new Error("Photo storage transaction was aborted."));
    transaction.onerror = () => reject(transaction.error ?? new Error("Photo storage transaction failed."));
  });
}

function listFolders() {
  return transact([FOLDER_STORE], "readonly", (stores) => stores[FOLDER_STORE].getAll());
}

function listPhotosInSpace(spaceId) {
  if (!spaceId) return Promise.resolve([]);
  return transact([PHOTO_STORE], "readonly", (stores) =>
    stores[PHOTO_STORE].index("bySpace").getAll(IDBKeyRange.only(spaceId)),
  );
}

async function getStoredPhotoBytes() {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction([PHOTO_STORE], "readonly");
    const request = transaction.objectStore(PHOTO_STORE).openCursor();
    let totalBytes = 0;

    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (cursor.value.blob instanceof Blob) totalBytes += cursor.value.blob.size;
      cursor.continue();
    };
    request.onerror = () => reject(
      request.error ?? new Error("Could not read the saved photo sizes."),
    );
    transaction.oncomplete = () => resolve(totalBytes);
    transaction.onabort = () => reject(
      transaction.error ?? new Error("Reading saved photo sizes was aborted."),
    );
    transaction.onerror = () => reject(
      transaction.error ?? new Error("Could not read the saved photo sizes."),
    );
  });
}

function formatStorageBytes(bytes) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const formattedValue = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: unitIndex === 0 ? 0 : 1,
  }).format(value);
  return `${formattedValue} ${units[unitIndex]}`;
}

function showStorageUsageUnavailable() {
  storageUsageFill.style.width = "0%";
  storageUsageMeter.setAttribute("aria-valuenow", "0");
  storageUsageMeter.setAttribute("aria-valuetext", "Storage usage unavailable");
  storageUsageValues.textContent = "Unavailable";
}

async function updateStorageUsage() {
  const requestId = ++storageEstimateRequest;
  if (!navigator.storage?.estimate) {
    showStorageUsageUnavailable();
    return;
  }

  try {
    const [photoBytes, estimate] = await Promise.all([
      getStoredPhotoBytes(),
      navigator.storage.estimate(),
    ]);
    if (requestId !== storageEstimateRequest) return;
    const { quota } = estimate;
    if (
      !Number.isFinite(photoBytes) ||
      photoBytes < 0 ||
      !Number.isFinite(quota) ||
      quota < 0
    ) {
      showStorageUsageUnavailable();
      return;
    }

    const usageLabel = formatStorageBytes(photoBytes);
    const quotaLabel = formatStorageBytes(quota);
    const percentUsed = quota === 0 ? 0 : Math.min(100, (photoBytes / quota) * 100);
    storageUsageFill.style.width = `${percentUsed}%`;
    storageUsageMeter.setAttribute("aria-valuenow", String(percentUsed));
    storageUsageMeter.setAttribute("aria-valuetext", `${usageLabel} of photos compared with ${quotaLabel} quota`);
    storageUsageValues.textContent = `${usageLabel} / ${quotaLabel}`;
  } catch {
    if (requestId === storageEstimateRequest) showStorageUsageUnavailable();
  }
}

function safeExportBaseName(value) {
  return value
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .replace(/^[. ]+|[. ]+$/g, "")
    .trim() || "Site";
}

function exportPhotoFilename(photo, usedNames) {
  const baseName = (typeof photo.name === "string" && photo.name.trim()
    ? photo.name
    : "photo")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .replace(/^[. ]+|[. ]+$/g, "")
    .trim() || "photo";
  const extension = PHOTO_EXTENSIONS[photo.blob.type.toLowerCase()] || ".bin";
  const filename = /\.[a-z0-9]{1,8}$/i.test(baseName)
    ? baseName
    : `${baseName}${extension}`;
  let uniqueFilename = filename;
  let duplicateIndex = 2;
  while (usedNames.has(uniqueFilename.toLocaleLowerCase())) {
    const dotIndex = filename.lastIndexOf(".");
    uniqueFilename = `${filename.slice(0, dotIndex)} (${duplicateIndex})${filename.slice(dotIndex)}`;
    duplicateIndex += 1;
  }
  usedNames.add(uniqueFilename.toLocaleLowerCase());
  return uniqueFilename;
}

async function calculateCrc32(blob) {
  let crc = 0xffffffff;
  const chunkSize = 1024 * 1024;
  for (let offset = 0; offset < blob.size; offset += chunkSize) {
    const bytes = new Uint8Array(
      await blob.slice(offset, offset + chunkSize).arrayBuffer(),
    );
    for (const byte of bytes) {
      crc = crc32Table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipDateTime(value) {
  const parsedDate = new Date(value);
  const date = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  return {
    time: (date.getHours() << 11) |
      (date.getMinutes() << 5) |
      Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) |
      ((date.getMonth() + 1) << 5) |
      date.getDate(),
  };
}

async function createZipArchive(photos) {
  const encoder = new TextEncoder();
  const fileParts = [];
  const centralDirectory = [];
  const usedNames = new Set();
  let localOffset = 0;

  for (const photo of photos) {
    if (!(photo.blob instanceof Blob)) {
      throw new Error(`"${photo.name || "A photo"}" does not contain valid image data.`);
    }
    if (photo.blob.size > 0xffffffff) {
      throw new Error("A photo is too large to include in a ZIP archive.");
    }
    const filenameBytes = encoder.encode(exportPhotoFilename(photo, usedNames));
    if (filenameBytes.length > 0xffff) {
      throw new Error("A photo name is too long to include in a ZIP archive.");
    }
    const { date, time } = zipDateTime(photo.createdAt);
    const crc = await calculateCrc32(photo.blob);
    const size = photo.blob.size;
    const localHeader = new Uint8Array(30 + filenameBytes.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, time, true);
    localView.setUint16(12, date, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, size, true);
    localView.setUint32(22, size, true);
    localView.setUint16(26, filenameBytes.length, true);
    localHeader.set(filenameBytes, 30);

    const centralHeader = new Uint8Array(46 + filenameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, time, true);
    centralView.setUint16(14, date, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, size, true);
    centralView.setUint32(24, size, true);
    centralView.setUint16(28, filenameBytes.length, true);
    centralView.setUint32(42, localOffset, true);
    centralHeader.set(filenameBytes, 46);

    fileParts.push(localHeader, photo.blob);
    centralDirectory.push(centralHeader);
    localOffset += localHeader.length + size;
    if (localOffset > 0xffffffff || localOffset > Number.MAX_SAFE_INTEGER) {
      throw new Error("This Site's photos are too large for a ZIP archive.");
    }
  }

  if (centralDirectory.length > 0xffff) {
    throw new Error("This Site has too many photos for a ZIP archive.");
  }
  const centralDirectorySize = centralDirectory.reduce(
    (total, header) => total + header.length,
    0,
  );
  if (localOffset + centralDirectorySize + 22 > 0xffffffff) {
    throw new Error("This Site's photos are too large for a ZIP archive.");
  }
  const endRecord = new Uint8Array(22);
  const endView = new DataView(endRecord.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, centralDirectory.length, true);
  endView.setUint16(10, centralDirectory.length, true);
  endView.setUint32(12, centralDirectorySize, true);
  endView.setUint32(16, localOffset, true);

  return new Blob([...fileParts, ...centralDirectory, endRecord], {
    type: "application/zip",
  });
}

function downloadExport(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function shareOrDownloadExport(file) {
  if (typeof navigator.share === "function" &&
      (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    try {
      await navigator.share({ files: [file] });
      showToast(`Shared ${file.name}.`);
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
      downloadExport(file);
      showToast(`Could not open the share dialog; downloaded ${file.name} instead.`);
      return;
    }
  }
  downloadExport(file);
  showToast(`Downloaded ${file.name}.`);
}

async function exportSelectedSite() {
  if (siteExportInProgress) return;
  const site = folderById(selectedSiteId);
  if (!site || site.type !== "site") {
    showToast("Choose a Site before exporting photos.");
    return;
  }
  siteExportInProgress = true;
  renderLocations();
  try {
    const spaceIds = folderTree(site)
      .filter((folder) => folder.type === "space")
      .map((space) => space.id);
    const photos = (await Promise.all(spaceIds.map(listPhotosInSpace)))
      .flat()
      .sort((first, second) =>
        first.name.localeCompare(second.name) ||
        first.createdAt.localeCompare(second.createdAt),
      );
    if (photos.length === 0) {
      showToast(`There are no photos to export from ${site.name}.`);
      return;
    }
    const archive = await createZipArchive(photos);
    const filename = `${safeExportBaseName(site.name)}.zip`;
    const file = new File([archive], filename, {
      lastModified: Date.now(),
      type: "application/zip",
    });
    await shareOrDownloadExport(file);
  } catch (error) {
    showToast(`Could not export Site photos: ${error.message || "photo storage is unavailable."}`);
  } finally {
    siteExportInProgress = false;
    renderLocations();
  }
}

function parseImportedPhotoName(filename) {
  const extensionIndex = filename.lastIndexOf(".");
  if (extensionIndex < 1) {
    throw new Error("Every ZIP entry must be a named photo file.");
  }
  const extension = filename.slice(extensionIndex).toLowerCase();
  const mimeType = PHOTO_MIME_TYPES[extension];
  if (!mimeType) {
    throw new Error(`Unsupported photo format in "${filename}".`);
  }

  const nameWithoutExtension = filename.slice(0, extensionIndex);
  const indexMatch = nameWithoutExtension.match(/^(.*)-(\d{4,})$/u);
  if (!indexMatch) {
    throw new Error(`"${filename}" must use the Building-Space-0001 naming format.`);
  }
  const locationName = indexMatch[1];
  const separatorIndex = locationName.indexOf("-");
  if (separatorIndex < 1 || locationName.indexOf("-", separatorIndex + 1) !== -1) {
    throw new Error(INVALID_LOCATION_NAME_MESSAGE);
  }

  const buildingName = locationName.slice(0, separatorIndex);
  const spaceName = locationName.slice(separatorIndex + 1);
  validateLocationName(buildingName);
  validateLocationName(spaceName);
  if (buildingName.length > 80 || spaceName.length > 80) {
    throw new Error("Building and Space names must be 80 characters or fewer.");
  }

  const index = Number(indexMatch[2]);
  if (!Number.isSafeInteger(index) || index < 1 || index === Number.MAX_SAFE_INTEGER) {
    throw new Error(`"${filename}" has an invalid photo index.`);
  }
  if (String(index).padStart(4, "0") !== indexMatch[2]) {
    throw new Error(`"${filename}" must use a four-digit photo index.`);
  }
  return {
    buildingName,
    spaceName,
    index,
    mimeType,
  };
}

function zipEntryDateTime(date, time) {
  const year = 1980 + ((date >>> 9) & 0x7f);
  const month = (date >>> 5) & 0x0f;
  const day = date & 0x1f;
  const hours = (time >>> 11) & 0x1f;
  const minutes = (time >>> 5) & 0x3f;
  const seconds = (time & 0x1f) * 2;
  const value = new Date(year, month - 1, day, hours, minutes, seconds);
  if (month < 1 || month > 12 || day < 1 || day > 31 ||
      hours > 23 || minutes > 59 || seconds > 59 ||
      value.getFullYear() !== year ||
      value.getMonth() !== month - 1 ||
      value.getDate() !== day) {
    throw new Error("The ZIP archive contains an invalid photo date.");
  }
  return value.toISOString();
}

async function parsePhotoArchive(file) {
  const minimumEndRecordSize = 22;
  const maximumCommentLength = 0xffff;
  if (file.size < minimumEndRecordSize) {
    throw new Error("The selected file is not a valid ZIP archive.");
  }

  const tailOffset = Math.max(0, file.size - minimumEndRecordSize - maximumCommentLength);
  const tail = new Uint8Array(await file.slice(tailOffset).arrayBuffer());
  const tailView = new DataView(tail.buffer);
  let endRecordOffset = -1;
  for (let offset = tail.length - minimumEndRecordSize; offset >= 0; offset -= 1) {
    if (tailView.getUint32(offset, true) !== 0x06054b50) continue;
    const commentLength = tailView.getUint16(offset + 20, true);
    if (offset + minimumEndRecordSize + commentLength === tail.length) {
      endRecordOffset = offset;
      break;
    }
  }
  if (endRecordOffset < 0) {
    throw new Error("The selected file is not a valid ZIP archive.");
  }

  const endRecord = tailView;
  const endRecordAbsoluteOffset = tailOffset + endRecordOffset;
  if (endRecord.getUint16(endRecordOffset + 4, true) !== 0 ||
      endRecord.getUint16(endRecordOffset + 6, true) !== 0 ||
      endRecord.getUint16(endRecordOffset + 8, true) !==
        endRecord.getUint16(endRecordOffset + 10, true) ||
      endRecord.getUint16(endRecordOffset + 20, true) !== 0) {
    throw new Error("Only single-disk Site Assessment Companion ZIP archives are supported.");
  }

  const entryCount = endRecord.getUint16(endRecordOffset + 10, true);
  const centralDirectorySize = endRecord.getUint32(endRecordOffset + 12, true);
  const centralDirectoryOffset = endRecord.getUint32(endRecordOffset + 16, true);
  const maximumCentralDirectorySize = entryCount * (46 + 1024);
  if (entryCount === 0 || centralDirectorySize === 0 ||
      centralDirectorySize > maximumCentralDirectorySize ||
      centralDirectorySize === 0xffffffff ||
      centralDirectoryOffset === 0xffffffff ||
      centralDirectoryOffset + centralDirectorySize !== endRecordAbsoluteOffset) {
    throw new Error("The ZIP archive is empty or uses an unsupported ZIP format.");
  }

  const centralBytes = new Uint8Array(
    await file.slice(
      centralDirectoryOffset,
      centralDirectoryOffset + centralDirectorySize,
    ).arrayBuffer(),
  );
  const centralView = new DataView(centralBytes.buffer);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const entries = [];
  const entryRanges = [];
  const usedFilenames = new Set();
  let centralOffset = 0;

  for (let entryIndex = 0; entryIndex < entryCount; entryIndex += 1) {
    if (centralOffset + 46 > centralBytes.length ||
        centralView.getUint32(centralOffset, true) !== 0x02014b50) {
      throw new Error("The ZIP archive has a damaged file directory.");
    }
    const flags = centralView.getUint16(centralOffset + 8, true);
    const compressionMethod = centralView.getUint16(centralOffset + 10, true);
    const modifiedTime = centralView.getUint16(centralOffset + 12, true);
    const modifiedDate = centralView.getUint16(centralOffset + 14, true);
    const crc = centralView.getUint32(centralOffset + 16, true);
    const compressedSize = centralView.getUint32(centralOffset + 20, true);
    const uncompressedSize = centralView.getUint32(centralOffset + 24, true);
    const filenameLength = centralView.getUint16(centralOffset + 28, true);
    const extraLength = centralView.getUint16(centralOffset + 30, true);
    const commentLength = centralView.getUint16(centralOffset + 32, true);
    const diskNumber = centralView.getUint16(centralOffset + 34, true);
    const localHeaderOffset = centralView.getUint32(centralOffset + 42, true);
    const centralEntryEnd = centralOffset + 46 + filenameLength + extraLength + commentLength;
    if (centralEntryEnd > centralBytes.length) {
      throw new Error("The ZIP archive has a damaged file directory.");
    }
    if (filenameLength > 1024 || extraLength !== 0 || commentLength !== 0) {
      throw new Error("Only Site Assessment Companion ZIP exports are supported.");
    }
    if (flags !== 0x0800 || compressionMethod !== 0 ||
        compressedSize !== uncompressedSize || compressedSize === 0xffffffff ||
        diskNumber !== 0 || localHeaderOffset === 0xffffffff) {
      throw new Error("Only uncompressed Site Assessment Companion photo exports are supported.");
    }

    const filenameBytes = centralBytes.slice(centralOffset + 46, centralOffset + 46 + filenameLength);
    let filename;
    try {
      filename = decoder.decode(filenameBytes);
    } catch {
      throw new Error("The ZIP archive contains an invalid photo filename.");
    }
    if (!filename || filename.includes("/") || filename.includes("\\") ||
        filename.includes(":") || filename.startsWith(".")) {
      throw new Error("ZIP photos must be stored as files at the archive root.");
    }
    const filenameKey = filename.toLocaleLowerCase();
    if (usedFilenames.has(filenameKey)) {
      throw new Error(`The ZIP archive contains duplicate filename "${filename}".`);
    }
    usedFilenames.add(filenameKey);

    const photoDetails = parseImportedPhotoName(filename);
    if (localHeaderOffset + 30 > centralDirectoryOffset) {
      throw new Error("The ZIP archive contains a damaged photo entry.");
    }
    const localHeader = new Uint8Array(
      await file.slice(localHeaderOffset, localHeaderOffset + 30).arrayBuffer(),
    );
    const localView = new DataView(localHeader.buffer);
    if (localView.getUint32(0, true) !== 0x04034b50 ||
        localView.getUint16(6, true) !== flags ||
        localView.getUint16(8, true) !== compressionMethod ||
        localView.getUint32(14, true) !== crc ||
        localView.getUint32(18, true) !== compressedSize ||
        localView.getUint32(22, true) !== uncompressedSize) {
      throw new Error(`The ZIP archive contains a damaged photo entry "${filename}".`);
    }
    const localFilenameLength = localView.getUint16(26, true);
    const localExtraLength = localView.getUint16(28, true);
    if (localFilenameLength !== filenameLength) {
      throw new Error(`The ZIP archive contains a damaged photo entry "${filename}".`);
    }
    const dataOffset = localHeaderOffset + 30 + localFilenameLength + localExtraLength;
    const dataEnd = dataOffset + uncompressedSize;
    if (dataEnd > centralDirectoryOffset) {
      throw new Error(`The ZIP archive contains a damaged photo entry "${filename}".`);
    }
    const localFilenameBytes = new Uint8Array(
      await file.slice(localHeaderOffset + 30, localHeaderOffset + 30 + localFilenameLength)
        .arrayBuffer(),
    );
    if (!localFilenameBytes.every((byte, index) => byte === filenameBytes[index])) {
      throw new Error(`The ZIP archive contains a damaged photo entry "${filename}".`);
    }

    const blob = file.slice(dataOffset, dataEnd, photoDetails.mimeType);
    if (await calculateCrc32(blob) !== crc) {
      throw new Error(`The ZIP archive contains a damaged photo "${filename}".`);
    }
    entries.push({
      ...photoDetails,
      blob,
      createdAt: zipEntryDateTime(modifiedDate, modifiedTime),
    });
    entryRanges.push({ start: localHeaderOffset, end: dataEnd });
    centralOffset = centralEntryEnd;
  }

  if (centralOffset !== centralBytes.length) {
    throw new Error("The ZIP archive has unexpected data in its file directory.");
  }
  entryRanges.sort((first, second) => first.start - second.start);
  let expectedOffset = 0;
  for (const range of entryRanges) {
    if (range.start !== expectedOffset || range.end < range.start) {
      throw new Error("The ZIP archive contains unexpected or overlapping data.");
    }
    expectedOffset = range.end;
  }
  if (expectedOffset !== centralDirectoryOffset) {
    throw new Error("The ZIP archive contains unexpected data before its file directory.");
  }
  return entries;
}

function createImportedRecords(siteName, importedPhotos) {
  const site = {
    id: createId(),
    type: "site",
    name: siteName,
    parentId: null,
  };
  const folderRecords = [site];
  const photoRecords = [];
  const buildingsByName = new Map();
  const spacesByName = new Map();
  const indexesBySpace = new Map();

  for (const photo of importedPhotos) {
    const buildingKey = photo.buildingName.toLocaleLowerCase();
    let building = buildingsByName.get(buildingKey);
    if (building && building.name !== photo.buildingName) {
      throw new Error("The ZIP archive has Building names that differ only by letter case.");
    }
    if (!building) {
      building = {
        id: createId(),
        type: "building",
        name: photo.buildingName,
        parentId: site.id,
      };
      buildingsByName.set(buildingKey, building);
      folderRecords.push(building);
    }

    const spaceKey = `${building.id}\u0000${photo.spaceName.toLocaleLowerCase()}`;
    let space = spacesByName.get(spaceKey);
    if (space && space.name !== photo.spaceName) {
      throw new Error("The ZIP archive has Space names that differ only by letter case.");
    }
    if (!space) {
      space = {
        id: createId(),
        type: "space",
        name: photo.spaceName,
        parentId: building.id,
        nextPhotoIndex: 1,
      };
      spacesByName.set(spaceKey, space);
      indexesBySpace.set(space.id, new Set());
      folderRecords.push(space);
    }

    const indexes = indexesBySpace.get(space.id);
    if (indexes.has(photo.index)) {
      throw new Error(`The ZIP archive repeats photo number ${photo.index} in "${space.name}".`);
    }
    indexes.add(photo.index);
    space.nextPhotoIndex = Math.max(space.nextPhotoIndex, photo.index + 1);
    photoRecords.push({
      id: createId(),
      blob: photo.blob,
      spaceId: space.id,
      name: formatPhotoName(building.name, space.name, photo.index),
      createdAt: photo.createdAt,
    });
  }
  return { site, folderRecords, photoRecords };
}

async function saveImportedRecords(records) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction([FOLDER_STORE, PHOTO_STORE], "readwrite");
    const folderStore = transaction.objectStore(FOLDER_STORE);
    const photoStore = transaction.objectStore(PHOTO_STORE);
    for (const folder of records.folderRecords) folderStore.add(folder);
    for (const photo of records.photoRecords) photoStore.add(photo);
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(
      transaction.error ?? new Error("Importing the Site photos was aborted."),
    );
    transaction.onerror = () => reject(
      transaction.error ?? new Error("Could not save the imported photos."),
    );
  });
}

async function importSiteArchive(file) {
  if (siteImportInProgress) return;
  siteImportInProgress = true;
  renderLocations();
  try {
    if (!file.name.toLocaleLowerCase().endsWith(".zip")) {
      throw new Error("Choose a ZIP archive exported by Site Assessment Companion.");
    }
    const siteName = file.name.slice(0, -4).trim();
    if (!siteName) throw new Error("The ZIP filename must include a Site name.");
    if (siteName.length > 80) throw new Error("Site names must be 80 characters or fewer.");
    validateLocationName(siteName);
    if (folders.some((folder) =>
      folder.type === "site" &&
      folder.name.toLocaleLowerCase() === siteName.toLocaleLowerCase(),
    )) {
      throw new Error(`A Site named "${siteName}" already exists.`);
    }

    const importedPhotos = await parsePhotoArchive(file);
    const records = createImportedRecords(siteName, importedPhotos);
    await saveImportedRecords(records);
    folders.push(...records.folderRecords);
    selectedSiteId = records.site.id;
    const firstBuilding = records.folderRecords
      .filter((folder) => folder.type === "building" && folder.parentId === selectedSiteId)
      .sort(compareFolderNames)[0];
    const firstSpace = firstBuilding && records.folderRecords
      .filter((folder) => folder.type === "space" && folder.parentId === firstBuilding.id)
      .sort(compareFolderNames)[0];
    selectedBuildingId = firstBuilding?.id || "";
    selectedSpaceId = firstSpace?.id || "";
    saveSelection();
    const refreshed = await refreshView();
    const photoCountLabel = records.photoRecords.length === 1 ? "photo" : "photos";
    showToast(refreshed
      ? `${records.photoRecords.length} ${photoCountLabel} imported into ${siteName}.`
      : `Photos imported into ${siteName}, but the gallery could not refresh.`);
  } catch (error) {
    showToast(error.message === INVALID_LOCATION_NAME_MESSAGE
      ? error.message
      : `Could not import Site photos: ${error.message || "the ZIP archive is invalid."}`);
  } finally {
    siteImportInProgress = false;
    renderLocations();
  }
}

async function savePhoto(blob, spaceId) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction([FOLDER_STORE, PHOTO_STORE], "readwrite");
    const folderStore = transaction.objectStore(FOLDER_STORE);
    const photoStore = transaction.objectStore(PHOTO_STORE);
    const spaceRequest = folderStore.get(spaceId);
    let savedPhoto;
    let savedSpace;
    let operationError;

    spaceRequest.onsuccess = () => {
      const space = spaceRequest.result;
      if (!space || space.type !== "space") {
        operationError = new Error("The selected Space no longer exists.");
        transaction.abort();
        return;
      }
      const buildingRequest = folderStore.get(space.parentId);
      buildingRequest.onsuccess = () => {
        const building = buildingRequest.result;
        if (!building || building.type !== "building") {
          operationError = new Error("The selected Space no longer has a Building.");
          transaction.abort();
          return;
        }
        const index = space.nextPhotoIndex;
        if (!Number.isSafeInteger(index) || index < 1 || index === Number.MAX_SAFE_INTEGER) {
          operationError = new Error("Photo numbering is unavailable for this Space. Reload the app and try again.");
          transaction.abort();
          return;
        }
        savedPhoto = {
          id: createId(),
          blob,
          spaceId,
          name: formatPhotoName(building.name, space.name, index),
          createdAt: new Date().toISOString(),
        };
        savedSpace = { ...space, nextPhotoIndex: index + 1 };
        folderStore.put(savedSpace);
        photoStore.add(savedPhoto);
      };
    };

    transaction.oncomplete = () => {
      folders = folders.map((folder) =>
        folder.id === savedSpace.id ? savedSpace : folder,
      );
      resolve(savedPhoto);
    };
    transaction.onabort = () => reject(
      operationError ?? transaction.error ?? new Error("Saving the photo was aborted."),
    );
    transaction.onerror = () => reject(
      operationError ?? transaction.error ?? new Error("Could not save this photo."),
    );
  });
}

async function addPhotosToSelectedSpace(files) {
  if (photoImportInProgress || !selectedSpaceId || files.length === 0) return;
  const destinationSpaceId = selectedSpaceId;
  let savedCount = 0;
  photoImportInProgress = true;
  renderLocations();
  try {
    const photos = files.map((file) => {
      const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
      const mimeType = PHOTO_EXTENSIONS[file.type.toLowerCase()]
        ? file.type.toLowerCase()
        : PHOTO_MIME_TYPES[extension];
      if (!mimeType) {
        throw new Error(`"${file.name}" is not a supported photo format.`);
      }
      const blob = file.type.toLowerCase() === mimeType
        ? file
        : new Blob([file], { type: mimeType });
      return blob;
    });

    for (const photo of photos) {
      await savePhoto(photo, destinationSpaceId);
      savedCount += 1;
    }

    const refreshed = await refreshGallery();
    const photoLabel = savedCount === 1 ? "photo" : "photos";
    showToast(refreshed
      ? `${savedCount} ${photoLabel} added to this Space.`
      : `${savedCount} ${photoLabel} added, but the gallery could not refresh.`);
  } catch (error) {
    showToast(savedCount
      ? `${savedCount} ${savedCount === 1 ? "photo" : "photos"} added, but could not add the rest: ${error.message || "photo storage is unavailable."}`
      : `Could not add photos: ${error.message || "photo storage is unavailable."}`);
  } finally {
    photoImportInProgress = false;
    renderLocations();
  }
}

async function movePhoto(photoId, targetSpaceId) {
  const photoSnapshot = await transact([PHOTO_STORE], "readonly", (stores) =>
    stores[PHOTO_STORE].get(photoId),
  );
  if (!photoSnapshot) throw new Error("This photo no longer exists.");
  if (!(photoSnapshot.blob instanceof Blob)) {
    throw new Error(`"${photoSnapshot.name || "This photo"}" does not contain valid image data.`);
  }
  const movedBlob = new Blob(
    [await photoSnapshot.blob.arrayBuffer()],
    { type: photoSnapshot.blob.type },
  );
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction([FOLDER_STORE, PHOTO_STORE], "readwrite");
    const folderStore = transaction.objectStore(FOLDER_STORE);
    const photoStore = transaction.objectStore(PHOTO_STORE);
    const photoRequest = photoStore.get(photoId);
    const spaceRequest = folderStore.get(targetSpaceId);

    let movedPhoto;
    let movedSpace;
    let operationError;
    let hasPhoto = false;
    let hasSpace = false;
    let moveStarted = false;

    const abortWith = (message) => {
      operationError = new Error(message);
      transaction.abort();
    };
    const moveWhenReady = () => {
      if (!hasPhoto || !hasSpace || moveStarted) return;
      moveStarted = true;
      const photo = photoRequest.result;
      const targetSpace = spaceRequest.result;
      
      if (!photo) {
        abortWith("This photo no longer exists.");
        return;
      }
      if (!targetSpace || targetSpace.type !== "space") {
        abortWith("Choose a valid destination Space.");
        return;
      }
      if (photo.spaceId === targetSpaceId) {
        movedPhoto = photo;
        movedSpace = targetSpace;
        return;
      }
      
      const movedIndex = photoIndex(photo.name);
      if (movedIndex === undefined) {
        abortWith(`Could not determine the photo number for "${photo.name}".`);
        return;
      }

      let hasCurrentSpace = false;
      let hasTargetBuilding = false;
      let moveReallyStarted = false;

      const currentSpaceRequest = folderStore.get(photo.spaceId);
      const targetBuildingRequest = folderStore.get(targetSpace.parentId);

      const moveWhenReallyReady = () => {
        if (!hasCurrentSpace || !hasTargetBuilding || moveReallyStarted) return;
        moveReallyStarted = true;
        const currentSpace = currentSpaceRequest.result;
        const targetBuilding = targetBuildingRequest.result;
        
        if (!currentSpace || currentSpace.type !== "space") {
          abortWith("This photo's Space no longer exists.");
          return;
        }
        if (!targetBuilding || targetBuilding.type !== "building") {
          abortWith("The destination Space no longer has a Building.");
          return;
        }

        const currentBuildingRequest = folderStore.get(currentSpace.parentId);
        currentBuildingRequest.onsuccess = () => {
          const currentBuilding = currentBuildingRequest.result;
          if (!currentBuilding || currentBuilding.type !== "building") {
            abortWith("The current Space no longer has a Building.");
            return;
          }
          const targetIndex = targetSpace.nextPhotoIndex;
          if (!Number.isSafeInteger(targetIndex) || targetIndex < 1 || targetIndex === Number.MAX_SAFE_INTEGER) {
            abortWith("Photo numbering is unavailable for the destination Space. Reload the app and try again.");
            return;
          }

          let highestRemainingIndex = 0;
          const cursorRequest = photoStore.index("bySpace")
            .openCursor(IDBKeyRange.only(photo.spaceId));
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) {
              folderStore.put({
                ...currentSpace,
                nextPhotoIndex: Math.min(
                  highestRemainingIndex + 1,
                  Number.MAX_SAFE_INTEGER,
                ),
              });
              return;
            }

            const photo = cursor.value;
            if (photo.id === photoId) {
              movedPhoto = {
                ...photo,
                blob: movedBlob,
                spaceId: targetSpaceId,
                name: formatPhotoName(targetBuilding.name, targetSpace.name, targetIndex),
              };
              movedSpace = { ...targetSpace, nextPhotoIndex: targetIndex + 1 };
              folderStore.put(movedSpace);
              photoStore.put(movedPhoto);

            } else {
              const index = photoIndex(photo.name);
              if (index === undefined) {
                abortWith(`Could not determine the photo number for "${photo.name}".`);
                return;
              }
              const updatedIndex = index > movedIndex ? index - 1 : index;
              highestRemainingIndex = Math.max(highestRemainingIndex, updatedIndex);
              if (updatedIndex !== index) {
                cursor.update({
                  ...photo,
                  name: formatPhotoName(targetBuilding.name, targetSpace.name, updatedIndex),
                });
              }
            }
            cursor.continue();
          };
        };        
      }
      currentSpaceRequest.onsuccess = () => {
        hasCurrentSpace = true;
        moveWhenReallyReady();
      };
      targetBuildingRequest.onsuccess = () => {
        hasTargetBuilding = true;
        moveWhenReallyReady();
      };
    };

    photoRequest.onsuccess = () => {
      hasPhoto = true;
      moveWhenReady();
    };
    spaceRequest.onsuccess = () => {
      hasSpace = true;
      moveWhenReady();
    };
    transaction.oncomplete = () => resolve({ photo: movedPhoto, space: movedSpace });
    transaction.onabort = () => reject(
      operationError ?? transaction.error ?? new Error("Moving the photo was aborted."),
    );
    transaction.onerror = () => reject(
      operationError ?? transaction.error ?? new Error("Could not move this photo."),
    );
  });
}

async function cleanupEmptyLegacySpace(spaceId) {
  if (!spaceId || (await listPhotosInSpace(spaceId)).length !== 0) return;
  const currentFolders = await listFolders();
  const space = currentFolders.find((folder) =>
    folder.id === spaceId && folder.type === "space" && folder.legacy,
  );
  if (!space) return;

  await transact([FOLDER_STORE], "readwrite", (stores) =>
    stores[FOLDER_STORE].delete(space.id),
  );
  const removedIds = new Set([space.id]);
  const remainingFolders = await listFolders();
  const building = remainingFolders.find((folder) =>
    folder.id === space.parentId && folder.type === "building" && folder.legacy,
  );
  if (!building || remainingFolders.some((folder) =>
    folder.type === "space" && folder.parentId === building.id,
  )) {
    folders = folders.filter((folder) => !removedIds.has(folder.id));
    return;
  }

  await transact([FOLDER_STORE], "readwrite", (stores) =>
    stores[FOLDER_STORE].delete(building.id),
  );
  removedIds.add(building.id);
  const foldersAfterBuildingRemoval = await listFolders();
  const site = foldersAfterBuildingRemoval.find((folder) =>
    folder.id === building.parentId && folder.type === "site" && folder.legacy,
  );
  if (site && !foldersAfterBuildingRemoval.some((folder) =>
    folder.type === "building" && folder.parentId === site.id,
  )) {
    await transact([FOLDER_STORE], "readwrite", (stores) =>
      stores[FOLDER_STORE].delete(site.id),
    );
    removedIds.add(site.id);
  }
  folders = folders.filter((folder) => !removedIds.has(folder.id));
}

async function deletePhoto(id, spaceId) {
  const database = await openDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction([FOLDER_STORE, PHOTO_STORE], "readwrite");
    const folderStore = transaction.objectStore(FOLDER_STORE);
    const photoStore = transaction.objectStore(PHOTO_STORE);
    const photoRequest = photoStore.get(id);
    let operationError;

    const abortWith = (message) => {
      operationError = new Error(message);
      transaction.abort();
    };

    photoRequest.onsuccess = () => {
      const deletedPhoto = photoRequest.result;
      if (!deletedPhoto || deletedPhoto.spaceId !== spaceId) {
        abortWith("This photo no longer exists in this Space.");
        return;
      }

      const deletedIndex = photoIndex(deletedPhoto.name);
      if (deletedIndex === undefined) {
        abortWith(`Could not determine the photo number for "${deletedPhoto.name}".`);
        return;
      }

      const spaceRequest = folderStore.get(spaceId);
      spaceRequest.onsuccess = () => {
        const space = spaceRequest.result;
        if (!space || space.type !== "space") {
          abortWith("This Space no longer exists.");
          return;
        }

        const buildingRequest = folderStore.get(space.parentId);
        buildingRequest.onsuccess = () => {
          const building = buildingRequest.result;
          if (!building || building.type !== "building") {
            abortWith("This Space no longer has a Building.");
            return;
          }

          let highestRemainingIndex = 0;
          const cursorRequest = photoStore.index("bySpace")
            .openCursor(IDBKeyRange.only(spaceId));
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) {
              folderStore.put({
                ...space,
                nextPhotoIndex: Math.min(
                  highestRemainingIndex + 1,
                  Number.MAX_SAFE_INTEGER,
                ),
              });
              return;
            }

            const photo = cursor.value;
            if (photo.id === id) {
              cursor.delete();
            } else {
              const index = photoIndex(photo.name);
              if (index === undefined) {
                abortWith(`Could not determine the photo number for "${photo.name}".`);
                return;
              }
              const updatedIndex = index > deletedIndex ? index - 1 : index;
              highestRemainingIndex = Math.max(highestRemainingIndex, updatedIndex);
              if (updatedIndex !== index) {
                cursor.update({
                  ...photo,
                  name: formatPhotoName(building.name, space.name, updatedIndex),
                });
              }
            }
            cursor.continue();
          };
        };
      };
    };

    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(
      operationError ?? transaction.error ?? new Error("Deleting this photo was aborted."),
    );
    transaction.onerror = () => reject(
      operationError ?? transaction.error ?? new Error("Could not delete this photo."),
    );
  });
  await cleanupEmptyLegacySpace(spaceId);
}

async function addFolder(type, name, parentId) {
  const definition = folderTypes[type];
  if (!definition) throw new Error("Unknown folder type.");
  const parent = definition.parentType
    ? folders.find((folder) => folder.id === parentId && folder.type === definition.parentType)
    : null;
  if (definition.parentType && !parent) {
    throw new Error(`Choose a ${definition.parentType} before creating this ${type}.`);
  }

  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Enter a name.");
  if (normalizedName.length > 80) throw new Error("Names must be 80 characters or fewer.");
  validateLocationName(normalizedName);
  const duplicate = folders.some((folder) =>
    folder.type === type &&
    folder.parentId === parentId &&
    folder.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase(),
  );
  if (duplicate) throw new Error(`A ${type} with that name already exists here.`);

  const folder = {
    id: createId(),
    type,
    name: normalizedName,
    parentId,
    ...(type === "space" ? { nextPhotoIndex: 1 } : {}),
  };
  await transact([FOLDER_STORE], "readwrite", (stores) =>
    stores[FOLDER_STORE].add(folder),
  );
  folders.push(folder);
  return folder;
}

async function renameFolder(folderId, type, name) {
  const folder = folders.find((item) => item.id === folderId && item.type === type);
  if (!folder) throw new Error(`The selected ${type} no longer exists.`);

  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Enter a name.");
  if (normalizedName.length > 80) throw new Error("Names must be 80 characters or fewer.");
  validateLocationName(normalizedName);
  const duplicate = folders.some((item) =>
    item.id !== folderId &&
    item.type === type &&
    item.parentId === folder.parentId &&
    item.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase(),
  );
  if (duplicate) throw new Error(`A ${type} with that name already exists here.`);

  const renamedFolder = { ...folder, name: normalizedName };
  const spaces = type === "space"
    ? [renamedFolder]
    : type === "building"
      ? folders.filter((item) => item.type === "space" && item.parentId === folderId)
      : [];
  const database = await openDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction([FOLDER_STORE, PHOTO_STORE], "readwrite");
    const folderStore = transaction.objectStore(FOLDER_STORE);
    const photoStore = transaction.objectStore(PHOTO_STORE);
    let operationError;

    folderStore.put(renamedFolder);
    for (const space of spaces) {
      const building = type === "building" ? renamedFolder : folderById(space.parentId);
      if (!building || building.type !== "building") {
        operationError = new Error("The Space's Building no longer exists.");
        transaction.abort();
        return;
      }
      const request = photoStore.index("bySpace")
        .openCursor(IDBKeyRange.only(space.id));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const index = photoIndex(cursor.value.name);
        if (index === undefined) {
          operationError = new Error(`Could not determine the photo number for "${cursor.value.name}".`);
          transaction.abort();
          return;
        }
        cursor.update({
          ...cursor.value,
          name: formatPhotoName(building.name, space.name, index),
        });
        cursor.continue();
      };
    }

    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(
      operationError ?? transaction.error ?? new Error("Renaming this location was aborted."),
    );
    transaction.onerror = () => reject(
      operationError ?? transaction.error ?? new Error("Could not rename this location."),
    );
  });
  folders = folders.map((item) => item.id === folderId ? renamedFolder : item);
}

function folderTree(folder) {
  if (folder.type === "space") return [folder];
  if (folder.type === "building") {
    return [
      folder,
      ...folders.filter((item) => item.type === "space" && item.parentId === folder.id),
    ];
  }
  const buildings = folders.filter((item) =>
    item.type === "building" && item.parentId === folder.id,
  );
  const buildingIds = new Set(buildings.map((item) => item.id));
  const spaces = folders.filter((item) =>
    item.type === "space" && buildingIds.has(item.parentId),
  );
  return [folder, ...buildings, ...spaces];
}

async function deleteFolderTree(folderId, type) {
  const folder = folders.find((item) => item.id === folderId && item.type === type);
  if (!folder) throw new Error(`The selected ${type} no longer exists.`);
  const descendants = folderTree(folder);
  const spaceIds = descendants
    .filter((item) => item.type === "space")
    .map((item) => item.id);
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction([FOLDER_STORE, PHOTO_STORE], "readwrite");
    const folderStore = transaction.objectStore(FOLDER_STORE);
    const photoStore = transaction.objectStore(PHOTO_STORE);

    for (const descendant of descendants) {
      folderStore.delete(descendant.id);
    }
    for (const spaceId of spaceIds) {
      const request = photoStore.index("bySpace")
        .openCursor(IDBKeyRange.only(spaceId));
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
    }

    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(
      transaction.error ?? new Error("Deleting this location was aborted."),
    );
    transaction.onerror = () => reject(
      transaction.error ?? new Error("Could not delete this location."),
    );
  });
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function folderById(id) {
  return folders.find((folder) => folder.id === id);
}

function folderPath(spaceId) {
  const space = folderById(spaceId);
  const building = space && folderById(space.parentId);
  const site = building && folderById(building.parentId);
  return space && building && site ? [site.name, building.name, space.name] : [];
}

function compareFolderNames(first, second) {
  return first.name.localeCompare(second.name, undefined, { sensitivity: "base" });
}

function appendOptions(select, placeholder, options, selectedId) {
  const placeholderOption = document.createElement("option");
  placeholderOption.value = "";
  placeholderOption.textContent = placeholder;
  select.replaceChildren(placeholderOption);
  for (const folder of options.sort(compareFolderNames)) {
    const option = document.createElement("option");
    option.value = folder.id;
    option.textContent = folder.name;
    select.append(option);
  }
  select.value = options.some((folder) => folder.id === selectedId) ? selectedId : "";
}

function renderLocations() {
  const sites = folders.filter((folder) => folder.type === "site");
  appendOptions(siteSelect, "Choose a Site", sites, selectedSiteId);
  selectedSiteId = siteSelect.value;

  const buildings = folders.filter((folder) =>
    folder.type === "building" && folder.parentId === selectedSiteId,
  );
  appendOptions(buildingSelect, "Choose a Building", buildings, selectedBuildingId);
  selectedBuildingId = buildingSelect.value;

  const spaces = folders.filter((folder) =>
    folder.type === "space" && folder.parentId === selectedBuildingId,
  );
  appendOptions(spaceSelect, "Choose a Space", spaces, selectedSpaceId);
  selectedSpaceId = spaceSelect.value;

  const cameraOpen = Boolean(cameraStream) || cameraStarting;
  const locationLocked = cameraOpen || photoImportInProgress;
  const selectedSite = folderById(selectedSiteId);
  const selectedBuilding = folderById(selectedBuildingId);
  siteSelect.disabled = locationLocked;
  buildingSelect.disabled = locationLocked || !selectedSiteId;
  spaceSelect.disabled = locationLocked || !selectedBuildingId;
  document.querySelector("#add-site-button").disabled = locationLocked;
  document.querySelector("#add-building-button").disabled =
    locationLocked || !selectedSiteId || selectedSite?.legacy === true;
  document.querySelector("#add-space-button").disabled =
    locationLocked || !selectedBuildingId || selectedBuilding?.legacy === true;
  document.querySelector("#manage-site-button").disabled = locationLocked || !selectedSiteId;
  document.querySelector("#manage-building-button").disabled = locationLocked || !selectedBuildingId;
  document.querySelector("#manage-space-button").disabled = locationLocked || !selectedSpaceId;
  openCameraButton.disabled = locationLocked || !selectedSpaceId;
  addPhotosButton.disabled = locationLocked || !selectedSpaceId;
  importSiteButton.disabled = locationLocked || siteImportInProgress || siteExportInProgress;
  importSiteButton.textContent = siteImportInProgress
    ? "Importing ZIP..."
    : "Import Site Photos";
  exportSiteButton.disabled = locationLocked || !selectedSiteId ||
    siteExportInProgress || siteImportInProgress;
  exportSiteButton.textContent = siteExportInProgress
    ? "Preparing ZIP..."
    : "Export Site Photos";

  const path = folderPath(selectedSpaceId);
  locationStatus.textContent = path.length === 3
    ? `Photos will be saved to ${path.join(" › ")}.`
    : "Choose a Site, Building, and Space before opening the camera.";
}

function saveSelection() {
  try {
    localStorage.setItem("field-frame-location", JSON.stringify({
      siteId: selectedSiteId,
      buildingId: selectedBuildingId,
      spaceId: selectedSpaceId,
    }));
  } catch (error) {
    showToast(`Could not remember the selected location: ${error.message || "browser storage is unavailable."}`);
  }
}

function restoreSelection() {
  try {
    const saved = JSON.parse(localStorage.getItem("field-frame-location") || "{}");
    const site = folders.find((folder) => folder.id === saved.siteId && folder.type === "site");
    const building = folders.find((folder) =>
      folder.id === saved.buildingId &&
      folder.type === "building" &&
      folder.parentId === site?.id,
    );
    const space = folders.find((folder) =>
      folder.id === saved.spaceId &&
      folder.type === "space" &&
      folder.parentId === building?.id,
    );
    selectedSiteId = site?.id || "";
    selectedBuildingId = building?.id || "";
    selectedSpaceId = space?.id || "";
  } catch (error) {
    showToast(`Could not restore the selected location: ${error.message || "browser storage is unavailable."}`);
  }
}

function makePhotoCard(photo) {
  const card = document.createElement("button");
  card.className = "photo-card";
  card.type = "button";
  card.setAttribute("aria-label", `View ${photo.name || "photo"} saved ${formatDate(photo.createdAt)}`);

  const image = document.createElement("img");
  image.className = "photo-thumb";
  image.src = URL.createObjectURL(photo.blob);
  image.alt = "";
  image.loading = "lazy";
  objectUrls.add(image.src);

  const meta = document.createElement("span");
  meta.className = "photo-meta";
  const title = document.createElement("strong");
  title.textContent = photo.name || "Field photo";
  const date = document.createElement("span");
  date.textContent = formatDate(photo.createdAt);
  meta.append(title, date);
  card.append(image, meta);
  card.addEventListener("click", () => showPhoto(photo));
  return card;
}

async function refreshGallery() {
  updateStorageUsage();
  try {
    const photos = (await listPhotosInSpace(selectedSpaceId))
      .sort((first, second) => photoIndex(second.name) - photoIndex(first.name));
    for (const url of objectUrls) URL.revokeObjectURL(url);
    objectUrls.clear();
    gallery.replaceChildren(...photos.map(makePhotoCard));
    photoCount.textContent = String(photos.length);
    emptyState.hidden = photos.length !== 0;
    emptyState.firstElementChild.textContent = selectedSpaceId
      ? "No photos in this Space yet."
      : "Choose a Site, Building, and Space to view photos.";
    storageError.hidden = true;
    return true;
  } catch (error) {
    emptyState.hidden = true;
    storageError.textContent = `Could not load saved photos: ${error.message || "browser storage is unavailable."}`;
    storageError.hidden = false;
    return false;
  }
}

function refreshView() {
  renderLocations();
  return refreshGallery();
}

function renderMoveLocations() {
  const sites = folders.filter((folder) => folder.type === "site");
  appendOptions(moveSiteSelect, "Choose a Site", sites, moveSiteId);
  moveSiteId = moveSiteSelect.value;

  const buildings = folders.filter((folder) =>
    folder.type === "building" && folder.parentId === moveSiteId,
  );
  appendOptions(moveBuildingSelect, "Choose a Building", buildings, moveBuildingId);
  moveBuildingId = moveBuildingSelect.value;

  const spaces = folders.filter((folder) =>
    folder.type === "space" && folder.parentId === moveBuildingId,
  );
  appendOptions(moveSpaceSelect, "Choose a Space", spaces, moveSpaceId);
  moveSpaceId = moveSpaceSelect.value;

  moveSiteSelect.disabled = moveInProgress;
  moveBuildingSelect.disabled = moveInProgress || !moveSiteId;
  moveSpaceSelect.disabled = moveInProgress || !moveBuildingId;
  saveMoveButton.disabled = moveInProgress ||
    !moveSpaceId ||
    moveSpaceId === activePhotoSpaceId;
  movePhotoButton.disabled = moveInProgress;
  deletePhotoButton.disabled = moveInProgress;
}

function showPhoto(photo) {
  activePhotoId = photo.id;
  activePhotoSpaceId = photo.spaceId;
  photoDialogImage.src = URL.createObjectURL(photo.blob);
  objectUrls.add(photoDialogImage.src);
  const location = folderPath(photo.spaceId);
  const space = folderById(photo.spaceId);
  const building = space && folderById(space.parentId);
  const site = building && folderById(building.parentId);
  moveSiteId = site?.id || "";
  moveBuildingId = building?.id || "";
  moveSpaceId = space?.id || "";
  photoDialogName.textContent = photo.name || "Field photo";
  photoDialogImage.alt = photo.name || "Saved field photo";
  photoDialogDate.textContent = formatDate(photo.createdAt);
  photoDialogLocation.textContent = location.join(" › ");
  movePhotoForm.hidden = true;
  movePhotoError.hidden = true;
  renderMoveLocations();
  photoDialog.showModal();
}

function releasePhotoDialogUrl() {
  const url = photoDialogImage.src;
  if (url.startsWith("blob:")) {
    URL.revokeObjectURL(url);
    objectUrls.delete(url);
  }
  photoDialogImage.removeAttribute("src");
}

function closeCamera() {
  cameraStarting = false;
  cameraSwitching = false;
  clearTimeout(cameraZoomTimeout);
  cameraZoomTimeout = undefined;
  if (cameraStream) {
    for (const track of cameraStream.getTracks()) track.stop();
    cameraStream = undefined;
  }
  cameraFlashButton.hidden = true;
  cameraFlashButton.disabled = false;
  cameraFlashButton.setAttribute("aria-pressed", "false");
  cameraFlashButton.title = "Flash off";
  cameraHiResButton.hidden = true;
  cameraHiResButton.disabled = false;
  cameraHiResButton.setAttribute("aria-pressed", "false");
  cameraHiResButton.title = "Use the camera's full resolution";
  highResolutionEnabled = false;
  cameraTapAnywhereButton.hidden = true;
  cameraTapAnywhereButton.setAttribute("aria-pressed", "false");
  cameraZoom.hidden = true;
  cameraZoomOneButton.setAttribute("aria-pressed", "false");
  cameraZoomTwoButton.setAttribute("aria-pressed", "false");
  cameraFlipButton.hidden = true;
  cameraFlipButton.disabled = false;
  cameraFacingMode = "environment";
  closeCameraButton.hidden = true;
  video.srcObject = null;
  video.hidden = true;
  cameraStage.hidden = true;
  cameraControls.hidden = true;
  renderLocations();
}

function showCameraError(message) {
  cameraError.textContent = message;
  cameraError.hidden = false;
}

async function toggleCameraFlash() {
  const track = cameraStream?.getVideoTracks()[0];
  if (!track || cameraFlashButton.hidden || cameraFlashButton.disabled) return;

  const enabled = cameraFlashButton.getAttribute("aria-pressed") !== "true";
  cameraFlashButton.disabled = true;
  cameraError.hidden = true;
  try {
    await track.applyConstraints({ advanced: [{ torch: enabled }] });
    cameraFlashButton.setAttribute("aria-pressed", String(enabled));
    cameraFlashButton.title = enabled ? "Flash on" : "Flash off";
  } catch (error) {
    showCameraError(`Could not turn the camera flash ${enabled ? "on" : "off"}: ${error.message || "the device could not apply this setting."}`);
  } finally {
    if (cameraStream?.getVideoTracks().includes(track)) {
      cameraFlashButton.disabled = false;
    }
  }
}

async function toggleCameraHiRes() {
  const track = cameraStream?.getVideoTracks()[0];
  if (
    !track ||
    cameraHiResButton.hidden ||
    cameraHiResButton.disabled ||
    cameraSwitching ||
    captureButton.disabled
  ) return;

  const enabled = !highResolutionEnabled;
  cameraHiResButton.disabled = true;
  cameraFlipButton.disabled = true;
  captureButton.disabled = true;
  cameraError.hidden = true;
  try {
    await applyCameraResolution(track, enabled);
    if (!cameraStream?.getVideoTracks().includes(track)) return;
    highResolutionEnabled = enabled;
    cameraHiResButton.setAttribute("aria-pressed", String(enabled));
  } catch (error) {
    if (cameraStream?.getVideoTracks().includes(track)) {
      showCameraError(
        `Could not ${enabled ? "enable" : "disable"} Hi-Res mode: ` +
        `${error.message || "the camera could not apply this setting."}`,
      );
    }
  } finally {
    captureButton.disabled = false;
    if (cameraStream?.getVideoTracks().includes(track)) {
      cameraHiResButton.disabled = !supportsHighResolution(track);
      cameraFlipButton.disabled = cameraFlipButton.hidden;
    }
  }
}

function updateCameraZoomValue() {
  const zoom = Number(cameraZoomSlider.value);
  const formattedZoom = `${Number(zoom.toFixed(2))}×`;
  cameraZoomValue.textContent = formattedZoom;
  cameraZoomSlider.setAttribute("aria-valuetext", formattedZoom);
  cameraZoomOneButton.setAttribute("aria-pressed", String(Number(zoom.toFixed(2)) === 1));
  cameraZoomTwoButton.setAttribute("aria-pressed", String(Number(zoom.toFixed(2)) === 2));
}

async function applyCameraZoom() {
  const track = cameraStream?.getVideoTracks()[0];
  if (!track || cameraZoom.hidden) return;

  try {
    await track.applyConstraints({
      advanced: [{ zoom: Number(cameraZoomSlider.value) }],
    });
  } catch (error) {
    if (cameraStream?.getVideoTracks().includes(track)) {
      const actualZoom = track.getSettings?.().zoom;
      if (Number.isFinite(actualZoom)) {
        cameraZoomSlider.value = String(actualZoom);
        updateCameraZoomValue();
      }
      showCameraError(`Could not adjust camera zoom: ${error.message || "the device could not apply this setting."}`);
    }
  }
}

function scheduleCameraZoom() {
  updateCameraZoomValue();
  clearTimeout(cameraZoomTimeout);
  cameraZoomTimeout = setTimeout(() => {
    cameraZoomTimeout = undefined;
    void applyCameraZoom();
  }, 80);
}

function setCameraZoomPreset(zoom) {
  const button = zoom === 1 ? cameraZoomOneButton : cameraZoomTwoButton;
  if (cameraZoom.hidden || button.disabled) return;
  cameraZoomSlider.value = String(zoom);
  scheduleCameraZoom();
}

function getMaximumCameraResolution(track) {
  if (!track) return undefined;
  const capabilities = track.getCapabilities?.();
  const width = capabilities?.width?.max;
  const height = capabilities?.height?.max;
  if (!Number.isFinite(width) || !Number.isFinite(height)) return undefined;
  return { width, height };
}

function supportsHighResolution(track) {
  if (!track || typeof track.applyConstraints !== "function") return false;
  const maximum = getMaximumCameraResolution(track);
  return maximum !== undefined &&
    (maximum.width > DEFAULT_CAMERA_RESOLUTION.width ||
      maximum.height > DEFAULT_CAMERA_RESOLUTION.height);
}

async function applyCameraResolution(track, highResolution) {
  if (typeof track.applyConstraints !== "function") {
    throw new Error("this camera cannot change resolution while active.");
  }
  const resolution = highResolution
    ? getMaximumCameraResolution(track)
    : DEFAULT_CAMERA_RESOLUTION;
  if (!resolution) {
    throw new Error("the camera did not report its maximum resolution.");
  }
  if (
    highResolution &&
    resolution.width <= DEFAULT_CAMERA_RESOLUTION.width &&
    resolution.height <= DEFAULT_CAMERA_RESOLUTION.height
  ) {
    throw new Error("this camera does not support a higher resolution.");
  }
  await track.applyConstraints({
    width: { ideal: resolution.width },
    height: { ideal: resolution.height },
  });
}

function configureCameraControls(stream) {
  const videoTrack = stream.getVideoTracks()[0];
  const capabilities = videoTrack?.getCapabilities?.();
  const zoom = capabilities?.zoom;
  const canUseHighResolution = videoTrack && supportsHighResolution(videoTrack);
  cameraHiResButton.disabled = cameraSwitching || !canUseHighResolution;
  cameraHiResButton.title = canUseHighResolution
    ? "Toggle the camera's full resolution"
    : "This camera does not support a higher resolution";
  if (!canUseHighResolution) highResolutionEnabled = false;
  cameraHiResButton.setAttribute("aria-pressed", String(highResolutionEnabled));
  cameraFlashButton.hidden = !(
    capabilities?.torch === true &&
    typeof videoTrack.applyConstraints === "function"
  );
  cameraFlashButton.disabled = false;
  cameraFlashButton.setAttribute("aria-pressed", "false");
  cameraFlashButton.title = "Flash off";
  if (
    zoom &&
    Number.isFinite(zoom.min) &&
    Number.isFinite(zoom.max) &&
    zoom.max > zoom.min &&
    typeof videoTrack.applyConstraints === "function"
  ) {
    const settings = videoTrack.getSettings?.();
    cameraZoomSlider.min = String(zoom.min);
    cameraZoomSlider.max = String(zoom.max);
    cameraZoomSlider.step = "any";
    cameraZoomOneButton.disabled = 1 < zoom.min || 1 > zoom.max;
    cameraZoomTwoButton.disabled = 2 < zoom.min || 2 > zoom.max;
    cameraZoomSlider.value = String(
      Number.isFinite(settings?.zoom)
        ? Math.min(zoom.max, Math.max(zoom.min, settings.zoom))
        : zoom.min,
    );
    updateCameraZoomValue();
    cameraZoom.hidden = false;
  } else {
    cameraZoom.hidden = true;
  }
}

async function connectCameraStream(stream, requestedFacingMode) {
  cameraStream = stream;
  const facingMode = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
  cameraFacingMode = facingMode === "user" || facingMode === "environment"
    ? facingMode
    : requestedFacingMode;
  configureCameraControls(stream);
  video.srcObject = stream;
  await video.play();
  if (highResolutionEnabled) {
    try {
      await applyCameraResolution(stream.getVideoTracks()[0], true);
    } catch (error) {
      highResolutionEnabled = false;
      cameraHiResButton.setAttribute("aria-pressed", "false");
      showCameraError(`Could not enable Hi-Res mode: ${error.message || "the camera could not apply this setting."}`);
    }
  }
  video.hidden = false;
  closeCameraButton.hidden = false;
  cameraControls.hidden = false;
  cameraHiResButton.hidden = false;
  cameraTapAnywhereButton.hidden = false;
}

async function hasMultipleCameras() {
  if (!navigator.mediaDevices.enumerateDevices) return false;
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((device) => device.kind === "videoinput").length > 1;
}

async function flipCamera() {
  if (!cameraStream || cameraFlipButton.hidden || cameraSwitching) return;

  const previousFacingMode = cameraFacingMode;
  const targetFacingMode = previousFacingMode === "environment" ? "user" : "environment";
  cameraSwitching = true;
  cameraFlipButton.disabled = true;
  cameraError.hidden = true;
  for (const track of cameraStream.getTracks()) track.stop();
  cameraStream = undefined;
  video.srcObject = null;
  video.hidden = true;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { exact: targetFacingMode },
        width: { ideal: DEFAULT_CAMERA_RESOLUTION.width },
        height: { ideal: DEFAULT_CAMERA_RESOLUTION.height },
      },
    });
    await connectCameraStream(stream, targetFacingMode);
  } catch (error) {
    if (cameraStream) {
      for (const track of cameraStream.getTracks()) track.stop();
      cameraStream = undefined;
    }

    try {
      const restoredStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { exact: previousFacingMode },
          width: { ideal: DEFAULT_CAMERA_RESOLUTION.width },
          height: { ideal: DEFAULT_CAMERA_RESOLUTION.height },
        },
      });
      await connectCameraStream(restoredStream, previousFacingMode);
    } catch (restoreError) {
      closeCamera();
      showCameraError(
        `Could not switch cameras: ${error.message || "unknown error"}. ` +
        `Could not restore the previous camera: ${restoreError.message || "unknown error"}.`,
      );
      return;
    }

    if (error.name === "NotFoundError" || error.name === "OverconstrainedError") {
      cameraFlipButton.hidden = true;
      showCameraError("No compatible alternate camera was found. The previous camera is still active.");
    } else {
      showCameraError(`Could not switch cameras: ${error.message || "unknown error"}. The previous camera is still active.`);
    }
  } finally {
    cameraSwitching = false;
    if (cameraStream) {
      cameraFlipButton.disabled = false;
      cameraHiResButton.disabled = !supportsHighResolution(cameraStream.getVideoTracks()[0]);
    }
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("visible"), 3000);
}

async function startCamera() {
  cameraError.hidden = true;
  if (!folderPath(selectedSpaceId).length) {
    renderLocations();
    showCameraError("Choose a Site, Building, and Space before opening the camera.");
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    showCameraError("Camera access is not available here. Open this app using HTTPS or localhost in a supported browser.");
    return;
  }

  cameraStarting = true;
  openCameraButton.disabled = true;
  renderLocations();
  cameraStage.hidden = false;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: DEFAULT_CAMERA_RESOLUTION.width },
        height: { ideal: DEFAULT_CAMERA_RESOLUTION.height },
      },
    });
    cameraStarting = false;
    await connectCameraStream(stream, "environment");
    try {
      cameraFlipButton.hidden = !(await hasMultipleCameras());
    } catch (error) {
      cameraFlipButton.hidden = true;
      showCameraError(`Could not check for another camera: ${error.message || "unknown error"}`);
    }
    renderLocations();
  } catch (error) {
    closeCamera();
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      showCameraError("Camera permission was denied. Allow camera access for this site in your browser settings, then try again.");
    } else if (error.name === "NotFoundError" || error.name === "OverconstrainedError") {
      showCameraError("No compatible camera was found on this device.");
    } else {
      showCameraError(`Could not open the camera: ${error.message || "unknown error"}`);
    }
  }
}

function captureFrame() {
  const destinationSpaceId = selectedSpaceId;
  if (!destinationSpaceId || !video.videoWidth || !video.videoHeight || captureButton.disabled) return;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    showCameraError("This browser could not prepare the photo for saving.");
    return;
  }
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  captureButton.disabled = true;
  canvas.toBlob(async (blob) => {
    try {
      if (!blob) throw new Error("The browser could not create an image from this frame.");
      await savePhoto(blob, destinationSpaceId);
      const refreshed = await refreshGallery();
      showToast(refreshed ? "Photo saved in this Space." : "Photo saved, but the gallery could not refresh.");
    } catch (error) {
      showCameraError(`Could not save this photo: ${error.message || "storage is unavailable or full."}`);
    } finally {
      captureButton.disabled = false;
    }
  }, "image/jpeg", 0.92);
}

function handleCameraStageClick(event) {
  if (
    cameraTapAnywhereButton.getAttribute("aria-pressed") !== "true" ||
    !cameraStream ||
    !(event.target instanceof Element) ||
    event.target.closest("button, input, select, textarea, a, .camera-zoom")
  ) {
    return;
  }
  captureFrame();
}

function toggleTapAnywhere() {
  const enabled = cameraTapAnywhereButton.getAttribute("aria-pressed") !== "true";
  cameraTapAnywhereButton.setAttribute("aria-pressed", String(enabled));
}

function openFolderDialog(type) {
  pendingFolderType = type;
  const label = folderTypes[type].label;
  document.querySelector("#folder-dialog-title").textContent = `Add ${label}`;
  document.querySelector("#folder-name-label").textContent = `${label} name`;
  folderNameInput.value = "";
  folderError.hidden = true;
  folderDialog.showModal();
  folderNameInput.focus();
}

async function createFolderFromDialog(event) {
  event.preventDefault();
  const type = pendingFolderType;
  const parentId = type === "building"
    ? selectedSiteId
    : type === "space"
      ? selectedBuildingId
      : null;
  const name = folderNameInput.value.trim();
  if (!name) {
    folderError.textContent = "Enter a name.";
    folderError.hidden = false;
    folderNameInput.focus();
    return;
  }

  saveFolderButton.disabled = true;
  try {
    const folder = await addFolder(type, name, parentId);
    if (type === "site") {
      selectedSiteId = folder.id;
      selectedBuildingId = "";
      selectedSpaceId = "";
    } else if (type === "building") {
      selectedBuildingId = folder.id;
      selectedSpaceId = "";
    } else {
      selectedSpaceId = folder.id;
    }
    saveSelection();
    folderDialog.close();
    await refreshView();
  } catch (error) {
    folderError.textContent = error.message || "Could not create this location.";
    folderError.hidden = false;
  } finally {
    saveFolderButton.disabled = false;
  }
}

function openManageDialog(type) {
  const selectedIds = {
    site: selectedSiteId,
    building: selectedBuildingId,
    space: selectedSpaceId,
  };
  const folderId = selectedIds[type];
  const folder = folders.find((item) => item.id === folderId && item.type === type);
  if (!folder) return;

  pendingManageType = type;
  pendingManageFolderId = folder.id;
  const label = folderTypes[type].label;
  manageTitle.textContent = `Manage ${label}`;
  renameNameInput.value = folder.name;
  manageError.hidden = true;
  beginDeleteButton.textContent = `Delete ${label}`;
  deleteConfirmationTitle.textContent = `Delete ${label}?`;
  deleteWarning.textContent = {
    site: "Deleting this Site will delete all Buildings within it, all Spaces within those, and all associated photos. Are you sure?",
    building: "Deleting this building will delete all Spaces within it and all photos within those Spaces. Are you sure?",
    space: "Deleting this Space will delete all photos saved within it. Are you sure?",
  }[type];
  confirmDeleteButton.textContent = `Delete ${label}`;
  manageContent.hidden = false;
  deleteConfirmation.hidden = true;
  manageDialog.showModal();
  renameNameInput.focus();
  renameNameInput.select();
}

async function renameFolderFromDialog(event) {
  event.preventDefault();
  if (!pendingManageType || !pendingManageFolderId) return;
  renameButton.disabled = true;
  manageError.hidden = true;
  try {
    await renameFolder(
      pendingManageFolderId,
      pendingManageType,
      renameNameInput.value,
    );
    saveSelection();
    manageDialog.close();
    await refreshView();
    showToast(`${folderTypes[pendingManageType].label} renamed.`);
  } catch (error) {
    manageError.textContent = error.message || "Could not rename this location.";
    manageError.hidden = false;
    renameNameInput.focus();
  } finally {
    renameButton.disabled = false;
  }
}

async function confirmFolderDeletion() {
  if (!pendingManageType || !pendingManageFolderId) return;
  const type = pendingManageType;
  confirmDeleteButton.disabled = true;
  try {
    await deleteFolderTree(pendingManageFolderId, type);
    folders = await listFolders();

    const site = folders.find((item) =>
      item.id === selectedSiteId && item.type === "site",
    );
    const building = folders.find((item) =>
      item.id === selectedBuildingId &&
      item.type === "building" &&
      item.parentId === site?.id,
    );
    const space = folders.find((item) =>
      item.id === selectedSpaceId &&
      item.type === "space" &&
      item.parentId === building?.id,
    );
    selectedSiteId = site?.id || "";
    selectedBuildingId = building?.id || "";
    selectedSpaceId = space?.id || "";
    saveSelection();
    manageDialog.close();
    const refreshed = await refreshView();
    showToast(refreshed
      ? `${folderTypes[type].label} and its contents deleted.`
      : `${folderTypes[type].label} deleted, but the gallery could not refresh.`);
  } catch (error) {
    showToast(`Could not delete this location: ${error.message || "storage is unavailable."}`);
  } finally {
    confirmDeleteButton.disabled = false;
  }
}

async function movePhotoFromDialog(event) {
  event.preventDefault();
  if (!activePhotoId || !moveSpaceId || moveInProgress) return;
  const photoId = activePhotoId;
  const sourceSpaceId = activePhotoSpaceId;
  const targetSpaceId = moveSpaceId;
  moveInProgress = true;
  movePhotoError.hidden = true;
  renderMoveLocations();

  try {
    const result = await movePhoto(photoId, targetSpaceId);
    if (result.photo.spaceId === sourceSpaceId) {
      movePhotoError.textContent = "This photo is already in that Space.";
      movePhotoError.hidden = false;
      return;
    }

    let cleanupWarning = "";
    try {
      await cleanupEmptyLegacySpace(sourceSpaceId);
    } catch (error) {
      cleanupWarning = ` The empty legacy location could not be removed: ${error.message || "storage is unavailable."}`;
    }
    folders = folders.map((folder) =>
      folder.id === result.space.id ? result.space : folder,
    );
    const building = folderById(result.space.parentId);
    const site = building && folderById(building.parentId);
    if (!building || !site) {
      throw new Error("The photo moved, but its destination location could not be loaded.");
    }
    selectedSiteId = site.id;
    selectedBuildingId = building.id;
    selectedSpaceId = result.space.id;
    saveSelection();
    if (photoDialog.open) photoDialog.close();
    const refreshed = await refreshView();
    showToast(refreshed
      ? `${result.photo.name} moved to ${building.name} › ${result.space.name}.${cleanupWarning}`
      : `Photo moved to ${building.name} › ${result.space.name}, but the gallery could not refresh.${cleanupWarning}`);
  } catch (error) {
    const message = `Could not move this photo: ${error.message || "storage is unavailable."}`;
    if (photoDialog.open) {
      movePhotoError.textContent = message;
      movePhotoError.hidden = false;
    } else {
      showToast(message);
    }
  } finally {
    moveInProgress = false;
    if (photoDialog.open) renderMoveLocations();
  }
}

siteSelect.addEventListener("change", () => {
  selectedSiteId = siteSelect.value;
  selectedBuildingId = "";
  selectedSpaceId = "";
  saveSelection();
  refreshView();
});
buildingSelect.addEventListener("change", () => {
  selectedBuildingId = buildingSelect.value;
  selectedSpaceId = "";
  saveSelection();
  refreshView();
});
spaceSelect.addEventListener("change", () => {
  selectedSpaceId = spaceSelect.value;
  saveSelection();
  refreshView();
});
document.querySelector("#add-site-button").addEventListener("click", () => openFolderDialog("site"));
document.querySelector("#add-building-button").addEventListener("click", () => openFolderDialog("building"));
document.querySelector("#add-space-button").addEventListener("click", () => openFolderDialog("space"));
document.querySelector("#manage-site-button").addEventListener("click", () => openManageDialog("site"));
document.querySelector("#manage-building-button").addEventListener("click", () => openManageDialog("building"));
document.querySelector("#manage-space-button").addEventListener("click", () => openManageDialog("space"));
importSiteButton.addEventListener("click", () => {
  photoActionsMenu.open = false;
  photoActionsSummary.focus();
  importSiteFile.click();
});
importSiteFile.addEventListener("change", () => {
  const file = importSiteFile.files?.[0];
  importSiteFile.value = "";
  if (file) importSiteArchive(file);
});
exportSiteButton.addEventListener("click", () => {
  photoActionsMenu.open = false;
  photoActionsSummary.focus();
  exportSelectedSite();
});
document.addEventListener("click", (event) => {
  if (photoActionsMenu.open && !photoActionsMenu.contains(event.target)) {
    photoActionsMenu.open = false;
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && photoActionsMenu.open) {
    photoActionsMenu.open = false;
    photoActionsSummary.focus();
  }
});
folderForm.addEventListener("submit", createFolderFromDialog);
document.querySelector("#cancel-folder-button").addEventListener("click", () => folderDialog.close());
renameForm.addEventListener("submit", renameFolderFromDialog);
document.querySelector("#close-manage-button").addEventListener("click", () => manageDialog.close());
beginDeleteButton.addEventListener("click", () => {
  manageContent.hidden = true;
  deleteConfirmation.hidden = false;
});
document.querySelector("#cancel-delete-button").addEventListener("click", () => {
  deleteConfirmation.hidden = true;
  manageContent.hidden = false;
});
confirmDeleteButton.addEventListener("click", confirmFolderDeletion);
openCameraButton.addEventListener("click", startCamera);
addPhotosButton.addEventListener("click", () => addPhotosFile.click());
addPhotosFile.addEventListener("change", () => {
  const files = Array.from(addPhotosFile.files || []);
  addPhotosFile.value = "";
  addPhotosToSelectedSpace(files);
});
closeCameraButton.addEventListener("click", closeCamera);
cameraFlashButton.addEventListener("click", toggleCameraFlash);
cameraHiResButton.addEventListener("click", toggleCameraHiRes);
cameraFlipButton.addEventListener("click", flipCamera);
cameraTapAnywhereButton.addEventListener("click", toggleTapAnywhere);
cameraStage.addEventListener("click", handleCameraStageClick);
cameraZoomSlider.addEventListener("input", scheduleCameraZoom);
cameraZoomOneButton.addEventListener("click", () => setCameraZoomPreset(1));
cameraZoomTwoButton.addEventListener("click", () => setCameraZoomPreset(2));
captureButton.addEventListener("click", captureFrame);
closePhotoButton.addEventListener("click", () => photoDialog.close());
photoDialog.addEventListener("close", () => {
  releasePhotoDialogUrl();
  activePhotoId = undefined;
  activePhotoSpaceId = undefined;
  moveSiteId = "";
  moveBuildingId = "";
  moveSpaceId = "";
  movePhotoForm.hidden = true;
});
movePhotoButton.addEventListener("click", () => {
  movePhotoForm.hidden = !movePhotoForm.hidden;
  movePhotoError.hidden = true;
});
moveSiteSelect.addEventListener("change", () => {
  moveSiteId = moveSiteSelect.value;
  moveBuildingId = "";
  moveSpaceId = "";
  renderMoveLocations();
});
moveBuildingSelect.addEventListener("change", () => {
  moveBuildingId = moveBuildingSelect.value;
  moveSpaceId = "";
  renderMoveLocations();
});
moveSpaceSelect.addEventListener("change", () => {
  moveSpaceId = moveSpaceSelect.value;
  renderMoveLocations();
});
movePhotoForm.addEventListener("submit", movePhotoFromDialog);
document.querySelector("#cancel-move-button").addEventListener("click", () => {
  movePhotoForm.hidden = true;
  movePhotoError.hidden = true;
  const space = folderById(activePhotoSpaceId);
  const building = space && folderById(space.parentId);
  const site = building && folderById(building.parentId);
  moveSiteId = site?.id || "";
  moveBuildingId = building?.id || "";
  moveSpaceId = space?.id || "";
  renderMoveLocations();
});
deletePhotoButton.addEventListener("click", async () => {
  if (!activePhotoId || !window.confirm("Delete this photo from this device? This cannot be undone.")) return;
  try {
    await deletePhoto(activePhotoId, activePhotoSpaceId);
    photoDialog.close();
    folders = await listFolders();
    if (!folderById(selectedSiteId)) selectedSiteId = "";
    if (!folderById(selectedBuildingId)) selectedBuildingId = "";
    if (!folderById(selectedSpaceId)) selectedSpaceId = "";
    saveSelection();
    const refreshed = await refreshView();
    showToast(refreshed ? "Photo deleted." : "Photo deleted, but the gallery could not refresh.");
  } catch (error) {
    showToast(`Could not delete this photo: ${error.message || "storage is unavailable."}`);
  }
});
window.addEventListener("pagehide", closeCamera);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) closeCamera();
});

async function initialize() {
  try {
    await openDatabase();
    folders = await listFolders();
    restoreSelection();
    await refreshView();
    if (didMigrateLegacyPhotos) {
      showToast("Existing photos were moved to Unsorted.");
    }
  } catch (error) {
    openCameraButton.disabled = true;
    emptyState.hidden = true;
    storageError.textContent = `Could not open photo storage: ${error.message || "browser storage is unavailable."}`;
    storageError.hidden = false;
  }
}

initialize();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Offline support could not be enabled.", error);
    });
  });
}
