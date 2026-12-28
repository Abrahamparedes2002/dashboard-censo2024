"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const host = "127.0.0.1";
const port = Number(process.env.PORT || 8080);
const files = {
  "/": { name: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { name: "index.html", type: "text/html; charset=utf-8" },
  "/ine.jpg": { name: "ine.jpg", type: "image/jpeg" },
  "/styles.css": { name: "styles.css", type: "text/css; charset=utf-8" },
  "/app.js": { name: "app.js", type: "text/javascript; charset=utf-8" },
  "/assets/vendor/leaflet/leaflet.css": { name: "assets/vendor/leaflet/leaflet.css", type: "text/css; charset=utf-8" },
  "/assets/vendor/leaflet/leaflet.js": { name: "assets/vendor/leaflet/leaflet.js", type: "text/javascript; charset=utf-8" },
  "/data/censo2024.json": { name: "data/censo2024.json", type: "application/json; charset=utf-8" },
  "/data/censo2024_etiquetado.json": { name: "data/censo2024_etiquetado.json", type: "application/json; charset=utf-8" },
  "/data/venezuela-map.geojson": { name: "data/venezuela-map.geojson", type: "application/geo+json; charset=utf-8" }
};

const server = http.createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Method not allowed");
    return;
  }

  let pathname;
  try {
    pathname = new URL(request.url, `http://${host}`).pathname;
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  const asset = files[pathname];
  if (!asset) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  const filePath = path.resolve(root, asset.name);
  fs.readFile(filePath, (error, contents) => {
    if (error) {
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Unable to read dashboard asset");
      return;
    }

    response.writeHead(200, {
      "Content-Type": asset.type,
      "Content-Length": contents.length,
      "Cache-Control": "no-cache"
    });
    response.end(request.method === "HEAD" ? undefined : contents);
  });
});

server.listen(port, host, () => {
  console.log(`Dashboard listo en http://${host}:${port}`);
});

server.on("error", (error) => {
  console.error(`No se pudo iniciar el servidor: ${error.message}`);
  process.exitCode = 1;
});
