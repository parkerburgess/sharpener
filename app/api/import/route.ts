import { NextResponse } from "next/server";
import { dal, ImportValidationError } from "@/lib/dal";
import { badRequest, serverError } from "@/lib/api-response";
import { parseImportQuestions } from "@/lib/import-validation";
import { readJsonBody } from "@/lib/request-parsing";

export async function POST(request: Request) {
  try {
    const questions = parseImportQuestions(await readJsonBody(request));
    await dal.importQuestions(questions);
    return NextResponse.json({ imported: questions.length });
  } catch (err) {
    if (err instanceof ImportValidationError) {
      return badRequest(`Nothing was imported. ${err.message}`);
    }
    console.error("[API] POST import failed", err);
    return serverError("Import failed; nothing was imported. Try again.");
  }
}
