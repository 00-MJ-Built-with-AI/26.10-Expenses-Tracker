import { withHistory, type TrackedEntity, type Verb } from "./history";
import { requireWrite } from "./workspace";

/** `withHistory` for a server action: checks write access, then records. */
export async function tracked<T extends { ok: boolean }>(
  verb: Verb,
  entity: TrackedEntity,
  run: () => Promise<T>,
  /** The row the action is really about, when it touches several of a kind. */
  rowId?: string,
): Promise<T> {
  const { workspace, userId } = await requireWrite();
  return withHistory({ workspaceId: workspace.id, userId, verb, entity, rowId }, run);
}
