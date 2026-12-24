import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 3000,
    strictPort: true,
    watch: {
      ignored: ["**/mobile/**", "**/supabase/**", "**/docs/**", "**/dist/**", "**/.git/**"],
    },
  },
  optimizeDeps: {
    entries: ["index.html"],
  },
  plugins: [
    react(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    // Prevent duplicate React instances causing "r is not a function" errors
    dedupe: ["react", "react-dom", "react/jsx-runtime"],
  },
});
