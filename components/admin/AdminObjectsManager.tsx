"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import {
  IconCheck,
  IconClose,
  IconDownload,
  IconImage,
  IconSliders,
  IconUpload,
} from "@/components/Icons";
import {
  MODEL_ACCEPT,
  MODEL_FORMATS_LABEL,
  PREVIEW_ACCEPT,
  formatBytesFa,
  validateModelFile,
  validatePreviewFile,
} from "@/lib/object-files";
import type { ObjectStorageStatus } from "@/lib/object-storage";
import type { Model3D, ObjectCategory } from "@/lib/types";

const CATEGORY_OPTIONS: { id: ObjectCategory; label: string }[] = [
  { id: "furniture", label: "مبلمان" },
  { id: "interior", label: "مدل‌های داخلی" },
  { id: "exterior", label: "مدل‌های خارجی" },
];

interface UploadTicketPayload {
  kind: "model" | "preview";
  key: string;
  mode: "supabase" | "local";
  uploadUrl: string;
  token?: string;
  localTicket?: string;
  publicUrl: string | null;
  maxBytes: number;
}

interface UploadResult {
  key?: string;
  size?: number;
  publicUrl?: string | null;
}

type StatusTone = "info" | "success" | "error";

async function sendJson<T extends object>(
  method: "POST" | "PATCH",
  url: string,
  payload: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;

  if (!response.ok) {
    throw new Error(data.error || `درخواست ناموفق بود (کد ${response.status}).`);
  }

  return data;
}

function postJson<T extends object>(url: string, payload: unknown): Promise<T> {
  return sendJson<T>("POST", url, payload);
}

function patchJson<T extends object>(url: string, payload: unknown): Promise<T> {
  return sendJson<T>("PATCH", url, payload);
}

function xhrUpload(options: {
  url: string;
  method: "POST" | "PUT";
  body: XMLHttpRequestBodyInit;
  onProgress: (percent: number) => void;
}): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method, options.url, true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        options.onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onerror = () => reject(new Error("ارتباط با سرور هنگام آپلود قطع شد."));
    xhr.ontimeout = () => reject(new Error("زمان آپلود به پایان رسید؛ دوباره تلاش کنید."));

    xhr.onload = () => {
      let payload: { error?: string; message?: string } & UploadResult = {};
      try {
        payload = JSON.parse(xhr.responseText) as typeof payload;
      } catch {
        // Supabase PUT responses may be empty/binary; not an error by itself.
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          new Error(
            payload.error ||
              payload.message ||
              `آپلود فایل ناموفق بود (کد ${xhr.status}).`,
          ),
        );
        return;
      }

      resolve(payload);
    };

    xhr.send(options.body);
  });
}

interface FileDropProps {
  id: string;
  label: string;
  hint: string;
  accept: string;
  file: File | null;
  error: string;
  disabled: boolean;
  onSelect: (file: File | null) => void;
}

/** Accessible file picker + drag & drop target (RTL, keyboard friendly). */
function FileDrop({ id, label, hint, accept, file, error, disabled, onSelect }: FileDropProps) {
  const [dragging, setDragging] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-zinc-300">
        {label}
      </label>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (disabled) return;
          const dropped = event.dataTransfer.files?.[0];
          if (dropped) onSelect(dropped);
        }}
        className={`mt-2 rounded-2xl border border-dashed p-4 transition-colors duration-300 ${
          dragging
            ? "border-gold/60 bg-gold/10"
            : "border-lumens-border bg-lumens-elevated/60"
        } ${disabled ? "opacity-60" : ""}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-400">
            <IconUpload className="h-4 w-4 shrink-0 text-gold" />
            {file ? (
              <span className="truncate font-semibold text-white">{file.name}</span>
            ) : (
              <span>فایل را اینجا بکشید و رها کنید</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {file ? (
              <button
                type="button"
                onClick={() => onSelect(null)}
                disabled={disabled}
                className="btn-quiet px-3 py-1.5 text-[11px]"
              >
                حذف انتخاب
              </button>
            ) : null}
            <label
              htmlFor={id}
              className={`btn-ghost cursor-pointer px-4 py-2 text-[11px] ${
                disabled ? "pointer-events-none opacity-50" : ""
              }`}
            >
              انتخاب فایل
            </label>
          </div>
        </div>

        <input
          id={id}
          type="file"
          accept={accept}
          className="sr-only"
          disabled={disabled}
          onChange={(event) => onSelect(event.target.files?.[0] ?? null)}
        />

        <p className="mt-2 text-[10px] leading-5 text-zinc-500">
          {file ? `حجم انتخاب‌شده: ${formatBytesFa(file.size)}` : hint}
        </p>

        {error ? (
          <p className="mt-2 text-[11px] font-semibold text-rose-300">{error}</p>
        ) : null}
      </div>
    </div>
  );
}

export default function AdminObjectsManager({
  initialObjects,
  storage,
}: {
  initialObjects: Model3D[];
  storage: ObjectStorageStatus;
}) {
  const router = useRouter();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ObjectCategory>("furniture");
  const [software, setSoftware] = useState("");
  const [tags, setTags] = useState("");
  const [format, setFormat] = useState("");
  const [isFree, setIsFree] = useState(true);
  const [price, setPrice] = useState("");

  const [modelFile, setModelFile] = useState<File | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [modelError, setModelError] = useState("");
  const [previewError, setPreviewError] = useState("");

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<{ tone: StatusTone; message: string } | null>(null);

  const [objects, setObjects] = useState<Model3D[]>(initialObjects);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removeThumbnail, setRemoveThumbnail] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  const editingModel = editingId
    ? objects.find((item) => item.id === editingId) ?? null
    : null;

  const selectModel = (file: File | null) => {
    setModelFile(file);
    if (!file) {
      setModelError("");
      return;
    }

    const result = validateModelFile(file, storage.maxModelBytes);
    setModelError(result.ok ? "" : result.message);
  };

  const selectPreview = (file: File | null) => {
    setPreviewFile(file);
    if (!file) {
      setPreviewError("");
      return;
    }

    const result = validatePreviewFile(file);
    setPreviewError(result.ok ? "" : result.message);
  };

  const requestTicket = async (
    kind: "model" | "preview",
    file: File,
  ): Promise<UploadTicketPayload> => {
    const data = await postJson<{ ticket: UploadTicketPayload }>(
      "/api/admin/objects/upload-ticket",
      { kind, fileName: file.name, size: file.size, contentType: file.type },
    );

    return data.ticket;
  };

  /** Uploads one file through the target returned by the ticket. */
  const uploadWithTicket = async (
    ticket: UploadTicketPayload,
    file: File,
    onProgress: (percent: number) => void,
  ): Promise<UploadResult> => {
    if (ticket.mode === "supabase") {
      await xhrUpload({
        url: ticket.uploadUrl,
        method: "PUT",
        body: file,
        onProgress,
      });

      return { key: ticket.key, size: file.size, publicUrl: ticket.publicUrl };
    }

    const form = new FormData();
    form.append("file", file);
    form.append("ticket", ticket.localTicket ?? "");

    return xhrUpload({
      url: "/api/admin/objects/upload",
      method: "POST",
      body: form,
      onProgress,
    });
  };

  const resetForm = () => {
    setEditingId(null);
    setRemoveThumbnail(false);
    setTitle("");
    setDescription("");
    setCategory("furniture");
    setSoftware("");
    setTags("");
    setFormat("");
    setIsFree(true);
    setPrice("");
    setModelFile(null);
    setPreviewFile(null);
    setModelError("");
    setPreviewError("");
  };

  /** Loads one uploaded object into the form for editing. */
  const startEdit = (model: Model3D) => {
    setEditingId(model.id);
    setTitle(model.title);
    setDescription(model.description === "بدون توضیح" ? "" : model.description);
    setCategory(model.category);
    setSoftware(model.software.join("، "));
    setTags(model.tags.join("، "));
    setFormat(model.format === "—" ? "" : model.format);
    setIsFree(model.isFree);
    setPrice(model.isFree ? "" : String(model.price));
    setModelFile(null);
    setPreviewFile(null);
    setModelError("");
    setPreviewError("");
    setRemoveThumbnail(false);
    setStatus({
      tone: "info",
      message: `آبجکت «${model.title}» در حالت ویرایش است؛ فیلدها را تغییر دهید و «ذخیره تغییرات» را بزنید.`,
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const cancelEdit = () => {
    resetForm();
    setStatus({ tone: "info", message: "ویرایش لغو شد؛ فرم به حالت افزودن آبجکت برگشت." });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!storage.canUpload) {
      setStatus({
        tone: "error",
        message:
          storage.setupHint ??
          "فضای ذخیره‌سازی پایدار تنظیم نشده است؛ آپلود امکان‌پذیر نیست.",
      });
      return;
    }

    const isEditing = editingId !== null;
    const modelValidation = modelFile
      ? validateModelFile(modelFile, storage.maxModelBytes)
      : null;

    // A file is mandatory for a new object; while editing it is optional.
    if (!isEditing && !modelFile) {
      const message = "فایل اصلی آبجکت را انتخاب کنید.";
      setModelError(message);
      setStatus({ tone: "error", message });
      return;
    }

    if (modelFile && !modelValidation?.ok) {
      const message =
        modelValidation && !modelValidation.ok
          ? modelValidation.message
          : "فایل انتخاب‌شده معتبر نیست.";
      setModelError(message);
      setStatus({ tone: "error", message });
      return;
    }

    if (previewFile) {
      const previewValidation = validatePreviewFile(previewFile);
      if (!previewValidation.ok) {
        setPreviewError(previewValidation.message);
        setStatus({ tone: "error", message: previewValidation.message });
        return;
      }
    }

    if (title.trim().length < 3) {
      setStatus({ tone: "error", message: "عنوان آبجکت باید حداقل ۳ نویسه باشد." });
      return;
    }

    const numericPrice = Number(price);
    if (!isFree && (!Number.isFinite(numericPrice) || numericPrice <= 0)) {
      setStatus({
        tone: "error",
        message: "برای آبجکت پولی، مبلغ معتبر (بیشتر از صفر) وارد کنید.",
      });
      return;
    }

    setBusy(true);
    setProgress(0);
    setStatus({
      tone: "info",
      message: modelFile
        ? "در حال دریافت مجوز آپلود از سرور…"
        : "در حال ذخیرهٔ تغییرات…",
    });

    try {
      let uploadedModel: { key: string; size: number } | null = null;
      let thumbnailKey: string | null = null;
      const modelWeight = modelFile ? (previewFile ? 85 : 100) : 0;

      if (modelFile) {
        const modelTicket = await requestTicket("model", modelFile);
        setStatus({ tone: "info", message: "در حال آپلود فایل اصلی…" });
        const modelResult = await uploadWithTicket(modelTicket, modelFile, (percent) =>
          setProgress(Math.round((percent * modelWeight) / 100)),
        );
        uploadedModel = {
          key: modelResult.key ?? modelTicket.key,
          size: modelResult.size ?? modelFile.size,
        };
      }

      if (previewFile) {
        setStatus({ tone: "info", message: "در حال آپلود تصویر پیش‌نمایش…" });
        const previewTicket = await requestTicket("preview", previewFile);
        await uploadWithTicket(previewTicket, previewFile, (percent) =>
          setProgress(
            modelWeight + Math.round((percent * (100 - modelWeight)) / 100),
          ),
        );
        thumbnailKey = previewTicket.key;
      }

      setProgress(100);

      if (editingId) {
        setStatus({ tone: "info", message: "در حال ذخیرهٔ تغییرات آبجکت…" });
        const payload: Record<string, unknown> = {
          title: title.trim(),
          description: description.trim(),
          category,
          software,
          tags,
          format: format.trim(),
          price: isFree ? 0 : Math.round(numericPrice),
          isFree,
        };

        if (uploadedModel && modelFile) {
          payload.modelKey = uploadedModel.key;
          payload.modelSize = uploadedModel.size;
          payload.modelName = modelFile.name;
        }

        if (thumbnailKey) {
          payload.thumbnailKey = thumbnailKey;
        } else if (removeThumbnail) {
          payload.removeThumbnail = true;
        }

        const { object } = await patchJson<{ object: Model3D }>(
          `/api/admin/objects/${editingId}`,
          payload,
        );

        setObjects((previous) =>
          previous.map((item) => (item.id === object.id ? object : item)),
        );
        setStatus({
          tone: "success",
          message: `تغییرات آبجکت «${object.title}» ذخیره شد و فهرست عمومی سایت به‌روز شد.`,
        });
      } else {
        if (!uploadedModel || !modelFile) {
          throw new Error("فایل اصلی آبجکت برای ثبت اولیه الزامی است.");
        }

        setStatus({ tone: "info", message: "در حال ثبت اطلاعات آبجکت در سایت…" });
        const { object } = await postJson<{ object: Model3D }>("/api/admin/objects", {
          title: title.trim(),
          description: description.trim(),
          category,
          software,
          tags,
          format: format.trim(),
          price: isFree ? 0 : Math.round(numericPrice),
          isFree,
          modelKey: uploadedModel.key,
          modelSize: uploadedModel.size,
          modelName: modelFile.name,
          thumbnailKey,
        });

        setObjects((previous) => [
          object,
          ...previous.filter((item) => item.id !== object.id),
        ]);
        setStatus({
          tone: "success",
          message: `آبجکت «${object.title}» با موفقیت ثبت شد و در فهرست آبجکت‌ها نمایش داده می‌شود.`,
        });
      }

      resetForm();
      router.refresh();
    } catch (error) {
      setStatus({
        tone: "error",
        message:
          error instanceof Error
            ? error.message
            : "آپلود آبجکت ناموفق بود؛ دوباره تلاش کنید.",
      });
    } finally {
      setBusy(false);
      window.setTimeout(() => setProgress(0), 1500);
    }
  };

  const handleDelete = async (model: Model3D) => {
    const confirmed = window.confirm(
      `آبجکت «${model.title}» حذف شود؟ فایل اصلی و تصویر پیش‌نمایش هم از فضای ذخیره‌سازی پاک می‌شوند.`,
    );
    if (!confirmed) return;

    setDeletingId(model.id);
    try {
      const response = await fetch(`/api/admin/objects/${model.id}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        throw new Error(data.error || "حذف آبجکت ناموفق بود.");
      }

      setObjects((previous) => previous.filter((item) => item.id !== model.id));
      if (editingId === model.id) {
        resetForm();
      }
      setStatus({ tone: "success", message: `آبجکت «${model.title}» حذف شد.` });
      router.refresh();
    } catch (error) {
      setStatus({
        tone: "error",
        message: error instanceof Error ? error.message : "حذف آبجکت ناموفق بود.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const statusClasses =
    status?.tone === "success"
      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
      : status?.tone === "error"
        ? "border-rose-400/30 bg-rose-400/10 text-rose-200"
        : "border-gold/30 bg-gold/10 text-gold-light";

  const statusIcon =
    status?.tone === "success" ? (
      <IconCheck className="h-4 w-4" />
    ) : status?.tone === "error" ? (
      <IconClose className="h-4 w-4" />
    ) : (
      <IconUpload className="h-4 w-4" />
    );

  return (
    <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="glass-card scroll-mt-[100px] p-6"
        noValidate
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-black text-white">
              {editingModel ? "ویرایش آبجکت" : "فرم افزودن آبجکت"}
            </h2>
            <p className="mt-1 text-[11px] leading-6 text-zinc-500">
              {editingModel
                ? "فیلدها با اطلاعات فعلی پر شده‌اند؛ برای جایگزینی، فایل جدید انتخاب کنید و در پایان «ذخیره تغییرات» را بزنید."
                : "فیلدهای ستاره‌دار الزامی هستند. فایل اصلی و تصویر پیش‌نمایش جداگانه آپلود می‌شوند."}
            </p>
          </div>
          <span
            className={`chip ${
              storage.canUpload
                ? "border-emerald-400/30 text-emerald-300"
                : "border-rose-400/30 text-rose-300"
            }`}
          >
            {storage.label}
          </span>
        </div>

        {editingModel ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-[11px] text-gold-light">
            <span className="inline-flex items-center gap-2">
              <IconSliders className="h-4 w-4" />
              در حال ویرایش «{editingModel.title}»
            </span>
            <button
              type="button"
              onClick={cancelEdit}
              disabled={busy}
              className="btn-quiet px-3 py-1.5 text-[11px]"
            >
              لغو ویرایش
            </button>
          </div>
        ) : null}

        <div
          className={`mt-4 rounded-2xl border p-4 text-[11px] leading-6 ${
            storage.canUpload
              ? storage.persistent
                ? "border-emerald-400/25 bg-emerald-400/5 text-emerald-200"
                : "border-amber-400/30 bg-amber-400/10 text-amber-200"
              : "border-rose-400/30 bg-rose-400/10 text-rose-200"
          }`}
        >
          <p className="font-bold">{storage.label}</p>
          <p className="mt-1">{storage.detail}</p>
          {!storage.persistent && storage.setupHint ? (
            <p className="mt-2 text-[10px] leading-5 text-amber-100/90">{storage.setupHint}</p>
          ) : null}
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="object-title" className="block text-xs font-semibold text-zinc-300">
              عنوان آبجکت <span className="text-gold">*</span>
            </label>
            <input
              id="object-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={160}
              placeholder="مثال: صندلی ناهارخوری «لومن»"
              className="field mt-2"
              disabled={busy || !storage.canUpload}
              required
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="object-description"
              className="block text-xs font-semibold text-zinc-300"
            >
              توضیحات
            </label>
            <textarea
              id="object-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={2000}
              rows={3}
              placeholder="متریال، پالیگان، کاربرد و نکات فنی آبجکت…"
              className="field mt-2 resize-y leading-7"
              disabled={busy || !storage.canUpload}
            />
          </div>

          <div className="sm:col-span-2">
            <span className="block text-xs font-semibold text-zinc-300">
              دسته‌بندی <span className="text-gold">*</span>
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {CATEGORY_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setCategory(option.id)}
                  className={`tab ${category === option.id ? "tab-active" : ""}`}
                  aria-pressed={category === option.id}
                  disabled={busy || !storage.canUpload}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="object-software" className="block text-xs font-semibold text-zinc-300">
              نرم‌افزار سازگار
            </label>
            <input
              id="object-software"
              value={software}
              onChange={(event) => setSoftware(event.target.value)}
              placeholder="Blender، 3ds Max"
              className="field mt-2"
              disabled={busy || !storage.canUpload}
            />
            <p className="mt-1.5 text-[10px] text-zinc-500">با ویرگول جدا کنید.</p>
          </div>

          <div>
            <label htmlFor="object-format" className="block text-xs font-semibold text-zinc-300">
              فرمت فایل
            </label>
            <input
              id="object-format"
              value={format}
              onChange={(event) => setFormat(event.target.value)}
              placeholder="FBX / OBJ / BLEND"
              maxLength={60}
              className="field mt-2"
              disabled={busy || !storage.canUpload}
            />
            <p className="mt-1.5 text-[10px] text-zinc-500">
              خالی بماند، از پسوند فایل پر می‌شود.
            </p>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="object-tags" className="block text-xs font-semibold text-zinc-300">
              برچسب‌ها
            </label>
            <input
              id="object-tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="مدرن، چوبی، داخلی"
              className="field mt-2"
              disabled={busy || !storage.canUpload}
            />
            <p className="mt-1.5 text-[10px] text-zinc-500">حداکثر ۸ برچسب، جدا شده با ویرگول.</p>
          </div>

          <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
            <div>
              <span className="block text-xs font-semibold text-zinc-300">نوع قیمت</span>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsFree(true);
                    setPrice("");
                  }}
                  className={`tab ${isFree ? "tab-active" : ""}`}
                  aria-pressed={isFree}
                  disabled={busy || !storage.canUpload}
                >
                  رایگان
                </button>
                <button
                  type="button"
                  onClick={() => setIsFree(false)}
                  className={`tab ${!isFree ? "tab-active" : ""}`}
                  aria-pressed={!isFree}
                  disabled={busy || !storage.canUpload}
                >
                  پولی
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="object-price" className="block text-xs font-semibold text-zinc-300">
                قیمت (تومان)
              </label>
              <input
                id="object-price"
                value={price}
                onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                placeholder="مثال: 240000"
                className="field mt-2 disabled:opacity-50"
                disabled={busy || isFree || !storage.canUpload}
                dir="ltr"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <FileDrop
              id="object-model-file"
              label={
                editingModel
                  ? "فایل اصلی (اختیاری — برای جایگزینی انتخاب کنید)"
                  : "فایل اصلی آبجکت *"
              }
              hint={
                editingModel
                  ? `فایل فعلی: ${editingModel.size}. اگر فایل جدیدی انتخاب نکنید، فایل قبلی حفظ می‌شود. فرمت‌های مجاز: ${MODEL_FORMATS_LABEL} — حداکثر ${formatBytesFa(storage.maxModelBytes)}`
                  : `فرمت‌های مجاز: ${MODEL_FORMATS_LABEL} — حداکثر ${formatBytesFa(storage.maxModelBytes)}`
              }
              accept={MODEL_ACCEPT}
              file={modelFile}
              error={modelError}
              disabled={busy || !storage.canUpload}
              onSelect={selectModel}
            />
          </div>

          <div className="sm:col-span-2">
            <FileDrop
              id="object-preview-file"
              label={
                editingModel
                  ? "تصویر پیش‌نمایش (اختیاری — برای جایگزینی انتخاب کنید)"
                  : "تصویر پیش‌نمایش (اختیاری)"
              }
              hint={
                editingModel
                  ? `تصویر فعلی: ${editingModel.thumbnailUrl ? "موجود" : "ندارد"} — برای جایگزینی فایل جدید انتخاب کنید. PNG / JPG / WEBP — حداکثر ${formatBytesFa(storage.maxPreviewBytes)}`
                  : `PNG / JPG / WEBP — حداکثر ${formatBytesFa(storage.maxPreviewBytes)}؛ اگر خالی بماند، طرح پیش‌فرض سایت استفاده می‌شود.`
              }
              accept={PREVIEW_ACCEPT}
              file={previewFile}
              error={previewError}
              disabled={busy || !storage.canUpload}
              onSelect={selectPreview}
            />

            {editingModel?.thumbnailUrl && !previewFile ? (
              <label className="mt-3 flex items-center gap-2 text-[11px] text-zinc-400">
                <input
                  type="checkbox"
                  checked={removeThumbnail}
                  onChange={(event) => setRemoveThumbnail(event.target.checked)}
                  disabled={busy || !storage.canUpload}
                  className="h-4 w-4 accent-[#D48C65]"
                />
                حذف تصویر پیش‌نمایش فعلی
              </label>
            ) : null}
          </div>
        </div>

        {busy ? (
          <div className="mt-5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>در حال آپلود…</span>
              <span dir="ltr" className="tabular-nums text-gold-light">
                {progress}%
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-l from-gold-deep via-gold to-gold-light transition-[width] duration-300"
                style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
              />
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy || !storage.canUpload}
            className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {editingModel ? (
              <IconCheck className="h-4 w-4" />
            ) : (
              <IconUpload className="h-4 w-4" />
            )}
            {busy
              ? "در حال بارگذاری…"
              : editingModel
                ? "ذخیره تغییرات"
                : "آپلود و افزودن آبجکت"}
          </button>
          {editingModel ? (
            <button
              type="button"
              onClick={cancelEdit}
              disabled={busy}
              className="btn-ghost disabled:opacity-50"
            >
              انصراف
            </button>
          ) : null}
          <Link href="/objects" className="btn-ghost">
            مشاهده فهرست عمومی
          </Link>
        </div>

        <div aria-live="polite" className="mt-4">
          {status ? (
            <p
              className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-[11px] leading-6 ${statusClasses}`}
            >
              <span className="mt-0.5 shrink-0">{statusIcon}</span>
              <span>{status.message}</span>
            </p>
          ) : null}
        </div>
      </form>

      <aside className="glass-card h-fit p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-black text-white">آبجکت‌های آپلودشده</h2>
          <span className="chip">{objects.length} مورد</span>
        </div>

        {objects.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-[11px] leading-6 text-zinc-400">
            هنوز آبجکتی از پنل آپلود نشده است. پس از آپلود موفق، همین‌جا و در صفحهٔ
            «آبجکت‌های سه‌بعدی» نمایش داده می‌شود.
          </p>
        ) : (
          <ul className="mt-5 space-y-3">
            {objects.map((model) => (
              <li
                key={model.id}
                className={`rounded-2xl border p-4 transition-colors ${
                  editingId === model.id
                    ? "border-gold/50 bg-gold/[0.06]"
                    : "border-white/10 bg-white/[0.03]"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="relative flex h-16 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-lumens-elevated">
                    {model.thumbnailUrl ? (
                      <Image
                        src={model.thumbnailUrl}
                        alt={`پیش‌نمایش ${model.title}`}
                        fill
                        sizes="80px"
                        unoptimized
                        className="object-cover"
                      />
                    ) : (
                      <IconImage className="h-5 w-5 text-zinc-500" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{model.title}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] text-zinc-400">
                      <span className="chip px-2 py-0.5">{model.categoryLabel}</span>
                      <span className="chip px-2 py-0.5">{model.size}</span>
                      <span className="chip px-2 py-0.5">{model.isFree ? "رایگان" : "پولی"}</span>
                    </div>
                    <p className="mt-1.5 text-[10px] text-zinc-500">
                      آخرین به‌روزرسانی: {model.updated}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit(model)}
                    disabled={busy || deletingId === model.id}
                    className="btn-quiet px-3 py-1.5 text-[11px] disabled:opacity-50"
                  >
                    <IconSliders className="h-3.5 w-3.5" />
                    ویرایش
                  </button>
                  {model.downloadUrl ? (
                    <a
                      href={model.downloadUrl}
                      className="btn-ghost px-3 py-1.5 text-[11px]"
                      title="دانلود فایل اصلی"
                    >
                      <IconDownload className="h-3.5 w-3.5" />
                      دانلود فایل اصلی
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => handleDelete(model)}
                    disabled={deletingId === model.id}
                    className="btn-quiet border-rose-400/25 px-3 py-1.5 text-[11px] text-rose-300 hover:border-rose-400/50 hover:text-rose-200 disabled:opacity-50"
                  >
                    {deletingId === model.id ? "در حال حذف…" : "حذف"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}