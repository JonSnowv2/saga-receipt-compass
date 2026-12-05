import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { runCodeChecks } from "./checks";
import { baseStatus, DOC_SELECT, must, toDoc, type Client, type Doc, type DocStatus, type Flag, type Invoice, type Line, type ProfileVersion, type Receipt } from "./receipts";

const BUCKET = "receipts";

export const loadClients = async () => must(await supabase.from("clients").select("*").order("cui")) as Client[];
export const loadDocs = async () =>
  (must(await supabase.from("documents").select(DOC_SELECT).order("created_at")) ?? []).map(toDoc);

export const clientsQuery = queryOptions({ queryKey: ["clients"], queryFn: loadClients });
export const docsQuery = queryOptions({ queryKey: ["documents"], queryFn: loadDocs });

export const versionsQuery = queryOptions({
  queryKey: ["profile_versions"],
  queryFn: async () =>
    must(
      await supabase.from("client_profile_versions").select("*").order("created_at", { ascending: false }),
    ) as ProfileVersion[],
});

export const invoicesQuery = queryOptions({
  queryKey: ["invoices"],
  queryFn: async () => must(await supabase.from("invoices").select("*").order("issue_date")) as Invoice[],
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
  const row = must(
    await supabase.from("documents").insert({ client_id: clientId, file_path: path, demo_key: demoKey }).select("id").single(),
  );
  if (!row) throw new Error("Document not created");
  return row.id;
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
  await runCodeChecks(supabase, doc.id);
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

/** Demo reset: removes every receipt (its read data and flags go with it), chat task and stored image, and puts each client back on its seed profile. Clients and invoices stay. */
export async function resetDemo() {
  const all = "00000000-0000-0000-0000-000000000000";
  const clients = must(await supabase.from("clients").select("id")) ?? [];
  for (const { id } of clients) {
    // Images are stored as <client id>/<file>; list until the folder is empty.
    for (;;) {
      const files = must(await supabase.storage.from(BUCKET).list(id, { limit: 100 })) ?? [];
      if (!files.length) break;
      must(await supabase.storage.from(BUCKET).remove(files.map((f) => `${id}/${f.name}`)));
    }
  }
  must(await supabase.from("chat_tasks").delete().neq("id", all));
  must(await supabase.from("documents").delete().neq("id", all));
  const seeds = must(await supabase.from("client_profile_versions").select("client_id, profile").eq("source", "seed")) ?? [];
  for (const seed of seeds)
    must(await supabase.from("clients").update({ client_profile: seed.profile }).eq("id", seed.client_id));
  must(await supabase.from("client_profile_versions").delete().neq("source", "seed"));
}
