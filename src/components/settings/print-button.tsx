"use client";

import { Button } from "@/components/ui/button";

export function PrintButton() {
  return <Button type="button" onClick={() => window.print()} className="h-10 px-4 print:hidden">Print receipt</Button>;
}
