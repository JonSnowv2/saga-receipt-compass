import { useRef, useState } from "react";
import { uploadReceipt } from "@/lib/data";
import { DEMO_RECEIPTS } from "@/lib/demo-receipts";
import type { Client } from "@/lib/receipts";
import { useApp } from "./app-context";
import { ReceiptSvg, svgToPng } from "./ReceiptSvg";
import { Btn, Modal } from "./ui-kit";

const MAX_FILES = 10;
const TYPES = ["image/jpeg", "image/png"];
type Item = { blob: Blob; demoKey: string | null };

export function UploadDialog({ client, onClose }: { client: Client; onClose: () => void }) {
  const { demoMode, run, startAgent } = useApp();
  const [files, setFiles] = useState<File[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const demoRef = useRef<HTMLDivElement>(null);
  const demo = DEMO_RECEIPTS.filter((r) => r.clientCui === client.cui);

  const pick = (list: File[]) => {
    if (list.length > MAX_FILES) setMessage(`Poți încărca cel mult ${MAX_FILES} bonuri odată.`);
    else if (list.some((f) => !TYPES.includes(f.type))) setMessage("Sunt acceptate doar imagini JPG sau PNG.");
    else {
      setMessage(null);
      setFiles(list);
      return;
    }
    setFiles([]);
  };

  const send = async (make: () => Promise<Item[]>) => {
    setProgress("Se pregătește…");
    const ids: string[] = [];
    const ok = await run(async () => {
      const items = await make();
      for (const [i, item] of items.entries()) {
        setProgress(`Se încarcă ${i + 1}/${items.length}…`);
        ids.push(await uploadReceipt(client.id, item.blob, item.demoKey));
      }
    });
    setProgress(null);
    // Whatever was uploaded goes to the agents, even if a later file failed.
    if (ids.length) startAgent({ mode: "process", document_ids: ids });
    if (ok) onClose();
  };

  const demoItems = () =>
    Promise.all(
      [...(demoRef.current?.querySelectorAll("svg") ?? [])].map(async (svg) => ({
        blob: await svgToPng(svg),
        demoKey: svg.dataset["demoKey"] ?? null,
      })),
    );

  return (
    <Modal title={`Încarcă bonuri — ${client.name}`} onClose={onClose}>
      <label className="block text-sm">
        <span className="text-muted-foreground">Imagini JPG sau PNG, cel mult {MAX_FILES}</span>
        <input
          type="file"
          accept={TYPES.join(",")}
          multiple
          className="mt-2 block w-full text-sm"
          onChange={(e) => pick([...(e.target.files ?? [])])}
        />
      </label>
      {message && <p className="mt-2 text-sm text-destructive">{message}</p>}
      {progress && <p className="mt-2 text-sm text-muted-foreground">{progress}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {demoMode && (
          <Btn disabled={!!progress} onClick={() => send(demoItems)}>
            Încarcă bonuri demo
          </Btn>
        )}
        <Btn onClick={onClose}>Renunță</Btn>
        <Btn
          variant="primary"
          disabled={!files.length || !!progress}
          onClick={() => send(async () => files.map((blob) => ({ blob, demoKey: null })))}
        >
          Încarcă
        </Btn>
      </div>
      {demoMode && (
        <div ref={demoRef} className="hidden">
          {demo.map((r) => (
            <ReceiptSvg key={r.key} data={r} />
          ))}
        </div>
      )}
    </Modal>
  );
}
