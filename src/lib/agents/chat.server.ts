import { EventType } from "@ag-ui/core";
import type { z } from "zod";
import { clientChoiceCard, decisionCard, finalCard, finalLists, flagCard, flagChoices, flagsToResolve, pickClient, summaryCard, uploadCard, type A2uiMessage } from "@/lib/a2ui";
import { deleteDoc, updateFlag } from "@/lib/actions";
import type { Tables } from "@/integrations/supabase/types";
import { DOC_SELECT, isReviewable, must, toDoc, type Client, type DocStatus } from "@/lib/receipts";
import type { agentDatabase } from "./database.server";
import { CHAT_MODEL, groqJson } from "./groq.server";
import { ChatIntent, FlagAnswer, TaskIntent, type RunBody } from "./schemas";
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
  /** The existing learning from a dismissal note. */
  learn: (documentId: string, note: string) => Promise<void>;
};

/** The only answer to a request that matches no intent; the chat never makes one up. */
const HELP = "Pot să: încarc bonuri, verific bonurile, rezolv semnalările critice, explic o semnalare, aprob și export.";

const INTENT_PROMPT = `Ești asistentul unui contabil în aplicația TERMEN. Înțelegi cererea și răspunzi scurt, în română. Răspunde DOAR cu JSON:
{"intent":"upload"|"process"|"full"|"summary"|"resolve_flags"|"resolve_all"|"explain"|"other","client_name":string|null,"flag_id":string|null,"reply":string}
- upload: vrea să încarce bonuri pentru un client.
- process: vrea verificarea sau procesarea bonurilor unui client, fără aprobare sau export.
- full: vrea verificarea bonurilor și apoi aprobare sau export SAGA.
- summary: vrea situația sau rezumatul unui client.
- resolve_flags: cere rezolvarea, repararea sau parcurgerea semnalărilor critice ori a bonurilor cu probleme (de exemplu „rezolvă semnalările critice”, „rezolvă-le”, „ocupă-te de cele critice”, „fă-le pe toate”). reply spune că le arăți pe rând și că el decide.
- resolve_all: cere rezolvarea celorlalte semnalări (cele care nu sunt critice), a tuturor semnalărilor, a tot ce a rămas deschis sau a deciziilor în așteptare (de exemplu „și celelalte”, „restul”, „să le rezolvăm și pe ele”, „arată-mi-le pe rând”, „rezolvă tot”, „ia deciziile”). reply spune că le arăți pe rând și că el decide.
- explain: întreabă ce înseamnă o semnalare, fără să ceară rezolvarea ei; alege flag_id din lista "flags" și explică în reply, pe înțelesul unui om fără pregătire contabilă, în cel mult trei propoziții, ce înseamnă și ce e de făcut.
- other: orice altceva sau orice cerere pe care nu o înțelegi sigur; reply rămâne gol.
- client_name: numele clientului așa cum apare în cerere, fără să îl completezi; null dacă lipsește.
- reply: o singură propoziție scurtă (cel mult 15 cuvinte), prietenoasă, la persoana întâi, adresată cu „tu”, în cuvinte simple, fără termeni tehnici. Exemplu: „Sigur, verific acum bonurile de la Construcții Nord.”
- Aplicația lucrează mereu cu toate bonurile clientului. Dacă cererea se referă doar la o parte din ele (de exemplu „primele 3”), spune că verifici toate bonurile clientului și că alegerea se face la final, pe card.
- Nu spune că ai aprobat, exportat, șters sau modificat ceva: pașii îi execută aplicația, iar aprobarea și exportul le face doar contabilul, prin click.`;

export async function runChat(deps: ChatDeps, props: Pick<z.infer<typeof RunBody>["forwardedProps"], "text" | "userAction" | "client_id">) {
  const { db, emit } = deps;
  const reply = (text: string) => emit({ type: EventType.CUSTOM, name: "chat", value: { text } });
  const card = (kind: string, make: (surfaceId: string) => A2uiMessage[]) =>
    emit({ type: EventType.CUSTOM, name: "a2ui", value: make(`${kind}-${crypto.randomUUID().slice(0, 8)}`) });
  const loadClients = async () => (must(await db.from("clients").select("*").order("cui")) ?? []) as Client[];
  const docsOf = async (clientId: string) =>
    (must(await db.from("documents").select(DOC_SELECT).eq("client_id", clientId).order("created_at")) ?? []).map(toDoc);
  const setStep = async (task: Task, step: string, pending: string | null = null) =>
    must(await db.from("chat_tasks").update({ step, pending_document_id: pending }).eq("id", task.id));

  /** The browser keeps the client the conversation is about and sends it back with the next request. */
  const remember = (client: Client) => emit({ type: EventType.CUSTOM, name: "client", value: { client_id: client.id } });

  /** Shows the next open flag of the client (only the critical ones, or all of them and then the pending decisions), or the summary after the last one. */
  const nextFlag = async (task: Task, client: Client) => {
    const all = task.goal === "resolve_all";
    const docs = await docsOf(client.id);
    const [next] = flagsToResolve(docs, all);
    const pending = all ? docs.find((d) => d.status === "needs_decision") : undefined;
    if (next) {
      await setStep(task, "awaiting_flag", next.doc.id);
      card("flag", (id) => flagCard(id, next.doc, next.flag));
    } else if (pending) {
      await setStep(task, "awaiting_decision", pending.id);
      card("decision", (id) => decisionCard(id, pending));
    } else {
      await setStep(task, "done");
      card("summary", (id) => summaryCard(id, client, docs));
    }
  };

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

  const begin = async (asked: Intent, client: Client) => {
    remember(client);
    // With no critical flag left, "rezolvă semnalările" means the ones that remain.
    const intent = asked === "resolve_flags" && !flagsToResolve(await docsOf(client.id)).length ? "resolve_all" : asked;
    if (intent === "summary") {
      const docs = await docsOf(client.id);
      return card("summary", (id) => summaryCard(id, client, docs));
    }
    const resolving = intent === "resolve_flags" || intent === "resolve_all";
    // Only one active task at a time: a new request closes the previous one.
    must(await db.from("chat_tasks").update({ step: "done", pending_document_id: null }).neq("step", "done"));
    const task = must(
      await db
        .from("chat_tasks")
        .insert({
          client_id: client.id,
          goal: intent,
          step: intent === "upload" ? "awaiting_upload" : resolving ? "awaiting_flag" : "processing",
        })
        .select()
        .single(),
    );
    if (!task) throw new Error("Chat task not created");
    if (intent === "upload") card("upload", (id) => uploadCard(id, client));
    else if (resolving) await nextFlag(task, client);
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
        return task.goal === "resolve_all" ? nextFlag(task, client) : advance(task, client);
      }
      if (action === "resolve_flag" && task.step === "awaiting_flag" && task.pending_document_id) {
        // The receipt comes from chat_tasks; the click only says which of its flags and which allowed button.
        const answer = FlagAnswer.safeParse(context);
        const doc = (await docsOf(client.id)).find((d) => d.id === task.pending_document_id);
        const flag = doc?.flags.find((f) => f.id === answer.data?.flag_id && f.status === "open");
        if (answer.success && doc && flag && isReviewable(doc) && flagChoices(flag.code, flag.severity).some(([c]) => c === answer.data.choice)) {
          const note = answer.data.note?.trim() || null;
          if (answer.data.choice === "reject") await deps.setStatus(doc.id, "rejected");
          else if (answer.data.choice === "approve") await deps.setStatus(doc.id, "approved");
          else if (answer.data.choice === "delete") await deleteDoc(db, doc);
          else {
            await updateFlag(db, doc, flag, { status: "dismissed", resolved_by: "human", note });
            // A note teaches the agent, exactly as "OK — ignoră" with a note does in the receipt drawer.
            if (note) await deps.learn(doc.id, note);
          }
        }
        return nextFlag(task, client);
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
  const understand = async () =>
    ChatIntent.parse(
    await groqJson(
      CHAT_MODEL,
      [
        { role: "system", content: INTENT_PROMPT },
        { role: "user", content: JSON.stringify({ request: props.text, clients: clients.map((c) => c.name), flags: flags.slice(0, 30) }) },
      ],
      deps.onWait,
    ),
  );
  // If the AI cannot answer (limit, bad answer), the chat shows the fixed help text instead of an error.
  const out = await understand().catch(() => understand()).catch((e) => {
    console.error("chat: intent failed", e);
    return null;
  });
  if (!out) return reply(HELP);
  const intent = TaskIntent.safeParse(out.intent);
  // A named client replaces the remembered one; without a name the conversation stays on the current client.
  const client = pickClient(clients, out.client_name, props.client_id);
  if (client) remember(client);
  if (!intent.success)
    return reply(out.intent === "explain" && out.reply.trim() && flags.some((f) => f.id === out.flag_id) ? out.reply : HELP);
  if (!client) {
    return card("clients", (id) => clientChoiceCard(id, clients, intent.data));
  }
  reply(out.reply);
  await begin(intent.data, client);
}
