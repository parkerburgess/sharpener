/*
 * Fills the question bank: tops up every topic × level to
 * TARGET_PER_SLOT multiple-choice questions, generating the missing ones
 * with Claude.
 *
 * Run with:  npm run generate:questions
 * Preview:   npm run generate:questions -- --dry-run   (no API calls, no writes)
 * (node --env-file=.env.local, so DB settings and ANTHROPIC_API_KEY come
 * from the environment.)
 *
 * Safe to re-run: each slot only gets what it is short of. Each batch is
 * saved in its own transaction, so a failure loses only that batch.
 * Existing questions are never changed or deleted.
 *
 * Standalone like seed-mock-exams.mts: plain node can't resolve the app's
 * "@/" imports, so the validation rules from lib/import-validation.ts are
 * repeated here (3–5 options, exactly one correct).
 */
import sql from "mssql";
import Anthropic from "@anthropic-ai/sdk";
import type {
  BetaContentBlock,
  BetaMessage,
  BetaTextBlock,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";

// #region Settings
const TARGET_PER_SLOT = 50;
const BATCH_SIZE = 10;
const QUESTION_TYPE = "Multiple Choice";

// Slots run side by side; batches within a slot run one after another so
// each batch can see the questions the previous one added.
const SLOT_CONCURRENCY = 4;

// Same model setup as app/api/generate-questions/route.ts.
const GENERATION_MODEL = "claude-sonnet-5-5";
const FALLBACK_MODEL = "claude-sonnet-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_OUTPUT_TOKENS = 32000;

// A batch that fails validation or the API is retried this many times
// before the slot gives up.
const MAX_BATCH_ATTEMPTS = 3;

const MIN_ANSWER_OPTIONS = 3;
const MAX_ANSWER_OPTIONS = 5;

const IS_DRY_RUN = process.argv.includes("--dry-run");
// #endregion

type LookupRow = { id: number; displayText: string };
type AnswerOption = { text: string; isCorrectAnswer: boolean };
type GeneratedQuestion = {
  text: string;
  explanation: string;
  answerOptions: AnswerOption[];
};
type Slot = {
  topic: LookupRow;
  level: LookupRow;
  questionTypeId: number;
  shortBy: number;
};
type SlotOutcome = { slot: Slot; added: number; error: string | null };

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function slotName(slot: Slot): string {
  return `${slot.topic.displayText} / ${slot.level.displayText}`;
}

// #region Database
async function loadLookup(
  pool: sql.ConnectionPool,
  table: "Level" | "Topic" | "QuestionType",
): Promise<LookupRow[]> {
  const result = await pool.request().query<LookupRow>(`
    SELECT ${table}Id AS id, DisplayText AS displayText
    FROM [sharpener].[${table}]
    ORDER BY ${table}Id
  `);
  return result.recordset;
}

async function loadSlotQuestionTexts(
  pool: sql.ConnectionPool,
  slot: Slot,
): Promise<string[]> {
  const result = await pool
    .request()
    .input("topicId", sql.Int, slot.topic.id)
    .input("levelId", sql.Int, slot.level.id)
    .input("questionTypeId", sql.Int, slot.questionTypeId)
    .query<{ Text: string }>(`
      SELECT Q.Text
      FROM [sharpener].Question Q
      WHERE Q.TopicId = @topicId
        AND Q.LevelId = @levelId
        AND Q.QuestionTypeId = @questionTypeId
      ORDER BY Q.QuestionId
    `);
  return result.recordset.map((row) => row.Text);
}

async function insertQuestion(
  transaction: sql.Transaction,
  slot: Slot,
  question: GeneratedQuestion,
): Promise<void> {
  const questionResult = await new sql.Request(transaction)
    .input("topicId", sql.Int, slot.topic.id)
    .input("levelId", sql.Int, slot.level.id)
    .input("questionTypeId", sql.Int, slot.questionTypeId)
    .input("text", sql.NVarChar(sql.MAX), question.text)
    .input("explanation", sql.NVarChar(sql.MAX), question.explanation)
    .query<{ QuestionId: number }>(`
      INSERT INTO [sharpener].Question (TopicId, LevelId, QuestionTypeId, Text, Explanation)
      VALUES (@topicId, @levelId, @questionTypeId, @text, @explanation);
      SELECT CAST(SCOPE_IDENTITY() AS INT) AS QuestionId;
    `);
  const questionId = questionResult.recordset[0].QuestionId;

  const optionRequest = new sql.Request(transaction).input(
    "questionId",
    sql.Int,
    questionId,
  );
  const optionValues = question.answerOptions.map((option, i) => {
    optionRequest.input(`text${i}`, sql.NVarChar(sql.MAX), option.text);
    optionRequest.input(`isCorrect${i}`, sql.Bit, option.isCorrectAnswer);
    return `(@questionId, @text${i}, @isCorrect${i})`;
  });
  await optionRequest.query(`
    INSERT INTO [sharpener].AnswerOption (QuestionId, Text, IsCorrectAnswer)
    VALUES ${optionValues.join(", ")};
  `);
}

async function saveBatch(
  pool: sql.ConnectionPool,
  slot: Slot,
  questions: GeneratedQuestion[],
): Promise<void> {
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    for (const question of questions) {
      await insertQuestion(transaction, slot, question);
    }
    await transaction.commit();
  } catch (err) {
    await transaction.rollback();
    throw err;
  }
}

async function loadSlots(pool: sql.ConnectionPool): Promise<Slot[]> {
  const [topics, levels, questionTypes] = await Promise.all([
    loadLookup(pool, "Topic"),
    loadLookup(pool, "Level"),
    loadLookup(pool, "QuestionType"),
  ]);
  const questionType = questionTypes.find(
    (row) => row.displayText === QUESTION_TYPE,
  );
  if (!questionType) {
    throw new Error(`QuestionType "${QUESTION_TYPE}" not found`);
  }

  const countResult = await pool
    .request()
    .input("questionTypeId", sql.Int, questionType.id)
    .query<{ TopicId: number; LevelId: number; QuestionCount: number }>(`
      SELECT Q.TopicId, Q.LevelId, COUNT(*) AS QuestionCount
      FROM [sharpener].Question Q
      WHERE Q.QuestionTypeId = @questionTypeId
      GROUP BY Q.TopicId, Q.LevelId
    `);
  const countsByKey = new Map<string, number>();
  for (const row of countResult.recordset) {
    countsByKey.set(`${row.TopicId}-${row.LevelId}`, row.QuestionCount);
  }

  const slots: Slot[] = [];
  for (const topic of topics) {
    for (const level of levels) {
      const existing = countsByKey.get(`${topic.id}-${level.id}`) ?? 0;
      slots.push({
        topic,
        level,
        questionTypeId: questionType.id,
        shortBy: Math.max(0, TARGET_PER_SLOT - existing),
      });
    }
  }
  return slots;
}
// #endregion

// #region Generation
function buildPrompt(
  slot: Slot,
  count: number,
  existingTexts: string[],
): string {
  const existingList =
    existingTexts.length === 0
      ? "(none yet)"
      : existingTexts.map((text, i) => `${i + 1}. ${text}`).join("\n");

  return `Generate questions for a self exam.

Requirements:
- Question count: ${count}
- topic: ${slot.topic.displayText}
- Level: ${slot.level.displayText}
- questionType: '${QUESTION_TYPE}'
- Each question has exactly one correct answer
- Do not write questions that imply multiple selections
- Each question has between ${MIN_ANSWER_OPTIONS} and ${MAX_ANSWER_OPTIONS} answer options, vary the count across questions
- Vary which position holds the correct answer
- Do not repeat concepts across questions
- Do not repeat or closely rephrase any of the existing questions below; cover different concepts
- Include a 2-4 sentence explanation for the correct answer

Existing ${slot.level.displayText} questions for ${slot.topic.displayText}:
${existingList}`;
}

// Structured output makes the API enforce this shape, so replies always parse.
function buildQuestionsSchema(): Record<string, unknown> {
  const answerOptionSchema = {
    type: "object",
    properties: {
      text: { type: "string" },
      isCorrectAnswer: { type: "boolean" },
    },
    required: ["text", "isCorrectAnswer"],
    additionalProperties: false,
  };
  const questionSchema = {
    type: "object",
    properties: {
      text: { type: "string" },
      explanation: { type: "string" },
      answerOptions: { type: "array", items: answerOptionSchema },
    },
    required: ["text", "explanation", "answerOptions"],
    additionalProperties: false,
  };
  return {
    type: "object",
    properties: {
      questions: { type: "array", items: questionSchema },
    },
    required: ["questions"],
    additionalProperties: false,
  };
}

function isTextBlock(block: BetaContentBlock): block is BetaTextBlock {
  return block.type === "text";
}

// Only the text after the last fallback block belongs to the finishing model.
function finalAnswerText(message: BetaMessage): string {
  const lastFallbackIndex = message.content.findLastIndex(
    (block) => block.type === "fallback",
  );
  return message.content
    .slice(lastFallbackIndex + 1)
    .filter(isTextBlock)
    .map((block) => block.text)
    .join("");
}

function findQuestionProblem(question: GeneratedQuestion): string | null {
  if (!question.text.trim()) return "empty question text";
  if (!question.explanation.trim()) return "empty explanation";
  const optionCount = question.answerOptions.length;
  if (optionCount < MIN_ANSWER_OPTIONS || optionCount > MAX_ANSWER_OPTIONS) {
    return `${optionCount} answer options`;
  }
  if (question.answerOptions.some((option) => !option.text.trim())) {
    return "an empty answer option";
  }
  const correctCount = question.answerOptions.filter(
    (option) => option.isCorrectAnswer,
  ).length;
  if (correctCount !== 1) return `${correctCount} correct answers`;
  return null;
}

async function requestBatch(
  client: Anthropic,
  slot: Slot,
  count: number,
  existingTexts: string[],
): Promise<GeneratedQuestion[]> {
  const stream = client.beta.messages.stream({
    model: GENERATION_MODEL,
    max_tokens: MAX_OUTPUT_TOKENS,
    betas: [FALLBACK_BETA],
    fallbacks: [{ model: FALLBACK_MODEL }],
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema: buildQuestionsSchema() },
    },
    messages: [
      { role: "user", content: buildPrompt(slot, count, existingTexts) },
    ],
  });
  const message = await stream.finalMessage();

  if (message.stop_reason === "refusal") {
    throw new Error("the model declined the request");
  }
  if (message.stop_reason === "max_tokens") {
    throw new Error("the response was cut off");
  }

  const parsed = JSON.parse(finalAnswerText(message)) as {
    questions: GeneratedQuestion[];
  };
  const existingLower = new Set(
    existingTexts.map((text) => text.trim().toLowerCase()),
  );
  const accepted: GeneratedQuestion[] = [];
  for (const question of parsed.questions) {
    const problem = findQuestionProblem(question);
    if (problem) {
      console.warn(`  ${slotName(slot)}: dropped a question with ${problem}`);
      continue;
    }
    const key = question.text.trim().toLowerCase();
    if (existingLower.has(key)) continue;
    existingLower.add(key);
    accepted.push(question);
  }
  // Extra questions beyond what was asked for would overshoot the target.
  return accepted.slice(0, count);
}

async function fillSlot(
  pool: sql.ConnectionPool,
  client: Anthropic,
  slot: Slot,
): Promise<SlotOutcome> {
  let added = 0;
  let failedAttempts = 0;

  while (added < slot.shortBy) {
    const count = Math.min(BATCH_SIZE, slot.shortBy - added);
    try {
      const existingTexts = await loadSlotQuestionTexts(pool, slot);
      const questions = await requestBatch(client, slot, count, existingTexts);
      if (questions.length === 0) throw new Error("no usable questions returned");
      await saveBatch(pool, slot, questions);
      added += questions.length;
      failedAttempts = 0;
      console.log(`  ${slotName(slot)}: +${questions.length} (${added}/${slot.shortBy})`);
    } catch (err) {
      failedAttempts += 1;
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(`  ${slotName(slot)}: batch failed (${reason})`);
      if (failedAttempts >= MAX_BATCH_ATTEMPTS) {
        return { slot, added, error: reason };
      }
    }
  }
  return { slot, added, error: null };
}

// Runs fillSlot over the slots with at most SLOT_CONCURRENCY at once.
async function fillAllSlots(
  pool: sql.ConnectionPool,
  client: Anthropic,
  slots: Slot[],
): Promise<SlotOutcome[]> {
  const outcomes: SlotOutcome[] = [];
  const queue = [...slots];

  async function worker(): Promise<void> {
    let slot = queue.shift();
    while (slot) {
      outcomes.push(await fillSlot(pool, client, slot));
      slot = queue.shift();
    }
  }

  const workers = Array.from({ length: SLOT_CONCURRENCY }, worker);
  await Promise.all(workers);
  return outcomes;
}
// #endregion

async function main(): Promise<void> {
  const pool = await new sql.ConnectionPool({
    server: requireEnv("DB_SERVER"),
    database: requireEnv("DB_DATABASE"),
    user: requireEnv("DB_USER"),
    password: requireEnv("DB_PASSWORD"),
    options: { encrypt: true, trustServerCertificate: false },
  }).connect();

  try {
    const slots = await loadSlots(pool);
    const slotsToFill = slots.filter((slot) => slot.shortBy > 0);

    console.log(`Target: ${TARGET_PER_SLOT} "${QUESTION_TYPE}" per topic/level`);
    for (const slot of slots) {
      console.log(`  ${slotName(slot)}: needs ${slot.shortBy}`);
    }
    const totalNeeded = slotsToFill.reduce((sum, slot) => sum + slot.shortBy, 0);
    console.log(`Total to generate: ${totalNeeded}`);

    if (IS_DRY_RUN) {
      console.log("Dry run: nothing generated or saved.");
      return;
    }

    const client = new Anthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY") });
    const outcomes = await fillAllSlots(pool, client, slotsToFill);

    const failures = outcomes.filter((outcome) => outcome.error !== null);
    const totalAdded = outcomes.reduce((sum, outcome) => sum + outcome.added, 0);
    console.log(`Done. Added ${totalAdded} of ${totalNeeded}.`);
    for (const failure of failures) {
      console.error(
        `  ${slotName(failure.slot)} stopped at +${failure.added}: ${failure.error}`,
      );
    }
    if (failures.length > 0) process.exitCode = 1;
  } finally {
    await pool.close();
  }
}

main().catch(function reportFailure(err: unknown) {
  console.error(err);
  process.exitCode = 1;
});
