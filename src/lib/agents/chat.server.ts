import { EventType } from "@ag-ui/core";
import type { z } from "zod";
import { clientChoiceCard, decisionCard, finalCard, finalLists, matchClients, summaryCard, uploadCard, type A2uiMessage } from "@/lib/a2ui";
import type { Tables } from "@/integrations/supabase/types";
import { DOC_SELECT, must, toDoc, type Client, type DocStatus } from "@/lib/receipts";
import type { agentDatabase } from "./database.server";
import { CHAT_MODEL, groqJson } from "./groq.server";
import { ChatIntent, TaskIntent, type RunBody } from "./schemas";
import type { Emit } from "./verifier.server";

// Chat: the text model only understands the request and writes the reply. The steps below are run by code,
// and a run never waits for the human: it sends a card, saves the step in chat_tasks and ends.

type Task = Tables<"chat_tasks">;
type Intent = z.infer<typeof TaskIntent>;
export type ChatDeps = {
  db: Awaited<ReturnType<typeof agentDatabase>>;
  emit: Emit;
  onWait: () => void;
  setStatus: (documentId: string, status: DocStatus) => Promise<void>;
  /** The existing process flow (read, code checks, judgement). */
  processDocs: (ids: string[]) => Promise<void>;
  /** The existing approval answer. */
  answerApproval: (raw: unknown) => Promise<void>;
};

const INTENT_PROMPT = `Ești asistentul unui contabil în aplicația TERMEN. Înțelegi cererea și răspunzi scurt, în română. Răspunde DOAR cu JSON:
{"intent":"upload"|"process"|"full"|"summary"|"explain"|"other","client_name":string|null,"flag_id":string|null,"reply":string}
- upload: vrea să încarce bonuri pentru un client.
- process: vrea verificarea sau procesarea bonurilor unui client, fără aprobare sau export.
- full: vrea verificarea bonurilor și apoi aprobare sau export SAGA.
- summary: vrea situația sau rezumatul unui client.
- explain: întreabă despre o semnalare; alege flag_id din lista "flags" și explică în reply, pe înțelesul unui om fără pregătire contabilă, în cel mult trei propoziții, ce înseamnă și ce e de făcut.
- other: orice altceva; reply spune pe scurt ce poți face (încărcare, verificare, export, rezumat, explicarea unei semnalări).
- client_name: numele clientului așa cum apare în cerere, fără să îl completezi; null dacă lipsește.
- reply: o singură propoziție scurtă (cel mult 15 cuvinte), prietenoasă, la persoana întâi, adresată cu „tu”, în cuvinte simple, fără termeni tehnici. Exemplu: „Sigur, verific acum bonurile de la Construcții Nord.”
- Aplicația lucrează mereu cu toate bonurile clientului. Dacă cererea se referă doar la o parte din ele (de exemplu „primele 3”), spune că verifici toate bonurile clientului și că alegerea se face la final, pe card.
- Nu spune că ai aprobat, exportat, șters sau modificat ceva: pașii îi execută aplicația, iar aprobarea și exportul le face doar contabilul, prin click.`;

export async function runChat(deps: ChatDeps, props: Pick<z.infer<typeof RunBody>["forwardedProps"], "text" | "userAction">) {
  const { db, emit } = deps;
  const reply = (text: string) => emit({ type: EventType.CUSTOM, name: "chat", value: { text } });
  const card = (kind: string, make: (surfaceId: string) => A2uiMessage[]) =>
    emit({ type: EventType.CUSTOM, name: "a2ui", value: make(`${kind}-${crypto.randomUUID().slice(0, 8)}`) });
  const loadClients = async () => (must(await db.from("clients").select("*").order("cui")) ?? []) as Client[];
  const docsOf = async (clientId: string) =>
    (must(await db.from("documents").select(DOC_SELECT).eq("client_id", clientId).order("created_at")) ?? []).map(toDoc);
  const setStep = async (task: Task, step: string, pending: string | null = null) =>
    must(await db.from("chat_tasks").update({ step, pending_document_id: pending }).eq("id", task.id));

  /** Continues a task from its saved step until a human is needed or it is done. */
  const advance = async (task: Task, client: Client) => {
    if (task.step === "processing") {
      const waiting =
        must(await db.from("documents").select("id").eq("client_id", client.id).eq("status", "processing").order("created_at")) ?? [];
      await deps.processDocs(waiting.map((d) => d.id));
    }
    const docs = await docsOf(client.id);
    // An upload request ends with the summary, which lists the decisions still waiting.
    const pending = task.goal === "upload" ? undefined : docs.find((d) => d.status === "needs_decision");
    const { ok, critical } = finalLists(docs);
    if (pending) {
      await setStep(task, "awaiting_decision", pending.id);
      card("decision", (id) => decisionCard(id, pending));
    } else if (task.goal === "full" && ok.length + critical.length) {
      await setStep(task, "awaiting_final");
      card("final", (id) => finalCard(id, client, docs));
    } else {
      await setStep(task, "done");
      card("summary", (id) => summaryCard(id, client, docs));
    }
  };

  const begin = async (intent: Intent, client: Client) => {
    if (intent === "summary") {
      const docs = await docsOf(client.id);
      return card("summary", (id) => summaryCard(id, client, docs));
    }
    // Only one active task at a time: a new request closes the previous one.
    must(await db.from("chat_tasks").update({ step: "done", pending_document_id: null }).neq("step", "done"));
    const task = must(
      await db
        .from("chat_tasks")
        .insert({ client_id: client.id, goal: intent, step: intent === "upload" ? "awaiting_upload" : "processing" })
        .select()
        .single(),
    );
    if (!task) throw new Error("Chat task not created");
    if (intent === "upload") card("upload", (id) => uploadCard(id, client));
    else await advance(task, client);
  };

  const clients = await loadClients();

  if (props.userAction) {
    const { action, context } = props.userAction;
    if (action === "choose_client") {
      const client = clients.find((c) => c.id === context["client_id"]);
      const intent = TaskIntent.safeParse(context["intent"]);
      if (client && intent.success) return begin(intent.data, client);
    }
    // The step and the receipt come from chat_tasks, not from the card, so a card still works after a reload.
    const task = must(await db.from("chat_tasks").select("*").neq("step", "done").maybeSingle());
    const client = clients.find((c) => c.id === task?.client_id);
    if (task && client) {
      if (action === "uploaded" && task.step === "awaiting_upload") {
        await setStep(task, "processing");
        return advance({ ...task, step: "processing" }, client);
      }
      if (action === "decide" && task.step === "awaiting_decision" && task.pending_document_id) {
        await deps.answerApproval({ document_id: task.pending_document_id, answer: context["answer"], note: null });
        return advance(task, client);
      }
      if (action === "approve_export" && task.step === "awaiting_final") {
        // Approval happens only here, as the direct result of the accountant's click, for the receipts the card marked.
        const { ok, critical } = finalLists(await docsOf(client.id));
        const ids = [...ok, ...critical].filter((d) => context[d.id] === true).map((d) => d.id);
        for (const id of ids) await deps.setStatus(id, "approved");
        await setStep(task, "done");
        const ready = (await docsOf(client.id)).filter((d) => d.status === "approved").length;
        if (!ready) return reply("Nu a fost aprobat niciun bon, așa că nu am exportat nimic.");
        // The ZIP is built in the browser, exactly as on the Export screen.
        emit({ type: EventType.CUSTOM, name: "export", value: { client_id: client.id } });
        return reply(`Gata! Am aprobat ${ids.length} bonuri, cum ai cerut. Exportul SAGA cu ${ready} bonuri se descarcă acum.`);
      }
    }
    return reply("Cardul acesta nu mai este activ. Scrie-mi din nou ce dorești.");
  }

  if (!props.text) return;
  const flags = clients.length
    ? (must(await db.from("documents").select(DOC_SELECT).order("created_at")) ?? []).map(toDoc).flatMap((d) =>
        d.flags
          .filter((f) => f.status === "open")
          .map((f) => ({
            id: f.id,
            code: f.code,
            client: clients.find((c) => c.id === d.client_id)?.name,
            supplier: d.receipt_data?.supplier_name,
            explanation: f.explanation,
            suggested_action: f.suggested_action,
          })),
      )
    : [];
  const out = ChatIntent.parse(
    await groqJson(
      CHAT_MODEL,
      [
        { role: "system", content: INTENT_PROMPT },
        { role: "user", content: JSON.stringify({ request: props.text, clients: clients.map((c) => c.name), flags: flags.slice(0, 30) }) },
      ],
      deps.onWait,
    ),
  );
  const intent = TaskIntent.safeParse(out.intent);
  if (!intent.success) return reply(out.reply);
  const found = matchClients(clients, out.client_name);
  const client = found.length === 1 ? found[0] : undefined;
  if (!client) {
    return card("clients", (id) => clientChoiceCard(id, clients, intent.data));
  }
  reply(out.reply);
  await begin(intent.data, client);
}
