// Browser-side fetch helper: returns parsed JSON or throws the server's Korean error message.
export async function api<T = unknown>(url: string, method = "GET", data?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: data ? { "Content-Type": "application/json" } : undefined,
      body: data ? JSON.stringify(data) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new Error("네트워크 연결을 확인해 주세요");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "요청에 실패했어요");
  return json as T;
}
