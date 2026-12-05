import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { uploadReceipt } from "@/lib/data";
import { DEMO_RECEIPTS } from "@/lib/demo-receipts";
import type { Client } from "@/lib/receipts";
import { useApp } from "./app-context";
import { ReceiptSvg, svgToPng } from "./ReceiptSvg";
import { Btn, Modal } from "./ui-kit";

const MAX_FILES = 10;
const MAX_SIDE = 1600;

/** Shrinks a photo in the browser to at most 1600 px on its longer side and saves it as JPEG (quality 0.85). */
async function toJpeg(file: Blob): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("JPEG conversion failed"))), "image/jpeg", 0.85),
  );
}
type Item = { blob: Blob; demoKey: string | null };

export function UploadDialog({ client, onClose }: { client: Client; onClose: () => void }) {
  const { startAgent } = useApp();
  return (
    <Modal title={`Încarcă bonuri — ${client.name}`} onClose={onClose}>
      <UploadForm client={client} onUploaded={(ids) => startAgent({ mode: "process", document_ids: ids })} onClose={onClose} />
    </Modal>
  );
}

/** The photo picker and the demo receipts list; used by the dialog and by the chat's upload card. */
export function UploadForm({
  client,
  onUploaded,
  onClose,
}: {
  client: Client;
  onUploaded: (ids: string[]) => void;
  onClose?: () => void;
}) {
  const { demoMode, run } = useApp();
  const [files, setFiles] = useState<File[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const demoRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const demo = DEMO_RECEIPTS.filter((r) => r.clientCui === client.cui);
  const [unchecked, setUnchecked] = useState<string[]>([]);
  const chosen = demo.filter((r) => !unchecked.includes(r.key));

  const pick = (list: File[]) => {
    if (list.length > MAX_FILES) setMessage(`Poți încărca cel mult ${MAX_FILES} bonuri odată.`);
    else if (list.some((f) => !f.type.startsWith("image/"))) setMessage("Sunt acceptate doar imagini.");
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
    if (ids.length) onUploaded(ids);
    if (ok) onClose?.();
  };

  const demoItems = () =>
    Promise.all(
      [...(demoRef.current?.querySelectorAll("svg") ?? [])].map(async (svg) => ({
        blob: await svgToPng(svg),
        demoKey: svg.dataset["demoKey"] ?? null,
      })),
    );

  return (
    <>
      <div className="text-sm">
        <Btn variant="primary" className="w-full py-2.5" disabled={!!progress} onClick={() => fileRef.current?.click()}>
          <ImagePlus className="size-4" />
          Alege fotografii de bonuri
        </Btn>
        <input
          ref={fileRef}
          type="file"
          aria-label="Alege fotografii de bonuri"
          accept="image/*"
          capture="environment"
          multiple
          className="hidden"
          onChange={(e) => pick([...(e.target.files ?? [])])}
        />
        <p className="mt-2 text-xs text-muted-foreground">Fotografii sau imagini, cel mult {MAX_FILES}</p>
        {!!files.length && (
          <ul className="mt-2 space-y-1">
            {files.map((file, i) => <li key={i} className="break-all">{file.name}</li>)}
          </ul>
        )}
      </div>
      {message && <p className="mt-2 text-sm text-destructive">{message}</p>}
      {progress && <p className="mt-2 text-sm text-muted-foreground">{progress}</p>}
      {demoMode && (
        <fieldset className="mt-4 text-sm">
          <legend className="text-muted-foreground">Bonuri demo</legend>
          {demo.map((r) => (
            <label key={r.key} className="mt-1 flex items-center gap-2 font-mono">
              <input
                type="checkbox"
                checked={!unchecked.includes(r.key)}
                onChange={(e) =>
                  setUnchecked(e.target.checked ? unchecked.filter((k) => k !== r.key) : [...unchecked, r.key])
                }
              />
              {r.key} {r.supplier} {r.lines.reduce((sum, [, qty, price]) => sum + qty * price, 0).toFixed(2)}
            </label>
          ))}
        </fieldset>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {demoMode && (
          <Btn disabled={!!progress || !chosen.length} onClick={() => send(demoItems)}>
            Încarcă bonuri demo
          </Btn>
        )}
        {onClose && <Btn onClick={onClose}>Renunță</Btn>}
        <Btn
          variant="primary"
          disabled={!files.length || !!progress}
          onClick={() => send(() => Promise.all(files.map(async (f) => ({ blob: await toJpeg(f), demoKey: null }))))}
        >
          Încarcă
        </Btn>
      </div>
      {demoMode && (
        <div ref={demoRef} className="hidden">
          {chosen.map((r) => (
            <ReceiptSvg key={r.key} data={r} />
          ))}
        </div>
      )}
    </>
  );
}
