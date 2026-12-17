import { leavePortal } from "@/lib/modules/portal/actions";
import type { PortalSession } from "@/lib/modules/portal/session";

export function PortalHeader({ session }: { session: PortalSession }) {
  const { org, contact } = session;
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        {org.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={org.logo} alt={org.name} className="max-h-12 max-w-48 object-contain" />
        ) : (
          <span className="text-lg font-bold" style={{ color: org.color }}>{org.name}</span>
        )}
        <div className="flex items-center gap-4 text-sm">
          <span>{contact.name}</span>
          <form action={leavePortal}><button type="submit" className="link">Salir</button></form>
        </div>
      </div>
    </header>
  );
}
