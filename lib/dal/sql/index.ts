import sql from "mssql";
import { executeQuery, getPool } from "@parkerburgess/wandering-parker-server";
import type {
  AnswerResult,
  AnswerSubmission,
  CreateExamInput,
  DisplayOption,
  ExamFilters,
  ExamQuestionView,
  ExamSummary,
  IDataAccess,
  ImportQuestion,
  LevelBreakdown,
  LookupItem,
  Lookups,
  TopicQuestionCounts,
  TopicRating,
} from "@/lib/dal/types";
import {
  AlreadyAnsweredError,
  ImportValidationError,
  InvalidAnswerError,
  NoQuestionsMatchedError,
  NotFoundError,
} from "@/lib/dal/errors";
import { MAX_ANSWER_OPTIONS } from "@/lib/import-validation";

// Retry policy: standalone SELECTs go through executeQuery, which re-runs the
// query on a transient error (e.g. a brief Azure SQL failover). Writes get a
// single attempt — an INSERT/UPDATE/DELETE can commit and then lose its
// connection, and re-running it would apply it twice. Multi-statement writes
// (createExam, importQuestions) run in one transaction, reads included, so a
// failure part-way leaves nothing behind.

// #region Shared SQL fragments
// 1 when a Result row counts as correct. Skipped and unanswered rows are 0.
// Needs Result R and LEFT JOIN AnswerOption AO on R.AnswerOptionId.
const IS_CORRECT_SQL = `
  CASE
    WHEN R.AnswerOptionId IS NOT NULL AND AO.IsCorrectAnswer = 1 THEN 1
    WHEN R.GradedResponse = 1 THEN 1
    ELSE 0
  END`;

// A Result row that has no answer and wasn't skipped. Answers can only be
// written to these rows, which is what makes an answer final.
const IS_OPEN_SQL =
  "R.AnswerOptionId IS NULL AND R.TextResponse IS NULL AND R.IsSkipped = 0";
// #endregion

// #region Helpers
type ExamCriteria = ExamFilters & { examId?: number };

const EXPECTED_ERRORS = [
  NotFoundError,
  AlreadyAnsweredError,
  InvalidAnswerError,
  NoQuestionsMatchedError,
  ImportValidationError,
];

// Expected errors are the caller's to report; only log the surprises.
function logUnexpected(context: string, details: Record<string, unknown>, err: unknown) {
  const isExpected = EXPECTED_ERRORS.some((errorType) => err instanceof errorType);
  if (!isExpected) console.error(`[DAL] ${context} failed`, { ...details, err });
}

async function rollbackQuietly(transaction: sql.Transaction) {
  try {
    await transaction.rollback();
  } catch (rollbackErr) {
    // SQL Server may already have rolled back (e.g. after a constraint
    // error). The original error is the one worth surfacing.
    console.error("[DAL] rollback failed", { rollbackErr });
  }
}

async function runInTransaction<T>(
  work: (transaction: sql.Transaction) => Promise<T>
): Promise<T> {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    const result = await work(transaction);
    await transaction.commit();
    return result;
  } catch (err) {
    await rollbackQuietly(transaction);
    throw err;
  }
}

/*
 * Adds one Int input per id and returns their placeholders ("@l0", "@l1"…)
 * for an IN list or VALUES list.
 */
function addIdParams(request: sql.Request, prefix: string, ids: number[]): string[] {
  return ids.map((id, i) => {
    request.input(`${prefix}${i}`, sql.Int, id);
    return `@${prefix}${i}`;
  });
}

// WHERE conditions on Exam E for the Exam Results filters (and one exam).
function examWhereSql(criteria: ExamCriteria): string {
  const conditions = ["E.UserId = @userId"];
  if (criteria.days != null) {
    conditions.push("E.DateTaken >= DATEADD(day, -@days, GETDATE())");
  }
  if (criteria.topicId != null) {
    conditions.push(`EXISTS (
      SELECT 1 FROM [sharpener].Exam_Topic Ex_T
      WHERE Ex_T.ExamId = E.ExamId AND Ex_T.TopicId = @topicId
    )`);
  }
  if (criteria.examId != null) {
    conditions.push("E.ExamId = @examId");
  }
  return conditions.join(" AND ");
}

function addExamParams(request: sql.Request, userId: string, criteria: ExamCriteria) {
  request.input("userId", sql.NVarChar(50), userId);
  if (criteria.days != null) request.input("days", sql.Int, criteria.days);
  if (criteria.topicId != null) request.input("topicId", sql.Int, criteria.topicId);
  if (criteria.examId != null) request.input("examId", sql.Int, criteria.examId);
}

function groupBy<TRow, TValue>(
  rows: TRow[],
  keyOf: (row: TRow) => number,
  valueOf: (row: TRow) => TValue
): Map<number, TValue[]> {
  const groups = new Map<number, TValue[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key) ?? [];
    group.push(valueOf(row));
    groups.set(key, group);
  }
  return groups;
}
// #endregion

// #region createExam steps
async function insertExamRow(
  transaction: sql.Transaction,
  userId: string,
  title: string
): Promise<number> {
  const examResult = await new sql.Request(transaction)
    .input("userId", sql.NVarChar(50), userId)
    .input("title", sql.NVarChar(200), title)
    .input("dateTaken", sql.DateTime2, new Date())
    .query<{ ExamId: number }>(`
      INSERT INTO [sharpener].Exam (UserId, Title, DateTaken)
      VALUES (@userId, @title, @dateTaken);
      SELECT CAST(SCOPE_IDENTITY() AS INT) AS ExamId;
    `);
  return examResult.recordset[0].ExamId;
}

async function insertExamCriteria(
  transaction: sql.Transaction,
  examId: number,
  input: CreateExamInput
) {
  const request = new sql.Request(transaction).input("examId", sql.Int, examId);
  const levelValues = addIdParams(request, "l", input.levelIds)
    .map((param) => `(@examId, ${param})`)
    .join(", ");
  const topicValues = addIdParams(request, "t", input.topicIds)
    .map((param) => `(@examId, ${param})`)
    .join(", ");
  const typeValues = addIdParams(request, "qt", input.questionTypeIds)
    .map((param) => `(@examId, ${param})`)
    .join(", ");

  await request.query(`
    INSERT INTO [sharpener].Exam_Level (ExamId, LevelId) VALUES ${levelValues};
    INSERT INTO [sharpener].Exam_Topic (ExamId, TopicId) VALUES ${topicValues};
    INSERT INTO [sharpener].Exam_QuestionType (ExamId, QuestionTypeId) VALUES ${typeValues};
  `);
}

/*
 * Picks up to questionCount random matching questions and adds a Result row
 * for each, numbered 1..n in random order. Returns how many were added.
 */
async function insertExamResults(
  transaction: sql.Transaction,
  examId: number,
  input: CreateExamInput
): Promise<number> {
  const request = new sql.Request(transaction)
    .input("examId", sql.Int, examId)
    .input("questionCount", sql.Int, input.questionCount);
  const levelParams = addIdParams(request, "l", input.levelIds).join(", ");
  const topicParams = addIdParams(request, "t", input.topicIds).join(", ");
  const typeParams = addIdParams(request, "qt", input.questionTypeIds).join(", ");

  const insertResult = await request.query(`
    INSERT INTO [sharpener].Result (ExamId, QuestionId, SortOrder)
    SELECT @examId, Picked.QuestionId, ROW_NUMBER() OVER (ORDER BY Picked.RandomKey)
    FROM (
      SELECT TOP (@questionCount) Q.QuestionId, NEWID() AS RandomKey
      FROM [sharpener].Question Q
      WHERE Q.LevelId IN (${levelParams})
        AND Q.TopicId IN (${topicParams})
        AND Q.QuestionTypeId IN (${typeParams})
      ORDER BY RandomKey
    ) Picked;
  `);
  return insertResult.rowsAffected[0] ?? 0;
}

/*
 * Gives every multiple-choice Result row its shuffled options, keyed A, B,
 * C… DisplayKey only allows A–E, so at most MAX_ANSWER_OPTIONS are shown.
 * Import rejects questions with more, but older rows may have them; the
 * KeepRank ordering makes sure the correct option is always among those kept.
 */
async function insertResultAnswerOptions(transaction: sql.Transaction, examId: number) {
  await new sql.Request(transaction)
    .input("examId", sql.Int, examId)
    .input("maxOptions", sql.Int, MAX_ANSWER_OPTIONS)
    .query(`
      INSERT INTO [sharpener].Result_AnswerOption
        (ResultId, AnswerOptionId, DisplayKey, SortOrder)
      SELECT
        Shown.ResultId,
        Shown.AnswerOptionId,
        CHAR(ASCII('A') + Shown.DisplayPosition - 1),
        Shown.DisplayPosition
      FROM (
        SELECT
          Kept.ResultId,
          Kept.AnswerOptionId,
          ROW_NUMBER() OVER (PARTITION BY Kept.ResultId ORDER BY NEWID()) AS DisplayPosition
        FROM (
          SELECT
            R.ResultId,
            AO.AnswerOptionId,
            ROW_NUMBER() OVER (
              PARTITION BY R.ResultId
              ORDER BY AO.IsCorrectAnswer DESC, NEWID()
            ) AS KeepRank
          FROM [sharpener].Result R
          JOIN [sharpener].AnswerOption AO ON AO.QuestionId = R.QuestionId
          WHERE R.ExamId = @examId
        ) Kept
        WHERE Kept.KeepRank <= @maxOptions
      ) Shown;
    `);
}
// #endregion

// #region answer / skip steps
/*
 * Called after an answer or skip updated no rows, to say why: the result
 * isn't this user's, it was already answered or skipped, or the answer
 * doesn't fit the question. Always throws.
 */
async function throwRejectedAnswer(userId: string, resultId: number): Promise<never> {
  const stateResult = await executeQuery((request) =>
    request
      .input("resultId", sql.Int, resultId)
      .input("userId", sql.NVarChar(50), userId)
      .query<{ IsOpen: boolean }>(`
        SELECT CAST(CASE WHEN ${IS_OPEN_SQL} THEN 1 ELSE 0 END AS BIT) AS IsOpen
        FROM [sharpener].Result R
        JOIN [sharpener].Exam E ON E.ExamId = R.ExamId
        WHERE R.ResultId = @resultId AND E.UserId = @userId
      `)
  );

  const state = stateResult.recordset[0];
  if (!state) throw new NotFoundError(`Question ${resultId} not found`);
  if (!state.IsOpen) {
    throw new AlreadyAnsweredError("This question was already answered or skipped");
  }
  throw new InvalidAnswerError("That answer doesn't belong to this question");
}

async function findCorrectOptionId(resultId: number): Promise<number | null> {
  const correctResult = await executeQuery((request) =>
    request.input("resultId", sql.Int, resultId).query<{ AnswerOptionId: number }>(`
      SELECT TOP (1) AO.AnswerOptionId
      FROM [sharpener].Result_AnswerOption R_AO
      JOIN [sharpener].AnswerOption AO ON AO.AnswerOptionId = R_AO.AnswerOptionId
      WHERE R_AO.ResultId = @resultId AND AO.IsCorrectAnswer = 1
    `)
  );
  return correctResult.recordset[0]?.AnswerOptionId ?? null;
}

// Writes a multiple-choice answer if the row is open and the option is one
// of the options shown for it. Returns the rows updated (0 or 1).
async function writeMultipleChoiceAnswer(
  userId: string,
  resultId: number,
  answerOptionId: number
): Promise<number> {
  const pool = await getPool();
  const updateResult = await pool.request()
    .input("resultId", sql.Int, resultId)
    .input("userId", sql.NVarChar(50), userId)
    .input("answerOptionId", sql.Int, answerOptionId)
    .query(`
      UPDATE R
      SET R.AnswerOptionId = @answerOptionId
      FROM [sharpener].Result R
      JOIN [sharpener].Exam E ON E.ExamId = R.ExamId
      WHERE R.ResultId = @resultId
        AND E.UserId = @userId
        AND ${IS_OPEN_SQL}
        AND EXISTS (
          SELECT 1 FROM [sharpener].Result_AnswerOption R_AO
          WHERE R_AO.ResultId = R.ResultId AND R_AO.AnswerOptionId = @answerOptionId
        )
    `);
  return updateResult.rowsAffected[0] ?? 0;
}

// Writes a text answer if the row is open and the question has no options.
async function writeTextAnswer(
  userId: string,
  resultId: number,
  textResponse: string,
  gradedResponse: boolean
): Promise<number> {
  const pool = await getPool();
  const updateResult = await pool.request()
    .input("resultId", sql.Int, resultId)
    .input("userId", sql.NVarChar(50), userId)
    .input("textResponse", sql.NVarChar(sql.MAX), textResponse)
    .input("gradedResponse", sql.Bit, gradedResponse)
    .query(`
      UPDATE R
      SET R.TextResponse = @textResponse, R.GradedResponse = @gradedResponse
      FROM [sharpener].Result R
      JOIN [sharpener].Exam E ON E.ExamId = R.ExamId
      WHERE R.ResultId = @resultId
        AND E.UserId = @userId
        AND ${IS_OPEN_SQL}
        AND NOT EXISTS (
          SELECT 1 FROM [sharpener].Result_AnswerOption R_AO
          WHERE R_AO.ResultId = R.ResultId
        )
    `);
  return updateResult.rowsAffected[0] ?? 0;
}
// #endregion

// #region exam summary steps
async function loadLevels(): Promise<LookupItem[]> {
  const levelsResult = await executeQuery((request) =>
    request.query<{ LevelId: number; DisplayText: string }>(
      "SELECT LevelId, DisplayText FROM [sharpener].Level ORDER BY LevelId"
    )
  );
  return levelsResult.recordset.map((row): LookupItem => ({
    id: row.LevelId,
    displayText: row.DisplayText,
  }));
}

async function loadExamTopics(
  userId: string,
  criteria: ExamCriteria
): Promise<Map<number, string[]>> {
  const topicsResult = await executeQuery((request) => {
    addExamParams(request, userId, criteria);
    return request.query<{ ExamId: number; DisplayText: string }>(`
      SELECT E_T.ExamId, T.DisplayText
      FROM [sharpener].Exam_Topic E_T
      JOIN [sharpener].Exam E ON E.ExamId = E_T.ExamId
      JOIN [sharpener].Topic T ON T.TopicId = E_T.TopicId
      WHERE ${examWhereSql(criteria)}
      ORDER BY T.DisplayText
    `);
  });
  return groupBy(
    topicsResult.recordset,
    (row) => row.ExamId,
    (row) => row.DisplayText
  );
}

type LevelScoreRow = {
  ExamId: number;
  LevelId: number;
  TotalCount: number;
  CorrectCount: number;
};

async function loadLevelScores(
  userId: string,
  criteria: ExamCriteria
): Promise<Map<number, LevelScoreRow[]>> {
  const levelsResult = await executeQuery((request) => {
    addExamParams(request, userId, criteria);
    return request.query<LevelScoreRow>(`
      SELECT
        R.ExamId,
        Q.LevelId,
        COUNT(R.ResultId) AS TotalCount,
        SUM(${IS_CORRECT_SQL}) AS CorrectCount
      FROM [sharpener].Result R
      JOIN [sharpener].Exam E ON E.ExamId = R.ExamId
      JOIN [sharpener].Question Q ON Q.QuestionId = R.QuestionId
      LEFT JOIN [sharpener].AnswerOption AO ON AO.AnswerOptionId = R.AnswerOptionId
      WHERE ${examWhereSql(criteria)}
      GROUP BY R.ExamId, Q.LevelId
    `);
  });
  return groupBy(
    levelsResult.recordset,
    (row) => row.ExamId,
    (row) => row
  );
}

// Every level, in LevelId order, with zeros for levels the exam didn't cover.
function buildLevelBreakdown(
  levels: LookupItem[],
  scores: LevelScoreRow[]
): LevelBreakdown[] {
  return levels.map((level): LevelBreakdown => {
    const score = scores.find((row) => row.LevelId === level.id);
    return {
      level: level.displayText,
      correct: score?.CorrectCount ?? 0,
      total: score?.TotalCount ?? 0,
    };
  });
}

async function loadExamSummaries(
  userId: string,
  criteria: ExamCriteria
): Promise<ExamSummary[]> {
  const summaryResult = await executeQuery((request) => {
    addExamParams(request, userId, criteria);
    return request.query<{
      ExamId: number;
      Title: string;
      DateTaken: Date;
      TotalCount: number;
      CorrectCount: number;
    }>(`
      SELECT
        E.ExamId, E.Title, E.DateTaken,
        COUNT(R.ResultId) AS TotalCount,
        SUM(${IS_CORRECT_SQL}) AS CorrectCount
      FROM [sharpener].Exam E
      JOIN [sharpener].Result R ON R.ExamId = E.ExamId
      LEFT JOIN [sharpener].AnswerOption AO ON AO.AnswerOptionId = R.AnswerOptionId
      WHERE ${examWhereSql(criteria)}
      GROUP BY E.ExamId, E.Title, E.DateTaken
      ORDER BY E.DateTaken DESC
    `);
  });
  if (summaryResult.recordset.length === 0) return [];

  const [levels, topicsByExam, levelScoresByExam] = await Promise.all([
    loadLevels(),
    loadExamTopics(userId, criteria),
    loadLevelScores(userId, criteria),
  ]);

  return summaryResult.recordset.map((row): ExamSummary => {
    const total = row.TotalCount;
    const correct = row.CorrectCount ?? 0;
    return {
      examId: row.ExamId,
      title: row.Title,
      dateTaken: row.DateTaken.toISOString(),
      topics: topicsByExam.get(row.ExamId) ?? [],
      correctCount: correct,
      totalCount: total,
      percentage: total > 0 ? Math.round((correct / total) * 100) : 0,
      levelBreakdown: buildLevelBreakdown(levels, levelScoresByExam.get(row.ExamId) ?? []),
    };
  });
}
// #endregion

// #region importQuestions steps
type LookupIdsByName = {
  topics: Map<string, number>;
  levels: Map<string, number>;
  questionTypes: Map<string, number>;
};

async function loadLookupIdsByName(transaction: sql.Transaction): Promise<LookupIdsByName> {
  const lookupResult = await new sql.Request(transaction).query<{
    Kind: "topic" | "level" | "questionType";
    Id: number;
    DisplayText: string;
  }>(`
    SELECT 'topic' AS Kind, TopicId AS Id, DisplayText FROM [sharpener].Topic
    UNION ALL
    SELECT 'level', LevelId, DisplayText FROM [sharpener].Level
    UNION ALL
    SELECT 'questionType', QuestionTypeId, DisplayText FROM [sharpener].QuestionType
  `);

  const lookups: LookupIdsByName = {
    topics: new Map(),
    levels: new Map(),
    questionTypes: new Map(),
  };
  for (const row of lookupResult.recordset) {
    if (row.Kind === "topic") lookups.topics.set(row.DisplayText, row.Id);
    if (row.Kind === "level") lookups.levels.set(row.DisplayText, row.Id);
    if (row.Kind === "questionType") lookups.questionTypes.set(row.DisplayText, row.Id);
  }
  return lookups;
}

// Every topic/level/type name that isn't in the lookup tables, by question.
function findUnknownNames(questions: ImportQuestion[], lookups: LookupIdsByName): string[] {
  const problems: string[] = [];
  questions.forEach((question, index) => {
    const label = `Question ${index + 1}`;
    if (!lookups.topics.has(question.topic)) {
      problems.push(`${label} has unknown topic "${question.topic}".`);
    }
    if (!lookups.levels.has(question.level)) {
      problems.push(`${label} has unknown level "${question.level}".`);
    }
    if (!lookups.questionTypes.has(question.questionType)) {
      problems.push(`${label} has unknown question type "${question.questionType}".`);
    }
  });
  return problems;
}

async function insertQuestion(
  transaction: sql.Transaction,
  question: ImportQuestion,
  lookups: LookupIdsByName
) {
  // findUnknownNames ran first, so every name resolves.
  const questionResult = await new sql.Request(transaction)
    .input("topicId", sql.Int, lookups.topics.get(question.topic))
    .input("levelId", sql.Int, lookups.levels.get(question.level))
    .input("questionTypeId", sql.Int, lookups.questionTypes.get(question.questionType))
    .input("text", sql.NVarChar(sql.MAX), question.text)
    .input("explanation", sql.NVarChar(sql.MAX), question.explanation)
    .query<{ QuestionId: number }>(`
      INSERT INTO [sharpener].Question (TopicId, LevelId, QuestionTypeId, Text, Explanation)
      VALUES (@topicId, @levelId, @questionTypeId, @text, @explanation);
      SELECT CAST(SCOPE_IDENTITY() AS INT) AS QuestionId;
    `);
  const questionId = questionResult.recordset[0].QuestionId;

  if (question.answerOptions.length === 0) return;

  const optionRequest = new sql.Request(transaction).input("questionId", sql.Int, questionId);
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
// #endregion

export const sqlDataAccess: IDataAccess = {
  async getLookups(): Promise<Lookups> {
    try {
      const [levels, topicsResult, questionTypesResult] = await Promise.all([
        loadLevels(),
        executeQuery((request) =>
          request.query<{ TopicId: number; DisplayText: string }>(
            "SELECT TopicId, DisplayText FROM [sharpener].Topic ORDER BY TopicId"
          )
        ),
        executeQuery((request) =>
          request.query<{ QuestionTypeId: number; DisplayText: string }>(
            "SELECT QuestionTypeId, DisplayText FROM [sharpener].QuestionType ORDER BY QuestionTypeId"
          )
        ),
      ]);
      return {
        levels,
        topics: topicsResult.recordset.map((row): LookupItem => ({
          id: row.TopicId,
          displayText: row.DisplayText,
        })),
        questionTypes: questionTypesResult.recordset.map((row): LookupItem => ({
          id: row.QuestionTypeId,
          displayText: row.DisplayText,
        })),
      };
    } catch (err) {
      logUnexpected("getLookups", {}, err);
      throw err;
    }
  },

  async createExam(userId: string, input: CreateExamInput): Promise<number> {
    try {
      return await runInTransaction(async (transaction) => {
        const examId = await insertExamRow(transaction, userId, input.title);
        await insertExamCriteria(transaction, examId, input);
        const questionCount = await insertExamResults(transaction, examId, input);
        if (questionCount === 0) throw new NoQuestionsMatchedError();
        await insertResultAnswerOptions(transaction, examId);
        return examId;
      });
    } catch (err) {
      logUnexpected("createExam", { input }, err);
      throw err;
    }
  },

  async getExamQuestions(userId: string, examId: number): Promise<ExamQuestionView[]> {
    try {
      const [resultsResult, optionsResult] = await Promise.all([
        executeQuery((request) =>
          request
            .input("examId", sql.Int, examId)
            .input("userId", sql.NVarChar(50), userId)
            .query<{
              ResultId: number;
              SortOrder: number;
              QuestionId: number;
              Level: string;
              Text: string;
              Explanation: string;
              AnswerOptionId: number | null;
              TextResponse: string | null;
              GradedResponse: boolean | null;
              IsSkipped: boolean;
            }>(`
              SELECT
                R.ResultId, R.SortOrder, R.QuestionId,
                L.DisplayText AS Level,
                Q.Text, Q.Explanation,
                R.AnswerOptionId, R.TextResponse, R.GradedResponse, R.IsSkipped
              FROM [sharpener].Result R
              JOIN [sharpener].Exam E ON E.ExamId = R.ExamId
              JOIN [sharpener].Question Q ON Q.QuestionId = R.QuestionId
              JOIN [sharpener].Level L ON L.LevelId = Q.LevelId
              WHERE R.ExamId = @examId AND E.UserId = @userId
              ORDER BY R.SortOrder
            `)
        ),
        executeQuery((request) =>
          request
            .input("examId", sql.Int, examId)
            .input("userId", sql.NVarChar(50), userId)
            .query<{
              ResultId: number;
              AnswerOptionId: number;
              DisplayKey: string;
              Text: string;
              IsCorrectAnswer: boolean;
            }>(`
              SELECT
                R_AO.ResultId, R_AO.AnswerOptionId, R_AO.DisplayKey,
                AO.Text, AO.IsCorrectAnswer
              FROM [sharpener].Result_AnswerOption R_AO
              JOIN [sharpener].Result R ON R.ResultId = R_AO.ResultId
              JOIN [sharpener].Exam E ON E.ExamId = R.ExamId
              JOIN [sharpener].AnswerOption AO ON AO.AnswerOptionId = R_AO.AnswerOptionId
              WHERE R.ExamId = @examId AND E.UserId = @userId
              ORDER BY R_AO.ResultId, R_AO.SortOrder
            `)
        ),
      ]);

      const optionRowsByResult = groupBy(
        optionsResult.recordset,
        (row) => row.ResultId,
        (row) => row
      );

      return resultsResult.recordset.map((row): ExamQuestionView => {
        // Which option is correct stays hidden until the question is done.
        const isRevealed =
          row.AnswerOptionId != null || row.TextResponse != null || row.IsSkipped;
        const optionRows = optionRowsByResult.get(row.ResultId) ?? [];
        const displayOptions = optionRows.map((option): DisplayOption => ({
          answerOptionId: option.AnswerOptionId,
          displayKey: option.DisplayKey,
          text: option.Text,
          isCorrect: isRevealed ? option.IsCorrectAnswer : null,
        }));

        return {
          resultId: row.ResultId,
          sortOrder: row.SortOrder,
          questionId: row.QuestionId,
          level: row.Level,
          text: row.Text,
          explanation: row.Explanation,
          isMultipleChoice: displayOptions.length > 0,
          displayOptions,
          answerOptionId: row.AnswerOptionId,
          textResponse: row.TextResponse,
          gradedResponse: row.GradedResponse,
          isSkipped: row.IsSkipped,
        };
      });
    } catch (err) {
      logUnexpected("getExamQuestions", { examId }, err);
      throw err;
    }
  },

  async answerQuestion(
    userId: string,
    resultId: number,
    answer: AnswerSubmission
  ): Promise<AnswerResult> {
    try {
      // Result has no UserId of its own — ownership is enforced by joining
      // back to Exam, same as getExamQuestions.
      if (answer.kind === "text") {
        const updated = await writeTextAnswer(
          userId,
          resultId,
          answer.textResponse,
          answer.gradedResponse
        );
        if (updated === 0) await throwRejectedAnswer(userId, resultId);
        return { isCorrect: answer.gradedResponse, correctAnswerOptionId: null };
      }

      const updated = await writeMultipleChoiceAnswer(userId, resultId, answer.answerOptionId);
      if (updated === 0) await throwRejectedAnswer(userId, resultId);
      const correctAnswerOptionId = await findCorrectOptionId(resultId);
      return {
        isCorrect: correctAnswerOptionId === answer.answerOptionId,
        correctAnswerOptionId,
      };
    } catch (err) {
      logUnexpected("answerQuestion", { resultId, answer }, err);
      throw err;
    }
  },

  async skipQuestion(userId: string, resultId: number): Promise<void> {
    try {
      const pool = await getPool();
      const updateResult = await pool.request()
        .input("resultId", sql.Int, resultId)
        .input("userId", sql.NVarChar(50), userId)
        .query(`
          UPDATE R
          SET R.IsSkipped = 1
          FROM [sharpener].Result R
          JOIN [sharpener].Exam E ON E.ExamId = R.ExamId
          WHERE R.ResultId = @resultId AND E.UserId = @userId AND ${IS_OPEN_SQL}
        `);
      if ((updateResult.rowsAffected[0] ?? 0) === 0) {
        await throwRejectedAnswer(userId, resultId);
      }
    } catch (err) {
      logUnexpected("skipQuestion", { resultId }, err);
      throw err;
    }
  },

  async getExams(userId: string, filters: ExamFilters): Promise<ExamSummary[]> {
    try {
      return await loadExamSummaries(userId, filters);
    } catch (err) {
      logUnexpected("getExams", { filters }, err);
      throw err;
    }
  },

  async getExam(userId: string, examId: number): Promise<ExamSummary | null> {
    try {
      const summaries = await loadExamSummaries(userId, { examId });
      return summaries[0] ?? null;
    } catch (err) {
      logUnexpected("getExam", { examId }, err);
      throw err;
    }
  },

  async getSkillRatings(userId: string, filters: ExamFilters): Promise<TopicRating[]> {
    try {
      // Same date window as getExams. The topic filter narrows to that one
      // topic's questions, so only its rating comes back.
      const dateFilter = filters.days != null
        ? "AND E.DateTaken >= DATEADD(day, -@days, GETDATE())"
        : "";
      const topicFilter = filters.topicId != null
        ? "AND T.TopicId = @topicId"
        : "";

      const result = await executeQuery((request) => {
        request.input("userId", sql.NVarChar(50), userId);
        if (filters.days != null) request.input("days", sql.Int, filters.days);
        if (filters.topicId != null) request.input("topicId", sql.Int, filters.topicId);

        return request.query<{
          TopicId: number;
          DisplayText: string;
          AverageScore: number;
          ExamCount: number;
        }>(`
          SELECT
            T.TopicId,
            T.DisplayText,
            COUNT(DISTINCT E.ExamId) AS ExamCount,
            AVG(CAST(${IS_CORRECT_SQL} AS FLOAT)) * 100 AS AverageScore
          FROM [sharpener].Topic T
          JOIN [sharpener].Exam_Topic E_T ON E_T.TopicId = T.TopicId
          JOIN [sharpener].Exam E ON E.ExamId = E_T.ExamId
          JOIN [sharpener].Result R ON R.ExamId = E.ExamId
          JOIN [sharpener].Question Q ON Q.QuestionId = R.QuestionId AND Q.TopicId = T.TopicId
          LEFT JOIN [sharpener].AnswerOption AO ON AO.AnswerOptionId = R.AnswerOptionId
          WHERE E.UserId = @userId
            ${dateFilter}
            ${topicFilter}
          GROUP BY T.TopicId, T.DisplayText
          ORDER BY T.DisplayText
        `);
      });

      return result.recordset.map((row): TopicRating => ({
        topicId: row.TopicId,
        displayText: row.DisplayText,
        averageScore: Math.round(row.AverageScore),
        examCount: row.ExamCount,
      }));
    } catch (err) {
      logUnexpected("getSkillRatings", { filters }, err);
      throw err;
    }
  },

  // The questions' shape was checked by parseImportQuestions; this checks
  // the names against the lookup tables, then saves all or nothing.
  async importQuestions(questions: ImportQuestion[]): Promise<void> {
    try {
      await runInTransaction(async (transaction) => {
        const lookups = await loadLookupIdsByName(transaction);
        const unknownNames = findUnknownNames(questions, lookups);
        if (unknownNames.length > 0) throw new ImportValidationError(unknownNames);

        for (const question of questions) {
          await insertQuestion(transaction, question, lookups);
        }
      });
    } catch (err) {
      logUnexpected("importQuestions", { questionCount: questions.length }, err);
      throw err;
    }
  },

  async getQuestionCountsByTopic(): Promise<TopicQuestionCounts[]> {
    try {
      // LEFT JOIN so topics with no questions still come back, as a single
      // row with NULL LevelId/QuestionTypeId and a count of 0.
      const result = await executeQuery((request) =>
        request.query<{
          TopicId: number;
          DisplayText: string;
          LevelId: number | null;
          QuestionTypeId: number | null;
          QuestionCount: number;
        }>(`
          SELECT
            T.TopicId,
            T.DisplayText,
            Q.LevelId,
            Q.QuestionTypeId,
            COUNT(Q.QuestionId) AS QuestionCount
          FROM [sharpener].Topic T
          LEFT JOIN [sharpener].Question Q ON Q.TopicId = T.TopicId
          GROUP BY T.TopicId, T.DisplayText, Q.LevelId, Q.QuestionTypeId
          ORDER BY T.DisplayText
        `)
      );

      const countsByTopicId = new Map<number, TopicQuestionCounts>();
      for (const row of result.recordset) {
        let topicCounts = countsByTopicId.get(row.TopicId);
        if (!topicCounts) {
          topicCounts = {
            topicId: row.TopicId,
            displayText: row.DisplayText,
            totalCount: 0,
            countsByLevelId: {},
            countsByQuestionTypeId: {},
          };
          countsByTopicId.set(row.TopicId, topicCounts);
        }

        topicCounts.totalCount += row.QuestionCount;
        if (row.LevelId !== null) {
          const levelCount = topicCounts.countsByLevelId[row.LevelId] ?? 0;
          topicCounts.countsByLevelId[row.LevelId] =
            levelCount + row.QuestionCount;
        }
        if (row.QuestionTypeId !== null) {
          const typeCount =
            topicCounts.countsByQuestionTypeId[row.QuestionTypeId] ?? 0;
          topicCounts.countsByQuestionTypeId[row.QuestionTypeId] =
            typeCount + row.QuestionCount;
        }
      }

      // Map preserves insertion order, so the ORDER BY carries through.
      return [...countsByTopicId.values()];
    } catch (err) {
      logUnexpected("getQuestionCountsByTopic", {}, err);
      throw err;
    }
  },
};
