export function FamilyMessage({ message }: { message: string }) {
  return (
    <aside className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm leading-relaxed">
      <p className="mb-1 font-semibold text-[var(--accent)]">Para ti, papi</p>
      <p>{message}</p>
    </aside>
  );
}
