import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { evidence } from "@/lib/db/schema";
import { PROOF_CONFIG } from "@/lib/proof/config";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { recomputeSkillState } from "@/lib/proof/recompute";
import { checkPublicLinkReachability } from "@/lib/adapters/link-check";

const CertificateSchema = z.object({
  skillId: z.string(),
  kind: z.enum(["certificate", "lab", "competition", "internship"]).default("certificate"),
  title: z.string().min(2),
  issuer: z.string().min(2),
  sourceUrl: z.string().optional(),
  credentialId: z.string().optional(),
});

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Sign in as a student first." }, { status: 401 });
  }

  try {
    const body = CertificateSchema.parse(await req.json());
    if (!SKILL_BY_ID.has(body.skillId)) {
      return NextResponse.json({ error: "Unknown skill." }, { status: 400 });
    }

    const trimmedUrl = body.sourceUrl?.trim() || "";
    const trimmedCredentialId = body.credentialId?.trim() || "";
    let linkCheck = null;

    if (trimmedUrl) {
      linkCheck = await checkPublicLinkReachability(trimmedUrl, 5000);
    }

    const hasReachableLink = Boolean(linkCheck?.reachable);
    const hasVerifiableCredentialId = Boolean(trimmedCredentialId);
    let strength: "strong" | "weak" = "weak";
    let baseConfidence: number = PROOF_CONFIG.otherEvidence.competitionLabInternship;

    if (body.kind === "certificate") {
      const verifiedRef = hasReachableLink || hasVerifiableCredentialId;
      strength = verifiedRef ? "strong" : "weak";
      baseConfidence = verifiedRef
        ? PROOF_CONFIG.certificate.withUrlConfidence
        : PROOF_CONFIG.certificate.withoutUrlConfidence;
    }

    const updated = await withTenant(session.tenantId, session.role, async (tx) => {
      await tx.insert(evidence).values({
        id: crypto.randomUUID(),
        tenantId: session.tenantId,
        studentId: session.studentId!,
        skillId: body.skillId,
        type: body.kind,
        sourceUrl: trimmedUrl || null,
        capturedAt: new Date(),
        strength,
        baseConfidence,
        summary: {
          title: body.title.trim(),
          issuer: body.issuer.trim(),
          credentialId: trimmedCredentialId || null,
          linkStatus: linkCheck?.status ?? (trimmedUrl ? "unchecked" : "none"),
          linkHttpStatus: linkCheck?.httpStatus ?? null,
          linkReason: linkCheck?.reason ?? null,
        },
      });

      return recomputeSkillState({
        tx,
        tenantId: session.tenantId,
        studentId: session.studentId!,
        skillId: body.skillId,
        actorType: "student",
        actorId: session.userId,
        source: body.kind,
      });
    });

    return NextResponse.json({ ok: true, result: updated, linkCheck });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not add evidence" },
      { status: 400 }
    );
  }
}
