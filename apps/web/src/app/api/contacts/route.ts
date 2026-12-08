import { createContact, listContacts } from "@/lib/contacts";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request) {
  try {
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    return jsonOk({ contacts: await listContacts(user.id) });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const contact = await createContact(user.id, body);
    return jsonOk({ contact }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
