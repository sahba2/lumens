"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { toPersianDigits } from "@/lib/data";
import { archiveCategoryOptions } from "@/lib/object-archive-data";
import {
  EMPTY_ARCHIVE_FILTERS,
  archiveAccessOptions,
  archiveFiltersToSearch,
  archiveFormatOptions,
  archiveRendererOptions,
  archiveSoftwareOptions,
  archiveSortOptions,
  filterArchive,
  hasActiveArchiveFilters,
  type ArchiveFilters,
} from "@/lib/object-archive";
import type { ArchiveObject } from "@/lib/types";
import { IconArrowLeft, IconSearch, IconSliders } from "./Icons";

interface ObjectsArchiveExplorerProps {
  objects: ArchiveObject[];
  initialFilters: ArchiveFilters;
}

type ToggleKey = "categories" | "software" | "renderers" | "formats" | "access";

const URL_KEYS = ["q", "cat", "sw", "rd", "fmt", "access", "sort"];

/** Archive grid with live search, URL-synced filters and sorting. */
export default function ObjectsArchiveExplorer({ objects, initialFilters }: ObjectsArchiveExplorerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<ArchiveFilters>(initialFilters);
  const [mobileOpen, setMobileOpen] = useState(false);

  const results = useMemo(() => filterArchive(objects, filters), [objects, filters]);
  const filtersActive = hasActiveArchiveFilters(filters) || filters.query.trim() !== "";

  const commit = (next: ArchiveFilters) => {
    setFilters(next);
    const params = new URLSearchParams(searchParams.toString());
    URL_KEYS.forEach((key) => params.delete(key));
    const fresh = new URLSearchParams(archiveFiltersToSearch(next));
    fresh.forEach((value, key) => params.set(key, value));
    const text = params.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  };

  const toggle = (key: ToggleKey, value: string) => {
    const current = filters[key] as string[];
    const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
    commit({ ...filters, [key]: next } as ArchiveFilters);
  };

  const clearFilters = () => commit({ ...EMPTY_ARCHIVE_FILTERS, sort: filters.sort });

  const groups: { key: ToggleKey; title: string; options: { id: string; label: string }[] }[] = [
    { key: "categories", title: "دسته‌بندی", options: archiveCategoryOptions },
    { key: "software", title: "نرم‌افزار", options: archiveSoftwareOptions.map((id) => ({ id, label: id })) },
    { key: "renderers", title: "موتور رندر", options: archiveRendererOptions.map((id) => ({ id, label: id })) },
    { key: "formats", title: "فرمت", options: archiveFormatOptions.map((id) => ({ id, label: id })) },
    { key: "access", title: "نوع دسترسی", options: archiveAccessOptions },
  ];

  const filterPanel = (
    <div className="glass-card space-y-6 p-5">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <IconSliders className="h-4 w-4 text-gold" />
          فیلترها
        </h2>
        <button
          type="button"
          onClick={clearFilters}
          disabled={!filtersActive}
          className="text-xs font-semibold text-gold-light transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          پاک کردن فیلترها
        </button>
      </div>

      {groups.map((group) => (
        <fieldset key={group.key}>
          <legend className="mb-3 text-xs font-bold text-zinc-300">{group.title}</legend>
          <div className="flex flex-wrap gap-2">
            {group.options.map((option) => {
              const checked = (filters[group.key] as string[]).includes(option.id);
              return (
                <label
                  key={option.id}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-all duration-300 focus-within:ring-2 focus-within:ring-gold/50 ${
                    checked
                      ? "border-gold/60 bg-gold/15 text-gold-light"
                      : "border-white/10 bg-white/[0.03] text-zinc-400 hover:border-gold/40 hover:text-white"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={() => toggle(group.key, option.id)}
                  />
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );

  return (
    <div>
      <div className="glass-card flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <label className="relative block w-full lg:max-w-md">
          <span className="sr-only">جست‌وجو میان آبجکت‌ها</span>
          <IconSearch className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={filters.query}
            onChange={(event) => commit({ ...filters, query: event.target.value })}
            placeholder="جست‌وجو میان آبجکت‌ها..."
            className="field pr-11"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-zinc-400" aria-live="polite">
            نمایش <span className="font-bold text-gold-light">{toPersianDigits(results.length)}</span> آبجکت
          </p>
          <label className="flex items-center gap-2 text-xs text-zinc-400">
            مرتب‌سازی
            <select
              value={filters.sort}
              onChange={(event) => commit({ ...filters, sort: event.target.value as ArchiveFilters["sort"] })}
              className="field w-auto py-2 text-xs"
            >
              {archiveSortOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            aria-expanded={mobileOpen}
            className="btn-ghost px-4 py-2 text-xs lg:hidden"
          >
            <IconSliders className="h-3.5 w-3.5" />
            فیلترها
          </button>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_18rem]">
        <div className="order-2 lg:order-1">
          {results.length === 0 ? (
            <div className="glass-card p-10 text-center">
              <p className="text-sm font-bold text-white">آبجکتی با این فیلترها پیدا نشد</p>
              <p className="mt-2 text-xs text-zinc-400">عبارت جست‌وجو را تغییر دهید یا فیلترها را پاک کنید.</p>
            </div>
          ) : (
            <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {results.map((item) => (
                <li key={item.id}>
                  <ArchiveCard item={item} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className={`order-1 lg:order-2 ${mobileOpen ? "block" : "hidden"} lg:block`}>
          <div className="lg:sticky lg:top-28">{filterPanel}</div>
        </aside>
      </div>
    </div>
  );
}



function ArchiveCard({ item }: { item: ArchiveObject }) {
  const categoryLabel = archiveCategoryOptions.find((option) => option.id === item.category)?.label ?? "";
  return (
    <article className="glow-card group flex h-full flex-col overflow-hidden">
      <Link href={`/objects/archive/${item.slug}`} className="relative block aspect-[4/3] overflow-hidden bg-lumens-bgDeep">
        <img
          src={item.image}
          alt={`پیش‌نمایش ${item.title}`}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-700 ease-cinema group-hover:scale-105"
        />
        <span className="absolute right-3 top-3 chip bg-ink/80">{categoryLabel}</span>
        <span
          className={`absolute left-3 top-3 chip ${
            item.accessType === "free"
              ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
              : "border-gold/40 bg-gold/15 text-gold-light"
          }`}
        >
          {item.accessType === "free" ? "رایگان" : "ویژه"}
        </span>
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-base font-bold leading-7 text-white transition-colors group-hover:text-gold-light">
          {item.title}
        </h3>
        <p className="mt-1 text-[11px] text-zinc-500" dir="ltr">
          {item.englishTitle}
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {[...item.software, ...item.renderer.slice(0, 1), ...item.formats].map((label) => (
            <span key={label} className="chip">
              {label}
            </span>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between gap-2 border-t border-white/10 pt-5">
          <span className="text-[11px] text-zinc-500">{item.fileSize}</span>
          <Link
            href={`/objects/archive/${item.slug}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-gold-light transition-colors hover:text-white"
          >
            مشاهده جزئیات
            <IconArrowLeft className="h-3.5 w-3.5 rotate-180" />
          </Link>
        </div>
      </div>
    </article>
  );
}
