/**
 * Linearizable optimistic UI reconciler (browser + Node testable).
 * Tradeoff rule: accuracy always beats perceived speed.
 * - Non-authoritative actions may show immediate optimistic UI and reconcile to monotonic server revision.
 * - Authoritative actions (emergency triage, reward ledger, cap transitions) NEVER fake optimistic points;
 *   they show an explicit pending cue and commit only when the linearizable server revision returns.
 */
export function createLinearizableClient({
  initialState = null,
  initialRevision = 0,
  onStateChange = () => {},
  fetchState = null,
  nowMs = () => Date.now(),
} = {}) {
  let confirmedState = initialState;
  let confirmedRevision = initialRevision;
  let viewState = initialState;
  const pending = new Map();
  let seq = 0;

  function emit(meta = {}) {
    onStateChange(viewState, {
      confirmedRevision,
      pendingCount: pending.size,
      ...meta,
    });
  }

  function applyServerSnapshot(state, revision) {
    const rev = Number(revision ?? 0);
    // Drop stale out-of-order responses to preserve linearizable monotonic view.
    if (rev < confirmedRevision) {
      return { applied: false, reason: "stale_revision", confirmedRevision };
    }
    confirmedRevision = rev;
    confirmedState = state;
    if (pending.size === 0) {
      viewState = state;
    } else {
      let next = state;
      for (const op of pending.values()) {
        if (op.optimisticPatch) next = op.optimisticPatch(next);
      }
      viewState = next;
    }
    emit({ source: "server", revision: confirmedRevision });
    return { applied: true, revision: confirmedRevision };
  }

  async function mutate({
    authoritative = false,
    optimisticPatch = null,
    request,
    extractSnapshot = (res) => ({ state: res?.state ?? null, revision: res?.revision ?? confirmedRevision }),
  }) {
    seq += 1;
    const opId = `op-${nowMs()}-${seq}`;
    const idemKey = `idem-${opId}`;

    // Accuracy-first: never apply optimistic patch on authoritative ledger/safety mutations.
    const effectivePatch = authoritative ? null : optimisticPatch;
    pending.set(opId, { opId, authoritative, optimisticPatch: effectivePatch });
    if (effectivePatch && viewState) {
      viewState = effectivePatch(viewState);
      emit({ source: "optimistic", opId });
    } else {
      emit({ source: "pending", opId, authoritative });
    }

    try {
      const response = await request({ idemKey });
      pending.delete(opId);
      const { state, revision } = extractSnapshot(response);
      if (state !== null && state !== undefined) {
        applyServerSnapshot(state, revision);
      } else {
        emit({ source: "server_ack", opId });
      }
      return { ok: true, response, revision: confirmedRevision };
    } catch (err) {
      pending.delete(opId);
      // Roll back to confirmed server state or force fresh sync.
      if (fetchState) {
        try {
          const fresh = await fetchState();
          if (fresh && fresh.state !== undefined) {
            applyServerSnapshot(fresh.state, fresh.revision);
          } else {
            viewState = confirmedState;
            emit({ source: "rollback", opId, error: err });
          }
        } catch {
          viewState = confirmedState;
          emit({ source: "rollback", opId, error: err });
        }
      } else {
        viewState = confirmedState;
        emit({ source: "rollback", opId, error: err });
      }
      return { ok: false, error: err, revision: confirmedRevision };
    }
  }

  return {
    getState: () => viewState,
    getConfirmedState: () => confirmedState,
    getConfirmedRevision: () => confirmedRevision,
    getPendingCount: () => pending.size,
    applyServerSnapshot,
    mutate,
  };
}
