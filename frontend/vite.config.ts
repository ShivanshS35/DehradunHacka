import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const mod = (path: string) => join(import.meta.dirname, "node_modules", path);
/** Files the PDF and OCR readers fetch by name. Served from our own site, so nothing loads from elsewhere. */
const readerFiles = [
  mod("tesseract.js/dist/worker.min.js"),
  ...["lstm", "simd-lstm", "relaxedsimd-lstm"].map(k => mod(`tesseract.js-core/tesseract-core-${k}.wasm.js`)),
  mod("@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"),
  mod("pdfjs-dist/legacy/build/pdf.worker.min.mjs"),
  ...readdirSync(mod("pdfjs-dist/wasm")).filter(f => /^(jbig2|openjpeg|qcms).*\.(wasm|js)$/.test(f)).map(f => mod("pdfjs-dist/wasm/" + f)),
];
const reader: Plugin = {
  name: "reader-files",
  configureServer(server) {
    server.middlewares.use("/reader", (req, res, next) => {
      const file = readerFiles.find(f => basename(f) === basename((req.url ?? "").split("?")[0]));
      if (!file) return next();
      res.setHeader("content-type", /\.m?js$/.test(file) ? "text/javascript" : file.endsWith(".wasm") ? "application/wasm" : "application/octet-stream");
      createReadStream(file).pipe(res);
    });
  },
  generateBundle() {
    for (const f of readerFiles) this.emitFile({ type: "asset", fileName: "reader/" + basename(f), source: readFileSync(f) });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), reader],
  resolve: { alias: { "@": join(import.meta.dirname, "src") } },
  server: { port: 5173, strictPort: true, proxy: { "/api": "http://127.0.0.1:8000" } },
});
