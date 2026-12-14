import http from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { WorkframeError } from "./correctness.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ics": "text/calendar; charset=utf-8",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'",
};

function isAllowedHost(hostHeader) {
  if (!hostHeader) return false;
  const host = hostHeader.split(":")[0].toLowerCase();
  return host === "127.0.0.1" || host === "localhost";
}

function isAllowedOrigin(originHeader) {
  if (!originHeader) return true; // Same-origin non-CORS or curl/test
  try {
    const u = new URL(originHeader);
    return u.hostname === "127.0.0.1" || u.hostname === "localhost";
  } catch {
    return false;
  }
}

async function readJsonBody(req, maxBytes) {
  return new Promise((resolveBody, rejectBody) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        rejectBody(new WorkframeError(413, "BODY_TOO_LARGE", `요청 크기가 제한(${maxBytes}B)을 초과했습니다.`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolveBody({});
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text) return resolveBody({});
      try {
        resolveBody(JSON.parse(text));
      } catch {
        rejectBody(new WorkframeError(400, "INVALID_JSON", "JSON 본문 형식이 올바르지 않습니다."));
      }
    });
    req.on("error", () => rejectBody(new WorkframeError(400, "BODY_READ_ERROR", "요청 본문을 읽지 못했습니다.")));
  });
}

export function createPetHttpServer({
  staticDir,
  sharedClientDir = null,
  getRevision = () => 0,
  maxBodyBytes = 65536,
  routes = [],
  csrfToken = randomBytes(24).toString("hex"),
} = {}) {
  const staticRoot = staticDir ? resolve(staticDir) : null;
  const sharedRoot = sharedClientDir ? resolve(sharedClientDir) : null;

  function sendJson(res, statusCode, payload, extraHeaders = {}) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
      ...SECURITY_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Respec-Revision": String(getRevision()),
      ...extraHeaders,
    });
    res.end(body);
  }

  function sendText(res, statusCode, text, contentType = "text/plain; charset=utf-8", extraHeaders = {}) {
    res.writeHead(statusCode, {
      ...SECURITY_HEADERS,
      "Content-Type": contentType,
      "Cache-Control": "no-store",
      "X-Respec-Revision": String(getRevision()),
      ...extraHeaders,
    });
    res.end(text);
  }

  const server = http.createServer(async (req, res) => {
    const requestId = randomUUID();
    try {
      if (!isAllowedHost(req.headers.host)) {
        return sendJson(res, 403, { ok: false, code: "FORBIDDEN_HOST", message: "허용되지 않은 Host입니다.", requestId });
      }
      if (!isAllowedOrigin(req.headers.origin)) {
        return sendJson(res, 403, { ok: false, code: "FORBIDDEN_ORIGIN", message: "허용되지 않은 Origin입니다.", requestId });
      }

      const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
      const method = (req.method ?? "GET").toUpperCase();

      if (method === "GET" && url.pathname === "/api/v1/bootstrap") {
        return sendJson(res, 200, { ok: true, token: csrfToken, revision: getRevision() });
      }

      if (url.pathname.startsWith("/api/")) {
        if (method !== "GET" && method !== "HEAD") {
          const supplied = req.headers["x-respec-token"];
          if (supplied !== csrfToken) {
            return sendJson(res, 403, {
              ok: false,
              code: "CSRF_TOKEN_INVALID",
              message: "요청 보안 토큰이 유효하지 않습니다.",
              requestId,
            });
          }
        }

        for (const route of routes) {
          if (route.method !== method) continue;
          const match = route.pattern instanceof RegExp ? url.pathname.match(route.pattern) : url.pathname === route.pattern ? [] : null;
          if (!match) continue;
          const body = method === "GET" || method === "HEAD" ? {} : await readJsonBody(req, route.maxBodyBytes ?? maxBodyBytes);
          const idemKey = typeof req.headers["idempotency-key"] === "string" ? req.headers["idempotency-key"].trim() : null;
          const result = await route.handler({ req, res, url, params: match.groups ?? {}, body, idemKey, requestId });
          if (res.writableEnded) return;
          if (result?.rawText !== undefined) {
            return sendText(res, result.statusCode ?? 200, result.rawText, result.contentType, result.headers);
          }
          return sendJson(res, result?.statusCode ?? 200, result?.body ?? result, result?.headers);
        }

        return sendJson(res, 404, { ok: false, code: "NOT_FOUND", message: "요청한 API 경로가 없습니다.", requestId });
      }

      // Shared workframe client module (/workframe/client-sync.mjs)
      if (sharedRoot && url.pathname.startsWith("/workframe/")) {
        const rel = url.pathname.slice("/workframe/".length);
        const candidate = resolve(join(sharedRoot, rel));
        if (candidate.startsWith(sharedRoot) && existsSync(candidate) && statSync(candidate).isFile()) {
          const ext = extname(candidate);
          res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": MIME[ext] ?? "application/octet-stream" });
          res.end(readFileSync(candidate));
          return;
        }
      }

      // Static web UI with path traversal protection
      if (staticRoot) {
        const reqPath = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
        let target = resolve(join(staticRoot, reqPath));
        if (!target.startsWith(staticRoot) || !existsSync(target) || !statSync(target).isFile()) {
          target = resolve(join(staticRoot, "index.html"));
        }
        if (existsSync(target) && statSync(target).isFile()) {
          const ext = extname(target);
          res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": MIME[ext] ?? "application/octet-stream" });
          res.end(readFileSync(target));
          return;
        }
      }

      return sendJson(res, 404, { ok: false, code: "NOT_FOUND", message: "페이지를 찾을 수 없습니다.", requestId });
    } catch (err) {
      if (err instanceof WorkframeError) {
        return sendJson(res, err.status, {
          ok: false,
          code: err.code,
          message: err.message,
          retryable: err.retryable,
          requestId,
        });
      }
      return sendJson(res, 500, {
        ok: false,
        code: "INTERNAL_ERROR",
        message: "요청 처리 중 예기치 않은 오류가 발생했습니다.",
        retryable: false,
        requestId,
      });
    }
  });

  return {
    server,
    csrfToken,
    async listen(port = 0, host = "127.0.0.1") {
      await new Promise((resolveListen, rejectListen) => {
        server.once("error", rejectListen);
        server.listen(port, host, () => resolveListen());
      });
      const addr = server.address();
      return { host: addr.address, port: addr.port, url: `http://${addr.address}:${addr.port}` };
    },
    close() {
      return new Promise((resolveClose) => server.close(() => resolveClose()));
    },
  };
}
