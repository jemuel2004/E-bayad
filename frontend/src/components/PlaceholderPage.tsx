import { EmptyState } from "./EmptyState";

export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-slate-900">{title}</h1>
      <EmptyState title="Coming soon" description={description} />
    </div>
  );
}
