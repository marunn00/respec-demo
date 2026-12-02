import { getLlmRuntimeStatus } from "@/lib/llm/client";
import { jsonOk } from "@/lib/users";

export async function GET() {
  return jsonOk({
    version: "2.0.0",
    llm: getLlmRuntimeStatus(),
  });
}
