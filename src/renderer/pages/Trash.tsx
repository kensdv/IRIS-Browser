import React from "react";
import { EmptyState } from "../components/ui";
import { Trash } from "lucide-react";

export function Trash() {
  return (
    <EmptyState
      title="Trash is empty"
      description="Deleted profiles and templates appear here."
    />
  );
}
