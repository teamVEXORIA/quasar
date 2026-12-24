import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { WorkspaceShell } from "@/components/WorkspaceShell";

export default async function RecruiterLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, collegeName } = await requireWorkspaceSession();
  return (
    <WorkspaceShell role={session.role} userName={session.name} collegeName={collegeName}>
      {children}
    </WorkspaceShell>
  );
}
