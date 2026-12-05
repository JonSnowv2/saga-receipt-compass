// A2UI v0.8 cards sent by the chat agent, and the pure rules behind them (no network access, so tests can import it).
import { APPROVAL_OPTIONS } from "./agents/schemas";
import { displayState, fmtMoney, hasOpenCritical, PANEL_COLUMNS, panelCounts, type Client, type Doc } from "./receipts";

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

/** Receipts the final card offers: those ready to approve, and those with an open critical flag (approved only if ticked). */
export const finalLists = <D extends Pick<Doc, "status" | "flags">>(docs: D[]) => {
  const open = docs.filter((d) => d.status === "ok" || d.status === "flagged");
  return { ok: open.filter((d) => !hasOpenCritical(d)), critical: open.filter(hasOpenCritical) };
};

const label = (d: Pick<Doc, "receipt_data">) =>
  `${d.receipt_data?.supplier_name ?? "—"} · nr. ${d.receipt_data?.receipt_number ?? "—"} · ${fmtMoney(d.receipt_data?.total ?? null)} RON`;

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

/** "Aprob N bonuri OK și export SAGA?": the OK receipts are listed, the critical ones each get an unticked checkbox. */
export function finalCard(surfaceId: string, client: Pick<Client, "id">, docs: Doc[]) {
  const { ok, critical } = finalLists(docs);
  const selected = (d: Doc) => `/selected/${d.id}`;
  return card(
    surfaceId,
    (u) => [
      u.text(`Aprob ${ok.length} bonuri OK și export SAGA?`, "h3"),
      u.list(ok.map(label)),
      ...(critical.length
        ? [
            u.add("Divider", {}),
            u.text("Bonuri cu semnalări critice — se aprobă doar cele bifate:"),
            ...critical.map((d) => u.add("CheckBox", { label: { literalString: label(d) }, value: { path: selected(d) } })),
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

export function summaryCard(surfaceId: string, client: Pick<Client, "name">, docs: Doc[]) {
  const counts = panelCounts(docs);
  const critical = docs
    .filter((d) => displayState(d) === "critical")
    .flatMap((d) =>
      d.flags
        .filter((f) => f.status === "open" && f.severity === "critical")
        .map((f) => `${d.receipt_data?.supplier_name ?? "—"} · ${f.code} — ${f.explanation}`),
    );
  const pending = docs.filter((d) => d.status === "needs_decision").map(label);
  return card(surfaceId, (u) => [
    u.text(`Rezumat — ${client.name}`, "h3"),
    // Only the counts that are not zero, one per line.
    docs.length
      ? u.list(PANEL_COLUMNS.filter(([key]) => counts[key]).map(([key, title]) => `${title}: ${counts[key]}`))
      : u.text("Nu există bonuri încă."),
    ...(critical.length ? [u.add("Divider", {}), u.text("Semnalări critice", "caption"), u.list(critical)] : []),
    ...(pending.length ? [u.add("Divider", {}), u.text("Decizii în așteptare", "caption"), u.list(pending)] : []),
  ]);
}
