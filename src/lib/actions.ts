// The accountant's actions on a receipt, implemented once: the screens call them through `data.ts`,
// the chat applies them on a card click. The caller passes its own database client.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { baseStatus, must, type Doc, type DocStatus, type Flag } from "./receipts";

type Db = SupabaseClient<Database>;

export async function setStatus(db: Db, ids: string[], status: DocStatus) {
  if (ids.length) must(await db.from("documents").update({ status }).in("id", ids));
}

export async function deleteDoc(db: Db, doc: Pick<Doc, "id" | "file_path">) {
  must(await db.storage.from("receipts").remove([doc.file_path]));
  must(await db.from("documents").delete().eq("id", doc.id));
}

export async function updateFlag(db: Db, doc: Doc, flag: Flag, patch: Pick<Flag, "status" | "resolved_by" | "note">) {
  must(await db.from("flags").update(patch).eq("id", flag.id));
  if (doc.status === "ok" || doc.status === "flagged") {
    const flags = doc.flags.map((f) => (f.id === flag.id ? { ...f, ...patch } : f));
    await setStatus(db, [doc.id], baseStatus(flags));
  }
}
