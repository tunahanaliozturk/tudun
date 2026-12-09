/** One part of the ticket template: what a good work item must say (TRI-2, TRI-10). */
export interface TemplatePart {
  /** The heading of the part in the template, such as "Acceptance criteria". */
  readonly name: string;
  /** What the template says belongs in this part. Shown to the author when the part is missing. */
  readonly guidance: string;
  /** An example of a good answer, when the template gives one (TRI-6). */
  readonly example?: string;
}

/** One thing the author is asked for (TRI-6). */
export interface Question {
  /** The template part the question belongs to. */
  readonly part: string;
  readonly text: string;
  readonly example?: string;
}

/** The single outcome of triage (TRI-5). Each verdict has only the fields it needs (C-12). */
export type Verdict =
  | { readonly kind: 'ready' }
  | { readonly kind: 'needsInformation'; readonly questions: readonly Question[] }
  | { readonly kind: 'outOfScope'; readonly reason: string };

export type RiskClass = 'normal' | 'high';

/** The risk class of a work item and what made it so (PLN-8, PLN-9). */
export interface RiskAssessment {
  readonly riskClass: RiskClass;
  /** One line per rule that matched. Empty for a normal item. */
  readonly reasons: readonly string[];
}
