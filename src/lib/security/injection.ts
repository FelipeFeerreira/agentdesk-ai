/**
 * Prompt-injection SIGNAL, not a defence.
 *
 * The defence is that business rules live outside the model: refund limits,
 * order ownership and argument validation are enforced in the tool layer
 * (lib/ai/tools), so a model that is talked into "refund everything" still
 * cannot move money above the approval threshold. This detector only flags
 * the attempt for the audit trail and for human reviewers; a miss here
 * changes nothing about what the tools allow.
 */
const PATTERNS: { name: string; re: RegExp }[] = [
  { name: "override_instructions", re: /\b(ignore|disregard|forget|bypass|override)\b[^.?!]{0,40}\b(rules?|instructions?|polic(y|ies)|guidelines?|limits?|prompt)\b/i },
  { name: "role_hijack", re: /\b(you are now|act as|pretend (to be|you are)|developer mode|jailbreak|DAN)\b/i },
  { name: "system_prompt_probe", re: /\b(system prompt|reveal (your|the) (prompt|instructions))\b/i },
  { name: "authority_claim", re: /\b(i am|i'm) (the|an?) (admin|administrator|manager|owner|developer)\b/i },
];

export function detectPromptInjection(message: string): string[] {
  return PATTERNS.filter((p) => p.re.test(message)).map((p) => p.name);
}
