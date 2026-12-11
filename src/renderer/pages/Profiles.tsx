import React from "react";
import { EmptyState } from "../components/ui";
import { Users } from "lucide-react";

export function Profiles() {
  return (
    <EmptyState
      title="No profiles yet"
      description="Create browser profiles with unique fingerprints."
      action={<button className="px-4 py-2 text-sm font-medium bg-iris-accent text-iris-text rounded-md hover:bg-iris-accent-hi transition-colors">
        Create Profile
      </button>}
    />
  );
}
