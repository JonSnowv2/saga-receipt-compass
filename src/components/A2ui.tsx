import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { A2uiData, A2uiMessage } from "@/lib/a2ui";
import { clientsQuery } from "@/lib/data";
import { UploadForm } from "./UploadDialog";
import { Btn, Confirm } from "./ui-kit";

// A small renderer for A2UI v0.8 surfaces: Card, Column, Row, Text, TextField, Button, List, Divider, CheckBox and the custom FilePicker.

type Props = Record<string, unknown>;
type Data = { [key: string]: Data | string | number | boolean };
type Action = { name: string; context?: { key: string; value: unknown }[] };

const toData = (entries: A2uiData[]): Data =>
  Object.fromEntries(
    entries.map((e) => [e.key, e.valueMap ? toData(e.valueMap) : (e.valueString ?? e.valueNumber ?? e.valueBoolean ?? "")]),
  );
const keysOf = (path: string) => path.split("/").filter(Boolean);
const getPath = (data: Data, path: string) =>
  keysOf(path).reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Data)[k] : undefined), data);
const setPath = (data: Data, keys: string[], value: boolean | string): Data => {
  const [head, ...rest] = keys;
  if (head === undefined) return data;
  const child = data[head];
  return { ...data, [head]: rest.length ? setPath(typeof child === "object" ? child : {}, rest, value) : value };
};

function parse(messages: A2uiMessage[]) {
  const components = new Map<string, [type: string, props: Props]>();
  let data: Data = {};
  let root = "";
  let surfaceId = "";
  for (const m of messages) {
    if ("surfaceUpdate" in m)
      for (const c of m.surfaceUpdate.components) {
        const [entry] = Object.entries(c.component);
        if (entry) components.set(c.id, entry);
      }
    else if ("dataModelUpdate" in m) data = { ...data, ...toData(m.dataModelUpdate.contents) };
    else if ("beginRendering" in m) ({ root, surfaceId } = m.beginRendering);
  }
  return { components, data, root, surfaceId };
}

function FilePicker({ clientId, disabled, onDone }: { clientId: unknown; disabled: boolean; onDone: () => void }) {
  const client = (useQuery(clientsQuery).data ?? []).find((c) => c.id === clientId);
  if (disabled) return <p className="text-muted-foreground">Bonurile au fost trimise la verificare.</p>;
  return client ? <UploadForm client={client} onUploaded={onDone} /> : null;
}

export function A2uiSurface({
  messages,
  disabled,
  onAction,
}: {
  messages: A2uiMessage[];
  /** True once the card was answered. */
  disabled: boolean;
  onAction: (surfaceId: string, action: string, context: Record<string, unknown>) => void;
}) {
  const [surface] = useState(() => parse(messages));
  const [data, setData] = useState(surface.data);
  /** A button that asks before acting (deleting). */
  const [confirm, setConfirm] = useState<{ text: string; action: Action } | null>(null);

  const value = (v: unknown): unknown => {
    const x = (v ?? {}) as { path?: string; literalString?: string; literalNumber?: number; literalBoolean?: boolean };
    return x.path !== undefined ? getPath(data, x.path) : (x.literalString ?? x.literalNumber ?? x.literalBoolean);
  };
  const contextOf = (action: Action) => Object.fromEntries((action.context ?? []).map((c) => [c.key, value(c.value)]));
  const act = (action: Action) => onAction(surface.surfaceId, action.name, contextOf(action));
  const childrenOf = (p: Props) => (p["children"] as { explicitList?: string[] } | undefined)?.explicitList ?? [];

  const render = (id: unknown): ReactNode => {
    const [type, p] = (typeof id === "string" && surface.components.get(id)) || [];
    if (typeof id !== "string" || !type || !p) return null;
    switch (type) {
      case "Card":
        return (
          <div key={id} className="rounded-lg border border-border bg-card p-4 text-[15px] leading-relaxed">
            <span className="float-right ml-2 rounded-sm border border-border px-1 font-mono text-[10px] text-muted-foreground">A2UI</span>
            {render(p["child"])}
          </div>
        );
      case "Column":
        return <div key={id} className="flex flex-col items-start gap-3">{childrenOf(p).map(render)}</div>;
      case "Row":
        return <div key={id} className="flex flex-wrap items-center gap-2">{childrenOf(p).map(render)}</div>;
      case "List":
        return (
          <ul key={id} className="list-disc space-y-0.5 pl-5">
            {childrenOf(p).map((c) => <li key={c}>{render(c)}</li>)}
          </ul>
        );
      case "Divider":
        return <hr key={id} className="w-full border-border" />;
      case "Text": {
        const hint = p["usageHint"];
        return (
          <p key={id} className={hint === "h3" ? "text-base font-semibold" : hint === "caption" ? "font-mono text-xs text-muted-foreground" : ""}>
            {String(value(p["text"]) ?? "")}
          </p>
        );
      }
      case "Button": {
        const action = p["action"] as Action;
        const ask = value(p["confirm"]);
        return (
          <Btn
            key={id}
            variant={p["primary"] ? "primary" : "outline"}
            disabled={disabled}
            onClick={() => (typeof ask === "string" ? setConfirm({ text: ask, action }) : act(action))}
          >
            {render(p["child"])}
          </Btn>
        );
      }
      case "TextField": {
        const path = (p["text"] as { path?: string } | undefined)?.path;
        return (
          <label key={id} className="w-full text-sm text-muted-foreground">
            {String(value(p["label"]) ?? "")}
            <input
              type="text"
              disabled={disabled || !path}
              value={String(value(p["text"]) ?? "")}
              onChange={(e) => path && setData((d) => setPath(d, keysOf(path), e.target.value))}
              className="mt-1 w-full rounded-lg border border-input bg-card px-3 py-2 text-[15px] text-foreground"
            />
          </label>
        );
      }
      case "CheckBox": {
        const path = (p["value"] as { path?: string } | undefined)?.path;
        return (
          <label key={id} className="flex items-center gap-2">
            <input
              type="checkbox"
              disabled={disabled || !path}
              checked={value(p["value"]) === true}
              onChange={(e) => path && setData((d) => setPath(d, keysOf(path), e.target.checked))}
            />
            {String(value(p["label"]) ?? "")}
          </label>
        );
      }
      case "FilePicker": {
        const action = p["action"] as Action;
        return (
          <div key={id} className="w-full">
            <FilePicker clientId={contextOf(action)["client_id"]} disabled={disabled} onDone={() => act(action)} />
          </div>
        );
      }
      default:
        console.warn(`A2UI: unknown component "${type}"`);
        return null;
    }
  };

  return (
    <div className="max-w-2xl">
      {render(surface.root)}
      {confirm && <Confirm text={confirm.text} onConfirm={() => act(confirm.action)} onClose={() => setConfirm(null)} />}
      <details className="mt-1 text-[11px]">
        <summary className="cursor-pointer text-muted-foreground">Arată JSON A2UI</summary>
        <pre className="mt-1 max-h-64 overflow-auto rounded-lg border border-border bg-card p-2 font-mono text-xs">
          {JSON.stringify(messages, null, 2)}
        </pre>
      </details>
    </div>
  );
}
