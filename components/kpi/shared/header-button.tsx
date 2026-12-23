"use client";

import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * An icon in the page header with no border and no words, like the page guide button on
 * the dashboards and Screens. Its name shows on hover, and a phone gets a 44px target.
 */
export function HeaderButton({ label, className, ...props }: { label: string } & Omit<ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          className={cn("size-11 shrink-0 rounded-lg text-muted-foreground hover:bg-foreground/8 hover:text-foreground aria-disabled:cursor-default [&_svg]:size-4.5", className)}
          {...props}
        />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
