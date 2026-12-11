import React from "react";
import { cn } from "../../lib/utils";

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export function Textarea({ label, error, className, ...props }: TextareaProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-xs font-medium text-iris-text-dim">
          {label}
        </label>
      )}
      <textarea
        className={cn(
          "w-full px-3 py-2 bg-iris-bg-base border border-iris-border rounded-md text-iris-text placeholder:text-iris-text-dim",
          "focus:outline-none focus:ring-2 focus:ring-iris-gold focus:border-transparent",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "resize-y min-h-[80px]",
          error && "border-iris-danger focus:ring-iris-danger",
          className
        )}
        {...props}
      />
      {error && (
        <span className="text-xs text-iris-danger">{error}</span>
      )}
    </div>
  );
}
