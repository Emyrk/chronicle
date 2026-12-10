export type RelativeHealthMessageKind = "damage" | "healing" | "prevented" | "health";

export interface RelativeHealthMessage {
  id: string;
  timestamp: number;
  sequence: number;
  kind: RelativeHealthMessageKind;
  /** Gross damage or healing amount represented by the message. */
  amount: number;
  /** Healing that did not change health. */
  overheal?: number;
  /** Damage prevented by absorbs or other mitigation. */
  prevented?: number;
  /** Exact health values sampled from the unit-resources stream. */
  currentHealth?: number;
  maximumHealth?: number;
}

export interface RelativeHealthTransition {
  kind: "damage" | "healing";
  from: number;
  to: number;
  amount: number;
  overheal: number;
  prevented: number;
}

export interface RelativeHealthState {
  current: number;
  minimum: number;
  maximum: number;
  damage: number;
  effectiveHealing: number;
  prevented: number;
  overhealing: number;
  lastTransition: RelativeHealthTransition | null;
  /** True once an exact unit-resources health sample has anchored the state. */
  actualHealth?: boolean;
  /** Latest sampled maximum health, when actualHealth is true. */
  maximumHealth?: number | null;
}

/** Chronological order used by calculateRelativeHealth. */
export function compareRelativeHealthMessages(a: RelativeHealthMessage, b: RelativeHealthMessage): number {
  return a.timestamp - b.timestamp || a.sequence - b.sequence || a.id.localeCompare(b.id);
}

export function createRelativeHealthState(): RelativeHealthState {
  return {
    current: 0,
    minimum: 0,
    maximum: 0,
    damage: 0,
    effectiveHealing: 0,
    prevented: 0,
    overhealing: 0,
    lastTransition: null,
    actualHealth: false,
    maximumHealth: null,
  };
}

/**
 * Applies one message to the state in place. Feeding messages in
 * compareRelativeHealthMessages order gives the same result as
 * calculateRelativeHealth, so callers can sample health after every message
 * in a single pass.
 */
export function applyRelativeHealthMessage(state: RelativeHealthState, message: RelativeHealthMessage): void {
  const amount = Math.max(0, message.amount);
  const messagePrevented = Math.max(0, message.prevented ?? 0);

  if (message.kind === "health") {
    const sampledCurrent = Math.max(0, message.currentHealth ?? amount);
    const sampledMaximum = Math.max(sampledCurrent, message.maximumHealth ?? sampledCurrent);
    const correction = sampledCurrent - state.current;
    state.current = sampledCurrent;
    state.maximumHealth = sampledMaximum;
    if (!state.actualHealth) {
      state.minimum = sampledCurrent;
      state.maximum = sampledCurrent;
      state.actualHealth = true;
    }
    const transition = state.lastTransition;
    if (transition && correction !== 0) {
      state.lastTransition = {
        ...transition,
        from: transition.from + correction,
        to: transition.to + correction,
      };
    }
  } else if (message.kind === "damage") {
    // Combat-log damage amounts are health actually lost. Prevented damage is
    // contextual information and must not be subtracted from the movement.
    const from = state.current;
    state.current = state.actualHealth ? Math.max(0, state.current - amount) : state.current - amount;
    state.damage += amount;
    state.prevented += messagePrevented;
    if (amount > 0 || messagePrevented > 0) {
      state.lastTransition = {
        kind: "damage",
        from,
        to: state.current,
        amount,
        overheal: 0,
        prevented: messagePrevented,
      };
    }
  } else if (message.kind === "healing") {
    const messageOverheal = Math.min(amount, Math.max(0, message.overheal ?? 0));
    const healing = Math.max(0, amount - messageOverheal);
    const from = state.current;
    state.current = state.actualHealth && state.maximumHealth != null
      ? Math.min(state.maximumHealth, state.current + healing)
      : state.current + healing;
    state.effectiveHealing += healing;
    state.overhealing += messageOverheal;
    if (healing > 0 || messageOverheal > 0) {
      state.lastTransition = {
        kind: "healing",
        from,
        to: state.current,
        amount: healing,
        overheal: messageOverheal,
        prevented: 0,
      };
    }
  } else {
    state.prevented += amount;
  }

  state.minimum = Math.min(state.minimum, state.current);
  state.maximum = Math.max(state.maximum, state.current);
}

export function calculateRelativeHealth(messages: RelativeHealthMessage[]): RelativeHealthState {
  const state = createRelativeHealthState();
  for (const message of [...messages].sort(compareRelativeHealthMessages)) {
    applyRelativeHealthMessage(state, message);
  }
  return state;
}
