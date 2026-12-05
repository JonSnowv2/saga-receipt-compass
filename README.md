# Saga Receipt Compass

Romanian receipt review, agent processing and SAGA export.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/bab378cf-f365-4ae7-a0b2-aaa5d512c3cb).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

### Run the agents locally

Before starting, copy `.env.example` to `.env.local`. The example contains the public configuration for this fictional demo. Add your own `GROQ_API_KEY` and a random `LOCAL_AGENT_TOKEN` to `.env.local` (generate a token with `openssl rand -hex 32`). Neither secret may have a `VITE_` prefix. Restart `npm run dev` after changing these settings.

Open the address printed by the dev command using `localhost` or `127.0.0.1`. Log in with the demo credentials, open a client from Panou and upload a receipt. The verifier calls the local reader over HTTP, then streams checks and decisions back to the agent panel. Groq calls use your own key and may incur charges.

Local agents use the existing anonymous demo permissions, not a Cloud service key. **Local runs read and modify the same fictional data as the hosted app**, including uploads, statuses and profiles. Hosted secrets remain in Lovable Cloud and are not downloaded with the repository.

### Environment files and Git

`.env.local` is already ignored by the repository's `*.local` rule. Keep your secrets there and never add private keys to `.env`. Lovable requires its public `.env` to stay tracked for published builds and blocks changes to `.gitignore` here. The tracked `.env` and `.env.example` must contain only public configuration, never private keys.

The previously tracked `.env` contains public configuration. Removing its current tracking would not remove it from older commits; repository history has not been rewritten.
