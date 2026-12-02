import { createPet, listUserPets } from "@/lib/pets";
import type { PetCategory, PetTrack, SpeciesId } from "@/lib/types";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(
      url.searchParams.get("nickname") ?? ""
    );
    const pets = await listUserPets(user.id);
    return jsonOk({ pets });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const pet = await createPet(user.id, {
      track: body.track as PetTrack,
      category: body.category as PetCategory,
      name: body.name as string,
      species: body.species as SpeciesId,
      goalTitle: body.goalTitle as string | undefined,
      companion: body.companion,
      schedule: body.schedule,
    });
    return jsonOk({ pet }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
