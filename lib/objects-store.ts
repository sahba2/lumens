/**
 * LUMENS - persistent catalogue of uploaded 3D objects
 * ----------------------------------------------------
 * The site already declares a Supabase catalogue
 * (`public.objects` in supabase/migrations/20261021092000_objects.sql), so
 * that table is the production source of truth whenever Supabase is
 * configured. Without Supabase (local development or a self-hosted disk) the
 * same records are kept in `<data dir>/objects.json` with atomic writes.
 *
 * Shapes returned here are `Model3D`, i.e. exactly what the existing
 * `ObjectsExplorer` / `ObjectCard` components already render.
 *
 * Server-only module.
 */

import "server-only";

import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { models3d, toPersianDigits } from "./data";
import type { Database } from "./database.types";
import { formatBytesFa } from "./object-files";
import type { ObjectCategory, Palette } from "./types";
import type { Model3D } from "./types";
import {
  deleteLocalUpload,
  getLocalObjectsDir,
  getLocalPublicUrl,
  getObjectStorageMode,
  getSupabasePublicUrl,
  removeSupabaseObjects,
} from "./object-storage";
import { createSupabaseAdminClient } from "./supabase-admin";

type ObjectsRow = Database["public"]["Tables"]["objects"]["Row"];
type ObjectsInsert = Database["public"]["Tables"]["objects"]["Insert"];
type ObjectsUpdate = Database["public"]["Tables"]["objects"]["Update"];

const CATEGORY_LABELS: Record<ObjectCategory, string> = {
  interior: "مدل‌های داخلی",
  exterior: "مدل‌های خارجی",
  furniture: "مبلمان",
};

const CATEGORY_PALETTES: Record<ObjectCategory, Palette> = {
  interior: ["#cbd5e1", "#1e293b"],
  exterior: ["#bfdbfe", "#1e3a8a"],
  furniture: ["#f4dfa4", "#8f6f22"],
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ------------------------------------------------------------------ */
/*  Local JSON store                                                   */
/* ------------------------------------------------------------------ */

interface LocalObjectRecord {
  id: string;
  title: string;
  description: string;
  category: ObjectCategory;
  software: string[];
  tags: string[];
  format: string;
  price: number;
  fileName: string;
  fileSizeBytes: number;
  storagePath: string;
  thumbnailPath: string | null;
  createdAt: string;
  updatedAt: string;
  status: "published";
}

function getDataDir(): string {
  const explicit = process.env.LUMENS_DATA_DIR?.trim();
  if (explicit) {
    return path.resolve(explicit);
  }

  // Self-hosting with a single variable: keep the catalogue next to the files
  // on the same persistent volume instead of the ephemeral `.data` folder.
  if (process.env.LUMENS_OBJECTS_DIR?.trim()) {
    return getLocalObjectsDir();
  }

  return path.resolve(process.cwd(), ".data");
}

function getLocalCatalogueFile(): string {
  return path.join(getDataDir(), "objects.json");
}

let writeQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => undefined);
  return run;
}

function isLocalObjectRecord(value: unknown): value is LocalObjectRecord {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.storagePath === "string" &&
    (candidate.category === "interior" ||
      candidate.category === "exterior" ||
      candidate.category === "furniture")
  );
}

async function readLocalRecords(): Promise<LocalObjectRecord[]> {
  try {
    const raw = (await fs.readFile(getLocalCatalogueFile(), "utf8")).replace(/^\uFEFF/, "");
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isLocalObjectRecord);
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return [];
    }

    console.error("[objects-store] failed to read objects.json", error);
    return [];
  }
}

async function writeLocalRecords(records: LocalObjectRecord[]): Promise<void> {
  await fs.mkdir(getDataDir(), { recursive: true });
  const file = getLocalCatalogueFile();
  const temp = `${file}.${process.pid}.tmp`;

  await fs.writeFile(temp, `${JSON.stringify(records, null, 2)}\n`, "utf8");
  await fs.rename(temp, file);
}

/* ------------------------------------------------------------------ */
/*  Mapping                                                            */
/* ------------------------------------------------------------------ */

function formatPersianDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(date);
}

function formatPolygons(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return "—";
  }

  return toPersianDigits(value.toLocaleString("en-US").replace(/,/g, "٫"));
}

function normalizeCategory(value: string | null | undefined): ObjectCategory {
  return value === "interior" || value === "exterior" ? value : "furniture";
}

function normalizePalette(value: string[] | null | undefined, category: ObjectCategory): Palette {
  if (value && value.length === 2 && value[0] && value[1]) {
    return [value[0], value[1]];
  }

  return CATEGORY_PALETTES[category];
}

function mapSupabaseRow(row: ObjectsRow): Model3D {
  const category = normalizeCategory(row.category_slug);
  const price = Number(row.price ?? 0);
  const sizeBytes = Number(row.file_size_bytes ?? 0);
  const previewKey = row.preview_urls?.[0] ?? null;

  let thumbnailUrl: string | undefined;
  if (row.thumbnail_url) {
    thumbnailUrl = row.thumbnail_url;
  } else if (previewKey) {
    try {
      thumbnailUrl = getSupabasePublicUrl(previewKey);
    } catch {
      thumbnailUrl = undefined;
    }
  }

  return {
    id: row.id,
    downloadUrl: `/api/objects/download/${row.id}`,
    title: row.title,
    category,
    categoryLabel: CATEGORY_LABELS[category],
    format: row.format || "—",
    polygons: formatPolygons(Number(row.polygons ?? 0)),
    size: sizeBytes > 0 ? formatBytesFa(sizeBytes) : "—",
    software: row.software ?? [],
    rating: Number(row.rating ?? 0),
    downloads: Number(row.downloads ?? 0),
    price,
    isFree: price === 0,
    tags: row.tags ?? [],
    palette: normalizePalette(row.palette, category),
    description: row.description || "بدون توضیح",
    updated: formatPersianDate(row.updated_at),
    thumbnailUrl,
    fileSizeBytes: sizeBytes,
    storagePath: row.model_path ?? undefined,
    uploadedAt: row.created_at,
  };
}

function mapLocalRecord(record: LocalObjectRecord): Model3D {
  return {
    id: record.id,
    downloadUrl: `/api/objects/download/${record.id}`,
    title: record.title,
    category: record.category,
    categoryLabel: CATEGORY_LABELS[record.category],
    format: record.format,
    polygons: "—",
    size: record.fileSizeBytes > 0 ? formatBytesFa(record.fileSizeBytes) : "—",
    software: record.software,
    rating: 0,
    downloads: 0,
    price: record.price,
    isFree: record.price === 0,
    tags: record.tags,
    palette: CATEGORY_PALETTES[record.category],
    description: record.description || "بدون توضیح",
    updated: formatPersianDate(record.updatedAt),
    thumbnailUrl: record.thumbnailPath ? getLocalPublicUrl(record.thumbnailPath) : undefined,
    fileSizeBytes: record.fileSizeBytes,
    storagePath: record.storagePath,
    uploadedAt: record.createdAt,
  };
}

/* ------------------------------------------------------------------ */
/*  Reads                                                              */
/* ------------------------------------------------------------------ */

/** Objects persisted through the admin panel (newest first). */
export async function listStoredObjects(): Promise<Model3D[]> {
  if (getObjectStorageMode() === "supabase") {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("objects")
      .select("*")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      console.error("[objects-store] failed to list Supabase objects", error.message);
      return [];
    }

    return (data ?? []).map(mapSupabaseRow);
  }

  const records = await readLocalRecords();
  return records
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(mapLocalRecord);
}

/** Uploaded objects first, then the curated catalogue shipped with the site. */
export async function getModelLibrary(): Promise<Model3D[]> {
  const stored = await listStoredObjects();
  const storedIds = new Set(stored.map((model) => model.id));
  const curated = models3d.filter((model) => !storedIds.has(model.id));

  return [...stored, ...curated];
}

export interface DownloadableObject {
  id: string;
  title: string;
  fileName: string;
  storagePath: string;
  isFree: boolean;
  published: boolean;
}

function fileNameFromPath(storagePath: string): string {
  return storagePath.split("/").pop() ?? "object";
}

/** Looks up one object for the download endpoint. */
export async function getDownloadableObject(
  id: string,
): Promise<DownloadableObject | null> {
  if (getObjectStorageMode() === "supabase") {
    if (!UUID_PATTERN.test(id)) {
      return null;
    }

    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("objects")
      .select("id, title, model_path, price, status")
      .eq("id", id)
      .maybeSingle();

    if (error || !data?.model_path) {
      return null;
    }

    return {
      id: data.id,
      title: data.title,
      fileName: fileNameFromPath(data.model_path),
      storagePath: data.model_path,
      isFree: Number(data.price ?? 0) === 0,
      published: data.status === "published",
    };
  }

  const records = await readLocalRecords();
  const record = records.find((item) => item.id === id);
  if (!record) {
    return null;
  }

  return {
    id: record.id,
    title: record.title,
    fileName: record.fileName,
    storagePath: record.storagePath,
    isFree: record.price === 0,
    published: record.status === "published",
  };
}

/* ------------------------------------------------------------------ */
/*  Writes                                                             */
/* ------------------------------------------------------------------ */

export interface NewObjectInput {
  title: string;
  description: string;
  category: ObjectCategory;
  software: string[];
  tags: string[];
  format: string;
  price: number;
  fileName: string;
  fileSizeBytes: number;
  storagePath: string;
  thumbnailPath: string | null;
  thumbnailUrl: string | null;
}

function buildSlug(): string {
  return `object-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
}

/** Persists the catalogue row after the files are safely in storage. */
export async function createObjectRecord(input: NewObjectInput): Promise<Model3D> {
  const now = new Date().toISOString();

  if (getObjectStorageMode() === "supabase") {
    const supabase = createSupabaseAdminClient();
    const insert: ObjectsInsert = {
      slug: buildSlug(),
      title: input.title,
      description: input.description,
      category_slug: input.category,
      format: input.format,
      polygons: 0,
      file_size_bytes: input.fileSizeBytes,
      software: input.software,
      tags: input.tags,
      palette: CATEGORY_PALETTES[input.category],
      price: input.price,
      rating: 0,
      downloads: 0,
      thumbnail_url: input.thumbnailUrl,
      preview_urls: input.thumbnailPath ? [input.thumbnailPath] : [],
      model_path: input.storagePath,
      status: "published",
      published_at: now,
    };

    const { data, error } = await supabase
      .from("objects")
      .insert(insert)
      .select("*")
      .single();

    if (error) {
      throw new Error(`supabase-object-insert-failed: ${error.message}`);
    }

    return mapSupabaseRow(data);
  }

  const record: LocalObjectRecord = {
    id: `up-${randomUUID()}`,
    title: input.title,
    description: input.description,
    category: input.category,
    software: input.software,
    tags: input.tags,
    format: input.format,
    price: input.price,
    fileName: input.fileName,
    fileSizeBytes: input.fileSizeBytes,
    storagePath: input.storagePath,
    thumbnailPath: input.thumbnailPath,
    createdAt: now,
    updatedAt: now,
    status: "published",
  };

  await enqueue(async () => {
    const records = await readLocalRecords();
    records.unshift(record);
    await writeLocalRecords(records);
  });

  return mapLocalRecord(record);
}

export interface DeletedObject {
  id: string;
  storagePath: string;
  thumbnailPath: string | null;
}

export interface UpdateObjectInput {
  title?: string;
  description?: string;
  category?: ObjectCategory;
  software?: string[];
  tags?: string[];
  format?: string;
  price?: number;
  /** Set only when the admin uploaded a replacement model archive. */
  storagePath?: string;
  fileName?: string;
  fileSizeBytes?: number;
  /** `null` removes the preview; `undefined` keeps the current one. */
  thumbnailPath?: string | null;
  thumbnailUrl?: string | null;
}

export interface UpdatedObject {
  object: Model3D;
  /** Old storage keys that are no longer referenced and can be deleted. */
  replacedPaths: string[];
}

/** Edits an existing row; uploads (if any) must already be stored + verified. */
export async function updateObjectRecord(
  id: string,
  patch: UpdateObjectInput,
): Promise<UpdatedObject | null> {
  if (getObjectStorageMode() === "supabase") {
    if (!UUID_PATTERN.test(id)) {
      return null;
    }

    const supabase = createSupabaseAdminClient();
    const { data: existing, error: readError } = await supabase
      .from("objects")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (readError || !existing) {
      return null;
    }

    const update: ObjectsUpdate = {};
    if (patch.title !== undefined) update.title = patch.title;
    if (patch.description !== undefined) update.description = patch.description;
    if (patch.category !== undefined) {
      update.category_slug = patch.category;
      update.palette = CATEGORY_PALETTES[patch.category];
    }
    if (patch.software !== undefined) update.software = patch.software;
    if (patch.tags !== undefined) update.tags = patch.tags;
    if (patch.format !== undefined) update.format = patch.format;
    if (patch.price !== undefined) update.price = patch.price;
    if (patch.storagePath !== undefined) update.model_path = patch.storagePath;
    if (patch.fileSizeBytes !== undefined) update.file_size_bytes = patch.fileSizeBytes;
    if (patch.thumbnailUrl !== undefined) update.thumbnail_url = patch.thumbnailUrl;
    if (patch.thumbnailPath !== undefined) {
      update.preview_urls = patch.thumbnailPath ? [patch.thumbnailPath] : [];
    }

    const replacedPaths: string[] = [];
    if (patch.storagePath && existing.model_path && patch.storagePath !== existing.model_path) {
      replacedPaths.push(existing.model_path);
    }

    const oldPreview = existing.preview_urls?.[0] ?? null;
    if (
      patch.thumbnailPath !== undefined &&
      oldPreview &&
      patch.thumbnailPath !== oldPreview
    ) {
      replacedPaths.push(oldPreview);
    }

    const { data, error } = await supabase
      .from("objects")
      .update(update)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`supabase-object-update-failed: ${error.message}`);
    }

    await removeSupabaseObjects(replacedPaths);

    return { object: mapSupabaseRow(data), replacedPaths };
  }

  let result: UpdatedObject | null = null;

  await enqueue(async () => {
    const records = await readLocalRecords();
    const index = records.findIndex((item) => item.id === id);
    if (index < 0) {
      return;
    }

    const current = records[index];
    const replacedPaths: string[] = [];

    if (patch.storagePath && patch.storagePath !== current.storagePath) {
      replacedPaths.push(current.storagePath);
    }

    if (
      patch.thumbnailPath !== undefined &&
      current.thumbnailPath &&
      patch.thumbnailPath !== current.thumbnailPath
    ) {
      replacedPaths.push(current.thumbnailPath);
    }

    const next: LocalObjectRecord = {
      ...current,
      title: patch.title ?? current.title,
      description: patch.description ?? current.description,
      category: patch.category ?? current.category,
      software: patch.software ?? current.software,
      tags: patch.tags ?? current.tags,
      format: patch.format ?? current.format,
      price: patch.price ?? current.price,
      storagePath: patch.storagePath ?? current.storagePath,
      fileName: patch.fileName ?? current.fileName,
      fileSizeBytes: patch.fileSizeBytes ?? current.fileSizeBytes,
      thumbnailPath:
        patch.thumbnailPath !== undefined ? patch.thumbnailPath : current.thumbnailPath,
      updatedAt: new Date().toISOString(),
    };

    records[index] = next;
    await writeLocalRecords(records);
    result = { object: mapLocalRecord(next), replacedPaths };
  });

  if (result) {
    const updated: UpdatedObject = result;
    for (const key of updated.replacedPaths) {
      await deleteLocalUpload(key);
    }
    return updated;
  }

  return null;
}

/** Deletes the catalogue row and then the stored files. */
export async function deleteObjectRecord(id: string): Promise<DeletedObject | null> {
  if (getObjectStorageMode() === "supabase") {
    if (!UUID_PATTERN.test(id)) {
      return null;
    }

    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("objects")
      .select("id, model_path, preview_urls")
      .eq("id", id)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    const { error: deleteError } = await supabase.from("objects").delete().eq("id", id);
    if (deleteError) {
      throw new Error(`supabase-object-delete-failed: ${deleteError.message}`);
    }

    const removed: DeletedObject = {
      id: data.id,
      storagePath: data.model_path ?? "",
      thumbnailPath: data.preview_urls?.[0] ?? null,
    };

    await removeSupabaseObjects(
      [removed.storagePath, removed.thumbnailPath].filter(
        (key): key is string => Boolean(key),
      ),
    );

    return removed;
  }

  let removed: DeletedObject | null = null;

  await enqueue(async () => {
    const records = await readLocalRecords();
    const record = records.find((item) => item.id === id);
    if (!record) {
      return;
    }

    removed = {
      id: record.id,
      storagePath: record.storagePath,
      thumbnailPath: record.thumbnailPath,
    };

    await writeLocalRecords(records.filter((item) => item.id !== id));
  });

  if (removed) {
    const deleted: DeletedObject = removed;
    await deleteLocalUpload(deleted.storagePath);
    if (deleted.thumbnailPath) {
      await deleteLocalUpload(deleted.thumbnailPath);
    }

    return deleted;
  }

  return null;
}