"use client";

import { useRef, useState, type ElementType, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const TOOLTIP_DELAY_MS = 300;

interface OverflowTextProps {
  children: ReactNode;
  className?: string;
  as?: "span" | "p" | "dd";
  /** Text shown in the tooltip; defaults to the children when they are a plain string. */
  fullText?: string;
}

/**
 * Single-line text that shows its full content in a tooltip, but only when it is
 * actually cut off with an ellipsis. Pass the truncating classes through `className`.
 */
export function OverflowText({ children, className, as = "span", fullText }: OverflowTextProps) {
  // span, p and dd all share the same measuring API; p is the type the polymorphic tag resolves to.
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const Tag: ElementType = as;
  const content = fullText ?? (typeof children === "string" ? children : undefined);

  function handleOpenChange(next: boolean) {
    const el = ref.current;
    const isCut = el !== null && el.scrollWidth > el.clientWidth;
    setOpen(next && isCut);
  }

  if (!content) {
    return (
      <Tag ref={ref} className={className}>
        {children}
      </Tag>
    );
  }

  return (
    <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
      <Tooltip open={open} onOpenChange={handleOpenChange}>
        <TooltipTrigger asChild>
          <Tag ref={ref} className={className}>
            {children}
          </Tag>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs break-words text-xs">{content}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
