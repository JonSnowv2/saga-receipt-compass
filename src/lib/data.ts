import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { runCodeChecks } from "./checks";
import { baseStatus, type Client, type Doc, type DocStatus, type Flag, type Line, type ProfileVersion, type Receipt } from "./receipts";

const BUCKET = "receipts";
const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

export const clientsQuery = queryOptions({
  queryKey: ["clients"],
  queryFn: async () => must(await supabase.from("clients").select("*").order("cui")) as Client[],
});

export const docsQuery = queryOptions({
  queryKey: ["documents"],
  queryFn: async () => {
    const rows = must(
      await supabase.from("documents").select("*, receipt_data(*), flags(*)").order("created_at"),
    ) as unknown as (Omit<Doc, "receipt_data"> & { receipt_data: Receipt | Receipt[] | null })[];
    return rows.map((d): Doc => ({
      ...d,
      receipt_data: Array.isArray(d.receipt_data) ? (d.receipt_data[0] ?? null) : d.receipt_data,
    }));
  },
});

export const versionsQuery = queryOptions({
  queryKey: ["profile_versions"],
  queryFn: async () =>
    must(
      await supabase.from("client_profile_versions").select("*").order("created_at", { ascending: false }),
    ) as ProfileVersion[],
});

/** Temporary link to a receipt image (5 minutes). */
export const signedUrlQuery = (path: string) =>
  queryOptions({
    queryKey: ["signed-url", path],
    staleTime: 240_000,
    queryFn: async () => {
      const data = must(await supabase.storage.from(BUCKET).createSignedUrl(path, 300));
      if (!data) throw new Error("No signed URL returned");
      return data.signedUrl;
    },
  });

export async function uploadReceipt(clientId: string, file: Blob, demoKey: string | null) {
  const ext = file.type === "image/jpeg" ? "jpg" : "png";
  const path = `${clientId}/${crypto.randomUUID()}.${ext}`;
  must(await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type }));
  must(await supabase.from("documents").insert({ client_id: clientId, file_path: path, demo_key: demoKey }));
}

export async function setStatus(ids: string[], status: DocStatus) {
  if (ids.length) must(await supabase.from("documents").update({ status }).in("id", ids));
}

export async function deleteDoc(doc: Doc) {
  must(await supabase.storage.from(BUCKET).remove([doc.file_path]));
  must(await supabase.from("documents").delete().eq("id", doc.id));
}

export async function saveReceiptFields(doc: Doc, patch: Partial<Receipt>) {
  const fields = Object.keys(patch);
  if (!doc.receipt_data || !fields.length) return;
  const human_edited_fields = [...new Set([...doc.receipt_data.human_edited_fields, ...fields])];
  const { lines: _lines, ...rest } = patch;
  must(await supabase.from("receipt_data").update({ ...rest, human_edited_fields }).eq("document_id", doc.id));
  await runCodeChecks(doc.id);
}

export async function saveLines(documentId: string, lines: Line[]) {
  must(
    await supabase.from("receipt_data").update({ lines: lines as unknown as NonNullable<Json> }).eq("document_id", documentId),
  );
}

export async function updateFlag(doc: Doc, flag: Flag, patch: Pick<Flag, "status" | "resolved_by" | "note">) {
  must(await supabase.from("flags").update(patch).eq("id", flag.id));
  if (doc.status === "ok" || doc.status === "flagged") {
    const flags = doc.flags.map((f) => (f.id === flag.id ? { ...f, ...patch } : f));
    await setStatus([doc.id], baseStatus(flags));
  }
}

export async function saveProfile(clientId: string, profile: string, note: string | null = null) {
  must(await supabase.from("clients").update({ client_profile: profile }).eq("id", clientId));
  must(
    await supabase.from("client_profile_versions").insert({ client_id: clientId, profile, source: "human", note }),
  );
}
