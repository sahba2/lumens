import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { IconArrowLeft, IconDownload, IconSparkles } from "@/components/Icons";
import { archiveCategoryOptions, archiveObjects } from "@/lib/object-archive-data";

interface ArchiveDetailPageProps {
  params: { slug: string };
}

function findObject(slug: string) {
  return archiveObjects.find((item) => item.slug === slug) ?? null;
}

export function generateStaticParams() {
  return archiveObjects.map((item) => ({ slug: item.slug }));
}

export function generateMetadata({ params }: ArchiveDetailPageProps): Metadata {
  const item = findObject(params.slug);
  if (!item) return { title: "آبجکت یافت نشد" };
  return {
    title: item.title,
    description: item.description,
    alternates: { canonical: `/objects/archive/${item.slug}` },
  };
}

export default function ArchiveDetailPage({ params }: ArchiveDetailPageProps) {
  const item = findObject(params.slug);
  if (!item) notFound();

  const categoryLabel = archiveCategoryOptions.find((option) => option.id === item.category)?.label ?? "";
  const related = archiveObjects
    .filter((other) => other.category === item.category && other.id !== item.id)
    .slice(0, 4);

  const specs = [
    { label: "نرم‌افزار", value: item.software.join("، ") },
    { label: "موتور رندر", value: item.renderer.join("، ") },
    { label: "فرمت‌ها", value: item.formats.join("، ") },
    { label: "حجم فایل", value: item.fileSize },
    { label: "تاریخ انتشار", value: item.uploadDate },
  ];

  return (
    <section className="container-x py-16">
      <nav aria-label="مسیر صفحه" className="mb-8 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
        <Link href="/" className="transition-colors hover:text-gold-light">
          خانه
        </Link>
        <span>/</span>
        <Link href="/objects/archive" className="transition-colors hover:text-gold-light">
          آرشیو آبجکت‌ها
        </Link>
        <span>/</span>
        <span className="text-zinc-300">{item.title}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div className="glass-card relative aspect-[4/3] overflow-hidden">
          <Image
            src={item.image}
            alt={`پیش‌نمایش ${item.title}`}
            fill
            sizes="(max-width: 1024px) 100vw, 55vw"
            className="object-cover"
          />
        </div>

        <div>
          <div className="flex flex-wrap gap-2">
            <span className="chip">{categoryLabel}</span>
            <span
              className={`chip ${
                item.accessType === "free"
                  ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                  : "border-gold/40 bg-gold/15 text-gold-light"
              }`}
            >
              {item.accessType === "free" ? "رایگان" : "ویژه"}
            </span>
          </div>

          <h1 className="mt-5 text-3xl font-black leading-tight text-white">{item.title}</h1>
          <p className="mt-2 text-sm text-zinc-500" dir="ltr">
            {item.englishTitle}
          </p>
          <p className="mt-6 text-sm leading-8 text-zinc-300">{item.description}</p>

          <dl className="glass-card mt-8 grid gap-px overflow-hidden text-xs sm:grid-cols-2">
            {specs.map((row) => (
              <div key={row.label} className="bg-lumens-surface/60 p-4">
                <dt className="text-[10px] text-zinc-500">{row.label}</dt>
                <dd className="mt-1.5 font-semibold text-zinc-100" dir="ltr">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-6 flex flex-wrap gap-1.5">
            {item.tags.map((tag) => (
              <span key={tag} className="chip">
                {tag}
              </span>
            ))}
          </div>

          <div className="glass-card mt-8 p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <IconDownload className="h-4 w-4 text-gold" />
              دانلود فایل
            </h2>
            <p className="mt-2 text-xs leading-6 text-zinc-400">
              نسخه نمایشی این آبجکت فایل قابل دانلود ندارد. پس از اتصال به مخزن فایل، دکمه دانلود فعال می‌شود.
            </p>
            <button type="button" disabled className="btn-primary mt-4 disabled:cursor-not-allowed disabled:opacity-50">
              <IconDownload className="h-4 w-4" />
              فایل نمونه در دسترس نیست
            </button>
          </div>

          <Link href="/objects/archive" className="btn-ghost mt-6">
            <IconArrowLeft className="h-4 w-4 rotate-180" />
            بازگشت به آرشیو
          </Link>
        </div>
      </div>

      {related.length > 0 ? (
        <div className="mt-20">
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <IconSparkles className="h-5 w-5 text-gold" />
            آبجکت‌های مرتبط
          </h2>
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((other) => (
              <li key={other.id}>
                <Link href={`/objects/archive/${other.slug}`} className="glow-card block overflow-hidden">
                  <span className="relative block aspect-[4/3] overflow-hidden">
                    <Image src={other.image} alt={other.title} fill sizes="25vw" className="object-cover" />
                  </span>
                  <span className="block p-4">
                    <span className="block text-sm font-bold text-white">{other.title}</span>
                    <span className="mt-1 block text-[11px] text-zinc-500">{other.fileSize}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
