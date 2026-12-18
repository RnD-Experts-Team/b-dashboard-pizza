"use client";

import { ExternalLink, FileText, Film, ImageIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Help, HelpKind } from "@/types/perfect-day.types";
import { OverflowText } from "./overflow-text";

const ICON: Record<HelpKind, LucideIcon> = {
  link: ExternalLink,
  image: ImageIcon,
  video: Film,
  file: FileText,
};

/** Help links and images of a task or a step: images as small thumbnails, the rest as links. */
export function HelpItems({ items }: { items: Help[] }) {
  const t = useTranslations("perfectDay.help");
  const usable = items.filter((item) => item.url);
  if (usable.length === 0) return null;
  const images = usable.filter((item) => item.kind === "image");
  const links = usable.filter((item) => item.kind !== "image");

  return (
    <div className="space-y-1.5">
      {images.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t("images")}>
          {images.map((item) => (
            <li key={item.id}>
              <a
                href={item.url ?? undefined}
                target="_blank"
                rel="noreferrer noopener"
                className="block overflow-hidden rounded-md border border-border bg-muted"
                title={item.label}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.url ?? undefined} alt={item.label} className="h-14 w-20 object-cover" loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {links.length > 0 && (
        <ul className="space-y-0.5">
          {links.map((item) => {
            const Icon = ICON[item.kind];
            return (
              <li key={item.id}>
                <a
                  href={item.url ?? undefined}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex max-w-full items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  <Icon className="size-3 shrink-0" aria-hidden="true" />
                  <OverflowText className="truncate">{item.label}</OverflowText>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
