import { defineConfig } from "vite"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
  plugins: [tailwindcss()],
  base: "/ui/",
  server: { proxy: { "/api": "http://127.0.0.1:5050" } },
})
