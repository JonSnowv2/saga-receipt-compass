import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Bot, ClipboardCheck, FileDown, FileText, Info, LayoutDashboard, LogOut, MessageSquare, RotateCcw, X } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { AppProvider, useApp } from "../components/app-context";
import { AgentPanel } from "../components/AgentPanel";
import { Btn, Confirm } from "../components/ui-kit";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "TERMEN" },
      { name: "description", content: "Bonuri fiscale citite de agenți AI, verificate de contabil și exportate în SAGA." },
      { name: "author", content: "Lovable" },
      { property: "og:title", content: "TERMEN" },
      { property: "og:description", content: "Bonuri fiscale citite de agenți AI, verificate de contabil și exportate în SAGA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ro">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

// Cosmetic login for the demo: one fixed account and a browser flag, no real accounts.
const AUTH_KEY = "termen_auth";
const DEMO_EMAIL = "andrei.pop@cabinetdemo.ro";
const DEMO_PASSWORD = "demo2026";

const NAV = [
  { to: "/asistent", label: "Asistent", Icon: MessageSquare },
  { to: "/", label: "Panou", Icon: LayoutDashboard },
  { to: "/revizuire", label: "Revizuire", Icon: ClipboardCheck },
  { to: "/facturi", label: "Facturi", Icon: FileText },
  { to: "/export", label: "Export", Icon: FileDown },
] as const;

function Login({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [failed, setFailed] = useState(false);
  const field = "mt-1 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim() === DEMO_EMAIL && password === DEMO_PASSWORD) {
      localStorage.setItem(AUTH_KEY, "1");
      onLogin();
    } else setFailed(true);
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-lg border border-border bg-card p-6">
        <h1 className="text-xl font-semibold tracking-wide">TERMEN</h1>
        <p className="mt-1 text-sm text-muted-foreground">Autentificare contabil</p>
        <label className="mt-5 block text-sm">
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} autoComplete="username" />
        </label>
        <label className="mt-3 block text-sm">
          Parolă
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} autoComplete="current-password" />
        </label>
        {failed && <p role="alert" className="mt-3 text-sm text-destructive">Email sau parolă incorectă</p>}
        <Btn type="submit" variant="primary" className="mt-4 w-full">Autentificare</Btn>
        <p className="mt-4 text-xs text-muted-foreground">
          Cont demo: <span className="font-mono">{DEMO_EMAIL}</span> / <span className="font-mono">{DEMO_PASSWORD}</span>
        </p>
      </form>
    </main>
  );
}

function Shell({ onLogout }: { onLogout: () => void }) {
  const { demoMode, setDemoMode, agentRunning, agentOpen, setAgentOpen, resetDemo, error, clearError } = useApp();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  // Asistent has its own activity feed, so the side panel is not shown there.
  const onAssistant = useRouterState({ select: (s) => s.location.pathname === "/asistent" });
  return (
    <div className="flex min-h-screen">
      {/* Below md the menu shows icons only, so the page keeps its width. */}
      <nav className="sticky top-0 flex h-screen w-12 shrink-0 flex-col border-r border-border bg-card md:w-48">
        <div className="px-4 py-4 text-base font-semibold tracking-wide">
          T<span className="max-md:hidden">ERMEN</span>
        </div>
        {NAV.map(({ to, label, Icon }) => (
          <Link
            key={to}
            to={to}
            title={label}
            activeOptions={{ exact: true, includeSearch: false }}
            className="flex items-center gap-2 border-l-2 border-transparent px-4 py-2 text-sm text-muted-foreground hover:bg-muted"
            activeProps={{ className: "border-l-primary! font-medium text-foreground!" }}
          >
            <Icon className="size-4 shrink-0" />
            <span className="max-md:sr-only">{label}</span>
          </Link>
        ))}
        <Link
          to="/permisiuni"
          title="Ce poate face agentul"
          className="mt-auto flex items-center gap-1.5 px-4 py-3 text-xs text-muted-foreground hover:text-foreground"
          activeProps={{ className: "text-foreground!" }}
        >
          <Info className="size-3.5 shrink-0" />
          <span className="max-md:sr-only">Ce poate face agentul</span>
        </Link>
      </nav>
      <div className={`flex min-w-0 flex-1 flex-col ${onAssistant ? "h-dvh" : ""}`}>
        <header className="flex flex-wrap items-center justify-end gap-3 border-b border-border bg-card px-4 py-2 text-sm">
          <label className="flex cursor-pointer items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={demoMode}
              aria-label="Mod demo"
              onClick={() => setDemoMode(!demoMode)}
              className={`h-5 w-9 rounded-full border border-border p-0.5 ${demoMode ? "bg-primary" : "bg-muted"}`}
            >
              <span className={`block size-3.5 rounded-full bg-card transition-transform ${demoMode ? "translate-x-4" : ""}`} />
            </button>
            Mod demo
          </label>
          {demoMode && (
            <Btn variant="danger" disabled={agentRunning || resetting} onClick={() => setConfirmReset(true)}>
              <RotateCcw className="size-4" />
              {resetting ? "Se resetează…" : "Resetează demo"}
            </Btn>
          )}
          <span className="mr-auto" />
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border border-current px-2 py-0.5 text-xs font-medium ${agentRunning ? "text-primary" : "text-muted-foreground"}`}
          >
            <Bot className="size-3.5" />
            {agentRunning ? "Agent lucrează…" : "Agent inactiv"}
          </span>
          <Btn onClick={() => setAgentOpen(!agentOpen)}>Panou agent</Btn>
          <span>Andrei Pop</span>
          <Btn onClick={onLogout}>
            <LogOut className="size-4" />
            Deconectare
          </Btn>
        </header>
        {error && (
          <div role="alert" className="flex items-center justify-between border-b border-border bg-card px-4 py-2 text-sm text-destructive">
            {error}
            <button type="button" aria-label="Închide mesajul" onClick={clearError}>
              <X className="size-4" />
            </button>
          </div>
        )}
        <main className={onAssistant ? "min-h-0 flex-1 p-2 md:p-3" : "flex-1 p-3 md:p-6"}>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
        </main>
      </div>
      {agentOpen && !onAssistant && <AgentPanel />}
      {confirmReset && (
        <Confirm
          text="Șterge toate bonurile, semnalările și pozele?"
          onConfirm={() => {
            setResetting(true);
            void resetDemo().finally(() => setResetting(false));
          }}
          onClose={() => setConfirmReset(false)}
        />
      )}
    </div>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // null until the browser has read the login flag, so the server and first client render match.
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => setAuthed(localStorage.getItem(AUTH_KEY) === "1"), []);

  return (
    <QueryClientProvider client={queryClient}>
      {authed === null ? (
        <div className="min-h-screen" />
      ) : authed ? (
        <AppProvider>
          <Shell
            onLogout={() => {
              localStorage.removeItem(AUTH_KEY);
              setAuthed(false);
            }}
          />
        </AppProvider>
      ) : (
        <Login onLogin={() => setAuthed(true)} />
      )}
    </QueryClientProvider>
  );
}
