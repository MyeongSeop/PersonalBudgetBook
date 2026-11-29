import { db } from "@/lib/db";
import { BadRequest, handle, isMonth } from "@/lib/api";
import { getMonth } from "@/lib/queries";

// Everything the home and settings screens need for one month.
export const GET = handle(async (req: Request) => {
  const m = new URL(req.url).searchParams.get("m");
  if (!isMonth(m)) throw new BadRequest("월 형식이 올바르지 않아요");
  return getMonth(await db(), m);
});
