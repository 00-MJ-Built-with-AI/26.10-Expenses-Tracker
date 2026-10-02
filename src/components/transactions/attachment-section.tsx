"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, Paperclip, X } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";

type Attachment = { id: string; fileName: string; mimeType: string };

/**
 * Receipts for one transaction. Uploads go straight to an API route rather than
 * through a server action, because server actions serialise the whole payload
 * into the request body — fine for a form, wasteful for an 8 MB photo.
 */
export function AttachmentSection({
  transactionId,
  attachments,
}: {
  transactionId: string;
  attachments: Attachment[];
}) {
  const { t } = useI18n();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Attachment[]>(attachments);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File) => {
    setError(null);
    setBusy(true);
    try {
      const body = new FormData();
      body.set("transactionId", transactionId);
      body.set("file", file);

      const response = await fetch("/api/attachments", { method: "POST", body });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Upload failed.");
        return;
      }
      setItems((current) => [...current, payload.attachment]);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    try {
      await fetch(`/api/attachments/${id}`, { method: "DELETE" });
      setItems((current) => current.filter((item) => item.id !== id));
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <span className="label">{t.attachments.title}</span>

      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <div key={item.id} className="relative">
            <a
              href={`/api/attachments/${item.id}`}
              target="_blank"
              rel="noreferrer"
              className="flex size-16 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface2"
            >
              {item.mimeType.startsWith("image/") ? (
                // Plain <img>: these are private, one-off receipts served from an
                // API route, so Next's image optimiser adds nothing here.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/attachments/${item.id}`}
                  alt={item.fileName}
                  className="size-full object-cover"
                />
              ) : (
                <FileText className="size-6 text-muted" />
              )}
            </a>
            <button
              type="button"
              aria-label={t.common.delete}
              onClick={() => remove(item.id)}
              className="absolute -end-1.5 -top-1.5 rounded-full bg-expense p-0.5 text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}

        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="flex size-16 items-center justify-center rounded-xl border border-dashed border-line text-muted transition active:scale-95"
        >
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Paperclip className="size-5" />}
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
          event.target.value = "";
        }}
      />

      {error && <p className="mt-1 text-xs text-expense">{error}</p>}
    </div>
  );
}
