import React from "react";
import { cn } from "../../lib/utils";

interface TableProps {
  columns: { key: string; label: string }[];
  data: Record<string, React.ReactNode>[];
  className?: string;
}

export function Table({ columns, data, className }: TableProps) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-iris-border bg-iris-bg-subtle">
            {columns.map((column) => (
              <th
                key={column.key}
                className="sticky top-0 z-10 whitespace-nowrap bg-iris-bg-subtle/95 px-3 py-2 text-[11px] font-medium uppercase tracking-[0.06em] text-iris-text-muted backdrop-blur-sm"
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, index) => (
            <tr
              key={index}
              className="group h-10 border-b border-iris-border transition-colors duration-150 last:border-b-0 hover:bg-iris-bg-hover"
            >
              {columns.map((column) => (
                <td key={column.key} className="px-3 py-2 align-middle text-iris-text">
                  {row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
