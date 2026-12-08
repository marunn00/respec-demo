import { listClassBlocks, replaceClassBlocks } from "@/lib/timetable/service";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request) {
  try {
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    return jsonOk({ blocks: await listClassBlocks(user.id) });
  } catch (err) {
    return handleRouteError(err);
  }
}

/** Confirms a parsed or edited list: replaces all of the user's class blocks. */
export async function PUT(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk({ blocks: await replaceClassBlocks(user.id, body.blocks, body.source) });
  } catch (err) {
    return handleRouteError(err);
  }
}
