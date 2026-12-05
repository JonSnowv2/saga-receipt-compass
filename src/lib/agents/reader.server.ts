import { agentDatabase } from "./database.server";
import { must } from "@/lib/receipts";
import { groqJson, VISION_MODEL } from "./groq.server";
import { ReaderOutput, type ReaderInput } from "./schemas";

const PROMPT = `Ești un cititor de bonuri fiscale românești. Extrage datele din imagine și răspunde DOAR cu un obiect JSON cu exact aceste chei:
{"supplier_name","supplier_cui","buyer_cui","receipt_number","receipt_date":"YYYY-MM-DD","is_fiscal_receipt":bool,"lines":[{"line_no","description","qty","unit_price","vat_rate":21|11|0,"line_total"}],"total"}
Reguli:
- CIF / CUI = codul fiscal. CIF-ul din antetul bonului este al furnizorului (supplier_cui). „CIF client” (sau „CUI client”, „CIF cumpărător”) este al cumpărătorului (buyer_cui); dacă nu apare pe bon, buyer_cui este null.
- Litera de TVA de pe fiecare linie: A = 21%, B = 11%. vat_rate este 21, 11 sau 0.
- Prețurile includ TVA. qty, unit_price, line_total și total sunt numere. line_no începe de la 1.
- receipt_date în format YYYY-MM-DD (pe bon apare de obicei DD.MM.YYYY). receipt_number este text.
- is_fiscal_receipt este true doar dacă documentul este un bon fiscal.
- Nu inventa niciodată valori: dacă ceva nu se vede clar, pune null.`;

/**
 * Reads one receipt with the vision model, always. Only if that fails, and only for a demo receipt in demo mode,
 * the saved demo result is used instead (fallback: true).
 */
export async function readReceipt(input: ReaderInput, local = false): Promise<{ output: ReaderOutput; fallback: boolean }> {
  try {
    return { output: await readWithVision(input), fallback: false };
  } catch (e) {
    if (!input.demo_mode || !input.demo_key) throw e;
    const db = await agentDatabase(local);
    const saved = must(
      await db.from("demo_reader_results").select("result").eq("demo_key", input.demo_key).maybeSingle(),
    );
    if (!saved) throw e;
    console.error("reader: vision read failed, using the saved demo result", e);
    return { output: ReaderOutput.parse(saved.result), fallback: true };
  }
}

async function readWithVision(input: ReaderInput): Promise<ReaderOutput> {
  return ReaderOutput.parse(
    await groqJson(VISION_MODEL, [
      { role: "system", content: PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: "Extrage datele acestui bon ca JSON." },
          { type: "image_url", image_url: { url: input.image_url } },
        ],
      },
    ], undefined, input.demo_mode && input.demo_key ? { maxRetries: 0, timeoutMs: 12_000 } : {}),
  );
}
