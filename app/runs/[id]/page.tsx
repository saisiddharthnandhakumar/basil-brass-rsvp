import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getRunView } from "@/lib/runs";
import { RunDashboard } from "@/components/RunDashboard";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    const view = await getRunView(id);
    if (view) return { title: `${view.run.eventId} ${view.run.eventName} · Basil & Brass RSVP desk` };
  } catch {}
  return { title: "Event · Basil & Brass RSVP desk" };
}

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = await getRunView(id);
  if (!view) notFound();
  return <RunDashboard initial={view} />;
}
