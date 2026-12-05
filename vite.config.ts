// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv, type Plugin } from "vite";

// Server settings are loaded only during development, never defined into browser bundles.
const localServerEnv: Plugin = {
  name: "local-agent-server-env",
  apply: "serve",
  config(_, { mode }) {
    const env = loadEnv(mode, process.cwd(), "");
    for (const name of ["GROQ_API_KEY", "LOCAL_AGENT_TOKEN", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"]) {
      if (!process.env[name] && env[name]) process.env[name] = env[name];
    }
  },
};

export default defineConfig({
  vite: { plugins: [localServerEnv] },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
