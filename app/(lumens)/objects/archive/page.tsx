import type { Metadata } from "next";

import ObjectsArchiveExplorer from "@/components/ObjectsArchiveExplorer";
import PageHero from "@/components/PageHero";
import { archiveObjects } from "@/lib/object-archive-data";
import { parseArchiveParams } from "@/lib/object-archive";

export const metadata: Metadata = {
  title: "آرشیو آبجکت‌های سه‌بعدی",
  description: "مدل‌ها و آبجکت‌های حرفه‌ای برای طراحی داخلی، معماری و ویژوالایزیشن؛ جست‌وجو و فیلتر بر اساس دسته، نرم‌افزار، رندر و فرمت.",
  alternates: { canonical: "/objects/archive" },
};

interface ObjectsArchivePageProps {
  searchParams?: Record<string, string | string[] | undefined>;
}

export default function ObjectsArchivePage({ searchParams }: ObjectsArchivePageProps) {
  const initialFilters = parseArchiveParams(searchParams ?? {});

  return (
    <>
      <PageHero
        eyebrow="آرشیو سه‌بعدی LUMENS"
        title="آرشیو آبجکت‌های سه‌بعدی"
        description="مدل‌ها و آبجکت‌های حرفه‌ای برای طراحی داخلی، معماری و ویژوالایزیشن"
        breadcrumb={{ href: "/objects/archive", label: "آرشیو آبجکت‌ها" }}
      />

      <section className="container-x py-16">
        <ObjectsArchiveExplorer objects={archiveObjects} initialFilters={initialFilters} />
      </section>
    </>
  );
}
