import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Portal de clientes",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return <div className="flex min-h-screen flex-1 flex-col bg-slate-50">{children}</div>;
}
