import JSZip from "jszip";
import { setStatus } from "./data";
import type { Client, Doc, Receipt } from "./receipts";
import { sagaArchiveName, sagaFileName, sagaXml } from "./saga";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Builds the SAGA ZIP for the client's approved receipts in the browser, downloads it and marks them exported. */
export async function exportSaga(client: Client, docs: Doc[]) {
  const ready = docs.filter(
    (d): d is Doc & { receipt_data: Receipt } => d.client_id === client.id && d.status === "approved" && !!d.receipt_data,
  );
  if (!ready.length) return;
  const zip = new JSZip();
  for (const d of ready) {
    let name = sagaFileName(d.receipt_data);
    // Two receipts with the same supplier, number and date must not overwrite each other.
    for (let n = 2; zip.file(name); n++) name = sagaFileName(d.receipt_data).replace(".xml", `_${n}.xml`);
    zip.file(name, sagaXml(d.receipt_data, client));
  }
  downloadBlob(await zip.generateAsync({ type: "blob" }), sagaArchiveName(client.cui));
  await setStatus(ready.map((d) => d.id), "exported");
}
