"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** One photo at full size. */
export function PhotoDialog({
  photo,
  onClose,
  children,
}: {
  photo: { url: string; name: string } | null;
  onClose: () => void;
  /** What can be done with it. */
  children?: ReactNode;
}) {
  return (
    <Dialog open={photo !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[95dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="pe-6 text-start break-words">{photo?.name}</DialogTitle>
        </DialogHeader>
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element -- upload URLs from the API, any host
          <img src={photo.url} alt={photo.name} className="max-h-[70dvh] w-full object-contain" />
        )}
        {children}
      </DialogContent>
    </Dialog>
  );
}
