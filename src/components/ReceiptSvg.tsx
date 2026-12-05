import type { DemoReceipt } from "@/lib/demo-receipts";

const W = 300;
const ROW = 18;
const VAT_LETTER: Record<number, string> = { 21: "A", 11: "B" };
type Row = { left?: string; right?: string; center?: string; bold?: boolean };

/** Draws a Romanian thermal receipt. Colours are literal because the SVG is turned into a standalone image. */
export function ReceiptSvg({ data }: { data: DemoReceipt }) {
  const rule: Row = { center: "-".repeat(34) };
  const total = data.lines.reduce((s, [, qty, price]) => s + qty * price, 0);
  const rows: Row[] = [
    { center: data.supplier, bold: true },
    { center: `CIF: ${data.supplierCui}` },
    rule,
    ...data.lines.flatMap(([description, qty, price, vat]): Row[] => [
      { left: description },
      { left: `  ${qty} x ${price.toFixed(2)}`, right: `${(qty * price).toFixed(2)} ${VAT_LETTER[vat] ?? ""}` },
    ]),
    rule,
    { left: "TOTAL", right: total.toFixed(2), bold: true },
    { left: "A=21%  B=11%" },
    ...(data.buyerCui ? [{ left: `CIF client: ${data.buyerCui}` }] : []),
    { left: `DATA: ${data.date.split("-").reverse().join(".")}`, right: `NR: ${data.nr}` },
    rule,
    { center: "BON FISCAL", bold: true },
  ];
  const H = rows.length * ROW + 28;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      data-demo-key={data.key}
      fontFamily="'Courier New', Courier, monospace"
      fontSize="13"
      fill="#1A1A1A"
    >
      <rect width={W} height={H} fill="#FFFFFF" />
      {rows.map((r, i) => {
        const y = 26 + i * ROW;
        const weight = r.bold ? "bold" : "normal";
        return (
          <g key={i} fontWeight={weight}>
            {r.center && <text x={W / 2} y={y} textAnchor="middle">{r.center}</text>}
            {r.left && <text x={14} y={y} xmlSpace="preserve">{r.left}</text>}
            {r.right && <text x={W - 14} y={y} textAnchor="end">{r.right}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** Converts a rendered SVG to a PNG in the browser, at twice its size. */
export async function svgToPng(svg: SVGSVGElement): Promise<Blob> {
  const w = svg.width.baseVal.value;
  const h = svg.height.baseVal.value;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = w * 2;
  canvas.height = h * 2;
  canvas.getContext("2d")?.drawImage(img, 0, 0, w * 2, h * 2);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG conversion failed"))), "image/png"),
  );
}
