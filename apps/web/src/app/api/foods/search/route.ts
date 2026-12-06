import { catalogWith } from "@/lib/meal/foods";
import { listUserFoods } from "@/lib/meal/customFoods";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

const normalize = (s: string) => s.replace(/\s+/g, "").toLocaleLowerCase("ko");
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const query = normalize((url.searchParams.get("q") ?? "").slice(0, 80));
    const foods = catalogWith(await listUserFoods(user.id));
    const items = foods.map((food, index) => {
      const name = normalize(food.name); const aliases = food.aliases.map(normalize);
      const rank = !query ? 0 : name === query ? 0 : name.startsWith(query) ? 1 : aliases.some(a => a === query || a.startsWith(query)) ? 2 : name.includes(query) || aliases.some(a => a.includes(query)) ? 3 : 4;
      return { food, index, rank };
    }).filter(i => i.rank < 4).sort((a, b) => a.rank - b.rank || a.index - b.index).slice(0, 8).map(({ food }) => ({ code: food.code, name: food.name, servingLabel: "1인분" }));
    return jsonOk({ items });
  } catch (error) { return handleRouteError(error); }
}
