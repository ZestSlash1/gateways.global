// Per-Dot model choice (gateways.global overlay, not part of upstream OpenDots).
// Upstream runs every Dot on one model. This keeps an optional
// "<source>::<model id>" per Dot in its own table in the same SQLite file, so
// upstream's schema and migrations stay untouched. A Dot without a choice, or
// whose source is no longer configured, runs on the default model.
import { DatabaseSync } from 'node:sqlite';
import {
  createModelFetch,
  loadModelSetup,
  resolveRef,
  SOURCE_NAMES,
  type ModelChoice,
  type ModelSetup,
} from './model-sources.js';

export class DotModels {
  private db: DatabaseSync;
  constructor(
    path: string,
    private setup: ModelSetup = loadModelSetup(),
    private log: (message: string) => void = (message) => console.warn(message),
  ) {
    this.db = new DatabaseSync(path);
    // Upstream holds its own connections to this file; wait out their locks.
    this.db.exec('PRAGMA busy_timeout = 3000');
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS conduit_dot_models(dotId TEXT PRIMARY KEY, modelRef TEXT NOT NULL, updatedAt INTEGER NOT NULL)',
    );
  }

  all(): Record<string, string> {
    const rows = this.db
      .prepare('SELECT dotId, modelRef FROM conduit_dot_models')
      .all() as { dotId: string; modelRef: string }[];
    return Object.fromEntries(rows.map((row) => [row.dotId, row.modelRef]));
  }

  get(dotId: string): string | undefined {
    const row = this.db
      .prepare('SELECT modelRef FROM conduit_dot_models WHERE dotId=?')
      .get(dotId) as { modelRef: string } | undefined;
    return row?.modelRef;
  }

  /** Stores a Dot's model, or clears it with null. Refuses refs on sources that are not configured. */
  set(dotId: string, modelRef: string | null): string | null {
    if (!modelRef) {
      this.db.prepare('DELETE FROM conduit_dot_models WHERE dotId=?').run(dotId);
      return null;
    }
    const choice = resolveRef(this.setup, modelRef);
    if (!choice)
      throw new Error(
        `Choose a model as <source>::<model id> on a configured source (${this.setup.sources.map((s) => s.name).join(', ') || SOURCE_NAMES.join(', ')}).`,
      );
    this.db
      .prepare(
        'INSERT INTO conduit_dot_models (dotId, modelRef, updatedAt) VALUES (?, ?, ?) ON CONFLICT(dotId) DO UPDATE SET modelRef=excluded.modelRef, updatedAt=excluded.updatedAt',
      )
      .run(dotId, choice.ref, Date.now());
    return choice.ref;
  }

  /**
   * The model and fetch a Dot runs on, or undefined to use the default. The
   * fallback is the configured fallback, or the default model when the Dot
   * already runs on the fallback, so there is always "the other one".
   */
  resolve(dotId: string): { choice: ModelChoice; fetch: typeof fetch } | undefined {
    const stored = this.get(dotId);
    if (!stored) return undefined;
    const choice = resolveRef(this.setup, stored);
    if (!choice) {
      this.log(
        `OpenDots model: Dot ${dotId} is set to ${stored}, whose source is not configured; using the default model.`,
      );
      return undefined;
    }
    const fallbacks = [
      ...(this.setup.fallbacks ?? (this.setup.fallback ? [this.setup.fallback] : [])),
      this.setup.primary,
    ].filter(
      (candidate): candidate is ModelChoice =>
        !!candidate && candidate.ref !== choice.ref,
    );
    return { choice, fetch: createModelFetch(choice, fallbacks) };
  }
}

let shared: DotModels | undefined;
/** The process-wide store, on the same database file as upstream (DATABASE_PATH). */
export function dotModels(): DotModels {
  shared ??= new DotModels(process.env.DATABASE_PATH ?? 'data/opendots.sqlite');
  return shared;
}
