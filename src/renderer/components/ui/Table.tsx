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
      <table className="w-full text-sm text-left">
        <thead>
          <tr className="border-b border-iris-border">
            {columns.map((column) => (
              <th
                key={column.key}
                className="px-4 py-2 font-medium text-iris-text-dim bg-iris-bg-base"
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
              className="border-b border-iris-border hover:bg-iris-bg-hover transition-colors"
            >
              {columns.map((column) => (
                <td key={column.key} className="px-4 py-2 text-iris-text">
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
