import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [react(), tailwindcss()],
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
	test: {
		include: ["src/**/*.test.{ts,tsx}"],
		coverage: {
			// Rdzeń domenowy i logika aplikacji. Rysowanie na canvasie i drzewo
			// komponentów zostają poza — testowanie ich przez jsdom kosztuje
			// więcej, niż wykrywa (patrz CLAUDE.md: rdzeń bez DOM).
			include: ["src/core/**/*.ts", "src/app/**/*.ts"],
			reporter: ["text", "html"],
		},
	},
});
