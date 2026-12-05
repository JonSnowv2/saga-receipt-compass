import { AlertTriangle, Ban, Check, CheckCheck, CircleHelp, FileDown, Loader, OctagonAlert, X, type LucideIcon } from "lucide-react";
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { DisplayState } from "@/lib/receipts";

const VARIANTS = {
  primary: "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
  outline: "border-border bg-card text-foreground hover:bg-muted",
  danger: "border-border bg-card text-destructive hover:bg-destructive/10",
};

export function Btn({
  variant = "outline",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium whitespace-nowrap disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
    />
  );
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-lg border border-border bg-card p-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-3 text-base font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ text, onConfirm, onClose }: { text: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal title="Confirmare" onClose={onClose}>
      <p className="text-sm">{text}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Btn onClick={onClose}>Renunță</Btn>
        <Btn
          variant="primary"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          Confirmă
        </Btn>
      </div>
    </Modal>
  );
}

export function Drawer({
  title,
  width,
  backdrop = false,
  onClose,
  children,
}: {
  title: string;
  width: number;
  backdrop?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  useEscape(onClose);
  return (
    <>
      {backdrop && <div className="fixed inset-0 z-30 bg-foreground/30" onClick={onClose} />}
      <aside
        role="dialog"
        aria-label={title}
        style={{ width }}
        className="fixed top-0 right-0 z-40 flex h-full max-w-full flex-col border-l border-border bg-card shadow-lg"
      >
        <header className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" aria-label="Închide" onClick={onClose} className="rounded-lg p-1 hover:bg-muted">
            <X className="size-4" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </aside>
    </>
  );
}

const CHIPS: Record<DisplayState, [label: string, Icon: LucideIcon, color: string]> = {
  ok: ["OK", Check, "text-success"],
  flagged: ["Semnalat", AlertTriangle, "text-warning"],
  critical: ["Critic", X, "text-destructive"],
  needs_decision: ["Necesită decizie", CircleHelp, "text-primary"],
  approved: ["Aprobat", CheckCheck, "text-success"],
  rejected: ["Respins", Ban, "text-destructive"],
  exported: ["Exportat", FileDown, "text-muted-foreground"],
  error: ["Eroare", OctagonAlert, "text-destructive"],
  processing: ["În procesare", Loader, "text-muted-foreground"],
};

export function StatusChip({ state }: { state: DisplayState }) {
  const [label, Icon, color] = CHIPS[state];
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg border border-current px-2 py-0.5 text-xs font-medium whitespace-nowrap ${color}`}>
      <Icon className="size-3.5" />
      {label}
    </span>
  );
}
