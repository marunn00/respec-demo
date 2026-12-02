import {
  diffSnapshots,
  snapshotPdf,
  type PdfSnapshot,
} from "@respec/domain-study-schedule";
import { prisma } from "@/lib/db";
import { SCHEDULE_MEMORY_KEYS } from "@/lib/pets";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  requireUserByNickname,
} from "@/lib/users";

const MAX_PDF_BYTES = 15 * 1024 * 1024;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ApiError(400, "invalid_form_data");
    }

    const user = await requireUserByNickname(formData.get("nickname"));
    const pet = await prisma.pet.findFirst({
      where: { id: petId, userId: user.id },
      select: { id: true },
    });
    if (!pet) throw new ApiError(404, "pet_not_found");

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new ApiError(400, "missing_pdf_file");
    }
    if (file.size > MAX_PDF_BYTES) {
      throw new ApiError(413, "pdf_too_large");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    let nextSnapshot: PdfSnapshot;
    try {
      nextSnapshot = await snapshotPdf(bytes, file.lastModified || Date.now());
    } catch {
      throw new ApiError(400, "invalid_pdf_file");
    }

    const prevMemory = await prisma.petMemory.findUnique({
      where: {
        petId_key: { petId, key: SCHEDULE_MEMORY_KEYS.pdfSnapshot },
      },
      select: { content: true },
    });

    let prevSnapshot: PdfSnapshot | null = null;
    if (prevMemory?.content) {
      try {
        prevSnapshot = JSON.parse(prevMemory.content) as PdfSnapshot;
      } catch {
        prevSnapshot = null;
      }
    }

    await prisma.petMemory.upsert({
      where: {
        petId_key: { petId, key: SCHEDULE_MEMORY_KEYS.pdfSnapshot },
      },
      create: {
        petId,
        key: SCHEDULE_MEMORY_KEYS.pdfSnapshot,
        content: JSON.stringify(nextSnapshot),
        importance: 3,
      },
      update: {
        content: JSON.stringify(nextSnapshot),
        importance: 3,
      },
    });

    if (!prevSnapshot) {
      return jsonOk({
        baselineCreated: true,
        verified: false,
        pageCount: nextSnapshot.pageCount,
        changedPages: [],
        minutesWindow: 0,
        note: "첫 번째 PDF 스냅샷을 저장했습니다. 필기 후 다시 올리면 변경된 페이지만 로컬 해시로 자동 인증합니다.",
      });
    }

    const diff = diffSnapshots(prevSnapshot, nextSnapshot);
    return jsonOk({
      baselineCreated: false,
      verified: diff.changed,
      pageCount: nextSnapshot.pageCount,
      changedPages: diff.changedPages,
      pageCountChanged: diff.pageCountChanged,
      minutesWindow: diff.minutesWindow,
      note: diff.changed
        ? `총 ${diff.changedPages.length}개 페이지의 필기/내용 변화가 로컬 해시로 확인되었습니다.`
        : "이전 스냅샷과 동일한 PDF입니다. 필기 추가 후 다시 올려 주세요.",
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
