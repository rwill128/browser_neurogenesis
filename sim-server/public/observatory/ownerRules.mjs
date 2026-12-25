// Only dispatch versions checked against the serial turn. Future rules
// may need extra inputs for metabolism, sensing or motor commands.
export const supportsOwnerRules = rules => Number.isInteger(rules) && rules >= 204 && rules <= 223;
export const supportsWorkerSteering = rules => rules >= 221 && supportsOwnerRules(rules);
