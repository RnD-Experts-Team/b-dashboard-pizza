"use client";

import { useRef, useState } from "react";
import { FileText, Film, ImagePlus, Loader2, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { IMAGE_PROOF_TYPES } from "@/lib/perfect-day/constants";
import { ACTION_ICON } from "@/lib/perfect-day/icons";
import type { StepDraft } from "@/lib/perfect-day/draft";
import type { TileChoice } from "@/lib/perfect-day/capture";
import type { Attachment, CameraTile, Proof, ProofKind, Step } from "@/types/perfect-day.types";
import { useCaptureApi } from "./capture-context";
import type { Pace } from "./use-step-autosave";
import { OverflowText } from "./overflow-text";
import { PASTE_AREA, PasteHint } from "./paste-hint";
import { usePasteFiles } from "./use-paste-files";
import { cn } from "@/lib/utils";

const SnapIcon = ACTION_ICON.snap;
const AttachIcon = ACTION_ICON.attach;

const BYTES_PER_MB = 1_048_576;
/** Data refuses a proof or an attachment larger than this. */
const MAX_PROOF_MB = 50;
const MAX_PROOF_BYTES = MAX_PROOF_MB * BYTES_PER_MB;

/** What a note attachment may be: the types Data accepts. */
const ATTACHMENT_ACCEPT = "image/*,video/*,application/pdf";
/** What a video or file step takes. */
const UPLOAD_ACCEPT = { video: "video/*", file: ATTACHMENT_ACCEPT } as const;

const kindOfFile = (file: File): ProofKind => {
  if (file.type.startsWith("image/")) return "photo";
  if (file.type.startsWith("video/")) return "video";
  return "file";
};

// Characters a file name should not carry: ":" and "." of an ISO time become "-".
// Tester: https://regex101.com/?flavor=javascript&regex=%5B%3A.%5D&testString=2026-12-03T10%3A32%3A00.000Z
const FILE_NAME_UNSAFE = /[:.]/g;

let proofCounter = 0;
const nextKey = (): string => `proof-${(proofCounter += 1)}`;

const isImage = (mime: string | null | undefined): boolean => !!mime && mime.startsWith("image/");
const isVideo = (mime: string | null | undefined): boolean => !!mime && mime.startsWith("video/");

/** What a file that is not a picture looks like: a film strip for a video, a page for the rest. */
function FileIcon({ mime, className }: { mime: string | null | undefined; className: string }) {
  const Icon = isVideo(mime) ? Film : FileText;
  return <Icon className={className} aria-hidden="true" />;
}

function Thumb({
  src,
  mime,
  label,
  onRemove,
  removeLabel,
  disabled,
  locked,
  flash,
}: {
  src: string;
  mime: string | null | undefined;
  label: string;
  onRemove?: () => void;
  removeLabel: string;
  disabled?: boolean;
  /** A save is out: the button stays, but waits. */
  locked?: boolean;
  /** Just captured or pasted: a white flash fades off the thumbnail. */
  flash?: boolean;
}) {
  return (
    <li className="group relative">
      <a
        href={src}
        target="_blank"
        rel="noreferrer noopener"
        title={label}
        className="flex h-14 w-20 items-center justify-center overflow-hidden rounded-md border border-border bg-muted"
      >
        {isImage(mime) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={label} className="h-full w-full object-cover" />
        ) : (
          <FileIcon mime={mime} className="size-4 text-muted-foreground" />
        )}
      </a>
      {flash && (
        // 120 ms white flash that fades out and stays gone; left out when the person asked for less motion.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-md bg-white animate-out fade-out-0 fill-mode-forwards duration-120 motion-reduce:hidden"
        />
      )}
      {onRemove && !disabled && (
        <button
          type="button"
          onClick={onRemove}
          disabled={locked}
          aria-label={removeLabel}
          className="absolute -end-1.5 -top-1.5 flex size-4 items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
        >
          <X className="size-2.5" aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

interface ProofFieldProps {
  step: Step;
  draft: StepDraft;
  /** Every change to the proofs saves at once. */
  onChange: (patch: Partial<StepDraft>, pace?: Pace) => void;
  /** Saved proofs of the step's current result. */
  savedProofs: Proof[];
  disabled?: boolean;
  /** A save is out: the proofs cannot change until it answers. */
  locked?: boolean;
}

/**
 * The step's proof. An image step (camera, photo, camera_or_photo) takes a camera screenshot
 * or an attached image, the same proof either way; video and file steps take an upload.
 * Thumbnails of everything added sit in the same row, each with a remove button.
 */
export function ProofField({ step, draft, onChange, savedProofs, disabled, locked }: ProofFieldProps) {
  const t = useTranslations("perfectDay.proof");
  const capture = useCaptureApi();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [tiles, setTiles] = useState<TileChoice[] | null>(null);
  /** The thumbnail of the latest capture or paste, which flashes once. */
  const [flashKey, setFlashKey] = useState<string | null>(null);

  const takesProof = step.proof_type !== "none";
  const isImageStep = IMAGE_PROOF_TYPES.includes(step.proof_type);
  const accept = isImageStep ? "image/*" : (UPLOAD_ACCEPT[step.proof_type as keyof typeof UPLOAD_ACCEPT] ?? "");
  const areaRef = usePasteFiles<HTMLDivElement>({
    accept,
    disabled: disabled || !takesProof,
    locked,
    onFiles: (files) => setFlashKey(onFiles(files)),
    onNothing: () => setMessage(t(isImageStep ? "pasteNoPicture" : "pasteNoFile")),
  });

  if (!takesProof) return null;

  const kept = savedProofs.filter((proof) => draft.keepProofIds.includes(proof.id));
  // Every screen, but the store's screens are not known: any one will do.
  const wantedTile: CameraTile | null = step.camera_tile === "all" ? "any" : step.camera_tile;
  const screenshotLabel = wantedTile && wantedTile !== "any" ? t("screenshotTile", { tile: t(`tiles.${wantedTile}`) }) : t("screenshot");

  /** One proof only: a new one replaces what is there. */
  function attach(items: StepDraft["newProofs"]) {
    if (step.proof_multiple) {
      onChange({ newProofs: [...draft.newProofs, ...items] }, "now");
      return;
    }
    onChange({ newProofs: items.slice(-1), keepProofIds: [] }, "now");
  }

  /** Answers the key of the last one added, or null when nothing was. */
  function onFiles(list: File[]): string | null {
    setMessage(null);
    if (list.length === 0) return null;
    if (list.some((file) => file.size > MAX_PROOF_BYTES)) {
      setMessage(t("tooBig", { mb: MAX_PROOF_MB }));
      return null;
    }
    const added = list.map((file) => ({
      key: nextKey(),
      file,
      kind: kindOfFile(file),
      tile: null,
      capturedAt: new Date(file.lastModified).toISOString(),
      previewUrl: URL.createObjectURL(file),
    }));
    attach(added);
    if (inputRef.current) inputRef.current.value = "";
    return added[added.length - 1].key;
  }

  const takeScreenshot = async (pickedRoom?: string) => {
    setMessage(null);
    setTiles(null);
    if (!capture) {
      setMessage(t("needScreens"));
      return;
    }
    const wanted = wantedTile ?? "any";
    let room = pickedRoom;
    if (wanted === "any" && !room) {
      const choices = capture.listTiles();
      if (choices.length === 0) {
        setMessage(t("noTile"));
        return;
      }
      if (choices.length > 1) {
        setTiles(choices);
        return;
      }
      room = choices[0]?.room;
    }
    setBusy(true);
    const result = await capture.capture(wanted, room);
    setBusy(false);
    if (!result.ok) {
      const failure = { "no-tile": t("noTile"), "no-frame": t("noPicture"), failed: t("captureFailed") };
      setMessage(failure[result.reason]);
      return;
    }
    const captureKey = nextKey();
    setFlashKey(captureKey);
    attach([
      {
        key: captureKey,
        file: result.blob,
        kind: "camera",
        tile: result.tile,
        capturedAt: result.capturedAt,
        fileName: `${result.tile}-${result.capturedAt.replace(FILE_NAME_UNSAFE, "-")}.jpg`,
        previewUrl: URL.createObjectURL(result.blob),
      },
    ]);
  };

  const screenshotButton = (
    // The label is never cut: when the two buttons do not fit side by side the second wraps onto its own row.
    <Button type="button" variant="outline" size="sm" className="h-9 gap-2 px-3 text-xs" disabled={busy || locked} onClick={() => void takeScreenshot()}>
      {busy ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : <SnapIcon className="size-3.5 shrink-0" aria-hidden="true" />}
      {screenshotLabel}
    </Button>
  );
  // Without live tiles (the Perfect Day page) attaching is the main way, so it comes first and stands out.
  const attachButton = (
    <Button
      type="button"
      variant={capture ? "outline" : "secondary"}
      size="sm"
      className="h-9 gap-2 px-3 text-xs"
      disabled={locked}
      onClick={() => inputRef.current?.click()}
    >
      {isImageStep ? <ImagePlus className="size-3.5 shrink-0" aria-hidden="true" /> : <Upload className="size-3.5 shrink-0" aria-hidden="true" />}
      {isImageStep ? t("attachImage") : t("upload")}
    </Button>
  );

  return (
    <div ref={areaRef} className={cn("space-y-2", !disabled && PASTE_AREA)}>
      {/* Screenshot and attach share a row while they fit and wrap onto their own rows when they do not (the 400 px panel). */}
      <div className="flex flex-wrap items-center gap-2">
        {!disabled && (
          <>
            {isImageStep && capture && screenshotButton}
            {attachButton}
            {isImageStep && !capture && screenshotButton}
            {/* No `capture` attribute: a phone offers its camera as well as its gallery. */}
            <input
              ref={inputRef}
              type="file"
              accept={accept}
              multiple={step.proof_multiple}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => onFiles(Array.from(e.target.files ?? []))}
            />
          </>
        )}
        {(kept.length > 0 || draft.newProofs.length > 0) && (
          <ul className="flex flex-wrap items-center gap-2" aria-label={t("attached")}>
            {kept.map((proof) => (
              <Thumb
                key={`saved-${proof.id}`}
                src={proof.url}
                mime={proof.mime_type}
                label={t("saved")}
                removeLabel={t("remove")}
                disabled={disabled}
                locked={locked}
                onRemove={() => onChange({ keepProofIds: draft.keepProofIds.filter((id) => id !== proof.id) }, "now")}
              />
            ))}
            {draft.newProofs.map((proof) => (
              <Thumb
                key={proof.key}
                src={proof.previewUrl}
                mime={proof.file.type}
                label={t("new")}
                removeLabel={t("remove")}
                disabled={disabled}
                locked={locked}
                flash={proof.key === flashKey}
                onRemove={() => onChange({ newProofs: draft.newProofs.filter((p) => p.key !== proof.key) }, "now")}
              />
            ))}
          </ul>
        )}
      </div>
      {!disabled && <PasteHint />}

      {tiles && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("pickCamera")}>
          <span className="text-[11px] text-muted-foreground">{t("pickCamera")}</span>
          {tiles.map((tile) => (
            <Button key={tile.room} type="button" variant="secondary" size="sm" className="h-6 px-2 text-[11px]" disabled={locked} onClick={() => void takeScreenshot(tile.room)}>
              {tile.name}
            </Button>
          ))}
        </div>
      )}

      {message && (
        <p role="status" className="text-[11px] text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  );
}

function FileChip({
  src,
  mime,
  name,
  onRemove,
  removeLabel,
  locked,
}: {
  src: string;
  mime: string | null | undefined;
  name: string;
  onRemove?: () => void;
  removeLabel: string;
  locked?: boolean;
}) {
  return (
    <li className="relative">
      <a
        href={src}
        target="_blank"
        rel="noreferrer noopener"
        title={name}
        className="flex max-w-44 items-center gap-1.5 rounded-md border border-border bg-muted/50 py-0.5 ps-0.5 pe-5 text-[11px] hover:bg-muted"
      >
        {isImage(mime) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="size-5 shrink-0 rounded object-cover" />
        ) : (
          <FileIcon mime={mime} className="mx-0.5 size-4 shrink-0 text-muted-foreground" />
        )}
        <OverflowText className="truncate">{name}</OverflowText>
      </a>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          disabled={locked}
          aria-label={removeLabel}
          className="absolute end-1 top-1/2 flex size-3.5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
        >
          <X className="size-2.5" aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

interface AttachmentFieldProps {
  draft: StepDraft;
  /** Every change to the attachments saves at once. */
  onChange: (patch: Partial<StepDraft>, pace?: Pace) => void;
  /** Saved attachments of the step's current result. */
  saved: Attachment[];
  disabled?: boolean;
  /** A save is out: the attachments cannot change until it answers. */
  locked?: boolean;
}

/** Files attached to a step's note (any step, whatever its proof): chips with a remove button, and "Attach file". Never proof. */
export function AttachmentField({ draft, onChange, saved, disabled, locked }: AttachmentFieldProps) {
  const t = useTranslations("perfectDay.proof");
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const kept = saved.filter((attachment) => draft.keepAttachmentIds.includes(attachment.id));
  const hasAny = kept.length > 0 || draft.newAttachments.length > 0;
  const areaRef = usePasteFiles<HTMLDivElement>({ accept: ATTACHMENT_ACCEPT, disabled, locked, onFiles, onNothing: () => setMessage(t("pasteNoFile")) });
  if (disabled && !hasAny) return null;

  function onFiles(list: File[]) {
    setMessage(null);
    if (list.length === 0) return;
    if (list.some((file) => file.size > MAX_PROOF_BYTES)) {
      setMessage(t("tooBig", { mb: MAX_PROOF_MB }));
      return;
    }
    onChange(
      {
        newAttachments: [...draft.newAttachments, ...list.map((file) => ({ key: nextKey(), file, previewUrl: URL.createObjectURL(file) }))],
      },
      "now",
    );
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div ref={areaRef} className={cn("space-y-1", !disabled && [PASTE_AREA, "px-2.5 py-1.5"])}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {hasAny && (
          <ul className="flex flex-wrap items-center gap-1.5" aria-label={t("attachedFiles")}>
            {kept.map((attachment) => (
              <FileChip
                key={`saved-${attachment.id}`}
                src={attachment.url}
                mime={attachment.mime_type}
                name={attachment.original_name ?? t("file")}
                removeLabel={t("remove")}
                locked={locked}
                onRemove={disabled ? undefined : () => onChange({ keepAttachmentIds: draft.keepAttachmentIds.filter((id) => id !== attachment.id) }, "now")}
              />
            ))}
            {draft.newAttachments.map((attachment) => (
              <FileChip
                key={attachment.key}
                src={attachment.previewUrl}
                mime={attachment.file.type}
                name={attachment.file.name}
                removeLabel={t("remove")}
                locked={locked}
                onRemove={disabled ? undefined : () => onChange({ newAttachments: draft.newAttachments.filter((a) => a.key !== attachment.key) }, "now")}
              />
            ))}
          </ul>
        )}
        {!disabled && (
          <>
            <button
              type="button"
              disabled={locked}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:pointer-events-none disabled:opacity-50"
            >
              <AttachIcon className="size-3" aria-hidden="true" />
              {t("attachFile")}
            </button>
            <PasteHint />
            <input
              ref={inputRef}
              type="file"
              accept={ATTACHMENT_ACCEPT}
              multiple
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => onFiles(Array.from(e.target.files ?? []))}
            />
          </>
        )}
      </div>
      {message && (
        <p role="status" className="text-[11px] text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  );
}
