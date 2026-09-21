import type { ReactNode } from "react";

interface TopbarProps {
  heading: string;
  right?: ReactNode;
}

export function Topbar({ heading, right }: TopbarProps) {
  return (
    <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
      <h1 className="text-lg font-semibold text-slate-800">{heading}</h1>
      {right}
    </header>
  );
}
