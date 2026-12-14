import type {
  InferToolInput,
  InferUITool,
  ModelMessage,
  SingleToolApprovalFunction,
  StepResult,
  Tool,
  ToolApprovalStatus,
  ToolChoice,
  UIMessage,
} from 'ai';

/** A plain record of tools. */
type ToolRecord = Record<string, Tool>;

/** Supported message types for activation callbacks. */
type MessageType = UIMessage | ModelMessage;

/**
 * Per-tool context inferred from a tool's `contextSchema`.
 * Inlined because `InferToolContext` is not re-exported from `ai`.
 */
type InferToolContext<TOOL extends Tool> = TOOL extends Tool<any, any, infer CONTEXT> ? CONTEXT : never;

/** The fully-typed UIMessage for a given tool record. */
type InferUIMessage<TOOLS extends ToolRecord> = UIMessage<unknown, any, InferUIToolSet<TOOLS>>;

/** Infer the raw tool record from a ToolRecord or ToolSet instance. */
export type InferToolSet<TOOLSET extends ToolRecord | AnyToolSet> =
  TOOLSET extends ImmutableToolSet<infer TOOLS, any, any, any, any, any, any, any>
    ? TOOLS
    : TOOLSET extends MutableToolSet<infer TOOLS, any, any, any>
      ? TOOLS
      : TOOLSET;

/** Infer the UI tool types from a tool record or ToolSet instance. */
export type InferUIToolSet<TOOLSET extends ToolRecord | AnyToolSet> = {
  [K in keyof InferToolSet<TOOLSET> & string]: InferUITool<InferToolSet<TOOLSET>[K]>;
};

/** Infer the `TOOLSET_CONTEXT` type parameter (the `toolSetContext` of `inferTools()`) from a ToolSet instance. */
export type InferToolSetContext<TOOLSET extends AnyToolSet> =
  TOOLSET extends ImmutableToolSet<any, any, infer TOOLSET_CONTEXT, any, any, any, any, any>
    ? TOOLSET_CONTEXT
    : TOOLSET extends MutableToolSet<any, any, infer TOOLSET_CONTEXT, any>
      ? TOOLSET_CONTEXT
      : never;

/**
 * Extract tool names that are statically active on an ImmutableToolSet instance.
 * Excludes conditional tools (`activateWhen`/`deactivateWhen`), see {@link InferConditionalTools}.
 * Returns `never` for MutableToolSet (cannot be determined at compile time).
 */
export type InferActiveTools<TOOLSET extends AnyToolSet> =
  TOOLSET extends ImmutableToolSet<any, any, any, any, infer A, any, any, any> ? A : never;

/**
 * Extract tool names that are statically inactive on an ImmutableToolSet instance.
 * Excludes conditional tools (`activateWhen`/`deactivateWhen`), see {@link InferConditionalTools}.
 * Returns `never` for MutableToolSet (cannot be determined at compile time).
 */
export type InferInactiveTools<TOOLSET extends AnyToolSet> =
  TOOLSET extends ImmutableToolSet<any, any, any, any, any, infer D, any, any> ? D : never;

/**
 * Extract tool names whose state is known only at `inferTools()` time, because a predicate
 * (`activateWhen`/`deactivateWhen`) decides it.
 * Returns all tool names for MutableToolSet, since its state cannot be determined at compile time.
 */
export type InferConditionalTools<TOOLSET extends AnyToolSet> =
  TOOLSET extends ImmutableToolSet<any, any, any, any, any, any, infer C, any>
    ? C
    : TOOLSET extends MutableToolSet<infer TOOLS, any, any, any>
      ? keyof TOOLS & string
      : never;

/**
 * Extract all tool names from a ToolSet instance — both active and inactive.
 * Works for both ImmutableToolSet and MutableToolSet since the tool record is statically known.
 */
export type InferAllTools<TOOLSET extends AnyToolSet> = keyof InferToolSet<TOOLSET> & string;

/**
 * Extract the type of the `details` of each tool from a ToolSet instance: the type of `toolStatus[name].details`
 * when the status has details. `never` means that the last entry of the tool has no details.
 * Returns `unknown` for each tool of a MutableToolSet, since its state cannot be determined at compile time.
 */
export type InferToolDetails<TOOLSET extends AnyToolSet> =
  TOOLSET extends ImmutableToolSet<any, any, any, any, any, any, any, infer DETAILS>
    ? { [K in InferAllTools<TOOLSET>]: DETAILS[K] }
    : { [K in InferAllTools<TOOLSET>]: unknown };

/**
 * Input passed to `inferTools()` and to activation predicates and approval resolvers.
 * Holds the toolset's own values: the messages you pass and the `toolSetContext`.
 * Distinct from the AI SDK's call-time values (`runtimeContext`, `ModelMessage`s) that a
 * returned approval function receives — see {@link ApprovalResolver}.
 */
export type InferToolsInput<
  TOOLS extends ToolRecord = ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
> = {
  messages?: Array<MESSAGE>;
  steps?: Array<StepResult<TOOLS, RUNTIME_CONTEXT>>;
  toolSetContext?: TOOLSET_CONTEXT;
};

/**
 * The status that a predicate can return in place of a boolean. It states the tool status directly, in both methods.
 *
 * @typeParam DETAILS — the type of `details`. Defaults to `never` (a result without details), so that a predicate
 *   typed with `ActivationResult` keeps the details type of the tool. Use `ActivationResult<unknown>` for details
 *   of any type.
 */
export type ActivationResult<DETAILS = never> = {
  active: boolean;
  /** Wins over the reason of the activation options. */
  reason?: string;
  /** Extra data of the result, returned in `toolStatus`. Wins over the details of the activation options. */
  details?: DETAILS;
};

/**
 * Activation predicate. A boolean keeps the meaning of the method (`true` activates in `activateWhen`
 * and deactivates in `deactivateWhen`), and undefined is treated as false. An `ActivationResult` states
 * the tool status directly.
 */
type ActivationPredicate<
  TOOLS extends ToolRecord = ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RESULT extends ActivationPredicateResult = ActivationPredicateResult,
> = (input: InferToolsInput<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>) => RESULT;

/** What an activation predicate can return. */
type ActivationPredicateResult = boolean | undefined | ActivationResult<unknown>;

/** The predicates of the record form of `activateWhen`/`deactivateWhen`, one per tool name. */
type ActivationPredicateRecord<
  TOOLS extends ToolRecord,
  MESSAGE extends MessageType,
  TOOLSET_CONTEXT extends Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown>,
> = object & { [K in keyof TOOLS & string]?: ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> };

/**
 * Defer predicate. True defers the tool, so that the model sees it only after a `toolSearch()` tool finds it.
 * False or undefined loads the tool, also when the tool sets `deferLoading: true` itself.
 */
type DeferPredicate<
  TOOLS extends ToolRecord = ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
> = (input: InferToolsInput<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>) => boolean | undefined;

/** The predicates of the record form of `deferWhen`, one per tool name. */
type DeferPredicateRecord<
  TOOLS extends ToolRecord,
  MESSAGE extends MessageType,
  TOOLSET_CONTEXT extends Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown>,
> = object & { [K in keyof TOOLS & string]?: DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> };

/**
 * Makes a key of a predicate record that is not a tool name a type error. A record with a string index signature,
 * for example from `Object.fromEntries()`, has no keys to check at compile time, so only the runtime check applies.
 * Without this exception, `keyof` of such a record is `string | number`, and the `number` part is not a key of a
 * `Record<string, Tool>` (whose `keyof` is only `string`), so every call would fail.
 */
type UnknownKeys<RECORD, TOOLS extends ToolRecord> = string extends keyof RECORD
  ? unknown
  : { [K in Exclude<keyof RECORD, keyof TOOLS>]: never };

/**
 * Maps a tool name to the type of the details of its last activation entry. The map itself is the most general
 * one: each tool has details of type `unknown`. It is the default when the type cannot be known, for example
 * for a mutable tool set.
 */
type DetailsMap = Record<string, unknown>;

/** The details map of a new tool set: no tool has an entry, so no tool has details. */
type NoDetails<TOOLS extends ToolRecord> = { [K in keyof TOOLS & string]: never };

/** Replace the details of the tools in `VALUES` and keep the details of the other tools (last-call wins). */
type SetDetails<DETAILS extends DetailsMap, VALUES extends DetailsMap> = {
  [K in keyof DETAILS | keyof VALUES]: K extends keyof VALUES
    ? VALUES[K]
    : K extends keyof DETAILS
      ? DETAILS[K]
      : never;
};

/**
 * The details type of a predicate result: the `details` of each object in the result, or `never` for a boolean
 * or an object without details. Distributes over a union, so each return statement adds its own type.
 */
type InferResultDetails<RESULT> = RESULT extends object
  ? 'details' extends keyof RESULT
    ? Exclude<RESULT['details'], undefined>
    : never
  : never;

/** The details type of each predicate in a predicate record, together with the details of the options. */
type InferPredicateRecordDetails<PREDICATES, OPTION_DETAILS> = {
  [K in keyof PREDICATES & string]:
    | (PREDICATES[K] extends (...args: any) => infer RESULT ? InferResultDetails<RESULT> : never)
    | OPTION_DETAILS;
};

/**
 * Options for the activation methods (`activate`, `deactivate`, `activateWhen`, `deactivateWhen`).
 *
 * @typeParam DETAILS — the type of `details`. Defaults to `never` (options without details), so that options typed
 *   with `ActivationOptions` keep the details type of the tool. Use `ActivationOptions<unknown>` for details of
 *   any type.
 */
export type ActivationOptions<DETAILS = never> = {
  /**
   * Why the tool is active or inactive, for example to tell the model why it cannot use a tool.
   * Returned in `toolStatus` when this entry decides the state of the tool.
   */
  reason?: string;
  /** Extra data of the entry, of any type. Returned in `toolStatus` when this entry decides the state of the tool. */
  details?: DETAILS;
};

/** The entry that decided the activation state of a tool. `'default'` means that the tool has no entry. */
export type ActivationRule = 'default' | 'activate' | 'deactivate' | 'activateWhen' | 'deactivateWhen';

/**
 * The resolved status of one tool, returned per tool in `toolStatus`.
 *
 * @typeParam DETAILS — the type of `details` (defaults to `unknown`)
 */
export type ToolStatus<DETAILS = unknown> = {
  /** Same result as `activeTools`. */
  active: boolean;
  /** The method of the entry that decided the state. */
  rule: ActivationRule;
  /** True when a predicate decides the state at `inferTools()` time, so it can change between calls. */
  dynamic: boolean;
  /** The reason of the deciding entry, if it has one. */
  reason?: string;
  /** The details of the deciding entry, if it has them. */
  details?: DETAILS;
  /**
   * True when the tool is deferred: its `deferLoading` is true, so the model sees it only after a `toolSearch()`
   * tool finds it. Absent when the tool is loaded.
   */
  deferred?: boolean;
};

type StoredActivationEntry = {
  toolName: string;
  resolve: (input: InferToolsInput<any, any, any, any>) => ActivationResult<unknown>;
  rule: Exclude<ActivationRule, 'default'>;
  reason?: string;
  details?: unknown;
};

/**
 * A defer entry. A `defer()` entry is static, so it applies to the `tools` of the toolset. A `deferWhen()` entry
 * applies only to the `tools` that `inferTools()` returns.
 */
type StoredDeferEntry =
  | { toolName: string; rule: 'defer' }
  | { toolName: string; rule: 'deferWhen'; resolve: (input: InferToolsInput<any, any, any, any>) => boolean };

/** True when a predicate decides the state at `inferTools()` time. */
const isDynamicRule = (rule: ActivationRule): boolean => rule === 'activateWhen' || rule === 'deactivateWhen';

/**
 * Resolves a tool's approval at `inferTools()` time using the toolset's own values
 * (`toolSetContext`, your `messages`).
 *
 * Returns either:
 * - a final {@link ToolApprovalStatus} decided now, or
 * - a `SingleToolApprovalFunction` deferred to tool-call time, which the AI SDK invokes with the
 *   tool input and the SDK's own values (`runtimeContext`, `ModelMessage`s, `toolContext`).
 *
 * @typeParam RUNTIME_CONTEXT — the AI SDK runtime context type for the deferred function (defaults to `unknown`).
 */
type ApprovalResolver<
  TOOL extends Tool,
  TOOLS extends ToolRecord = ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
> = (
  input: InferToolsInput<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
) => ToolApprovalStatus | SingleToolApprovalFunction<InferToolInput<TOOL>, InferToolContext<TOOL>, RUNTIME_CONTEXT>;

/** An approval entry for a tool — a constant status or a resolver. */
type ApprovalEntry<
  TOOL extends Tool,
  TOOLS extends ToolRecord = ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
> = ToolApprovalStatus | ApprovalResolver<TOOL, TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>;

/** Any approval entry value, for internal storage. */
type AnyApprovalEntry = ToolApprovalStatus | ApprovalResolver<any, any, any, any, any>;

type StoredApprovalEntry = {
  toolName: string;
  value: AnyApprovalEntry;
};

/**
 * Resolves the toolset's `toolChoice` at `inferTools()` time from the toolset's own values
 * (`toolSetContext`, your `messages`, `steps`). Returns a {@link ToolChoice} to force, or
 * `undefined` to leave the choice unconstrained (omitted, so the AI SDK defaults to `'auto'`).
 */
type ToolChoiceResolver<
  TOOLS extends ToolRecord = ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
> = (input: InferToolsInput<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>) => ToolChoice<TOOLS> | undefined;

/** A tool-choice entry for the toolset — a constant {@link ToolChoice} or a resolver. */
type ToolChoiceEntry<
  TOOLS extends ToolRecord = ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
> = ToolChoice<TOOLS> | ToolChoiceResolver<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>;

/** Any tool-choice entry value, for internal storage. */
type AnyToolChoiceEntry = ToolChoice<any> | ToolChoiceResolver<any, any, any, any>;

/** Metadata for one tool, passed to a manual {@link ToolComparator}. */
type ToolOrderEntry = {
  /** Tool name (record key). */
  toolName: string;
  /** The tool definition. */
  tool: Tool;
  /** True when activation depends on a runtime predicate (`activateWhen`/`deactivateWhen`). */
  dynamic: boolean;
  /** Original insertion index in the `tools` record, for stable tie-breaking. */
  index: number;
};

/** A manual comparator over {@link ToolOrderEntry} values, matching `Array.prototype.sort`. */
type ToolComparator = (a: ToolOrderEntry, b: ToolOrderEntry) => number;

/**
 * How to order the tools sent to the provider.
 *
 * `inferTools()` resolves this into a `toolOrder` array — the AI SDK's own
 * [`toolOrder`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text) parameter — that spreads
 * straight into `generateText`/`streamText` and into `prepareStep`'s return, so the order applies
 * per step without reordering the `tools` record itself.
 *
 * - `'stable'` — static tools first (in insertion order), conditionally-activated tools to the tail.
 *   Keeps the prompt's static tool prefix byte-identical when a dynamic tool toggles, which preserves
 *   provider prompt caching. This is the default.
 * - `'insertion'` — as declared in the `tools` record (resolves to no `toolOrder`).
 * - `Array<string>` — explicit order; names not listed keep insertion order after the listed ones.
 * - {@link ToolComparator} — full manual control (e.g. `(a, b) => a.toolName.localeCompare(b.toolName)`).
 */
type ToolOrderStrategy<TOOLS extends ToolRecord = ToolRecord> =
  | 'stable'
  | 'insertion'
  | Array<keyof TOOLS & string>
  | ToolComparator;

/** Build a name comparator from a {@link ToolOrderStrategy} and per-tool metadata. */
const toOrderComparator = (
  order: ToolOrderStrategy<any>,
  entries: Map<string, ToolOrderEntry>,
): ((a: string, b: string) => number) => {
  if (typeof order === 'function') {
    return (a, b) => order(entries.get(a)!, entries.get(b)!);
  }
  if (Array.isArray(order)) {
    const rank = new Map(order.map((name, i) => [name, i] as const));
    return (a, b) => {
      const ra = rank.get(a) ?? Number.POSITIVE_INFINITY;
      const rb = rank.get(b) ?? Number.POSITIVE_INFINITY;
      return ra - rb || entries.get(a)!.index - entries.get(b)!.index;
    };
  }
  if (order === 'stable') {
    return (a, b) => {
      const ea = entries.get(a)!;
      const eb = entries.get(b)!;
      /** static (false → 0) before dynamic (true → 1); ties keep insertion order. */
      return Number(ea.dynamic) - Number(eb.dynamic) || ea.index - eb.index;
    };
  }
  /** 'insertion' */
  return (a, b) => entries.get(a)!.index - entries.get(b)!.index;
};

/** The resolved `toolApproval` record, ready to pass to `generateText`/`streamText`/`Agent`. */
type ResolvedToolApproval<
  TOOLS extends ToolRecord,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
> = {
  [K in keyof TOOLS]?:
    | ToolApprovalStatus
    | SingleToolApprovalFunction<InferToolInput<TOOLS[K]>, InferToolContext<TOOLS[K]>, RUNTIME_CONTEXT>;
};

/**
 * Resolved tools, active tool names, approval record, choice, and order returned by `inferTools()`.
 *
 * @typeParam DETAILS — maps a tool name to the type of its details in `toolStatus`. Defaults to `unknown` for
 *   each tool.
 */
export type ResolvedToolSet<
  TOOLS extends ToolRecord,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  DETAILS extends DetailsMap = DetailsMap,
> = {
  tools: TOOLS;
  activeTools: Array<keyof TOOLS & string>;
  toolApproval: ResolvedToolApproval<TOOLS, RUNTIME_CONTEXT>;
  toolChoice?: ToolChoice<TOOLS>;
  /**
   * The AI SDK `toolOrder` — active-and-inactive tool names in the resolved order, or `undefined`
   * for `'insertion'` (the SDK's default). Spreads into `generateText`/`streamText` and `prepareStep`.
   */
  toolOrder?: Array<keyof TOOLS & string>;
  /**
   * Inactive tool names in insertion order, the complement of `activeTools`.
   * Not an AI SDK option. The AI SDK ignores it when the result is spread into the call options.
   */
  inactiveTools: Array<keyof TOOLS & string>;
  /**
   * The status of each tool: whether it is active, which entry decided it, and the reason of that entry.
   * Not an AI SDK option. The AI SDK ignores it when the result is spread into the call options.
   */
  toolStatus: { [K in keyof TOOLS & string]: ToolStatus<DETAILS[K]> };
};

/** Union of both toolset classes for type utility constraints. */
export type AnyToolSet = ImmutableToolSet<any, any, any, any, any, any, any, any> | MutableToolSet<any, any, any, any>;

/**
 * Derive a parameter type that accepts both immutable and mutable variants of an existing tool set.
 *
 * `createToolSet({ tools })` returns an `ImmutableToolSet`, while `.clone({ mutable: true })`
 * returns a structurally distinct `MutableToolSet`. Helpers written against `typeof baseToolSet`
 * directly cannot accept the cloned mutable instance — `ToolSet<typeof baseToolSet>` resolves
 * to a union of both flavors and infers the source's type parameters. The details of each tool are
 * `unknown` in it, so that a helper also accepts the source after a call that adds details.
 *
 * @example Accept either flavor in a helper function
 * ```ts
 * const baseToolSet = createToolSet({ tools }).deactivate(['cancel_order']);
 *
 * type MyToolSet = ToolSet<typeof baseToolSet>;
 *
 * // Accepts the immutable baseToolSet AND the cloned mutable instance
 * function activateAdminTools(toolSet: MyToolSet) {
 *   toolSet.activate(['cancel_order']);
 * }
 *
 * activateAdminTools(baseToolSet);
 * activateAdminTools(baseToolSet.clone({ mutable: true }));
 * ```
 */
export type ToolSet<TOOLSET extends AnyToolSet> =
  TOOLSET extends ImmutableToolSet<
    infer TOOLS,
    infer MESSAGE,
    infer TOOLSET_CONTEXT,
    infer RUNTIME_CONTEXT,
    infer ACTIVATED,
    infer DEACTIVATED,
    infer CONDITIONAL
  >
    ?
        | ImmutableToolSet<
            TOOLS,
            MESSAGE,
            TOOLSET_CONTEXT,
            RUNTIME_CONTEXT,
            ACTIVATED,
            DEACTIVATED,
            CONDITIONAL,
            DetailsMap
          >
        | MutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
    : TOOLSET extends MutableToolSet<infer TOOLS, infer MESSAGE, infer TOOLSET_CONTEXT, infer RUNTIME_CONTEXT>
      ?
          | ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, any, any, any, any>
          | MutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
      : never;

/** Normalize a single tool name or a list of tool names to a list. */
const toNames = (names: string | Array<string>): Array<string> => (typeof names === 'string' ? [names] : names);

/** Throw if a name is not a key of the tool record, so that a typo does not silently do nothing. */
const assertKnownTools = (tools: ToolRecord, names: Array<string>): void => {
  for (const name of names) {
    if (!Object.hasOwn(tools, name)) {
      throw new Error(`Unknown tool: "${name}"`);
    }
  }
};

/** Set an own enumerable key, so that a tool named `__proto__` does not change the prototype. */
const setOwn = <VALUE>(record: Record<string, VALUE>, key: string, value: VALUE): void => {
  Object.defineProperty(record, key, { value, enumerable: true, writable: true, configurable: true });
};

/** Throw if a tool choice names a tool that is not in the tool record. */
const assertKnownToolChoice = (tools: ToolRecord, toolChoice: ToolChoice<any> | undefined): void => {
  if (typeof toolChoice === 'object' && toolChoice.type === 'tool') assertKnownTools(tools, [toolChoice.toolName]);
};

/**
 * Read the reason and the details from activation options, and throw if the options are not an object or the
 * reason is not a string. The details can have any type.
 */
const toEntryOptions = (
  options: ActivationOptions<unknown> | undefined,
): Pick<StoredActivationEntry, 'reason' | 'details'> => {
  if (options === undefined) return {};
  if (typeof options !== 'object' || options === null) {
    throw new Error('Activation options must be an object');
  }
  const { reason, details } = options;
  if (reason !== undefined && typeof reason !== 'string') {
    throw new Error('Activation reason must be a string');
  }
  return { reason, details };
};

/**
 * Convert the return value of a predicate to an `ActivationResult`. A boolean is inverted for
 * `deactivateWhen`, and an object is used as-is after validation.
 */
const toActivationResult = (
  value: boolean | undefined | ActivationResult<unknown>,
  rule: 'activateWhen' | 'deactivateWhen',
): ActivationResult<unknown> => {
  if (typeof value !== 'object' || value === null) {
    return { active: rule === 'activateWhen' ? Boolean(value) : !value };
  }
  if (typeof value.active !== 'boolean') {
    throw new Error('The active field of an activation result must be a boolean');
  }
  if (value.reason !== undefined && typeof value.reason !== 'string') {
    throw new Error('Activation reason must be a string');
  }
  return value;
};

/**
 * Normalize the arguments of `activateWhen`/`deactivateWhen`. The single-name form takes
 * `(name, predicate, options)` and the record form takes `(predicates, options)`.
 */
const toActivationEntries = (
  rule: 'activateWhen' | 'deactivateWhen',
  nameOrPredicates: string | Partial<Record<string, ActivationPredicate<any, any, any, any>>>,
  predicateOrOptions?: ActivationPredicate<any, any, any, any> | ActivationOptions<unknown>,
  options?: ActivationOptions<unknown>,
): Array<StoredActivationEntry> => {
  const single = typeof nameOrPredicates === 'string';
  if (!single && options !== undefined) {
    throw new Error('The record form takes the options as the second argument');
  }
  const entries: Array<[string, unknown]> = single
    ? [[nameOrPredicates, predicateOrOptions]]
    : Object.entries(nameOrPredicates).filter(([, pred]) => pred != null);
  const { reason, details } = toEntryOptions(
    single ? options : (predicateOrOptions as ActivationOptions<unknown> | undefined),
  );
  return entries.map(([name, pred]) => {
    if (typeof pred !== 'function') {
      throw new Error(`Predicate for tool "${name}" must be a function`);
    }
    const predicate = pred as ActivationPredicate<any, any, any, any>;
    return { toolName: name, resolve: (input) => toActivationResult(predicate(input), rule), rule, reason, details };
  });
};

/**
 * Normalize the arguments of `deferWhen`. The single-name form takes `(name, predicate)` and the record form
 * takes `(predicates)`.
 */
const toDeferEntries = (
  nameOrPredicates: string | Partial<Record<string, DeferPredicate<any, any, any, any>>>,
  predicate?: DeferPredicate<any, any, any, any>,
): Array<StoredDeferEntry> => {
  const entries: Array<[string, unknown]> =
    typeof nameOrPredicates === 'string'
      ? [[nameOrPredicates, predicate]]
      : Object.entries(nameOrPredicates).filter(([, pred]) => pred != null);
  return entries.map(([name, pred]) => {
    if (typeof pred !== 'function') {
      throw new Error(`Predicate for tool "${name}" must be a function`);
    }
    const resolve = (input: InferToolsInput<any, any, any, any>) => Boolean((pred as DeferPredicate)(input));
    return { toolName: name, rule: 'deferWhen', resolve };
  });
};

/**
 * Return a copy of the tool with the given `deferLoading` value, or the tool itself when its value is already the
 * same. The copy keeps the original tool unchanged, because the same tool object can be in other tool records.
 */
const withDeferLoading = (tool: Tool, deferred: boolean): Tool =>
  Boolean(tool.deferLoading) === deferred ? tool : { ...tool, deferLoading: deferred };

const toApprovalEntries = (
  nameOrEntries: string | Partial<Record<string, AnyApprovalEntry>>,
  entry?: AnyApprovalEntry,
): Array<StoredApprovalEntry> => {
  if (typeof nameOrEntries === 'string') {
    return [{ toolName: nameOrEntries, value: entry }];
  }
  return Object.entries(nameOrEntries)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ({ toolName: name, value }));
};

/** The fields of a {@link ToolSetState}. Each method returns a new state with some fields changed. */
type ToolSetStateFields<TOOLS extends ToolRecord> = {
  tools: TOOLS;
  activationEntries: Array<StoredActivationEntry>;
  approvalEntries: Array<StoredApprovalEntry>;
  toolChoiceEntries: Array<AnyToolChoiceEntry>;
  deferEntries: Array<StoredDeferEntry>;
  order: ToolOrderStrategy<any>;
};

/**
 * Immutable state container for tool activation and approval.
 *
 * All mutation methods return a new ToolSetState instance.
 * Resolution follows "last-call wins": each method appends entries,
 * and the last entry for each tool determines its state.
 */
class ToolSetState<
  TOOLS extends ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly #fields: ToolSetStateFields<TOOLS>;
  /** The tool record with the static `defer()` entries applied, made on first access. */
  #staticTools: TOOLS | undefined;

  constructor(fields: Pick<ToolSetStateFields<TOOLS>, 'tools'> & Partial<ToolSetStateFields<TOOLS>>) {
    this.#fields = {
      activationEntries: [],
      approvalEntries: [],
      toolChoiceEntries: [],
      deferEntries: [],
      order: 'stable',
      ...fields,
    };
  }

  /** Return a new state with the given fields changed. */
  #with(changes: Partial<ToolSetStateFields<TOOLS>>): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    return new ToolSetState({ ...this.#fields, ...changes });
  }

  /**
   * All tools as a standard AI SDK tool record, with the static `defer()` entries applied. The record is the
   * original record when no static entry changes a tool.
   */
  get tools(): TOOLS {
    this.#staticTools ??= this.#applyDeferLoading((entry) => (entry?.rule === 'defer' ? true : undefined));
    return this.#staticTools;
  }

  /**
   * Resolve the `deferLoading` value of each tool from the last defer entry of the tool, and return the static
   * record when no tool differs from it. A tool without a value keeps the tool of the static record.
   */
  #applyDeferLoading(resolve: (entry: StoredDeferEntry | undefined) => boolean | undefined): TOOLS {
    const base = this.#staticTools ?? this.#fields.tools;
    let changed = false;
    const tools: Record<string, Tool> = {};
    for (const name of Object.keys(base)) {
      const entry = this.#fields.deferEntries.findLast((e) => e.toolName === name);
      const deferred = resolve(entry);
      const tool = deferred === undefined ? base[name]! : withDeferLoading(base[name]!, deferred);
      if (tool !== base[name]) changed = true;
      setOwn(tools, name, tool);
    }
    return changed ? (tools as TOOLS) : base;
  }

  /** Normalize to a list of names and throw on a name that is not in the tool record. */
  #knownNames(names: string | Array<string>): Array<string> {
    const list = toNames(names);
    assertKnownTools(this.#fields.tools, list);
    return list;
  }

  /** Throw on an entry whose tool name is not in the tool record. */
  #knownEntries<ENTRY extends { toolName: string }>(entries: Array<ENTRY>): Array<ENTRY> {
    assertKnownTools(
      this.#fields.tools,
      entries.map((e) => e.toolName),
    );
    return entries;
  }

  activate(
    names: string | Array<string>,
    options?: ActivationOptions<unknown>,
  ): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    const { reason, details } = toEntryOptions(options);
    const newEntries = this.#knownNames(names).map(
      (name): StoredActivationEntry => ({
        toolName: name,
        resolve: () => ({ active: true }),
        rule: 'activate',
        reason,
        details,
      }),
    );
    return this.#with({ activationEntries: [...this.#fields.activationEntries, ...newEntries] });
  }

  deactivate(
    names: string | Array<string>,
    options?: ActivationOptions<unknown>,
  ): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    const { reason, details } = toEntryOptions(options);
    const newEntries = this.#knownNames(names).map(
      (name): StoredActivationEntry => ({
        toolName: name,
        resolve: () => ({ active: false }),
        rule: 'deactivate',
        reason,
        details,
      }),
    );
    return this.#with({ activationEntries: [...this.#fields.activationEntries, ...newEntries] });
  }

  activateWhen(
    nameOrPredicates:
      | string
      | Partial<Record<string, ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
    predicateOrOptions?:
      | ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
      | ActivationOptions<unknown>,
    options?: ActivationOptions<unknown>,
  ): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    const newEntries = toActivationEntries('activateWhen', nameOrPredicates, predicateOrOptions, options);
    return this.#with({ activationEntries: [...this.#fields.activationEntries, ...this.#knownEntries(newEntries)] });
  }

  deactivateWhen(
    nameOrPredicates:
      | string
      | Partial<Record<string, ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
    predicateOrOptions?:
      | ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
      | ActivationOptions<unknown>,
    options?: ActivationOptions<unknown>,
  ): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    const newEntries = toActivationEntries('deactivateWhen', nameOrPredicates, predicateOrOptions, options);
    return this.#with({ activationEntries: [...this.#fields.activationEntries, ...this.#knownEntries(newEntries)] });
  }

  defer(names: string | Array<string>): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    const newEntries = this.#knownNames(names).map((name): StoredDeferEntry => ({ toolName: name, rule: 'defer' }));
    return this.#with({ deferEntries: [...this.#fields.deferEntries, ...newEntries] });
  }

  deferWhen(
    nameOrPredicates:
      | string
      | Partial<Record<string, DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
    predicate?: DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    const newEntries = this.#knownEntries(toDeferEntries(nameOrPredicates, predicate));
    return this.#with({ deferEntries: [...this.#fields.deferEntries, ...newEntries] });
  }

  approve(names: string | Array<string>): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    const newEntries = this.#knownNames(names).map((name) => ({
      toolName: name,
      value: 'approved' as ToolApprovalStatus,
    }));
    return this.#with({ approvalEntries: [...this.#fields.approvalEntries, ...newEntries] });
  }

  deny(names: string | Array<string>): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    const newEntries = this.#knownNames(names).map((name) => ({
      toolName: name,
      value: 'denied' as ToolApprovalStatus,
    }));
    return this.#with({ approvalEntries: [...this.#fields.approvalEntries, ...newEntries] });
  }

  approval(
    nameOrEntries: string | Partial<Record<string, AnyApprovalEntry>>,
    entry?: AnyApprovalEntry,
  ): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    return this.#with({
      approvalEntries: [
        ...this.#fields.approvalEntries,
        ...this.#knownEntries(toApprovalEntries(nameOrEntries, entry)),
      ],
    });
  }

  /** Set the toolset's `toolChoice` — a constant {@link ToolChoice} or a resolver. Last-call wins. */
  choice(entry: AnyToolChoiceEntry): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    /** A resolver is checked when it runs in `inferTools()`. */
    if (typeof entry !== 'function') assertKnownToolChoice(this.#fields.tools, entry);
    return this.#with({ toolChoiceEntries: [...this.#fields.toolChoiceEntries, entry] });
  }

  /** Set the ordering strategy resolved into `toolOrder`. Last-call wins. */
  order(order: ToolOrderStrategy<TOOLS>): ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    if (Array.isArray(order)) assertKnownTools(this.#fields.tools, order);
    return this.#with({ order });
  }

  /** Evaluate all predicates and resolvers with the provided input. */
  inferTools(
    input?: InferToolsInput<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): ResolvedToolSet<TOOLS, RUNTIME_CONTEXT> {
    const { tools: originalTools, activationEntries, approvalEntries, toolChoiceEntries, order } = this.#fields;
    const allNames = Object.keys(originalTools) as Array<keyof TOOLS & string>;

    /**
     * Apply the defer entries for this call. A static entry is already in the static record, and a tool without
     * an entry keeps its own `deferLoading`. Each predicate runs once.
     */
    const staticTools = this.tools;
    const tools = this.#applyDeferLoading((entry) =>
      entry?.rule === 'deferWhen' ? entry.resolve(input ?? {}) : undefined,
    );

    /** Per-tool metadata for ordering; the `index` doubles as insertion order. */
    const orderEntries = new Map<string, ToolOrderEntry>();
    const toolStatus: Record<string, ToolStatus> = {};
    const activeTools: Array<keyof TOOLS & string> = [];
    const inactiveTools: Array<keyof TOOLS & string> = [];
    allNames.forEach((name, index) => {
      const lastEntry = activationEntries.findLast((e) => e.toolName === name);
      const rule = lastEntry?.rule ?? 'default';
      const dynamic = isDynamicRule(rule);
      orderEntries.set(name, { toolName: name, tool: staticTools[name]!, dynamic, index });
      /** A predicate runs once, and its result is shared by `activeTools` and `toolStatus`. */
      const result = lastEntry ? lastEntry.resolve(input ?? {}) : { active: true };
      const status: ToolStatus = { active: result.active, rule, dynamic };
      /** A field of the predicate result wins over the same field of the options. */
      const reason = result.reason ?? lastEntry?.reason;
      if (reason !== undefined) status.reason = reason;
      /** Only undefined counts as missing, so that details such as null or false are kept. */
      const details = result.details !== undefined ? result.details : lastEntry?.details;
      if (details !== undefined) status.details = details;
      if (tools[name]!.deferLoading === true) status.deferred = true;
      setOwn(toolStatus, name, status);
      (status.active ? activeTools : inactiveTools).push(name);
    });

    const toolApproval: Record<string, ToolApprovalStatus | SingleToolApprovalFunction<any, any, any>> = {};
    for (const name of allNames) {
      const lastApproval = approvalEntries.findLast((e) => e.toolName === name);
      if (!lastApproval) continue;
      /** A resolver runs now with the toolset values; a constant is used as-is. */
      const resolved = typeof lastApproval.value === 'function' ? lastApproval.value(input ?? {}) : lastApproval.value;
      if (resolved === undefined) continue;
      setOwn(toolApproval, name, resolved);
    }

    /** The last `choice()` entry wins; a resolver runs now with the toolset values. */
    const lastToolChoice = toolChoiceEntries.at(-1);
    const toolChoice = (typeof lastToolChoice === 'function' ? lastToolChoice(input ?? {}) : lastToolChoice) as
      | ToolChoice<TOOLS>
      | undefined;
    assertKnownToolChoice(originalTools, toolChoice);

    /**
     * Resolve the AI SDK `toolOrder` from the strategy: all tool names in sorted order. `'insertion'`
     * resolves to `undefined` so the default is a true no-op (the SDK keeps the record's own order).
     */
    const toolOrder =
      order === 'insertion'
        ? undefined
        : ([...allNames].sort(toOrderComparator(order, orderEntries)) as Array<keyof TOOLS & string>);

    return {
      tools,
      activeTools,
      toolApproval: toolApproval as ResolvedToolApproval<TOOLS, RUNTIME_CONTEXT>,
      toolChoice,
      toolOrder,
      inactiveTools,
      toolStatus: toolStatus as ResolvedToolSet<TOOLS, RUNTIME_CONTEXT>['toolStatus'],
    };
  }
}

/**
 * An immutable tool set with chainable activation and approval methods.
 *
 * Resolution follows "last-call wins": each method appends an entry,
 * and the last entry for each tool determines its state.
 * Default (no entry) is active, and no approval (not-applicable).
 *
 * The type tracks each tool name in exactly one of three sets: `ACTIVATED` (statically active),
 * `DEACTIVATED` (statically inactive) or `CONDITIONAL` (a predicate decides at `inferTools()` time).
 * `DETAILS` maps each tool name to the type of the details of its last activation entry.
 */
class ImmutableToolSet<
  TOOLS extends ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  ACTIVATED extends string = never,
  DEACTIVATED extends string = never,
  CONDITIONAL extends string = never,
  DETAILS extends DetailsMap = DetailsMap,
> {
  readonly #state: ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>;

  /** All tools as a standard AI SDK tool record, with the static `defer()` entries applied. */
  readonly tools: TOOLS;

  constructor(state: ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>) {
    this.#state = state;
    this.tools = state.tools;
  }

  /**
   * Wrap a new state. The type parameters that only exist in the type (the name sets and the details map)
   * come from the return type of the calling method.
   */
  #next(
    state: ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, any, any, any, any> {
    return new ImmutableToolSet(state);
  }

  /** Statically activate tools by name. */
  activate<NAMES extends keyof TOOLS & string, const OPTION_DETAILS = never>(
    names: NAMES | Array<NAMES>,
    options?: ActivationOptions<OPTION_DETAILS>,
  ): ImmutableToolSet<
    TOOLS,
    MESSAGE,
    TOOLSET_CONTEXT,
    RUNTIME_CONTEXT,
    ACTIVATED | NAMES,
    Exclude<DEACTIVATED, NAMES>,
    Exclude<CONDITIONAL, NAMES>,
    SetDetails<DETAILS, { [K in NAMES]: OPTION_DETAILS }>
  > {
    return this.#next(this.#state.activate(names, options));
  }

  /** Statically deactivate tools by name. */
  deactivate<NAMES extends keyof TOOLS & string, const OPTION_DETAILS = never>(
    names: NAMES | Array<NAMES>,
    options?: ActivationOptions<OPTION_DETAILS>,
  ): ImmutableToolSet<
    TOOLS,
    MESSAGE,
    TOOLSET_CONTEXT,
    RUNTIME_CONTEXT,
    Exclude<ACTIVATED, NAMES>,
    DEACTIVATED | NAMES,
    Exclude<CONDITIONAL, NAMES>,
    SetDetails<DETAILS, { [K in NAMES]: OPTION_DETAILS }>
  > {
    return this.#next(this.#state.deactivate(names, options));
  }

  /**
   * Conditionally activate a tool — inactive by default, becomes active when predicate returns true.
   * Tracks names in CONDITIONAL since the predicate decides the state at `inferTools()` time.
   */
  activateWhen<
    NAME extends keyof TOOLS & string,
    const RESULT extends ActivationPredicateResult,
    const OPTION_DETAILS = never,
  >(
    name: NAME,
    predicate: ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, RESULT>,
    options?: ActivationOptions<OPTION_DETAILS>,
  ): ImmutableToolSet<
    TOOLS,
    MESSAGE,
    TOOLSET_CONTEXT,
    RUNTIME_CONTEXT,
    Exclude<ACTIVATED, NAME>,
    Exclude<DEACTIVATED, NAME>,
    CONDITIONAL | NAME,
    SetDetails<DETAILS, { [K in NAME]: InferResultDetails<RESULT> | OPTION_DETAILS }>
  >;
  activateWhen<
    const PREDICATES extends ActivationPredicateRecord<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
    const OPTION_DETAILS = never,
  >(
    predicates: PREDICATES & UnknownKeys<PREDICATES, TOOLS>,
    options?: ActivationOptions<OPTION_DETAILS>,
  ): ImmutableToolSet<
    TOOLS,
    MESSAGE,
    TOOLSET_CONTEXT,
    RUNTIME_CONTEXT,
    Exclude<ACTIVATED, keyof PREDICATES & string>,
    Exclude<DEACTIVATED, keyof PREDICATES & string>,
    CONDITIONAL | (keyof PREDICATES & string),
    SetDetails<DETAILS, InferPredicateRecordDetails<PREDICATES, OPTION_DETAILS>>
  >;
  activateWhen(
    nameOrPredicates:
      | string
      | Partial<Record<string, ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
    predicateOrOptions?:
      | ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
      | ActivationOptions<unknown>,
    options?: ActivationOptions<unknown>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, any, any, any, any> {
    return this.#next(this.#state.activateWhen(nameOrPredicates, predicateOrOptions, options));
  }

  /**
   * Conditionally deactivate a tool — active by default, becomes inactive when predicate returns true.
   * Tracks names in CONDITIONAL since the predicate decides the state at `inferTools()` time.
   */
  deactivateWhen<
    NAME extends keyof TOOLS & string,
    const RESULT extends ActivationPredicateResult,
    const OPTION_DETAILS = never,
  >(
    name: NAME,
    predicate: ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, RESULT>,
    options?: ActivationOptions<OPTION_DETAILS>,
  ): ImmutableToolSet<
    TOOLS,
    MESSAGE,
    TOOLSET_CONTEXT,
    RUNTIME_CONTEXT,
    Exclude<ACTIVATED, NAME>,
    Exclude<DEACTIVATED, NAME>,
    CONDITIONAL | NAME,
    SetDetails<DETAILS, { [K in NAME]: InferResultDetails<RESULT> | OPTION_DETAILS }>
  >;
  deactivateWhen<
    const PREDICATES extends ActivationPredicateRecord<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
    const OPTION_DETAILS = never,
  >(
    predicates: PREDICATES & UnknownKeys<PREDICATES, TOOLS>,
    options?: ActivationOptions<OPTION_DETAILS>,
  ): ImmutableToolSet<
    TOOLS,
    MESSAGE,
    TOOLSET_CONTEXT,
    RUNTIME_CONTEXT,
    Exclude<ACTIVATED, keyof PREDICATES & string>,
    Exclude<DEACTIVATED, keyof PREDICATES & string>,
    CONDITIONAL | (keyof PREDICATES & string),
    SetDetails<DETAILS, InferPredicateRecordDetails<PREDICATES, OPTION_DETAILS>>
  >;
  deactivateWhen(
    nameOrPredicates:
      | string
      | Partial<Record<string, ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
    predicateOrOptions?:
      | ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
      | ActivationOptions<unknown>,
    options?: ActivationOptions<unknown>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, any, any, any, any> {
    return this.#next(this.#state.deactivateWhen(nameOrPredicates, predicateOrOptions, options));
  }

  /**
   * Statically defer tools by name: set `deferLoading: true` on a copy of each tool, so that the model sees the
   * tool only after a `toolSearch()` tool finds it. Applies to `tools` and to the `tools` of `inferTools()`.
   * Does not change the activation of the tool.
   */
  defer<NAMES extends keyof TOOLS & string>(
    names: NAMES | Array<NAMES>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS> {
    return this.#next(this.#state.defer(names));
  }

  /**
   * Conditionally defer a tool: deferred when the predicate returns true, loaded when it returns false or
   * undefined. The predicate runs in `inferTools()`, so only the `tools` of `inferTools()` have the result.
   */
  deferWhen<NAME extends keyof TOOLS & string>(
    name: NAME,
    predicate: DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS>;
  deferWhen<const PREDICATES extends DeferPredicateRecord<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>(
    predicates: PREDICATES & UnknownKeys<PREDICATES, TOOLS>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS>;
  deferWhen(
    nameOrPredicates:
      | string
      | Partial<Record<string, DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
    predicate?: DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS> {
    return this.#next(this.#state.deferWhen(nameOrPredicates, predicate));
  }

  /** Statically auto-approve tools by name (status `'approved'`). */
  approve<NAMES extends keyof TOOLS & string>(
    names: NAMES | Array<NAMES>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS> {
    return this.#next(this.#state.approve(names));
  }

  /** Statically deny tools by name (status `'denied'`). */
  deny<NAMES extends keyof TOOLS & string>(
    names: NAMES | Array<NAMES>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS> {
    return this.#next(this.#state.deny(names));
  }

  /**
   * Set an approval entry for a tool — a constant `ToolApprovalStatus` or a resolver.
   * The resolver runs at `inferTools()` time with the toolset values, and may return either a final
   * status or a `SingleToolApprovalFunction` deferred to tool-call time.
   */
  approval<NAME extends keyof TOOLS & string>(
    name: NAME,
    entry: ApprovalEntry<TOOLS[NAME], TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS>;
  approval(entries: {
    [K in keyof TOOLS & string]?: ApprovalEntry<TOOLS[K], TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>;
  }): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS>;
  approval(
    nameOrEntries: string | Partial<Record<string, AnyApprovalEntry>>,
    entry?: AnyApprovalEntry,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS> {
    return this.#next(this.#state.approval(nameOrEntries, entry));
  }

  /**
   * Set the toolset's `toolChoice` — a constant `ToolChoice` (`'auto'`, `'none'`, `'required'`, or
   * `{ type: 'tool', toolName }`) or a resolver that runs at `inferTools()` time with the toolset
   * values and returns a `ToolChoice` (or `undefined` to leave it unconstrained). Last-call wins.
   */
  choice(
    entry: ToolChoiceEntry<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS> {
    return this.#next(this.#state.choice(entry));
  }

  /**
   * Set how tools are ordered for the provider, resolved into `toolOrder`: a preset
   * (`'insertion'`, `'stable'`), an explicit `Array` of tool names, or a comparator.
   * Defaults to `'stable'`. Last-call wins.
   */
  order(
    order: ToolOrderStrategy<TOOLS>,
  ): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS> {
    return this.#next(this.#state.order(order));
  }

  /** Evaluate all predicates and resolvers. Returns resolved `{ tools, activeTools, toolApproval, toolChoice, toolOrder, inactiveTools, toolStatus }`. */
  inferTools(
    input?: InferToolsInput<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): ResolvedToolSet<TOOLS, RUNTIME_CONTEXT, DETAILS> {
    /** The details map exists only in the type, so the result gets its type here. */
    return this.#state.inferTools(input) as ResolvedToolSet<TOOLS, RUNTIME_CONTEXT, DETAILS>;
  }

  /** Clone this toolset, optionally switching between immutable and mutable. */
  clone(options: { mutable: true }): MutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>;
  clone(options?: {
    mutable?: false;
  }): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, ACTIVATED, DEACTIVATED, CONDITIONAL, DETAILS>;
  clone(options?: {
    mutable?: boolean;
  }):
    | MutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
    | ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, any, any, any, any> {
    return options?.mutable ? new MutableToolSet(this.#state) : this.#next(this.#state);
  }
}

/**
 * A mutable tool set with chainable activation and approval methods.
 *
 * Same resolution semantics as ImmutableToolSet, but methods mutate
 * in-place and return `this` instead of creating new instances.
 */
class MutableToolSet<
  TOOLS extends ToolRecord,
  MESSAGE extends MessageType = UIMessage,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
> {
  #state: ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>;

  /** All tools as a standard AI SDK tool record, with the static `defer()` entries applied. */
  declare readonly tools: TOOLS;

  constructor(state: ToolSetState<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>) {
    this.#state = state;
    /** An own enumerable getter, so that a spread of the toolset has the tools of the current state. */
    Object.defineProperty(this, 'tools', { get: () => this.#state.tools, enumerable: true });
  }

  /** Statically activate tools by name. */
  activate(names: (keyof TOOLS & string) | Array<keyof TOOLS & string>, options?: ActivationOptions<unknown>): this {
    this.#state = this.#state.activate(names, options);
    return this;
  }

  /** Statically deactivate tools by name. */
  deactivate(names: (keyof TOOLS & string) | Array<keyof TOOLS & string>, options?: ActivationOptions<unknown>): this {
    this.#state = this.#state.deactivate(names, options);
    return this;
  }

  /**
   * Conditionally activate a tool — inactive by default, becomes active when predicate returns true.
   */
  activateWhen(
    name: keyof TOOLS & string,
    predicate: ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
    options?: ActivationOptions<unknown>,
  ): this;
  activateWhen(
    predicates: Partial<
      Record<keyof TOOLS & string, ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>
    >,
    options?: ActivationOptions<unknown>,
  ): this;
  activateWhen(
    nameOrPredicates:
      | string
      | Partial<Record<string, ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
    predicateOrOptions?:
      | ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
      | ActivationOptions<unknown>,
    options?: ActivationOptions<unknown>,
  ): this {
    this.#state = this.#state.activateWhen(nameOrPredicates, predicateOrOptions, options);
    return this;
  }

  /**
   * Conditionally deactivate a tool — active by default, becomes inactive when predicate returns true.
   */
  deactivateWhen(
    name: keyof TOOLS & string,
    predicate: ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
    options?: ActivationOptions<unknown>,
  ): this;
  deactivateWhen(
    predicates: Partial<
      Record<keyof TOOLS & string, ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>
    >,
    options?: ActivationOptions<unknown>,
  ): this;
  deactivateWhen(
    nameOrPredicates:
      | string
      | Partial<Record<string, ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
    predicateOrOptions?:
      | ActivationPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
      | ActivationOptions<unknown>,
    options?: ActivationOptions<unknown>,
  ): this {
    this.#state = this.#state.deactivateWhen(nameOrPredicates, predicateOrOptions, options);
    return this;
  }

  /**
   * Statically defer tools by name: set `deferLoading: true` on a copy of each tool, so that the model sees the
   * tool only after a `toolSearch()` tool finds it. Applies to `tools` and to the `tools` of `inferTools()`.
   */
  defer(names: (keyof TOOLS & string) | Array<keyof TOOLS & string>): this {
    this.#state = this.#state.defer(names);
    return this;
  }

  /**
   * Conditionally defer a tool: deferred when the predicate returns true, loaded when it returns false or
   * undefined. The predicate runs in `inferTools()`, so only the `tools` of `inferTools()` have the result.
   */
  deferWhen(
    name: keyof TOOLS & string,
    predicate: DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): this;
  deferWhen(
    predicates: Partial<Record<keyof TOOLS & string, DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
  ): this;
  deferWhen(
    nameOrPredicates:
      | string
      | Partial<Record<string, DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>>>,
    predicate?: DeferPredicate<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): this {
    this.#state = this.#state.deferWhen(nameOrPredicates, predicate);
    return this;
  }

  /** Statically auto-approve tools by name (status `'approved'`). */
  approve(names: (keyof TOOLS & string) | Array<keyof TOOLS & string>): this {
    this.#state = this.#state.approve(names);
    return this;
  }

  /** Statically deny tools by name (status `'denied'`). */
  deny(names: (keyof TOOLS & string) | Array<keyof TOOLS & string>): this {
    this.#state = this.#state.deny(names);
    return this;
  }

  /**
   * Set an approval entry for a tool — a constant `ToolApprovalStatus` or a resolver.
   */
  approval<NAME extends keyof TOOLS & string>(
    name: NAME,
    entry: ApprovalEntry<TOOLS[NAME], TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): this;
  approval(entries: {
    [K in keyof TOOLS & string]?: ApprovalEntry<TOOLS[K], TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>;
  }): this;
  approval(nameOrEntries: string | Partial<Record<string, AnyApprovalEntry>>, entry?: AnyApprovalEntry): this {
    this.#state = this.#state.approval(nameOrEntries, entry);
    return this;
  }

  /**
   * Set the toolset's `toolChoice` — a constant `ToolChoice` (`'auto'`, `'none'`, `'required'`, or
   * `{ type: 'tool', toolName }`) or a resolver that runs at `inferTools()` time with the toolset
   * values and returns a `ToolChoice` (or `undefined` to leave it unconstrained). Last-call wins.
   */
  choice(entry: ToolChoiceEntry<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>): this {
    this.#state = this.#state.choice(entry);
    return this;
  }

  /**
   * Set how tools are ordered for the provider, resolved into `toolOrder`: a preset
   * (`'insertion'`, `'stable'`), an explicit `Array` of tool names, or a comparator.
   * Defaults to `'stable'`. Last-call wins.
   */
  order(order: ToolOrderStrategy<TOOLS>): this {
    this.#state = this.#state.order(order);
    return this;
  }

  /** Evaluate all predicates and resolvers. Returns resolved `{ tools, activeTools, toolApproval, toolChoice, toolOrder, inactiveTools, toolStatus }`. */
  inferTools(
    input?: InferToolsInput<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>,
  ): ResolvedToolSet<TOOLS, RUNTIME_CONTEXT> {
    return this.#state.inferTools(input);
  }

  /**
   * Clone this toolset, optionally switching between immutable and mutable.
   * An immutable clone tracks all tools as conditional, since the state of this toolset is not known at compile time.
   */
  clone(options: { mutable: true }): MutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>;
  clone(options?: {
    mutable?: false;
  }): ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT, never, never, keyof TOOLS & string>;
  clone(options?: {
    mutable?: boolean;
  }):
    | MutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>
    | ImmutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT> {
    return options?.mutable ? new MutableToolSet(this.#state) : new ImmutableToolSet(this.#state);
  }
}

type CreateToolSetOptions<TOOLS extends ToolRecord> = {
  tools: TOOLS;
  mutable?: boolean;
  /** Ordering strategy resolved into `toolOrder`. Defaults to `'stable'`. */
  order?: ToolOrderStrategy<TOOLS>;
};

/**
 * Create a chainable tool set.
 *
 * @typeParam TOOLS — inferred from the argument
 * @typeParam MESSAGE — defaults to the fully-typed UIMessage derived from TOOLS
 * @typeParam TOOLSET_CONTEXT — the toolset's own context passed to `inferTools` (defaults to Record<string, unknown>)
 * @typeParam RUNTIME_CONTEXT — the AI SDK runtime context for deferred approval functions (defaults to unknown)
 */
export function createToolSet<
  const TOOLS extends ToolRecord,
  MESSAGE extends MessageType = InferUIMessage<TOOLS>,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
>(
  options: CreateToolSetOptions<TOOLS> & { mutable: true },
): MutableToolSet<TOOLS, MESSAGE, TOOLSET_CONTEXT, RUNTIME_CONTEXT>;
export function createToolSet<
  const TOOLS extends ToolRecord,
  MESSAGE extends MessageType = InferUIMessage<TOOLS>,
  TOOLSET_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
  RUNTIME_CONTEXT extends Record<string, unknown> = Record<string, unknown>,
>(
  options: CreateToolSetOptions<TOOLS> & { mutable?: false },
): ImmutableToolSet<
  TOOLS,
  MESSAGE,
  TOOLSET_CONTEXT,
  RUNTIME_CONTEXT,
  keyof TOOLS & string,
  never,
  never,
  NoDetails<TOOLS>
>;
export function createToolSet(options: CreateToolSetOptions<ToolRecord>): AnyToolSet {
  if (Array.isArray(options.order)) assertKnownTools(options.tools, options.order);
  const state = new ToolSetState({ tools: options.tools, order: options.order ?? 'stable' });
  return options.mutable ? new MutableToolSet(state) : new ImmutableToolSet(state);
}
