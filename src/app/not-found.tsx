import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <Compass className="size-10 text-muted" />

      <div>
        <h1 className="text-lg font-semibold">Nothing here</h1>
        <p className="mt-1 text-sm text-muted">
          That page doesn&apos;t exist, or it was deleted.
        </p>
      </div>

      <Link href="/" className="btn-primary">
        Back to home
      </Link>
    </main>
  );
}
