"use client";

import { useState } from "react";
import { Check, Loader2, RotateCcw, VideoOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { StepDraft } from "@/lib/perfect-day/draft";
import { ACTION_ICON } from "@/lib/perfect-day/icons";
import { TONES } from "@/lib/perfect-day/palette";
import { cn } from "@/lib/utils";
import type { Proof, Step, StoreScreen } from "@/types/perfect-day.types";
import { useCaptureApi } from "./capture-context";
import type { Pace } from "./use-step-autosave";

const SnapIcon = ACTION_ICON.snap;

// Characters a file name should not carry become "-": "03795-00012 Making:1" becomes "03795-00012-Making-1".
// Tester: https://regex101.com/?flavor=javascript&regex=%5B%5E%5Cw-%5D%2B&testString=03795-00012%20Making%3A1
const FILE_NAME_UNSAFE = /[^\w-]+/g;

interface ScreensProofFieldProps {
  step: Step;
  draft: StepDraft;
  onChange: (patch: Partial<StepDraft>, pace?: Pace) => void;
  savedProofs: Proof[];
  disabled?: boolean;
  /** A save is out: the screenshots cannot change until it answers. */
  locked?: boolean;
}

/**
 * The proof of a step that wants every screen of the store: a card per screen and one button that
 * takes them all. A screen with no picture is named, and the step's note says why it is off.
 */
export function ScreensProofField({ step, draft, onChange, savedProofs, disabled, locked }: ScreensProofFieldProps) {
  const t = useTranslations("perfectDay.proof");
  const capture = useCaptureApi();
  const [busyRoom, setBusyRoom] = useState<string | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  /** Room => the picture just taken, shown while the rest are still being taken. */
  const [fresh, setFresh] = useState<Record<string, string>>({});
  const screens = step.screens ?? [];
  const kept = savedProofs.filter((proof) => draft.keepProofIds.includes(proof.id));

  const pictureOf = (room: string): string | null =>
    fresh[room] ?? draft.newProofs.find((proof) => proof.tile === room)?.previewUrl ?? kept.find((proof) => proof.camera_tile === room)?.url ?? null;
  const missing = screens.filter((screen) => pictureOf(screen.room) === null);

  /** One after the other: each side tile is switched to its sharp picture while it is taken. */
  const take = async (wanted: StoreScreen[]) => {
    if (!capture) return;
    const taken: StepDraft["newProofs"] = [];
    const without: string[] = [];
    for (const { room } of wanted) {
      setBusyRoom(room);
      const result = await capture.capture("any", room);
      if (!result.ok) {
        without.push(room);
        continue;
      }
      const previewUrl = URL.createObjectURL(result.blob);
      setFresh((before) => ({ ...before, [room]: previewUrl }));
      taken.push({
        key: `${room}-${result.capturedAt}`,
        file: result.blob,
        kind: "camera",
        tile: room,
        capturedAt: result.capturedAt,
        fileName: `${`${room}-${result.capturedAt}`.replace(FILE_NAME_UNSAFE, "-")}.jpg`,
        previewUrl,
      });
    }
    setBusyRoom(null);
    setFresh({});
    const asked = wanted.map((screen) => screen.room);
    setFailed((before) => [...before.filter((room) => !asked.includes(room)), ...without]);
    if (taken.length === 0) return;
    const replaced = taken.map((proof) => proof.tile);
    onChange(
      {
        newProofs: [...draft.newProofs.filter((proof) => !replaced.includes(proof.tile)), ...taken],
        keepProofIds: kept.filter((proof) => !replaced.includes(proof.camera_tile)).map((proof) => proof.id),
      },
      "now",
    );
  };

  const blocked = busyRoom !== null || locked;
  // Once some are in, every screen without one is named, also after the task is opened again.
  const off = missing.filter((screen) => failed.includes(screen.room) || (busyRoom === null && missing.length < screens.length));

  return (
    <div className="space-y-3">
      {!disabled && !capture && <p className="text-xs text-muted-foreground">{t("needScreens")}</p>}
      {!disabled && capture && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" className="h-9 gap-2 px-3 text-xs" disabled={blocked} onClick={() => void take(missing.length > 0 ? missing : screens)}>
            {busyRoom !== null ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : <SnapIcon className="size-3.5 shrink-0" aria-hidden="true" />}
            {t(missing.length === 0 ? "takeAllAgain" : missing.length < screens.length ? "takeMissing" : "takeAll")}
          </Button>
          <span className="text-xs tabular-nums text-muted-foreground">{t("screensDone", { done: screens.length - missing.length, total: screens.length })}</span>
        </div>
      )}

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
        {screens.map((screen) => {
          const picture = pictureOf(screen.room);
          const isOff = picture === null && failed.includes(screen.room);
          return (
            <li key={screen.room} className={cn("overflow-hidden rounded-lg border bg-card", isOff ? "border-destructive/50" : "border-border")}>
              <div className="flex aspect-video items-center justify-center bg-muted text-muted-foreground">
                {busyRoom === screen.room && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {busyRoom !== screen.room && picture !== null && (
                  <a href={picture} target="_blank" rel="noreferrer noopener" className="block size-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={picture} alt={screen.name} className="size-full object-cover" />
                  </a>
                )}
                {busyRoom !== screen.room && picture === null && (isOff ? <VideoOff className="size-4 text-destructive" aria-hidden="true" /> : <SnapIcon className="size-4 opacity-50" aria-hidden="true" />)}
              </div>
              <div className="flex min-h-9 items-center gap-1.5 px-2 py-1">
                <span className="min-w-0 flex-1 break-words text-[11px] font-medium leading-tight">
                  {screen.name}
                  {isOff && <span className="block font-normal text-destructive">{t("noPictureShort")}</span>}
                </span>
                {picture !== null && <Check className={cn("size-3.5 shrink-0", TONES.done.text)} aria-label={t("saved")} />}
                {!disabled && capture && (picture !== null || isOff) && (
                  <button
                    type="button"
                    onClick={() => void take([screen])}
                    disabled={blocked}
                    aria-label={t("retake", { name: screen.name })}
                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {off.length > 0 && !disabled && (
        <p role="status" className="text-xs text-destructive">
          {t("screensOff", { names: off.map((screen) => screen.name).join(", ") })}
        </p>
      )}
    </div>
  );
}
