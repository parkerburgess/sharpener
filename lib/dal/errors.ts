/*
 * Expected failures the DAL reports to the API routes. Each route maps them
 * to a status code; anything else is an unexpected 500.
 */

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

// The question already has an answer or was skipped; answers can't change.
export class AlreadyAnsweredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AlreadyAnsweredError";
  }
}

// The answer doesn't fit the question: an option from another question,
// or a text answer to a multiple-choice question (or the reverse).
export class InvalidAnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidAnswerError";
  }
}

export class NoQuestionsMatchedError extends Error {
  constructor() {
    super("No questions found matching the selected criteria");
    this.name = "NoQuestionsMatchedError";
  }
}

// One message per bad question, so the person can fix the whole file at once.
export class ImportValidationError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(problems.join(" "));
    this.name = "ImportValidationError";
    this.problems = problems;
  }
}
