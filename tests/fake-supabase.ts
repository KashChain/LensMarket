import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeSupabaseOptions {
  /** Table whose INSERT requests fail with HTTP 500 (simulates a DB write error). */
  failOnInsert?: string;
  /** Force Supabase Auth user creation to fail with this error. */
  authCreateError?: { status: number; code?: string; message: string };
}

export interface FakeSupabase {
  url: string;
  rows: Record<string, Array<Record<string, unknown>>>;
  authUsers: Map<string, Record<string, unknown>>;
  createdAuthUsers: string[];
  deletedAuthUsers: string[];
  close: () => Promise<void>;
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

function sendEmpty(res: ServerResponse, status: number): void {
  res.writeHead(status);
  res.end();
}

/**
 * Minimal in-memory stand-in for the Supabase Auth admin API and PostgREST
 * endpoints used by the registration flow. It lets tests exercise the real
 * Supabase driver without a live project or network access.
 */
export async function startFakeSupabase(options: FakeSupabaseOptions = {}): Promise<FakeSupabase> {
  const rows: Record<string, Array<Record<string, unknown>>> = {};
  const authUsers = new Map<string, Record<string, unknown>>();
  const createdAuthUsers: string[] = [];
  const deletedAuthUsers: string[] = [];

  const tableRows = (table: string): Array<Record<string, unknown>> => {
    rows[table] ??= [];
    return rows[table];
  };

  const server = createServer(async (req, res) => {
    try {
      const method = req.method ?? "GET";
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const pathname = url.pathname;

      /* --------------------------- Supabase Auth --------------------------- */
      if (pathname === "/auth/v1/admin/users" && method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
        if (options.authCreateError) {
          const { status, code, message } = options.authCreateError;
          sendJson(res, status, {
            code: code ?? "unexpected_failure",
            error_code: code ?? "unexpected_failure",
            msg: message,
            message,
          });
          return;
        }
        const email = String(body.email ?? "").toLowerCase();
        if ([...authUsers.values()].some((user) => user.email === email)) {
          sendJson(res, 422, {
            code: "email_exists",
            error_code: "email_exists",
            msg: "A user with this email address has already been registered",
          });
          return;
        }
        const id = randomUUID();
        const user = {
          id,
          email,
          user_metadata: body.user_metadata ?? {},
          created_at: new Date().toISOString(),
        };
        authUsers.set(id, user);
        createdAuthUsers.push(id);
        sendJson(res, 200, user);
        return;
      }

      const authUserMatch = pathname.match(/^\/auth\/v1\/admin\/users\/([^/]+)$/);
      if (authUserMatch) {
        const id = decodeURIComponent(authUserMatch[1]);
        if (method === "GET") {
          const user = authUsers.get(id);
          if (!user) {
            sendJson(res, 404, { code: "user_not_found", error_code: "user_not_found", msg: "User not found" });
            return;
          }
          sendJson(res, 200, user);
          return;
        }
        if (method === "DELETE") {
          await readBody(req);
          deletedAuthUsers.push(id);
          authUsers.delete(id);
          sendJson(res, 200, {});
          return;
        }
      }

      /* ------------------------------ PostgREST ---------------------------- */
      if (pathname.startsWith("/rest/v1/")) {
        const table = pathname.slice("/rest/v1/".length).split("/")[0];
        const list = tableRows(table);

        if (method === "GET") {
          sendJson(res, 200, list, { "content-range": `0-${list.length}/${list.length}` });
          return;
        }

        if (method === "POST") {
          if (options.failOnInsert === table) {
            sendJson(res, 500, {
              code: "XX000",
              message: "simulated database failure",
              details: null,
              hint: null,
            });
            return;
          }
          const body = JSON.parse((await readBody(req)) || "[]") as unknown;
          const items = (Array.isArray(body) ? body : [body]) as Array<Record<string, unknown>>;
          for (const item of items) list.push(structuredClone(item));
          const accept = String(req.headers.accept ?? "");
          if (accept.includes("application/vnd.pgrst.object+json")) {
            sendJson(res, 201, items[0]);
          } else {
            sendJson(res, 201, items);
          }
          return;
        }

        if (method === "DELETE") {
          for (const [key, value] of url.searchParams.entries()) {
            const match = value.match(/^eq\.(.*)$/);
            if (!match) continue;
            const expected = match[1];
            for (let i = list.length - 1; i >= 0; i -= 1) {
              if (String(list[i][key]) === expected) list.splice(i, 1);
            }
          }
          sendEmpty(res, 204);
          return;
        }

        if (method === "PATCH") {
          const patch = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
          for (const [key, value] of url.searchParams.entries()) {
            const match = value.match(/^eq\.(.*)$/);
            if (!match) continue;
            for (const row of list) {
              if (String(row[key]) === match[1]) Object.assign(row, patch);
            }
          }
          sendJson(res, 200, list);
          return;
        }
      }

      sendJson(res, 404, { message: `No fake route for ${method} ${pathname}` });
    } catch (error) {
      sendJson(res, 500, { message: (error as Error).message });
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${address.port}`,
    rows,
    authUsers,
    createdAuthUsers,
    deletedAuthUsers,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
