import {
  enterUser,
  handleRouteError,
  jsonOk,
  readJsonBody,
} from "@/lib/users";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const result = await enterUser({
      nickname: body.nickname as string,
      birthYear: body.birthYear as number | undefined,
      birthDate: body.birthDate as string | null | undefined,
      birthHour: body.birthHour as number | null | undefined,
    });
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
