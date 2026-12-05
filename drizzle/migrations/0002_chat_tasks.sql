CREATE TABLE public.chat_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  goal text NOT NULL CHECK (goal IN ('upload', 'process', 'full')),
  step text NOT NULL CHECK (step IN ('awaiting_upload', 'processing', 'awaiting_decision', 'awaiting_final', 'done')),
  pending_document_id uuid REFERENCES public.documents(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_tasks TO anon, authenticated;
GRANT ALL ON public.chat_tasks TO service_role;
ALTER TABLE public.chat_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Demo: open access" ON public.chat_tasks FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
-- Only one active task at a time.
CREATE UNIQUE INDEX chat_tasks_one_active ON public.chat_tasks ((true)) WHERE step <> 'done';