-- Ticket parkerburgess/wandering-parker#32
--
-- Records a skipped question on its Result row. Before this, a skip wrote
-- nothing, so a skipped question looked the same as one not reached yet and
-- a page refresh offered it again.
--
-- Safe to re-run: every step checks first, so it also finishes a run that
-- stopped part-way.
--
-- Run with sqlcmd or SSMS (GO splits the batches: later batches reference
-- IsSkipped, which must exist when they compile).

-- 1. The new column.
IF COL_LENGTH('sharpener.Result', 'IsSkipped') IS NULL
    ALTER TABLE [sharpener].Result
        ADD IsSkipped BIT NOT NULL
            CONSTRAINT DF_Result_IsSkipped DEFAULT 0;
GO

-- 2. Drop the old check; it's replaced in step 6.
IF OBJECT_ID('sharpener.CHK_Result_Response', 'C') IS NOT NULL
    ALTER TABLE [sharpener].Result DROP CONSTRAINT CHK_Result_Response;
GO

-- 3. Drop the leftover GradedResponse default (named for the column's old
--    name, IsCorrectResponse). It set GradedResponse = 0 on every new
--    multiple-choice row, which the check doesn't allow; the old check was
--    evidently disabled, so those rows got in. GradedResponse is only for
--    text answers and must default to NULL.
IF OBJECT_ID('sharpener.DF_Result_IsCorrectResponse', 'D') IS NOT NULL
    ALTER TABLE [sharpener].Result DROP CONSTRAINT DF_Result_IsCorrectResponse;
GO

-- 4a. GradedResponse was created NOT NULL in this database (the schema doc
--     has always said NULL). A multiple-choice or open row has no grade,
--     so the column must allow NULL.
IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('sharpener.Result')
      AND name = 'GradedResponse'
      AND is_nullable = 0
)
    ALTER TABLE [sharpener].Result ALTER COLUMN GradedResponse BIT NULL;
GO

-- 4b. Clear the 0s that default wrote on rows with no text answer. Scores
--     only count GradedResponse = 1, so no score changes.
UPDATE [sharpener].Result
SET GradedResponse = NULL
WHERE TextResponse IS NULL AND GradedResponse IS NOT NULL;
GO

-- 5. Mark every question still open in an existing exam as skipped. The
--    old app saved nothing on a skip, so these are skips (or questions in
--    an exam left part-way). Both already count as missed, so no score
--    changes; this just stops an old exam from offering them again.
UPDATE [sharpener].Result
SET IsSkipped = 1
WHERE AnswerOptionId IS NULL AND TextResponse IS NULL AND IsSkipped = 0;
GO

-- 6. The new check, validated against every existing row.
IF OBJECT_ID('sharpener.CHK_Result_Response', 'C') IS NULL
    ALTER TABLE [sharpener].Result WITH CHECK
        ADD CONSTRAINT CHK_Result_Response CHECK (
            (TextResponse IS NULL AND AnswerOptionId IS NULL AND GradedResponse IS NULL)
            OR (IsSkipped = 0 AND TextResponse IS NOT NULL AND AnswerOptionId IS NULL AND GradedResponse IS NOT NULL)
            OR (IsSkipped = 0 AND TextResponse IS NULL AND AnswerOptionId IS NOT NULL AND GradedResponse IS NULL)
        );
GO
