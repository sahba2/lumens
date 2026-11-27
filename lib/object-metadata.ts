/**
 * LUMENS - shared parsing of 3D object metadata
 * ---------------------------------------------
 * Used by POST /api/admin/objects (create) and PATCH /api/admin/objects/[id]
 * (edit) so both endpoints validate titles, categories, lists and prices in
 * exactly the same way. Pure module: no Node/browser APIs.
 */

import { extensionOf } from "./object-files";
import type { ObjectCategory } from "./types";

export const OBJECT_CATEGORIES: ObjectCategory[] = ["interior", "exterior", "furniture"];

export function readString(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

/** Accepts an array or a Persian/English comma separated string. */
export function readList(value: unknown, maxItems: number, maxLength: number): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,،]/)
      : [];

  return Array.from(
    new Set(
      raw
        .map((item) => (typeof item === "string" ? item.trim().slice(0, maxLength) : ""))
        .filter((item) => item.length > 0),
    ),
  ).slice(0, maxItems);
}

/** Keeps only a display name; the stored key is what actually addresses files. */
export function safeDisplayFileName(rawName: string, fallbackKey: string): string {
  const extension = extensionOf(fallbackKey) || "zip";
  const base = rawName.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

  if (!cleaned) {
    return `object.${extension}`;
  }

  return extensionOf(cleaned) ? cleaned : `${cleaned}.${extension}`;
}

export interface ObjectMetadata {
  title: string;
  description: string;
  category: ObjectCategory;
  software: string[];
  tags: string[];
  format: string;
  price: number;
}

export type ObjectMetadataResult =
  | { ok: true; value: ObjectMetadata }
  | { ok: false; message: string };

function parseCategory(value: unknown): ObjectCategory | null {
  return OBJECT_CATEGORIES.find((item) => item === value) ?? null;
}

function parsePrice(isFree: unknown, price: unknown): number | null {
  if (isFree === true) {
    return 0;
  }

  const parsed = Number(price);
  if (isFree === false) {
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
  }

  // Neither flag provided (create) -> default to a free object.
  if (price === undefined || price === null || price === "") {
    return 0;
  }

  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null;
}

/** Full validation for creating a new object row. */
export function parseObjectMetadata(body: Record<string, unknown>): ObjectMetadataResult {
  const title = readString(body.title, 160);
  if (title.length < 3) {
    return { ok: false, message: "عنوان آبجکت باید بین ۳ تا ۱۶۰ نویسه باشد." };
  }

  const category = parseCategory(body.category);
  if (!category) {
    return {
      ok: false,
      message: "دسته‌بندی باید یکی از «داخلی»، «خارجی» یا «مبلمان» باشد.",
    };
  }

  const price = parsePrice(body.isFree, body.price);
  if (price === null) {
    return {
      ok: false,
      message: "برای آبجکت پولی باید مبلغ معتبر (بیشتر از صفر) وارد شود.",
    };
  }

  return {
    ok: true,
    value: {
      title,
      description: readString(body.description, 2000),
      category,
      software: readList(body.software, 8, 40),
      tags: readList(body.tags, 8, 30),
      format: readString(body.format, 60),
      price,
    },
  };
}

export interface ObjectMetadataPatch {
  title?: string;
  description?: string;
  category?: ObjectCategory;
  software?: string[];
  tags?: string[];
  format?: string;
  price?: number;
}

export type ObjectMetadataPatchResult =
  | { ok: true; value: ObjectMetadataPatch; hasFields: boolean }
  | { ok: false; message: string };

function hasOwn(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

/** Partial validation for editing: only the supplied fields are validated. */
export function parseObjectMetadataPatch(
  body: Record<string, unknown>,
): ObjectMetadataPatchResult {
  const value: ObjectMetadataPatch = {};
  let hasFields = false;

  if (hasOwn(body, "title")) {
    const title = readString(body.title, 160);
    if (title.length < 3) {
      return { ok: false, message: "عنوان آبجکت باید بین ۳ تا ۱۶۰ نویسه باشد." };
    }
    value.title = title;
    hasFields = true;
  }

  if (hasOwn(body, "description")) {
    value.description = readString(body.description, 2000);
    hasFields = true;
  }

  if (hasOwn(body, "category")) {
    const category = parseCategory(body.category);
    if (!category) {
      return {
        ok: false,
        message: "دسته‌بندی باید یکی از «داخلی»، «خارجی» یا «مبلمان» باشد.",
      };
    }
    value.category = category;
    hasFields = true;
  }

  if (hasOwn(body, "software")) {
    value.software = readList(body.software, 8, 40);
    hasFields = true;
  }

  if (hasOwn(body, "tags")) {
    value.tags = readList(body.tags, 8, 30);
    hasFields = true;
  }

  if (hasOwn(body, "format")) {
    value.format = readString(body.format, 60);
    hasFields = true;
  }

  if (hasOwn(body, "price") || hasOwn(body, "isFree")) {
    const price = parsePrice(body.isFree, body.price);
    if (price === null) {
      return {
        ok: false,
        message: "برای آبجکت پولی باید مبلغ معتبر (بیشتر از صفر) وارد شود.",
      };
    }
    value.price = price;
    hasFields = true;
  }

  return { ok: true, value, hasFields };
}