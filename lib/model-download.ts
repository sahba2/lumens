import type { Model3D } from "./types";

/**
 * Starts the browser download of a 3D model archive.
 *
 * Only a real `model.downloadUrl` is allowed here: if an object has no archive
 * yet, the function returns `false` instead of downloading the preview image
 * and pretending it is the model file.
 *
 * Same-origin endpoints such as `/api/objects/download/<id>` (the route that
 * streams the uploaded original file) are resolved against the current origin,
 * so uploaded objects download exactly like the externally hosted ones.
 */
export function downloadModel(model: Model3D): boolean {
  const archive = model.downloadUrl?.trim();
  if (!archive) return false;

  let url: URL;
  try {
    url = new URL(archive, window.location.origin);
  } catch {
    return false;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return false;

  const anchor = document.createElement("a");
  anchor.href = url.toString();
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  // Tells the browser to save the response when the host allows it.
  anchor.download = "";

  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  return true;
}
