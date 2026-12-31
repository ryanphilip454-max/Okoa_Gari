"use client";

import { PrinterIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/Button";

export function PrintButton({
  label = "Print receipt",
  fullWidth = false,
}: {
  label?: string;
  fullWidth?: boolean;
}) {
  return (
    <Button
      type="button"
      leadingIcon={PrinterIcon}
      fullWidth={fullWidth}
      onClick={() => window.print()}
    >
      {label}
    </Button>
  );
}
