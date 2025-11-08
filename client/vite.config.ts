import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import solidPlugin from "vite-plugin-solid";
import devtools from "solid-devtools/vite";

export default defineConfig({
  plugins: [devtools(), solidPlugin(), tailwindcss()],
  server: {
    port: 4003,
    allowedHosts: ["screener.v1noid.com"],
  },
  preview: {
    port: 4003,
    allowedHosts: ["screener.v1noid.com"],
  },
  build: {
    target: "esnext",
  },
});
