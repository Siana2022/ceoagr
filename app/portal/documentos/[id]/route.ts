import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/modules/portal/session";
import { portalDocumentPath } from "@/lib/modules/portal/queries";

// Short-lived signed URL, issued only for documents this client may open.
export async function GET(req: Request, ctx: RouteContext<"/portal/documentos/[id]">) {
  const { id } = await ctx.params;
  const session = await getPortalSession();
  if (!session) return NextResponse.redirect(new URL("/portal/entrar", req.url));
  const doc = z.uuid().safeParse(id).success ? await portalDocumentPath(session, id) : null;
  if (!doc) return new NextResponse("No encontrado", { status: 404 });
  const download = new URL(req.url).searchParams.has("descargar");
  const { data } = await createAdminClient().storage.from("documents").createSignedUrl(doc.path, 60, download ? { download: doc.name } : undefined);
  if (!data) return new NextResponse("No encontrado", { status: 404 });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "no-store" } });
}
