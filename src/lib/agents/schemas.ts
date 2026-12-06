import { z } from "zod";

const text = z.union([z.string(), z.number()]).transform(String).nullable();

/** A CUI is "RO" + digits; a photo read as "R0…" (zero for the letter O) is corrected before it is saved, shown or exported. */
const cuiText = text.transform((v) => (typeof v === "string" ? v.replace(/^\s*R0(?=\d)/i, "RO") : v));

/** What the reader agent returns for one receipt. */
export const ReaderOutput = z.object({
  supplier_name: z.string().nullable(),
  supplier_cui: cuiText,
  buyer_cui: cuiText,
  receipt_number: text,
  receipt_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  is_fiscal_receipt: z.boolean(),
  lines: z.array(
    z.object({
      line_no: z.number().int(),
      description: z.string(),
      qty: z.number(),
      unit_price: z.number(),
      vat_rate: z.union([z.literal(21), z.literal(11), z.literal(0)]),
      line_total: z.number(),
    }),
  ),
  total: z.number().nullable(),
});
export type ReaderOutput = z.infer<typeof ReaderOutput>;

/** The data part the verifier sends to the reader over A2A. */
export const ReaderInput = z.object({
  document_id: z.string(),
  image_url: z.string().url(),
  demo_key: z.string().nullable(),
  demo_mode: z.boolean(),
});
export type ReaderInput = z.infer<typeof ReaderInput>;

export const A2ARequest = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]),
  method: z.literal("message/send"),
  params: z.object({ message: z.object({ parts: z.array(z.object({ kind: z.string(), data: z.unknown() })) }) }),
});
export const A2AResponse = z.object({
  result: z.object({
    kind: z.literal("task"),
    status: z.object({ state: z.literal("completed") }),
    metadata: z.object({ fallback: z.boolean() }).optional(),
    artifacts: z.array(z.object({ parts: z.array(z.object({ kind: z.literal("data"), data: z.unknown() })) })).min(1),
  }),
});

/** The text model's judgement of one receipt. */
export const JudgeOutput = z.object({
  lines: z.array(
    z.object({
      line_no: z.number().int(),
      verdict: z.enum(["business", "personal", "uncertain"]),
      deductibility: z.enum(["full", "half", "none"]),
      account_code: z.enum(["6022", "6028", "6021", "6231", "611", "628"]),
      reason: z.string(),
    }),
  ),
  flags: z.array(
    z.object({
      code: z.enum(["A1", "A2", "A3", "A4", "A6"]),
      severity: z.enum(["medium", "critical"]),
      explanation: z.string(),
      suggested_action: z.string(),
    }),
  ),
  confidence: z.number().min(0).max(1),
  question: z.string().nullable(),
});
export type JudgeOutput = z.infer<typeof JudgeOutput>;

export const ProfileOutput = z.object({ profile: z.string().min(1) });

export const APPROVAL_OPTIONS = ["De acord cu agentul", "Business", "Personal"] as const;

/** Chat requests that code turns into steps; "explain" and "other" are answered by the reply alone. */
export const TaskIntent = z.enum(["upload", "process", "full", "summary", "resolve_flags", "resolve_all"]);
/** The text model's only job in chat: understand the request and write a short reply. */
export const ChatIntent = z.object({
  intent: z.enum([...TaskIntent.options, "explain", "other"]),
  client_name: z.string().nullable(),
  flag_id: z.string().nullable(),
  reply: z.string(),
});
/** A click on an A2UI card; it starts a new run. */
export const UserAction = z.object({
  surfaceId: z.string(),
  action: z.string(),
  context: z.record(z.string(), z.unknown()).default({}),
});

/** The accountant's click on a critical-flag card. */
export const FlagAnswer = z.object({
  flag_id: z.string(),
  choice: z.enum(["reject", "approve", "delete", "dismiss"]),
  note: z.string().nullish(),
});

/** What the browser sends to start a run (AG-UI RunAgentInput, only the parts used). */
export const RunBody = z.object({
  threadId: z.string(),
  runId: z.string(),
  messages: z.array(z.object({ role: z.string(), content: z.unknown().optional() }).passthrough()).default([]),
  forwardedProps: z
    .object({
      mode: z.enum(["process", "learn", "chat"]).optional(),
      text: z.string().max(1000).optional(),
      userAction: UserAction.optional(),
      /** The client the conversation is about, remembered by the browser. */
      client_id: z.string().optional(),
      document_ids: z.array(z.string().uuid()).optional(),
      flag_id: z.string().uuid().optional(),
      note: z.string().optional(),
      demo_mode: z.boolean().default(true),
    })
    .default({ demo_mode: true }),
});
export const ApprovalAnswer = z.object({
  document_id: z.string().uuid(),
  answer: z.enum(APPROVAL_OPTIONS),
  note: z.string().nullish(),
});
