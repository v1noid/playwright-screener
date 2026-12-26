# Elysia with Bun runtime

## Getting Started
To get started with this template, simply paste this command into your terminal:
```bash
bun create elysia ./elysia-example
```

## Development
To start the development server run:
```bash
bun run dev
```

Open http://localhost:3000/ with your browser to see the result.

## Alocap integration

`src/alocap.ts` owns the Caption-X browser session, account verification, upload, and SRT export. Alocap imports this module directly and supplies the credentials and browser profile from its runtime. See the [Alocap Docker setup](../alocap/README.md) for the service commands.
