CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  cui text NOT NULL,
  caen_code text NOT NULL,
  caen_label text NOT NULL,
  client_profile text NOT NULL DEFAULT ''
);
CREATE TABLE public.client_profile_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  profile text NOT NULL,
  source text NOT NULL CHECK (source IN ('seed','agent','human')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX client_profile_versions_client_id_idx ON public.client_profile_versions (client_id);
CREATE TABLE public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  demo_key text,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','ok','flagged','needs_decision','approved','rejected','exported','error')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_client_id_idx ON public.documents (client_id);
CREATE TABLE public.receipt_data (
  document_id uuid PRIMARY KEY REFERENCES public.documents(id) ON DELETE CASCADE,
  supplier_name text,
  supplier_cui text,
  buyer_cui text,
  receipt_number text,
  receipt_date date,
  total numeric(12,2),
  is_fiscal_receipt boolean,
  human_edited_fields text[] NOT NULL DEFAULT '{}',
  lines jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE TABLE public.flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  code text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('medium','critical')),
  explanation text NOT NULL,
  suggested_action text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  resolved_by text CHECK (resolved_by IN ('human','agent')),
  note text
);
CREATE INDEX flags_document_id_idx ON public.flags (document_id);
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  supplier_cui text NOT NULL,
  number text NOT NULL,
  issue_date date NOT NULL,
  total numeric(12,2) NOT NULL
);
CREATE INDEX invoices_client_id_idx ON public.invoices (client_id);
CREATE TABLE public.demo_reader_results (
  demo_key text PRIMARY KEY,
  result jsonb NOT NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients, public.client_profile_versions, public.documents, public.receipt_data, public.flags, public.invoices, public.demo_reader_results TO anon, authenticated;
GRANT ALL ON public.clients, public.client_profile_versions, public.documents, public.receipt_data, public.flags, public.invoices, public.demo_reader_results TO service_role;

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_profile_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demo_reader_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Demo: open access" ON public.clients FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Demo: open access" ON public.client_profile_versions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Demo: open access" ON public.documents FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Demo: open access" ON public.receipt_data FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Demo: open access" ON public.flags FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Demo: open access" ON public.invoices FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Demo: open access" ON public.demo_reader_results FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Demo: read receipts" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'receipts');
CREATE POLICY "Demo: add receipts" ON storage.objects FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'receipts');
CREATE POLICY "Demo: delete receipts" ON storage.objects FOR DELETE TO anon, authenticated USING (bucket_id = 'receipts');

INSERT INTO public.clients (id, name, cui, caen_code, caen_label, client_profile) VALUES
  ('00000000-0000-0000-0000-000000000001', 'Construcții Nord SRL (fictiv)', 'RO10000001', '4120', 'Lucrări de construcții a clădirilor', 'Firmă de construcții. Cumpără materiale, unelte, combustibil pentru 2 autoutilitare. Fără cheltuieli de protocol. Nu ține foi de parcurs.'),
  ('00000000-0000-0000-0000-000000000002', 'Pixel Soft SRL (fictiv)', 'RO10000002', '6201', 'Realizare soft la comandă', 'Firmă IT cu birou. Cumpără consumabile de birou, cafea și apă pentru birou, accesorii IT. Nu are autoturisme.');
INSERT INTO public.client_profile_versions (client_id, profile, source)
  SELECT id, client_profile, 'seed' FROM public.clients;
INSERT INTO public.invoices (client_id, supplier_cui, number, issue_date, total) VALUES
  ('00000000-0000-0000-0000-000000000001', 'RO20000007', 'BD-1001', '2026-12-03', 1250.00);

INSERT INTO public.demo_reader_results (demo_key, result) VALUES
('R01', '{"supplier_name":"Dedeman (fictiv)","supplier_cui":"RO20000001","buyer_cui":"RO10000001","receipt_number":"1001","receipt_date":"2026-12-02","is_fiscal_receipt":true,"lines":[{"line_no":1,"description":"CIMENT 40KG","qty":10,"unit_price":32.00,"vat_rate":21,"line_total":320.00}],"total":320.00}'),
('R02', '{"supplier_name":"Dedeman (fictiv)","supplier_cui":"RO20000001","buyer_cui":"RO10000002","receipt_number":"1002","receipt_date":"2026-12-02","is_fiscal_receipt":true,"lines":[{"line_no":1,"description":"CIMENT 40KG","qty":10,"unit_price":32.00,"vat_rate":21,"line_total":320.00}],"total":320.00}'),
('R03', '{"supplier_name":"OMV (fictiv)","supplier_cui":"RO20000002","buyer_cui":"RO10000001","receipt_number":"2001","receipt_date":"2026-12-04","is_fiscal_receipt":true,"lines":[{"line_no":1,"description":"MOTORINA","qty":60,"unit_price":7.50,"vat_rate":21,"line_total":450.00},{"line_no":2,"description":"SPALATORIE AUTO","qty":1,"unit_price":30.00,"vat_rate":21,"line_total":30.00},{"line_no":3,"description":"SANDWICH PUI","qty":1,"unit_price":15.00,"vat_rate":11,"line_total":15.00}],"total":495.00}'),
('R04', '{"supplier_name":"Kaufland (fictiv)","supplier_cui":"RO20000003","buyer_cui":"RO10000002","receipt_number":"3001","receipt_date":"2026-12-06","is_fiscal_receipt":true,"lines":[{"line_no":1,"description":"CAFEA BOABE","qty":1,"unit_price":89.99,"vat_rate":11,"line_total":89.99},{"line_no":2,"description":"APA 6X2L","qty":1,"unit_price":17.99,"vat_rate":11,"line_total":17.99},{"line_no":3,"description":"VIN ROSU","qty":2,"unit_price":39.99,"vat_rate":21,"line_total":79.98},{"line_no":4,"description":"CHIPSURI","qty":2,"unit_price":8.99,"vat_rate":11,"line_total":17.98},{"line_no":5,"description":"DETERGENT VASE","qty":1,"unit_price":14.99,"vat_rate":21,"line_total":14.99}],"total":220.93}'),
('R08', '{"supplier_name":"Lidl (fictiv)","supplier_cui":"RO20000006","buyer_cui":null,"receipt_number":"6001","receipt_date":"2026-12-10","is_fiscal_receipt":true,"lines":[{"line_no":1,"description":"MANUSI LUCRU","qty":5,"unit_price":12.00,"vat_rate":21,"line_total":60.00}],"total":60.00}'),
('R09', '{"supplier_name":"Brico Depot (fictiv)","supplier_cui":"RO20000007","buyer_cui":"RO10000001","receipt_number":"7001","receipt_date":"2026-12-03","is_fiscal_receipt":true,"lines":[{"line_no":1,"description":"ADEZIV GRESIE","qty":25,"unit_price":50.00,"vat_rate":21,"line_total":1250.00}],"total":1250.00}'),
('R10', '{"supplier_name":"Dedeman (fictiv)","supplier_cui":"RO20000001","buyer_cui":"RO10000001","receipt_number":"1001","receipt_date":"2026-12-02","is_fiscal_receipt":true,"lines":[{"line_no":1,"description":"CIMENT 40KG","qty":10,"unit_price":32.00,"vat_rate":21,"line_total":320.00}],"total":320.00}'),
('R11', '{"supplier_name":"Profi (fictiv)","supplier_cui":"RO20000008","buyer_cui":"RO10000001","receipt_number":"8001","receipt_date":"2026-12-11","is_fiscal_receipt":true,"lines":[{"line_no":1,"description":"PIZZA","qty":4,"unit_price":35.00,"vat_rate":11,"line_total":140.00},{"line_no":2,"description":"SUC","qty":4,"unit_price":7.00,"vat_rate":11,"line_total":28.00}],"total":168.00}'),
('R12', '{"supplier_name":"Profi (fictiv)","supplier_cui":"RO20000008","buyer_cui":"RO10000001","receipt_number":"8002","receipt_date":"2026-12-15","is_fiscal_receipt":true,"lines":[{"line_no":1,"description":"SANDVIS","qty":6,"unit_price":12.00,"vat_rate":11,"line_total":72.00},{"line_no":2,"description":"APA","qty":6,"unit_price":2.50,"vat_rate":11,"line_total":15.00}],"total":87.00}');