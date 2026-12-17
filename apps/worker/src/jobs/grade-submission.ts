import crypto from "crypto";
import { prisma } from "@promptcode/db";
import { evaluateSubmissionThroughRouter } from "../evaluators/router.js";

function decryptTransientKey(encrypted: string): string | undefined {
  const secret =
    process.env.BYOK_ENCRYPTION_KEY ?? process.env.CLERK_SECRET_KEY ?? "";
  if (!secret || !encrypted.includes(":")) return undefined;
  try {
    const [ivHex, tagHex, dataHex] = encrypted.split(":");
    if (!ivHex || !tagHex || !dataHex) return undefined;
    const key = crypto.createHash("sha256").update(secret).digest();
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return undefined;
  }
}

export async function gradeSubmission(
  submissionId: string,
  jobPayload?: unknown
): Promise<void> {
  const payloadObj =
    jobPayload && typeof jobPayload === "object"
      ? (jobPayload as Record<string, unknown>)
      : null;

  const userApiKey =
    typeof payloadObj?.encUserApiKey === "string"
      ? decryptTransientKey(payloadObj.encUserApiKey)
      : undefined;

  const { result, progression, cacheHit } =
    await evaluateSubmissionThroughRouter(submissionId, {
      ...(userApiKey ? { userApiKey } : {}),
    });

  // Immediately scrub transient encrypted key from Job payload after processing
  if (payloadObj?.encUserApiKey) {
    await prisma.job
      .updateMany({
        where: { submissionId },
        data: { payload: {} },
      })
      .catch(() => undefined);
  }

  console.log(
    `[grade-submission] Submission ${submissionId} scored ${result.score}/100 ` +
      `[engine=${result.evaluatorEngine}, strategy=${result.evaluationStrategy}, ` +
      `cache=${cacheHit ? "HIT" : "MISS"}, xp=+${progression.xpAwarded}, ` +
      `ratingDelta=${progression.ratingDelta >= 0 ? "+" : ""}${progression.ratingDelta}, ` +
      `latency=${result.executionTimeMs}ms]`
  );
}
