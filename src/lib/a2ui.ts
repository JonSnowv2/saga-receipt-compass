// A2UI v0.8 cards sent by the chat agent, and the pure rules behind them (no network access, so tests can import it).
import { APPROVAL_OPTIONS } from "./agents/schemas";
import { displayState, fmtMoney, hasOpenCritical, isReviewable, PANEL_COLUMNS, panelCounts, type Client, type Doc, type Flag } from "./receipts";

export type A2uiValue = { literalString: string } | { literalBoolean: boolean } | { path: string };
export type A2uiComponent = { id: string; component: Record<string, Record<string, unknown>> };
export type A2uiData = { key: string; valueString?: string; valueNumber?: number; valueBoolean?: boolean; valueMap?: A2uiData[] };
export type A2uiMessage =
  | { surfaceUpdate: { surfaceId: string; components: A2uiComponent[] } }
  | { dataModelUpdate: { surfaceId: string; contents: A2uiData[] } }
  | { beginRendering: { surfaceId: string; root: string } };

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** Clients whose name contains the given text, ignoring case and diacritics. Exactly one match means the client is known. */
export const matchClients = <C extends Pick<Client, "name">>(clients: C[], name: string | null): C[] => {
  const needle = plain(name ?? "");
  return needle ? clients.filter((c) => plain(c.name).includes(needle)) : [];
};

/** The client a chat request is about: the one it names, otherwise the one the conversation already had. */
export const pickClient = <C extends Pick<Client, "id" | "name">>(clients: C[], name: string | null, currentId?: string): C | undefined => {
  const found = matchClients(clients, name);
  return found.length === 1 ? found[0] : clients.find((c) => c.id === currentId);
};

const isCritical = (f: Pick<Flag, "severity">) => f.severity === "critical";
/** Open flags of the receipts still under review, in upload order: the chat shows one card for each. Only the critical ones, or (all) the critical ones first and then the rest. */
export const flagsToResolve = <D extends Pick<Doc, "status" | "flags">>(docs: D[], all = false) =>
  docs
    .filter(isReviewable)
    .flatMap((doc) =>
      doc.flags
        .filter((f) => f.status === "open" && (all || isCritical(f)))
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((flag) => ({ doc, flag })),
    )
    .sort((a, b) => Number(isCritical(b.flag)) - Number(isCritical(a.flag)));

export type FlagChoice = "reject" | "approve" | "delete" | "dismiss";
const DISMISS = ["dismiss", "Ignoră (cu notă)"] as const;
/** The buttons of a flag card, by flag code; a flag that is not critical offers "Ignoră" first. */
export const flagChoices = (code: string, severity = "critical"): (readonly [FlagChoice, string])[] =>
  severity !== "critical"
    ? [DISMISS, ["reject", "Respinge bonul"]]
    : code === "C1"
      ? [["reject", "Respinge bonul"], ["approve", "Aprobă oricum"], DISMISS]
      : code === "C3"
        ? [["delete", "Șterge duplicatul"], DISMISS]
        : [["reject", code === "C2" ? "Respinge bonul (păstrez factura)" : "Respinge bonul"], DISMISS];

/** Receipts the final card offers: those ready to approve, and those with an open critical flag (approved only if ticked). */
export const finalLists = <D extends Pick<Doc, "status" | "flags">>(docs: D[]) => {
  const open = docs.filter((d) => d.status === "ok" || d.status === "flagged");
  return { ok: open.filter((d) => !hasOpenCritical(d)), critical: open.filter(hasOpenCritical) };
};

const label = (d: Pick<Doc, "receipt_data">) =>
  `${d.receipt_data?.supplier_name ?? "—"} · nr. ${d.receipt_data?.receipt_number ?? "—"} · ${fmtMoney(d.receipt_data?.total ?? null)} RON`;
/** In the final card a receipt uploaded twice is marked, so two identical lines do not look like a mistake. */
const finalLabel = (d: Doc) => label(d) + (d.flags.some((f) => f.code === "C3" && f.status === "open") ? " (duplicat)" : "");

/** What the receipt actually contains, so the accountant sees what is being decided: date and every product with quantity, price and total. */
const details = (d: Pick<Doc, "receipt_data">, u: Ui): string[] => {
  const r = d.receipt_data;
  if (!r) return [];
  const verdicts: Record<string, string> = { business: "firmă", personal: "personal", uncertain: "incert" };
  return [
    u.text(`Data bonului: ${r.receipt_date ? r.receipt_date.split("-").reverse().join(".") : "—"} · Total: ${fmtMoney(r.total)} RON`),
    u.text("Produse pe bon", "caption"),
    u.list(
      r.lines.map(
        (l) =>
          `${l.description} — ${l.qty} × ${fmtMoney(l.unit_price)} = ${fmtMoney(l.line_total)} RON (TVA ${l.vat_rate}%)` +
          (l.verdict ? ` · ${verdicts[l.verdict] ?? l.verdict}` : "") +
          (l.account_code ? ` · cont ${l.account_code}` : ""),
      ),
    ),
    u.add("Divider", {}),
  ];
};

type Ui = ReturnType<typeof ui>;
function ui(components: A2uiComponent[]) {
  const add = (type: string, props: Record<string, unknown>) => {
    const id = `${type.toLowerCase()}${components.length + 1}`;
    components.push({ id, component: { [type]: props } });
    return id;
  };
  const text = (s: string, usageHint?: "h3" | "caption") =>
    add("Text", { text: { literalString: s }, ...(usageHint ? { usageHint } : {}) });
  const action = (name: string, context: Record<string, A2uiValue>) => ({
    name,
    context: Object.entries(context).map(([key, value]) => ({ key, value })),
  });
  return {
    add,
    text,
    action,
    list: (items: string[]) => add("List", { children: { explicitList: items.map((s) => text(s)) } }),
    row: (children: string[]) => add("Row", { children: { explicitList: children } }),
    button: (title: string, name: string, context: Record<string, A2uiValue>, primary = false) =>
      add("Button", { child: text(title), primary, action: action(name, context) }),
  };
}

/** One card: surfaceUpdate, dataModelUpdate (only if there is data), beginRendering. */
function card(surfaceId: string, body: (u: Ui) => string[], data: A2uiData[] = []): A2uiMessage[] {
  const components: A2uiComponent[] = [];
  const children = body(ui(components));
  return [
    {
      surfaceUpdate: {
        surfaceId,
        components: [
          { id: "root", component: { Card: { child: "col" } } },
          { id: "col", component: { Column: { children: { explicitList: children } } } },
          ...components,
        ],
      },
    },
    ...(data.length ? [{ dataModelUpdate: { surfaceId, contents: data } }] : []),
    { beginRendering: { surfaceId, root: "root" } },
  ];
}

export const clientChoiceCard = (surfaceId: string, clients: Pick<Client, "id" | "name">[], intent: string) =>
  card(surfaceId, (u) => [
    u.text("Pentru care client?", "h3"),
    ...clients.map((c) =>
      u.button(c.name, "choose_client", { client_id: { literalString: c.id }, intent: { literalString: intent } }),
    ),
  ]);

export const uploadCard = (surfaceId: string, client: Pick<Client, "id" | "name">) =>
  card(surfaceId, (u) => [
    u.text(`Încarcă bonuri — ${client.name}`, "h3"),
    u.add("FilePicker", { action: u.action("uploaded", { client_id: { literalString: client.id } }) }),
  ]);

export const decisionCard = (surfaceId: string, doc: Pick<Doc, "id" | "receipt_data">) =>
  card(surfaceId, (u) => [
    u.text("Am nevoie de decizia ta", "h3"),
    u.text(label(doc), "caption"),
    ...details(doc, u),
    u.text(
      (doc.receipt_data?.lines ?? [])
        .filter((l) => l.verdict === "uncertain")
        .map((l) => `${l.description}: ${l.reason ?? "linie incertă"}`)
        .join(" ") || "Cum tratăm acest bon?",
    ),
    u.row(
      APPROVAL_OPTIONS.map((answer, i) =>
        u.button(answer, "decide", { document_id: { literalString: doc.id }, answer: { literalString: answer } }, i === 0),
      ),
    ),
    u.text("Business = cheltuială a firmei · Personal = nu intră în contabilitate", "caption"),
  ]);

/** One open flag: explanation, suggested action, an optional note and the buttons allowed for its code. */
export const flagCard = (surfaceId: string, doc: Pick<Doc, "receipt_data">, flag: Pick<Flag, "id" | "code" | "severity" | "explanation" | "suggested_action">) =>
  card(
    surfaceId,
    (u) => [
      u.text(`${isCritical(flag) ? "Semnalare critică" : "Semnalare"} · ${flag.code}`, "h3"),
      u.text(label(doc), "caption"),
      ...details(doc, u),
      u.text(`Problema: ${flag.explanation}`),
      u.text(`Acțiune sugerată: ${flag.suggested_action}`),
      u.add("TextField", { label: { literalString: "Notă (pentru „Ignoră”)" }, text: { path: "/note" } }),
      u.row(
        flagChoices(flag.code, flag.severity).map(([choice, title], i) =>
          u.add("Button", {
            child: u.text(title),
            primary: i === 0,
            // The renderer asks before sending the action.
            ...(choice === "delete" ? { confirm: { literalString: "Ștergerea nu poate fi anulată" } } : {}),
            action: u.action("resolve_flag", {
              flag_id: { literalString: flag.id },
              choice: { literalString: choice },
              note: { path: "/note" },
            }),
          }),
        ),
      ),
    ],
    [{ key: "note", valueString: "" }],
  );

/** "Aprob N bonuri OK și export SAGA?": the OK receipts are listed, the critical ones each get an unticked checkbox. */
export function finalCard(surfaceId: string, client: Pick<Client, "id">, docs: Doc[]) {
  const { ok, critical } = finalLists(docs);
  const selected = (d: Doc) => `/selected/${d.id}`;
  return card(
    surfaceId,
    (u) => [
      u.text(`Aprob ${ok.length} bonuri OK și export SAGA?`, "h3"),
      u.list(ok.map(finalLabel)),
      ...(critical.length
        ? [
            u.add("Divider", {}),
            u.text("Bonuri cu semnalări critice — se aprobă doar cele bifate:"),
            ...critical.map((d) => u.add("CheckBox", { label: { literalString: finalLabel(d) }, value: { path: selected(d) } })),
          ]
        : []),
      u.button(
        "Aprobă și exportă",
        "approve_export",
        {
          client_id: { literalString: client.id },
          ...Object.fromEntries(ok.map((d) => [d.id, { literalBoolean: true }])),
          ...Object.fromEntries(critical.map((d) => [d.id, { path: selected(d) }])),
        },
        true,
      ),
    ],
    critical.length ? [{ key: "selected", valueMap: critical.map((d) => ({ key: d.id, valueBoolean: false })) }] : [],
  );
}

/** The summary also offers the next step as a button: what is still open, or approval and export once nothing is. */
export function summaryCard(surfaceId: string, client: Pick<Client, "id" | "name">, docs: Doc[]) {
  const counts = panelCounts(docs);
  // One line per receipt, so two flags of one receipt (or two receipts from one shop) never look like a repeat.
  const lines = (critical: boolean) =>
    docs
      .filter((d) => isReviewable(d) && d.status !== "needs_decision" && hasOpenCritical(d) === critical)
      .flatMap((d) => {
        const flags = d.flags.filter((f) => f.status === "open" && isCritical(f) === critical).sort((a, b) => a.code.localeCompare(b.code));
        return flags[0] ? [`${label(d)} — ${flags[0].explanation.replace(/\.$/, "")}${flags.length > 1 ? ` · încă ${flags.length - 1} ${flags.length > 2 ? "semnalări" : "semnalare"}` : ""}`] : [];
      });
  const critical = lines(true);
  const other = lines(false);
  const pending = docs.filter((d) => d.status === "needs_decision").map(label);
  const count = (title: string, n: number) => (n ? [`${title}: ${n}`] : []);
  const okCount = docs.filter((d) => displayState(d) === "ok").length;
  const open = flagsToResolve(docs, true).length + pending.length;
  const next = (title: string, intent: string, u: Ui) =>
    u.button(title, "choose_client", { client_id: { literalString: client.id }, intent: { literalString: intent } }, true);
  return card(surfaceId, (u) => [
    u.text(`Rezumat — ${client.name}`, "h3"),
    // Only the counts that are not zero, one per line.
    docs.length
      ? u.list([
          `Bonuri: ${docs.length}`,
          ...count("OK", okCount),
          ...count("Cu semnalări critice", critical.length),
          ...count("Cu alte semnalări", other.length),
          ...count("Așteaptă decizia ta", pending.length),
          // The states a receipt has after review keep their Panou names.
          ...PANEL_COLUMNS.filter(([key]) => ["processing", "approved", "exported"].includes(key)).flatMap(([key, title]) => count(title, counts[key])),
          ...count("Respinse", docs.filter((d) => d.status === "rejected").length),
        ])
      : u.text("Nu există bonuri încă."),
    ...(critical.length ? [u.add("Divider", {}), u.text("Cu semnalări critice", "caption"), u.list(critical)] : []),
    ...(other.length ? [u.add("Divider", {}), u.text("Cu alte semnalări", "caption"), u.list(other)] : []),
    ...(pending.length ? [u.add("Divider", {}), u.text("Așteaptă decizia ta", "caption"), u.list(pending)] : []),
    ...(open
      ? [next("Rezolvă ce a rămas", "resolve_all", u)]
      : finalLists(docs).ok.length
        ? [next("Mergi la aprobare și export", "full", u)]
        : []),
  ]);
}
