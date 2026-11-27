import type { ArchiveCategory, ArchiveObject, FilterOption, ObjectAccessType } from "./types";
import { archiveCategoryOptions } from "./object-archive-data";

export type ArchiveSort = "newest" | "popular" | "free" | "az";

export interface ArchiveFilters {
  query: string;
  categories: ArchiveCategory[];
  software: string[];
  renderers: string[];
  formats: string[];
  access: ObjectAccessType[];
  sort: ArchiveSort;
}

export const archiveSoftwareOptions = ["3ds Max", "SketchUp", "Blender", "Revit", "Cinema 4D"];
export const archiveRendererOptions = ["V-Ray", "Corona", "FStorm", "Enscape"];
export const archiveFormatOptions = ["MAX", "FBX", "OBJ", "SKP", "RVT"];

export const archiveAccessOptions: FilterOption<ObjectAccessType>[] = [
  { id: "free", label: "رایگان" },
  { id: "premium", label: "ویژه" },
];

export const archiveSortOptions: FilterOption<ArchiveSort>[] = [
  { id: "newest", label: "جدیدترین" },
  { id: "popular", label: "محبوب‌ترین" },
  { id: "free", label: "رایگان‌ها" },
  { id: "az", label: "عنوان A تا Z" },
];

export const archiveCategoryIds = archiveCategoryOptions.map((item) => item.id);

export const EMPTY_ARCHIVE_FILTERS: ArchiveFilters = {
  query: "",
  categories: [],
  software: [],
  renderers: [],
  formats: [],
  access: [],
  sort: "newest",
};

type RawParams = Record<string, string | string[] | undefined>;

function readOne(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** Reads comma-separated values and keeps only the ones in `allowed`. */
function readList<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T[] {
  const items = readOne(value).split(",").map((item) => item.trim());
  return allowed.filter((option) => items.includes(option));
}

/** Parses the `/objects/archive` query string into a safe filter state. */
export function parseArchiveParams(params: RawParams): ArchiveFilters {
  const sortRaw = readOne(params.sort);
  const sort = archiveSortOptions.some((item) => item.id === sortRaw)
    ? (sortRaw as ArchiveSort)
    : EMPTY_ARCHIVE_FILTERS.sort;

  return {
    query: readOne(params.q).slice(0, 100),
    categories: readList(params.cat, archiveCategoryIds),
    software: readList(params.sw, archiveSoftwareOptions),
    renderers: readList(params.rd, archiveRendererOptions),
    formats: readList(params.fmt, archiveFormatOptions),
    access: readList(params.access, ["free", "premium"] as const),
    sort,
  };
}

/** Serialises filters back to a query string (only non-default values). */
export function archiveFiltersToSearch(filters: ArchiveFilters): string {
  const search = new URLSearchParams();
  if (filters.query.trim()) search.set("q", filters.query.trim());
  if (filters.categories.length) search.set("cat", filters.categories.join(","));
  if (filters.software.length) search.set("sw", filters.software.join(","));
  if (filters.renderers.length) search.set("rd", filters.renderers.join(","));
  if (filters.formats.length) search.set("fmt", filters.formats.join(","));
  if (filters.access.length) search.set("access", filters.access.join(","));
  if (filters.sort !== EMPTY_ARCHIVE_FILTERS.sort) search.set("sort", filters.sort);
  const text = search.toString();
  return text ? `?${text}` : "";
}

export function hasActiveArchiveFilters(filters: ArchiveFilters): boolean {
  return (
    filters.categories.length > 0 ||
    filters.software.length > 0 ||
    filters.renderers.length > 0 ||
    filters.formats.length > 0 ||
    filters.access.length > 0
  );
}

/** Applies search, facet filters and sorting to the archive list. */
export function filterArchive(objects: ArchiveObject[], filters: ArchiveFilters): ArchiveObject[] {
  const needle = filters.query.trim().toLowerCase();

  const matched = objects.filter((item) => {
    if (filters.categories.length && !filters.categories.includes(item.category)) return false;
    if (filters.software.length && !item.software.some((s) => filters.software.includes(s))) return false;
    if (filters.renderers.length && !item.renderer.some((r) => filters.renderers.includes(r))) return false;
    if (filters.formats.length && !item.formats.some((f) => filters.formats.includes(f))) return false;
    if (filters.access.length && !filters.access.includes(item.accessType)) return false;

    if (!needle) return true;
    const haystack = [item.title, item.englishTitle, item.description, ...item.tags].join(" ").toLowerCase();
    return haystack.includes(needle);
  });

  return sortArchive(matched, filters.sort);
}

export function sortArchive(objects: ArchiveObject[], sort: ArchiveSort): ArchiveObject[] {
  const list = [...objects];
  switch (sort) {
    case "popular":
      return list.sort((a, b) => b.downloads - a.downloads);
    case "free":
      return list.sort((a, b) => {
        const rank = (a.accessType === "free" ? 0 : 1) - (b.accessType === "free" ? 0 : 1);
        return rank !== 0 ? rank : b.downloads - a.downloads;
      });
    case "az":
      return list.sort((a, b) => a.title.localeCompare(b.title, "fa"));
    case "newest":
    default:
      return list.sort((a, b) => b.uploadDate.localeCompare(a.uploadDate));
  }
}
