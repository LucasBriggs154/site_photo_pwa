"use strict";

const DATABASE_NAME = "field-frame";
const DATABASE_VERSION = 2;
const PHOTO_STORE = "photos";
const FOLDER_STORE = "folders";

const video = document.querySelector("#camera-video");
const cameraStage = document.querySelector("#camera-stage");
const cameraControls = document.querySelector("#camera-controls");
const openCameraButton = document.querySelector("#open-camera-button");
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
const photoDialogDate = document.querySelector("#photo-dialog-date");
const photoDialogLocation = document.querySelector("#photo-dialog-location");
const toast = document.querySelector("#toast");

let databasePromise;
let cameraStream;
let cameraStarting = false;
let activePhotoId;
let activePhotoSpaceId;
let pendingFolderType;
let pendingManageType;
let pendingManageFolderId;
let selectedSiteId = "";
let selectedBuildingId = "";
let selectedSpaceId = "";
let folders = [];
let toastTimeout;
let didMigrateLegacyPhotos = false;
const objectUrls = new Set();
const folderTypes = {
  site: { label: "Site", parentType: null },
  building: { label: "Building", parentType: "site" },
  space: { label: "Space", parentType: "building" },
};

function createId() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
cameraStarting = false;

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

        if (event.oldVersion < 2) {
          let legacyFolders;
          const cursorRequest = photos.openCursor();
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) return;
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

function savePhoto(blob, spaceId) {
  const photo = {
    id: createId(),
    blob,
    spaceId,
    createdAt: new Date().toISOString(),
  };
  return transact([PHOTO_STORE], "readwrite", (stores) => stores[PHOTO_STORE].add(photo));
}

async function deletePhoto(id, spaceId) {
  await transact([PHOTO_STORE], "readwrite", (stores) =>
    stores[PHOTO_STORE].delete(id),
  );
  if (!spaceId || (await listPhotosInSpace(spaceId)).length !== 0) return;

  const currentFolders = await listFolders();
  const space = currentFolders.find((folder) =>
    folder.id === spaceId && folder.type === "space" && folder.legacy,
  );
  if (!space) return;

  await transact([FOLDER_STORE], "readwrite", (stores) =>
    stores[FOLDER_STORE].delete(space.id),
  );
  const remainingFolders = await listFolders();
  const building = remainingFolders.find((folder) =>
    folder.id === space.parentId && folder.type === "building" && folder.legacy,
  );
  if (!building || remainingFolders.some((folder) =>
    folder.type === "space" && folder.parentId === building.id,
  )) return;

  await transact([FOLDER_STORE], "readwrite", (stores) =>
    stores[FOLDER_STORE].delete(building.id),
  );
  const foldersAfterBuildingRemoval = await listFolders();
  const site = foldersAfterBuildingRemoval.find((folder) =>
    folder.id === building.parentId && folder.type === "site" && folder.legacy,
  );
  if (!site || foldersAfterBuildingRemoval.some((folder) =>
    folder.type === "building" && folder.parentId === site.id,
  )) return;

  await transact([FOLDER_STORE], "readwrite", (stores) =>
    stores[FOLDER_STORE].delete(site.id),
  );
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
  const duplicate = folders.some((folder) =>
    folder.type === type &&
    folder.parentId === parentId &&
    folder.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase(),
  );
  if (duplicate) throw new Error(`A ${type} with that name already exists here.`);

  const folder = { id: createId(), type, name: normalizedName, parentId };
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
  const duplicate = folders.some((item) =>
    item.id !== folderId &&
    item.type === type &&
    item.parentId === folder.parentId &&
    item.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase(),
  );
  if (duplicate) throw new Error(`A ${type} with that name already exists here.`);

  const renamedFolder = { ...folder, name: normalizedName };
  await transact([FOLDER_STORE], "readwrite", (stores) =>
    stores[FOLDER_STORE].put(renamedFolder),
  );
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

function appendOptions(select, placeholder, options, selectedId) {
  const placeholderOption = document.createElement("option");
  placeholderOption.value = "";
  placeholderOption.textContent = placeholder;
  select.replaceChildren(placeholderOption);
  for (const folder of options.sort((first, second) =>
    first.name.localeCompare(second.name, undefined, { sensitivity: "base" }),
  )) {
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
  const selectedSite = folderById(selectedSiteId);
  const selectedBuilding = folderById(selectedBuildingId);
  siteSelect.disabled = cameraOpen;
  buildingSelect.disabled = cameraOpen || !selectedSiteId;
  spaceSelect.disabled = cameraOpen || !selectedBuildingId;
  document.querySelector("#add-site-button").disabled = cameraOpen;
  document.querySelector("#add-building-button").disabled =
    cameraOpen || !selectedSiteId || selectedSite?.legacy === true;
  document.querySelector("#add-space-button").disabled =
    cameraOpen || !selectedBuildingId || selectedBuilding?.legacy === true;
  document.querySelector("#manage-site-button").disabled = cameraOpen || !selectedSiteId;
  document.querySelector("#manage-building-button").disabled = cameraOpen || !selectedBuildingId;
  document.querySelector("#manage-space-button").disabled = cameraOpen || !selectedSpaceId;
  openCameraButton.disabled = cameraOpen || !selectedSpaceId;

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
  card.setAttribute("aria-label", `View photo saved ${formatDate(photo.createdAt)}`);

  const image = document.createElement("img");
  image.className = "photo-thumb";
  image.src = URL.createObjectURL(photo.blob);
  image.alt = "";
  image.loading = "lazy";
  objectUrls.add(image.src);

  const meta = document.createElement("span");
  meta.className = "photo-meta";
  const title = document.createElement("strong");
  title.textContent = "Field photo";
  const date = document.createElement("span");
  date.textContent = formatDate(photo.createdAt);
  meta.append(title, date);
  card.append(image, meta);
  card.addEventListener("click", () => showPhoto(photo));
  return card;
}

async function refreshGallery() {
  try {
    const photos = (await listPhotosInSpace(selectedSpaceId))
      .sort((first, second) => second.createdAt.localeCompare(first.createdAt));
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

function showPhoto(photo) {
  activePhotoId = photo.id;
  activePhotoSpaceId = photo.spaceId;
  photoDialogImage.src = URL.createObjectURL(photo.blob);
  objectUrls.add(photoDialogImage.src);
  const location = folderPath(photo.spaceId);
  photoDialogDate.textContent = formatDate(photo.createdAt);
  photoDialogLocation.textContent = location.join(" › ");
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
  if (cameraStream) {
    for (const track of cameraStream.getTracks()) track.stop();
    cameraStream = undefined;
  }
  video.srcObject = null;
  video.hidden = true;
  cameraStage.hidden = true;
  cameraControls.hidden = true;
  openCameraButton.hidden = false;
  renderLocations();
}

function showCameraError(message) {
  cameraError.textContent = message;
  cameraError.hidden = false;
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
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" } },
    });
    cameraStarting = false;
    video.srcObject = cameraStream;
    await video.play();
    video.hidden = false;
    cameraControls.hidden = false;
    openCameraButton.hidden = true;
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
      closeCamera();
      const refreshed = await refreshGallery();
      showToast(refreshed ? "Photo saved in this Space." : "Photo saved, but the gallery could not refresh.");
    } catch (error) {
      showCameraError(`Could not save this photo: ${error.message || "storage is unavailable or full."}`);
    } finally {
      captureButton.disabled = false;
    }
  }, "image/jpeg", 0.92);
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
document.querySelector("#close-camera-button").addEventListener("click", closeCamera);
captureButton.addEventListener("click", captureFrame);
document.querySelector("#close-photo-button").addEventListener("click", () => photoDialog.close());
photoDialog.addEventListener("close", () => {
  releasePhotoDialogUrl();
  activePhotoId = undefined;
  activePhotoSpaceId = undefined;
});
document.querySelector("#delete-photo-button").addEventListener("click", async () => {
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
