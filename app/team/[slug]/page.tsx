import { notFound, redirect } from "next/navigation";
import { getTeamMemberBySlug } from "@/lib/team-directory";

export const dynamic = "force-dynamic";

// Preserve shared links from before profiles opened on the Team page.
export default async function LegacyTeamProfile({ params }: { params: Promise<{ slug: string }> }) {
  const member = await getTeamMemberBySlug((await params).slug);
  if (!member) notFound();
  redirect(`/team#profile-${member.slug}`);
}
