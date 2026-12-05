ALTER TABLE public.chat_tasks DROP CONSTRAINT chat_tasks_goal_check;
ALTER TABLE public.chat_tasks ADD CONSTRAINT chat_tasks_goal_check CHECK (goal = ANY (ARRAY['upload'::text, 'process'::text, 'full'::text, 'resolve_flags'::text]));
ALTER TABLE public.chat_tasks DROP CONSTRAINT chat_tasks_step_check;
ALTER TABLE public.chat_tasks ADD CONSTRAINT chat_tasks_step_check CHECK (step = ANY (ARRAY['awaiting_upload'::text, 'processing'::text, 'awaiting_decision'::text, 'awaiting_flag'::text, 'awaiting_final'::text, 'done'::text]));