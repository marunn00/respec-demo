import type { AgentEvent } from "@prisma/client";
import type { DecisionReceiptDto } from "../contracts";
import { prisma } from "../db";
import { ApiError } from "../users";
import { requirePet } from "./commitments";

export function decisionDto(row: AgentEvent): DecisionReceiptDto {
  return {
    id: row.id, petId: row.petId, at: row.at.toISOString(), intent: row.intent, reason: row.reason,
    source: row.source === "agent" ? "agent" : "rules", evidence: JSON.parse(row.evidenceJson), policyChecks: JSON.parse(row.policyChecksJson),
    result: row.result as DecisionReceiptDto["result"], nextCheckAt: row.nextCheckAt?.toISOString() ?? null, commitmentId: row.commitmentId,
    canReduce: row.intent !== "safety_checkin",
  };
}
export async function getDecision(userId: number, petId: number, messageId: number): Promise<DecisionReceiptDto> {
  await requirePet(userId, petId);
  const row = await prisma.agentEvent.findFirst({ where: { petId, messageId } });
  if (!row) throw new ApiError(404, "decision_not_found");
  return decisionDto(row);
}
