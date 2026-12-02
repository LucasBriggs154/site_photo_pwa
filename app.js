"use strict";

const DATABASE_NAME = "field-frame";
const DATABASE_VERSION = 1;
const PHOTO_STORE = "photos";

const video = document.querySelector("#camera-video");
const cameraStage = document.querySelector("#camera-stage");
const cameraControls = document.querySelector("#camera-controls");
const openCameraButton = document.querySelector("#open-camera-button");
const captureButton = document.querySelector("#capture-button");
const cameraError = document.querySelector("#camera-error");
const gallery = document.querySelector("#gallery");
const emptyState = document.querySelector("#empty-state");
const photoCount = document.querySelector("#photo-count");
const toast = document.querySelector("#toast");
const photoDialog = document.querySelector("#photo-dialog");
const photoDialogImage = document.querySelector("#photo-dialog-image");
const photoDialogDate = document.querySelector("#photo-dialog-date");

let databasePromise;
let cameraStream;
let activePhotoId;
let toastTimeout;
const objectUrls = new Set();

function openDatabase() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(PHOTO_STORE)) {
          database.createObjectStore(PHOTO_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Could not open photo storage."));
      request.onblocked = () => reject(new Error("Photo storage is blocked by another open tab."));
    });
  }
  return databasePromise;
}

async function transact(mode, action) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(PHOTO_STORE, mode);
    const request = action(transaction.objectStore(PHOTO_STORE));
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

function listPhotos() {
  return transact("readonly", (store) => store.getAll());
}

function savePhoto(blob) {
  const photo = {
    id: `${Date.now()}-${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)}`,
    blob,
    createdAt: new Date().toISOString(),
  };
  return transact("readwrite", (store) => store.add(photo));
}

function deletePhoto(id) {
  return transact("readwrite", (store) => store.delete(id));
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
  const storageError = document.querySelector("#storage-error");
  try {
    const photos = (await listPhotos()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const url of objectUrls) URL.revokeObjectURL(url);
    objectUrls.clear();
    gallery.replaceChildren(...photos.map(makePhotoCard));
    photoCount.textContent = String(photos.length);
    emptyState.hidden = photos.length !== 0;
    storageError.hidden = true;
    return true;
  } catch (error) {
    emptyState.hidden = true;
    storageError.textContent = `Could not load saved photos: ${error.message || "browser storage is unavailable."}`;
    storageError.hidden = false;
    return false;
  }
}

function showPhoto(photo) {
  activePhotoId = photo.id;
  photoDialogImage.src = URL.createObjectURL(photo.blob);
  objectUrls.add(photoDialogImage.src);
  photoDialogDate.textContent = formatDate(photo.createdAt);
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
}

function showCameraError(message) {
  cameraError.textContent = message;
  cameraError.hidden = false;
}

async function startCamera() {
  cameraError.hidden = true;
  if (!navigator.mediaDevices?.getUserMedia) {
    showCameraError("Camera access is not available here. Open this app using HTTPS or localhost in a supported browser.");
    return;
  }

  openCameraButton.disabled = true;
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" } },
    });
    video.srcObject = cameraStream;
    await video.play();
    cameraStage.hidden = false;
    video.hidden = false;
    cameraControls.hidden = false;
    openCameraButton.hidden = true;
  } catch (error) {
    closeCamera();
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      showCameraError("Camera permission was denied. Allow camera access for this site in your browser settings, then try again.");
    } else if (error.name === "NotFoundError" || error.name === "OverconstrainedError") {
      showCameraError("No compatible camera was found on this device.");
    } else {
      showCameraError(`Could not open the camera: ${error.message || "unknown error"}`);
    }
  } finally {
    openCameraButton.disabled = false;
  }
}

function captureFrame() {
  if (!video.videoWidth || !video.videoHeight || captureButton.disabled) return;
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
      await savePhoto(blob);
      closeCamera();
      const refreshed = await refreshGallery();
      showToast(refreshed ? "Photo saved on this device." : "Photo saved, but the gallery could not refresh.");
    } catch (error) {
      showCameraError(`Could not save this photo: ${error.message || "storage is unavailable or full."}`);
    } finally {
      captureButton.disabled = false;
    }
  }, "image/jpeg", 0.92);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("visible"), 2600);
}

openCameraButton.addEventListener("click", startCamera);
document.querySelector("#close-camera-button").addEventListener("click", closeCamera);
captureButton.addEventListener("click", captureFrame);
document.querySelector("#close-photo-button").addEventListener("click", () => photoDialog.close());
photoDialog.addEventListener("close", () => {
  releasePhotoDialogUrl();
  activePhotoId = undefined;
});
document.querySelector("#delete-photo-button").addEventListener("click", async () => {
  if (!activePhotoId || !window.confirm("Delete this photo from this device? This cannot be undone.")) return;
  try {
    await deletePhoto(activePhotoId);
    photoDialog.close();
    const refreshed = await refreshGallery();
    showToast(refreshed ? "Photo deleted." : "Photo deleted, but the gallery could not refresh.");
  } catch (error) {
    showToast(`Could not delete this photo: ${error.message || "storage is unavailable."}`);
  }
});
window.addEventListener("pagehide", closeCamera);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) closeCamera();
});

refreshGallery();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Offline support could not be enabled.", error);
    });
  });
}
