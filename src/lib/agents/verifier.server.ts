import { EventType } from "@ag-ui/core";
import type { z } from "zod";
import { agentDatabase } from "./database.server";
import { readerToken } from "./local-config";
import { handleReader } from "./reader-a2a.server";
import type { Json } from "@/integrations/supabase/types";
import { runChat } from "./chat.server";
import { runCodeChecks } from "@/lib/checks";
import { baseStatus, DOC_SELECT, isReviewable, must, toDoc, type Client, type Doc, type DocStatus, type Line } from "@/lib/receipts";
import { groqJson, TEXT_MODEL } from "./groq.server";
import { A2AResponse, APPROVAL_OPTIONS, ApprovalAnswer, JudgeOutput, ProfileOutput, ReaderOutput, RunBody } from "./schemas";

// The verifier never approves, rejects, exports or deletes, and never edits invoices.
// Client data is touched in one place only: the learned profile.

export type Emit = (event: { type: EventType } & Record<string, unknown>) => void;

const MAX_DOCS = 10;
/** Receipts read or judged at the same time; more only runs into the AI per-minute limit. */
const CONCURRENCY = 3;
/** Runs the task for every item, at most CONCURRENCY at a time. */
async function pooled<T>(items: T[], task: (item: T) => Promise<unknown>) {
  let next = 0;
  const worker = async () => {
    for (let item = items[next++]; item !== undefined; item = items[next++]) await task(item);
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
}
const WEEKDAYS = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"];

const JUDGE_PROMPT = `Ești un contabil român care verifică liniile unui bon fiscal pentru o firmă client. Răspunde DOAR cu un obiect JSON, exact în această formă:
{"lines":[{"line_no","verdict":"business"|"personal"|"uncertain","deductibility":"full"|"half"|"none","account_code":"6022"|"6028"|"6021"|"6231"|"611"|"628","reason"}],"flags":[{"code":"A1"|"A2"|"A3"|"A4"|"A6","severity":"medium"|"critical","explanation","suggested_action"}],"confidence":0-1,"question":string|null}

Reguli:
- Profilul clientului este adevărul de bază. Ce spune profilul că firma cumpără sau acceptă este cheltuială a firmei, chiar dacă pare neobișnuit. Ce spune profilul că firma nu are sau nu face nu este cheltuială a firmei.
- verdict: "business" = cheltuială a firmei; "personal" = consum personal; "uncertain" = nu se poate decide din profil și context. Folosește "uncertain" când nu ești sigur; nu ghici.
- Alcoolul, gustările (chipsuri, dulciuri) și alte produse de consum personal sunt "personal", cu flag A1, dacă profilul nu le acceptă explicit.
- Mâncare pentru o singură persoană cumpărată la benzinărie împreună cu combustibil (ex. un sandviș) este "uncertain" dacă profilul nu spune nimic despre mesele angajaților: poate fi masa șoferului în deplasare sau consum personal. Nu o marca "personal" și nu pune A1 pentru ea.
- Mâncare și băuturi pentru mai multe persoane (ex. 4 pizza, 6 sandvișuri), când profilul nu acceptă mese sau protocol: "personal", cu A1 (și A2 dacă nu corespunde activității). Dacă profilul acceptă mese pentru angajați sau muncitori: "business", cont 6028, fără A1 și A2.
- deductibility: "full"; "half" pentru combustibil și cheltuieli auto (spălătorie, parcare, piese) când firma nu ține foi de parcurs; "none" pentru linii personale.
- account_code: 6022 Combustibili, 6028 Materiale consumabile, 6021 Materiale auxiliare, 6231 Protocol, 611 Reparații, 628 Alte servicii.
- reason: o singură propoziție, în română, pentru fiecare linie.
- flags: cel mult unul pentru fiecare cod, doar dacă se aplică, cu explanation și suggested_action de câte o propoziție în română:
  A1 cheltuială posibil personală (pentru acest client, produs și zi);
  A2 nu corespunde activității (cod CAEN + profil);
  A3 deductibilitate parțială (combustibil/auto → 50%, fără foi de parcurs);
  A4 cotă TVA nepotrivită. Cotele valabile sunt doar 21% (standard, inclusiv alcool) și 11% (alimente, mâncare preparată, băuturi nealcoolice, apă). Pune A4 numai dacă o linie are altă cotă decât cea potrivită produsului;
  A6 document nefiscal (is_fiscal_receipt este false).
  severity: "critical" pentru A6; altfel "medium".
- Dacă toate liniile sunt cheltuieli obișnuite pentru activitatea și profilul clientului, flags este [].
- confidence: cât de sigur ești pe ansamblu, între 0 și 1.
- question: dacă există linii "uncertain", o întrebare scurtă în română pentru contabil; altfel null.
- Returnează câte un element în lines pentru fiecare line_no primit.`;

const PROFILE_PROMPT = `Rescrii profilul unei firme client, folosit de un contabil. Integrează nota contabilului în profilul existent: păstrează ce nu este contrazis, adaugă regula din notă formulată general (nu doar pentru un bon). Maximum 100 de cuvinte, în română, propoziții scurte. Răspunde DOAR cu JSON: {"profile":"..."}`;

export async function runVerifier(body: unknown, origin: string, emit: Emit, local = false): Promise<void> {
  const input = RunBody.parse(body);
  const db = await agentDatabase(local);
  const loadDoc = async (id: string) =>
    toDoc(must(await db.from("documents").select(DOC_SELECT).eq("id", id).single()));
  const loadClient = async (id: string) =>
    must(await db.from("clients").select("*").eq("id", id).single()) as Client;
  const saveLines = async (documentId: string, lines: Line[]) =>
    must(await db.from("receipt_data").update({ lines: lines as unknown as NonNullable<Json> }).eq("document_id", documentId));
  const { forwardedProps: props } = input;
  const ids = { threadId: input.threadId, runId: input.runId };

  const say = (text: string) => {
    const messageId = crypto.randomUUID();
    emit({ type: EventType.TEXT_MESSAGE_START, messageId, role: "assistant" });
    emit({ type: EventType.TEXT_MESSAGE_CONTENT, messageId, delta: text });
    emit({ type: EventType.TEXT_MESSAGE_END, messageId });
  };
  /** One A2A exchange, shown in the agent panel as an expandable card. */
  const a2a = (title: string, json: unknown) => emit({ type: EventType.CUSTOM, name: "a2a", value: { title, json } });
  const onWait = () => say("Aștept limita AI…");
  const setStatus = async (documentId: string, status: DocStatus) => {
    must(await db.from("documents").update({ status }).eq("id", documentId));
    emit({ type: EventType.STATE_DELTA, delta: [{ op: "add", path: `/${documentId}`, value: status }] });
  };
  const requestApproval = (documentId: string, question: string) => {
    const toolCallId = crypto.randomUUID();
    emit({ type: EventType.TOOL_CALL_START, toolCallId, toolCallName: "request_approval" });
    emit({
      type: EventType.TOOL_CALL_ARGS,
      toolCallId,
      delta: JSON.stringify({ document_id: documentId, question, options: APPROVAL_OPTIONS }),
    });
    emit({ type: EventType.TOOL_CALL_END, toolCallId });
  };
  /** Runs one document's step; any failure marks that document "error" and the run goes on. Resolves to false on failure. */
  const guarded = async (documentId: string, step: () => Promise<void>, preservePrevious = false) => {
    try {
      await step();
      return true;
    } catch (e) {
      console.error(`verifier: document ${documentId} failed`, e);
      if (!preservePrevious) await setStatus(documentId, "error");
      say(preservePrevious ? "Reverificarea nu a reușit. Rezultatul anterior a fost păstrat." : "Verificarea nu a reușit. Bonul nu a fost aprobat.");
      return false;
    }
  };

  // Step 1: ask the reader agent over A2A and save what it read.
  const read = async (doc: Doc) => {
    const signed = must(await db.storage.from("receipts").createSignedUrl(doc.file_path, 300));
    if (!signed) throw new Error("No signed URL");
    const request = (imageUrl: string) => ({
      jsonrpc: "2.0",
      id: crypto.randomUUID(),
      method: "message/send",
      params: {
        message: {
          kind: "message",
          role: "user",
          messageId: crypto.randomUUID(),
          parts: [
            { kind: "data", data: { document_id: doc.id, image_url: imageUrl, demo_key: doc.demo_key, demo_mode: props.demo_mode } },
          ],
        },
      },
    });
    const body = request(signed.signedUrl);
    const token = readerToken(local, process.env["SUPABASE_SERVICE_ROLE_KEY"], process.env["LOCAL_AGENT_TOKEN"]);
    if (!token) throw new Error("Reader authorization is not configured.");
    // The card shows the request with the image link cut short, so the temporary access token is not displayed.
    a2a("Verifier → Termen Reader · message/send", {
      ...body,
      params: request(`${signed.signedUrl.split("?")[0]?.slice(0, 60)}…`).params,
    });
    const send = () =>
      new Request(`${origin}/api/public/reader-agent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
    let res = await fetch(send()).catch(() => null);
    // A preview link's gateway can refuse the request before it reaches the reader (the answer is then not JSON);
    // the same A2A request is handed to the reader's handler in this process instead.
    if (!res?.headers.get("content-type")?.includes("application/json")) res = await handleReader(send(), local);
    if (!res.ok) throw new Error(`Reader agent answered ${res.status}`);
    const json: unknown = await res.json();
    const { result } = A2AResponse.parse(json);
    const out = ReaderOutput.parse(result.artifacts[0]?.parts[0]?.data);
    a2a("Termen Reader → Verifier · task completed", json);
    if (result.metadata?.fallback) say("Rezultat de rezervă folosit");

    // Never overwrite a field the accountant corrected or a line they overrode.
    const prev = doc.receipt_data;
    const { lines, ...fields } = out;
    const row: Record<string, unknown> = { ...fields };
    for (const field of prev?.human_edited_fields ?? []) delete row[field];
    const merged = lines.map(
      (l): Line => prev?.lines.find((p) => p.line_no === l.line_no && p.overridden_by_human) ?? l,
    );
    must(
      await db
        .from("receipt_data")
        .upsert({ ...row, document_id: doc.id, lines: merged as unknown as NonNullable<Json> }),
    );
  };

  // Steps 3 and 4: one text-model call, then lines, A flags and status.
  const judge = async (documentId: string, client: Client) => {
    const doc = await loadDoc(documentId);
    const r = doc.receipt_data;
    if (!r) throw new Error("Receipt has no read data");
    say(`Judec liniile (${r.supplier_name ?? "furnizor necunoscut"})…`);
    const weekday = r.receipt_date ? WEEKDAYS[new Date(`${r.receipt_date}T00:00:00Z`).getUTCDay()] : null;
    const ask = async () =>
      JudgeOutput.parse(
      await groqJson(TEXT_MODEL, [
        { role: "system", content: JUDGE_PROMPT },
        {
          role: "user",
          content: JSON.stringify({
            client: { name: client.name, caen: `${client.caen_code} ${client.caen_label}`, profile: client.client_profile },
            receipt: {
              supplier: r.supplier_name,
              date: r.receipt_date,
              weekday,
              is_fiscal_receipt: r.is_fiscal_receipt,
              lines: r.lines.map(({ line_no, description, qty, unit_price, vat_rate, line_total }) => ({
                line_no, description, qty, unit_price, vat_rate, line_total,
              })),
            },
          }),
        },
      ], onWait, { schema: JudgeOutput }),
    );
    // The AI can fail (limit, bad answer): try once more, then keep the receipt usable instead of marking it "error".
    const out = await ask().catch(() => ask()).catch((e): JudgeOutput | null => {
      console.error(`verifier: judgement of ${documentId} failed`, e);
      return null;
    });
    if (!out) {
      say("Verificarea AI nu este disponibilă acum. Bonul rămâne pentru verificare manuală.");
      // A receipt that was already judged keeps its result; a new one gets neutral lines for the accountant to check.
      if (isReviewable(doc)) return;
      await saveLines(doc.id, r.lines.map((l): Line =>
        l.verdict ? l : { ...l, verdict: "business", deductibility: "full", account_code: "6028", reason: "Neverificat de AI — verifică manual." }));
      await setStatus(doc.id, baseStatus(doc.flags));
      return;
    }

    const lines = r.lines.map((l): Line => {
      const judged = out.lines.find((j) => j.line_no === l.line_no);
      return l.overridden_by_human || !judged ? l : { ...l, ...judged };
    });
    await saveLines(doc.id, lines);

    // A flags: add new ones, mark open ones that no longer apply as resolved by the agent.
    const current = doc.flags.filter((f) => f.code.startsWith("A"));
    const codes = new Set<string>(out.flags.map((f) => f.code));
    const resolved = current.filter((f) => f.status === "open" && !codes.has(f.code)).map((f) => f.id);
    const added = out.flags.filter(
      (f, i, all) => !current.some((c) => c.code === f.code) && all.findIndex((x) => x.code === f.code) === i,
    );
    if (resolved.length)
      must(await db.from("flags").update({ status: "resolved", resolved_by: "agent" }).in("id", resolved));
    if (added.length) must(await db.from("flags").insert(added.map((f) => ({ ...f, document_id: doc.id }))));

    const uncertain = lines.some((l) => l.verdict === "uncertain" && !l.overridden_by_human);
    if (out.confidence < 0.7 || uncertain) {
      await setStatus(doc.id, "needs_decision");
      requestApproval(doc.id, out.question ?? `Cum tratăm bonul de la ${r.supplier_name ?? "acest furnizor"}?`);
    } else {
      const flags = must(await db.from("flags").select("status, severity").eq("document_id", doc.id)) ?? [];
      await setStatus(doc.id, baseStatus(flags as Pick<Doc["flags"][number], "status" | "severity">[]));
    }
  };

  // Learning: rewrite the profile from the accountant's note, then re-judge the client's other open A1/A2 receipts.
  const learnNow = async (client: Client, note: string, sourceDocumentId: string) => {
    const { profile } = ProfileOutput.parse(
      await groqJson(TEXT_MODEL, [
        { role: "system", content: PROFILE_PROMPT },
        { role: "user", content: `Profil actual: ${client.client_profile}\nNotă contabil: ${note}` },
      ], onWait, { schema: ProfileOutput }),
    );
    must(await db.from("clients").update({ client_profile: profile }).eq("id", client.id));
    must(await db.from("client_profile_versions").insert({ client_id: client.id, profile, source: "agent", note }));
    say("Profil client actualizat");
    emit({ type: EventType.STATE_DELTA, delta: [{ op: "add", path: "/profile", value: client.id }] });

    const others =
      must(
        await db
          .from("documents")
          .select("id, flags!inner(code, status)")
          .eq("client_id", client.id)
          .neq("id", sourceDocumentId)
          .in("status", ["ok", "flagged", "needs_decision"])
          .eq("flags.status", "open")
          .in("flags.code", ["A1", "A2"])
          .order("created_at")
          .limit(MAX_DOCS),
      ) ?? [];
    const learned = { ...client, client_profile: profile };
    await pooled(others, ({ id }) => guarded(id, () => judge(id, learned), true));
  };

  /** A note that cannot be learned right now must not break the accountant's action: it stays saved on the flag. */
  const learn = async (client: Client, note: string, sourceDocumentId: string) => {
    try {
      await learnNow(client, note, sourceDocumentId);
    } catch (e) {
      console.error("verifier: learning failed", e);
      say("Nota a fost salvată.");
    }
  };

  // The accountant's answer to an approval request.
  const answerApproval = async (raw: unknown) => {
    const { document_id, answer, note } = ApprovalAnswer.parse(typeof raw === "string" ? JSON.parse(raw) : raw);
    const doc = await loadDoc(document_id);
    if (!doc.receipt_data || !isReviewable(doc)) return;
    const lines = doc.receipt_data.lines.map((l): Line => {
      if (l.verdict !== "uncertain") return l;
      if (answer === "Business")
        return { ...l, verdict: "business", deductibility: l.deductibility === "half" ? "half" : "full", overridden_by_human: true };
      if (answer === "Personal") return { ...l, verdict: "personal", deductibility: "none", overridden_by_human: true };
      return { ...l, verdict: l.deductibility === "none" ? "personal" : "business" };
    });
    await saveLines(doc.id, lines);
    // The accountant decided the "possibly personal" question, so that flag is settled.
    const settled = answer === "De acord cu agentul" ? [] : doc.flags.filter((f) => f.code === "A1" && f.status === "open");
    if (settled.length)
      must(
        await db
          .from("flags")
          .update({ status: "resolved", resolved_by: "human", note: note || null })
          .in("id", settled.map((f) => f.id)),
      );
    await setStatus(doc.id, baseStatus(doc.flags.filter((f) => !settled.includes(f))));
    say("Decizie înregistrată");
    if (note) await learn(await loadClient(doc.client_id), note, doc.id);
  };

  // The process flow: read and judge a few receipts at a time; the code checks stay in upload order,
  // because the duplicate check (C3) compares a receipt with the ones before it.
  const processDocs = async (all: string[]) => {
    const documentIds = all.slice(0, MAX_DOCS);
    let started = 0;
    const read_ = new Set<string>();
    await pooled(documentIds, async (id) => {
      const ok = await guarded(id, async () => {
        say(`Citesc bonul ${++started} din ${documentIds.length}…`);
        await read(await loadDoc(id));
      });
      if (ok) read_.add(id);
    });
    const checked: string[] = [];
    for (const id of documentIds)
      if (read_.has(id) && (await guarded(id, () => runCodeChecks(db, id)))) checked.push(id);
    await pooled(checked, (id) => guarded(id, async () => judge(id, await loadClient((await loadDoc(id)).client_id))));
  };

  emit({ type: EventType.RUN_STARTED, ...ids });
  try {
    const toolMessage = [...input.messages].reverse().find((m) => m.role === "tool");
    if (props.mode === "process") {
      await processDocs(props.document_ids ?? []);
    } else if (props.mode === "chat") {
      await runChat(
        {
          db, emit, onWait, setStatus, processDocs, answerApproval,
          learn: async (documentId, note) => {
            const doc = await loadDoc(documentId);
            await learn(await loadClient(doc.client_id), note, doc.id);
          },
        },
        props,
      );
    } else if (props.mode === "learn" && props.flag_id && props.note) {
      const flag = must(await db.from("flags").select("document_id").eq("id", props.flag_id).single());
      if (!flag) throw new Error("Flag not found");
      const doc = await loadDoc(flag.document_id);
      await learn(await loadClient(doc.client_id), props.note, doc.id);
    } else if (toolMessage) {
      await answerApproval(toolMessage.content);
    }
    emit({ type: EventType.RUN_FINISHED, ...ids });
  } catch (e) {
    console.error("verifier: run failed", e);
    emit({ type: EventType.RUN_ERROR, message: "Agentul nu a putut termina rularea." });
  }
}
