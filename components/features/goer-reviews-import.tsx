"use client";

import { useState, type DragEvent } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, ClipboardCheck, Loader2, UploadCloud } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useGoerReviewUpload } from "@/lib/hooks/use-goer-review-upload";
import type { GoerFileResult } from "@/lib/api/services/goer-reviews.service";
import { cn } from "@/lib/utils";

const PERCENT = 100;

function ResultRow({ result }: { result: GoerFileResult }) {
  const t = useTranslations("goerImport");

  if (result.status === "failed") {
    return (
      <TableRow>
        <TableCell>
          <Badge variant="destructive">{t("status.failed")}</Badge>
        </TableCell>
        <TableCell colSpan={5} className="whitespace-normal">
          <p className="break-all font-medium">{result.file}</p>
          <p className="text-sm text-destructive">{result.error}</p>
        </TableCell>
      </TableRow>
    );
  }

  const failedReview = result.rating.startsWith("FAIL");
  return (
    <TableRow>
      <TableCell>
        <Badge variant={result.status === "imported" ? "default" : "secondary"}>{t(`status.${result.status}`)}</Badge>
      </TableCell>
      <TableCell className="tabular-nums">{result.store_number}</TableCell>
      <TableCell className="tabular-nums">{result.review_date}</TableCell>
      <TableCell className="whitespace-normal">{result.form_name}</TableCell>
      <TableCell className="text-end tabular-nums">{result.score.toFixed(2)}%</TableCell>
      <TableCell
        className={cn(
          "font-medium",
          failedReview ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"
        )}
      >
        {result.rating}
      </TableCell>
    </TableRow>
  );
}

/** Export / Import → GOER Reviews: uploads the .xls reports the review site exports. */
export function GoerReviewsImport() {
  const t = useTranslations("goerImport");
  const { files, results, unknownStores, total, isUploading, choose, upload } = useGoerReviewUpload();
  const [isDragActive, setIsDragActive] = useState(false);

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    if (!isUploading) choose(Array.from(event.dataTransfer.files));
  };

  const count = (status: GoerFileResult["status"]) => results.filter((result) => result.status === status).length;
  const failedCount = count("failed");
  // What needs attention first.
  const sorted = [...results].sort((a, b) => Number(b.status === "failed") - Number(a.status === "failed"));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          className={cn(
            "flex flex-col items-center gap-3 rounded-lg border border-dashed p-6 text-center transition-colors",
            isDragActive && "border-primary bg-muted/50"
          )}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragActive(true);
          }}
          onDragLeave={() => setIsDragActive(false)}
          onDrop={onDrop}
        >
          <UploadCloud className="h-9 w-9 text-muted-foreground" />
          <p className="font-medium">{t("drop")}</p>
          <Input
            type="file"
            multiple
            accept=".xls"
            aria-label={t("choose")}
            className="max-w-xs"
            disabled={isUploading}
            onChange={(event) => {
              choose(Array.from(event.target.files ?? []));
              // So choosing the same files again still counts as a change.
              event.target.value = "";
            }}
          />
          <Button onClick={upload} disabled={files.length === 0 || isUploading}>
            {isUploading ? <Loader2 className="animate-spin" /> : <UploadCloud />}
            {isUploading ? t("importing", { done: results.length, total }) : t("import", { count: files.length })}
          </Button>
        </div>

        {isUploading && <Progress value={(results.length / total) * PERCENT} />}

        {results.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge>{t("summary.imported", { count: count("imported") })}</Badge>
              <Badge variant="secondary">{t("summary.updated", { count: count("updated") })}</Badge>
              {failedCount > 0 && (
                <Badge variant="destructive">{t("summary.failed", { count: failedCount })}</Badge>
              )}
            </div>
            {unknownStores.length > 0 && (
              <p className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {t("unknownStores", { stores: unknownStores.join(", ") })}
              </p>
            )}
            <div className="max-h-96 overflow-auto rounded-lg border [&_[data-slot=table-container]]:overflow-visible">
              <Table>
                <TableHeader className="sticky top-0 z-10 bg-card">
                  <TableRow>
                    <TableHead>{t("columns.result")}</TableHead>
                    <TableHead>{t("columns.store")}</TableHead>
                    <TableHead>{t("columns.date")}</TableHead>
                    <TableHead>{t("columns.form")}</TableHead>
                    <TableHead className="text-end">{t("columns.score")}</TableHead>
                    <TableHead>{t("columns.rating")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sorted.map((result, index) => (
                    <ResultRow key={`${result.file}-${index}`} result={result} />
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
