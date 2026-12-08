import { prisma } from "../db";
import { ApiError } from "../users";

export const CONTACT_ROLES = ["professor", "ta", "teammate", "other"] as const;
export type ContactRole = (typeof CONTACT_ROLES)[number];

export type ContactDto = {
  id: number;
  name: string;
  role: ContactRole;
  clues: string[];
  linkedUserId: number | null;
};

type ContactRow = {
  id: number;
  name: string;
  role: string;
  cluesJson: string;
  linkedUserId: number | null;
};

function parseClues(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function serializeContact(c: ContactRow): ContactDto {
  return {
    id: c.id,
    name: c.name,
    role: c.role as ContactRole,
    clues: parseClues(c.cluesJson),
    linkedUserId: c.linkedUserId,
  };
}

function validateName(raw: unknown): string {
  if (typeof raw !== "string") throw new ApiError(400, "invalid_contact_name");
  const name = raw.trim();
  if (name.length < 1 || name.length > 40) throw new ApiError(400, "invalid_contact_name");
  return name;
}

function validateRole(raw: unknown): ContactRole {
  if (typeof raw !== "string" || !(CONTACT_ROLES as readonly string[]).includes(raw)) {
    throw new ApiError(400, "invalid_contact_role");
  }
  return raw as ContactRole;
}

function validateClues(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length > 20) throw new ApiError(400, "invalid_contact_clues");
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") throw new ApiError(400, "invalid_contact_clues");
    const clue = item.trim();
    if (clue.length > 80) throw new ApiError(400, "invalid_contact_clues");
    if (clue && !out.includes(clue)) out.push(clue);
  }
  return out;
}

export async function listContacts(userId: number): Promise<ContactDto[]> {
  const rows = await prisma.contact.findMany({ where: { userId }, orderBy: { id: "asc" } });
  return rows.map(serializeContact);
}

export async function createContact(
  userId: number,
  input: Record<string, unknown>
): Promise<ContactDto> {
  const row = await prisma.contact.create({
    data: {
      userId,
      name: validateName(input.name),
      role: validateRole(input.role),
      cluesJson: JSON.stringify(input.clues === undefined ? [] : validateClues(input.clues)),
    },
  });
  return serializeContact(row);
}

export async function updateContact(
  userId: number,
  id: number,
  input: { name?: unknown; role?: unknown; clues?: unknown }
): Promise<ContactDto> {
  const existing = await prisma.contact.findFirst({ where: { id, userId }, select: { id: true } });
  if (!existing) throw new ApiError(404, "contact_not_found");
  const row = await prisma.contact.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: validateName(input.name) } : {}),
      ...(input.role !== undefined ? { role: validateRole(input.role) } : {}),
      ...(input.clues !== undefined ? { cluesJson: JSON.stringify(validateClues(input.clues)) } : {}),
    },
  });
  return serializeContact(row);
}

export async function deleteContact(userId: number, id: number): Promise<void> {
  const existing = await prisma.contact.findFirst({ where: { id, userId }, select: { id: true } });
  if (!existing) throw new ApiError(404, "contact_not_found");
  await prisma.$transaction([
    prisma.task.updateMany({ where: { contactId: id, pet: { userId } }, data: { contactId: null } }),
    prisma.ingestionDraft.updateMany({ where: { contactId: id, userId }, data: { contactId: null } }),
    prisma.contact.delete({ where: { id } }),
  ]);
}

/** Matches a person by exact name or any clue (course name, address, KakaoTalk display name). */
export function findContactByLabel<T extends ContactRow>(contacts: T[], label: string, role?: ContactRole): T | undefined {
  const key = label.trim().toLowerCase();
  if (!key) return undefined;
  return contacts.find(
    (c) =>
      (!role || c.role === role) &&
      (c.name.toLowerCase() === key || parseClues(c.cluesJson).some((x) => x.toLowerCase() === key))
  );
}
