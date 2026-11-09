import { Camera } from "lucide-react";

/** A promoter's stand photos as thumbnails; each opens full size in a new tab. */
export function PhotoStrip({ photos, label, open }: { photos: { id: string; at: string }[]; label: string; open: string }) {
  if (!photos.length) return null;
  return (
    <div className="grid gap-1.5">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Camera className="size-4 shrink-0" aria-hidden="true" />{label}</p>
      <ul className="flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <li key={p.id}>
            <a href={`/api/teams/photos/${p.id}`} target="_blank" rel="noopener noreferrer" className="block rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {/* eslint-disable-next-line @next/next/no-img-element -- a private photo served by the API */}
              <img src={`/api/teams/photos/${p.id}`} alt={`${open} ${i + 1}`} loading="lazy" className="size-16 rounded-md border border-border object-cover" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
