/** Whether adding `from → to` closes a cycle: whether `from` can already be reached starting at `to`. */
export function wouldCloseCycle(
  connections: readonly { fromNodeId: string; toNodeId: string }[],
  from: string,
  to: string,
): boolean {
  const successors = new Map<string, string[]>();
  for (const { fromNodeId, toNodeId } of connections) {
    const targets = successors.get(fromNodeId);
    if (targets) {
      targets.push(toNodeId);
    } else {
      successors.set(fromNodeId, [toNodeId]);
    }
  }
  const pending = [to];
  const seen = new Set<string>();
  while (pending.length > 0) {
    const node = pending.pop() as string;
    if (node === from) {
      return true;
    }
    if (!seen.has(node)) {
      seen.add(node);
      pending.push(...(successors.get(node) ?? []));
    }
  }
  return false;
}
