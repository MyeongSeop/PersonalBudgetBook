// The phone (MacroDroid) posts each payment SMS notification here as plain text.
// Claude reads the queue later through the MCP connector (list_inbox / process_inbox).
import { db } from "@/lib/db";
import { BadRequest, handle, secretOk } from "@/lib/api";

type Ctx = { params: Promise<{ secret: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  if (!secretOk((await ctx.params).secret)) return new Response("Not found", { status: 404 });
  const text = (await req.text()).trim();
  if (!text) throw new BadRequest("내용이 비어 있어요");
  if (text.length > 2000) throw new BadRequest("내용이 너무 길어요");
  const sql = await db();
  // Notifications get re-posted when they update; ignore the same text within 10 minutes.
  const rows = await sql.query(
    `INSERT INTO inbox (body) SELECT $1::text
     WHERE NOT EXISTS (SELECT 1 FROM inbox WHERE body = $1 AND received_at > now() - interval '10 minutes')
     RETURNING id`,
    [text],
  );
  return { ok: true, queued: rows.length > 0 };
});
