import { assessRisk } from './assess-risk.ts';
import { checkStructure } from './check-structure.ts';
import type { RiskRules } from './configuration.ts';
import { revisionOf } from './item-revision.ts';
import type { IncompleteWorkItem, RunPlan } from './plan-run.ts';
import { targetRepositoryPartName } from './ticket-template.ts';
import type { Question, RiskAssessment, TemplatePart, Verdict } from './triage-verdict.ts';
import type { WorkItem } from './work-item.ts';

/** What tudun remembers about an item it has triaged, so that it does not ask twice (TRI-7). */
export interface RememberedVerdict {
  /** The item's revision when the verdict was written to its source. */
  readonly revision: string;
  readonly verdict: Verdict['kind'];
}

export type TriageMemory = ReadonlyMap<string, RememberedVerdict>;

export type TriageOutcome =
  /** Nothing a person wrote has changed since the remembered verdict, so nothing is said again. */
  | { readonly kind: 'unchanged'; readonly workItem: WorkItem; readonly verdict: Verdict['kind'] }
  | {
      readonly kind: 'judged';
      readonly workItem: WorkItem;
      readonly verdict: Verdict;
      readonly risk: RiskAssessment;
      readonly revision: string;
    };

/** The key an item is remembered under. Ids are only unique within their source. */
export function memoryKeyOf(workItem: WorkItem): string {
  return `${workItem.source} ${workItem.id}`;
}

/**
 * Triages everything a run read, without a model (TRI-1, TRI-3): the same
 * plan, template, rules and memory give the same outcomes in the same order.
 */
export function triage(
  plan: RunPlan,
  parts: readonly TemplatePart[],
  riskRules: RiskRules,
  memory: TriageMemory,
): TriageOutcome[] {
  const ready = plan.workItems.map((workItem) =>
    triageWorkItem(workItem, [], parts, riskRules, memory),
  );
  const incomplete = plan.incomplete.map((item) =>
    triageWorkItem(item.workItem, [repositoryQuestion(item)], parts, riskRules, memory),
  );
  return [...ready, ...incomplete];
}

function triageWorkItem(
  workItem: WorkItem,
  questionsSoFar: readonly Question[],
  parts: readonly TemplatePart[],
  riskRules: RiskRules,
  memory: TriageMemory,
): TriageOutcome {
  const revision = revisionOf(workItem);
  const remembered = memory.get(memoryKeyOf(workItem));
  if (remembered?.revision === revision) {
    return { kind: 'unchanged', workItem, verdict: remembered.verdict };
  }

  const structure = checkStructure(workItem, parts);
  const questions = [
    ...(structure.kind === 'needsInformation' ? structure.questions : []),
    ...questionsSoFar,
  ];
  const verdict: Verdict =
    questions.length === 0 ? { kind: 'ready' } : { kind: 'needsInformation', questions };
  return { kind: 'judged', workItem, verdict, risk: assessRisk(workItem, riskRules), revision };
}

function repositoryQuestion(item: IncompleteWorkItem): Question {
  return { part: targetRepositoryPartName, text: item.reason, example: 'acme/shop' };
}
