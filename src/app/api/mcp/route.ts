import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createConnector } from "@/lib/connector";
import { connectorUser } from "@/lib/connector-key";

export const dynamic = "force-dynamic";

/**
 * The address you give Claude as a custom connector. Every request stands on
 * its own and carries the account's key, so there are no sessions to keep.
 */
export async function POST(request: Request): Promise<Response> {
  const userId = await connectorUser(request);
  if (userId === null) {
    return Response.json({ error: "Wrong or missing key." }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await createConnector(userId).connect(transport);
  return transport.handleRequest(request);
}
