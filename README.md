<div align='center'>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.png" />
  <img src="assets/logo-light.png" alt="ai-tool-set logo" width="400" />
</picture>

<p align="center">
  Conditional tool activations and approvals for the AI SDK, fully type-safe
</p>
<p align="center">
  <a href="https://www.npmjs.com/package/ai-tool-set"><img src="https://img.shields.io/npm/dw/ai-tool-set?label=downloads&logo=npm&style=flat-square&labelColor=30363D&logoColor=white&color=30363D" alt="ai-tool-set weekly downloads"></a> <a href="https://github.com/zirkelc/ai-tool-set"><img src="https://img.shields.io/github/stars/zirkelc/ai-tool-set?label=stars&logo=github&style=flat-square&labelColor=30363D&logoColor=white&color=30363D" alt="GitHub stars"></a> <a href="https://x.com/zirkelc"><img src="https://img.shields.io/badge/follow-@zirkelc-30363D?logo=x&style=flat-square&labelColor=30363D&logoColor=white&color=30363D" alt="Follow @zirkelc on X"></a>
</p>

<p align="center"><sub>More for the AI SDK: <a href="https://github.com/zirkelc/ai-retry">ai-retry</a> · <a href="https://github.com/zirkelc/ai-stream-utils">ai-stream-utils</a> · <a href="https://github.com/zirkelc/ai-resumable-stream">ai-resumable-stream</a> · <a href="https://github.com/zirkelc/ai-test-kit">ai-test-kit</a></sub></p>

</div>

This library provides a type-safe API to manage [`activeTools`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text#active-tools), [`toolApproval`](https://ai-sdk.dev/docs/agents/tool-approvals), and [`toolChoice`](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling#tool-choice) for [`generateText()`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text) and [`streamText()`](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text) in the AI SDK.

### Why?

The AI SDK gives you `activeTools`, `toolApproval` and `toolChoice` to control which tools the model can use, which tool calls need approval, and which tool the model must call. But you must compute these values yourself for each call and for each step. This becomes complex when the values depend on the conversation, on the previous steps or on your own context, for example a tool that is available only to admins, or only after the user asks for it.

`ai-tool-set` lets you declare these rules once, on the standard AI SDK [`tool()`](https://ai-sdk.dev/docs/reference/ai-sdk-core/tool) definitions. Then `.inferTools()` resolves `activeTools`, `toolApproval`, `toolChoice` and `toolOrder` for any AI SDK function.

### Features

- **Static activation:** Turn tools on or off with `.activate()` and `.deactivate()`.
- **Conditional activation:** Turn tools on or off from the messages, the steps or your own context with `.activateWhen()` and `.deactivateWhen()`.
- **Activation reasons and details:** Give each activation a reason and details, and tell the model why a tool is not available.
- **Tool approval:** Approve, deny or ask the user for each tool with `.approve()`, `.deny()` and `.approval()`.
- **Tool choice:** Force a specific tool, any tool or no tool with `.choice()`.
- **Stable tool order:** Keep the static tools in a fixed prefix, so that the provider prompt cache stays valid when a conditional tool changes.
- **Deferred loading:** Hide tools from the model with `.defer()` and `.deferWhen()` until the AI SDK [`toolSearch()`](https://ai-sdk.dev/docs/ai-sdk-core/tool-search) tool finds them.
- **Per step:** Resolve all values again for each step in `prepareStep`.
- **Type-safe:** Tool names are checked at compile time and at runtime, and the `Infer*` types show which tools are active, inactive or conditional.

### Installation

> [!NOTE]
> Version compatibility:
>
> - Use [`ai-tool-set@1.x`](https://github.com/zirkelc/ai-tool-set/tree/v1.x) for AI SDK v6
> - Use [`ai-tool-set@2.x`](https://github.com/zirkelc/ai-tool-set/tree/v2.x) for AI SDK v7

```bash
npm install ai-tool-set@1 # AI SDK v6
npm install ai-tool-set@2 # AI SDK v7
```

## Usage

### Creating a Tool Set

Pass a plain record of AI SDK `tool()` definitions to `createToolSet()`. All tools are active by default.

```typescript
import { tool } from 'ai';
import { z } from 'zod';
import { createToolSet } from 'ai-tool-set';

const tools = {
  search: tool({
    description: 'Search for products',
    inputSchema: z.object({ query: z.string() }),
    execute: async ({ query }) => searchProducts(query),
  }),
  list_orders: tool({
    description: 'List orders for a customer',
    inputSchema: z.object({ customerId: z.string() }),
    execute: async ({ customerId }) => listOrders(customerId),
  }),
  cancel_order: tool({
    description: 'Cancel an order',
    inputSchema: z.object({ orderId: z.string() }),
    execute: async ({ orderId }) => cancelOrder(orderId),
  }),
};

const toolSet = createToolSet({ tools });
```

### Activate and Deactivate Tools

Use `.activate()` and `.deactivate()` to statically control which tools are available. Call `.inferTools()` to resolve `activeTools` and pass into `generateText()` or `streamText()`:

```typescript
import { generateText } from 'ai';

// Activate and deactivate tools
const toolSet = createToolSet({ tools }).deactivate(['cancel_order']).activate(['list_orders']);

// Infer active tools
const { tools, activeTools } = toolSet.inferTools();

const result = await generateText({
  model,
  // Pass tools and activeTools:
  tools,
  activeTools,
  // Or spread directly:
  // ...toolSet.deactivate(['cancel_order']).activate(['list_orders']).inferTools(),
  prompt: 'Show me my orders',
});
```

### Conditional Activation

Use `.activateWhen()` and `.deactivateWhen()` to conditionally control tools based on messages, step history, and context. The predicate receives an input with `messages`, `steps`, and `toolSetContext` (all can be `undefined` if not provided to `inferTools`) and should return a boolean (or undefined) to determine whether the tool should be activated/deactivated.

```typescript
const toolSet = createToolSet({ tools })
  // toolSetContext: activate list_orders for authenticated users
  .activateWhen('list_orders', ({ toolSetContext }) => toolSetContext?.isAuthenticated)
  // messages: activate cancel_order when the conversation has unfulfilled orders
  .activateWhen('cancel_order', ({ messages }) =>
    messages?.some((m) =>
      m.parts.some(
        (p) =>
          p.type === 'tool-list_orders' &&
          p.state === 'output-available' &&
          p.output.orders?.some((order) => order.status !== 'fulfilled'),
      ),
    ),
  )
  // steps: deactivate search once it has been called in this run
  .deactivateWhen('search', ({ steps }) =>
    steps?.some((s) => s.staticToolCalls.some((c) => c.toolName === 'search')),
  );
```

You can also activate or deactivate multiple tools at once using the object form:

```typescript
const toolSet = createToolSet({ tools })
  .activateWhen({
    list_orders: ({ toolSetContext }) => { /* ... */ },
    cancel_order: ({ messages }) => { /* ... */ },
  })
  .deactivateWhen({
    search: ({ steps }) => { /* ... */ },
  });
```

Call `.inferTools()` with `messages` and/or `toolSetContext` to evaluate activation predicates and resolve `activeTools`:

```typescript
const messages = [
  {
    role: 'user',
    parts: [{ type: 'text', text: 'Show me my orders' }],
  },
  {
    role: 'assistant',
    parts: [
      {
        type: 'tool-list_orders',
        state: 'output-available',
        toolCallId: 'call-1',
        input: { customerId: 'cust-123' },
        output: {
          orders: [
            { orderId: '1000', status: 'fulfilled' },
            { orderId: '1001', status: 'pending' },
          ],
        },
      },
    ],
  },
];

const toolSetContext = { isAuthenticated: true };

// cancel_order is now active because list_orders returned unfulfilled orders
const { tools, activeTools } = toolSet.inferTools({ messages, toolSetContext });

const result = await generateText({ model, tools, activeTools, messages });
```

In a multi-step run, you can call `.inferTools()` inside [`prepareStep()`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text) to re-evaluate active tools after each step. Here you also have access to the `steps` array, which contains the completed steps of the current run:

```typescript
import { generateText, stepCountIs } from 'ai';

const { tools } = toolSet.inferTools();

const result = await generateText({
  model,
  tools,
  stopWhen: stepCountIs(10),
  prompt: 'Find my orders and cancel the unfulfilled one',
  prepareStep: ({ steps }) => {
    // Resolve activeTools from the steps completed so far
    const { activeTools } = toolSet.inferTools({ steps });
    return { activeTools };
  },
});
```

### Passing Tools

Pass the `tools` of the tool set to `generateText()`, `streamText()` and the other AI SDK functions, not your own tool record. The tool set can change the tools, for example with [deferred loading](#deferred-loading), and your own record does not have these changes.

Take the `tools` from `.inferTools()` for each call. A conditional rule such as `.deferWhen()` can change the tools in each call, and only the result of `.inferTools()` has these changes. `toolSet.tools` has only the static rules.

```typescript
const { tools, activeTools } = toolSet.inferTools({ messages, toolSetContext });

const result = await generateText({
  model,
  tools,
  activeTools,
  messages,
  prepareStep: ({ steps }) => {
    const { activeTools } = toolSet.inferTools({ messages, toolSetContext, steps });
    return { activeTools };
  },
});
```

### Activation Defaults

`.activateWhen()` marks a tool as **inactive by default**. It only becomes active when the predicate returns `true`. If the predicate returns `undefined` or `false`, the tool stays inactive:

```typescript
const toolSet = createToolSet({ tools })
  // undefined when messages is not provided → tool stays inactive
  // false when no orders found → tool stays inactive
  // true when orders found → tool becomes active
  .activateWhen('cancel_order', ({ messages }) => messages?.some((m) => hasOrders(m)));

toolSet.inferTools().activeTools; // cancel_order is inactive (predicate received undefined)
toolSet.inferTools({ messages: [] }).activeTools; // cancel_order is inactive (no orders)
```

`.deactivateWhen()` marks a tool as **active by default**. It only becomes inactive when the predicate returns `true`. If the predicate returns `undefined` or `false`, the tool stays active:

```typescript
const toolSet = createToolSet({ tools })
  // undefined when messages is not provided → tool stays active
  // false when few messages → tool stays active
  // true when too many messages → tool becomes inactive
  .deactivateWhen('search', ({ messages }) => messages && messages.length > 10);

toolSet.inferTools().activeTools; // search is active (predicate received undefined)
toolSet.inferTools({ messages: [] }).activeTools; // search is active (few messages)
```

### Last-Call Wins

Each activation method appends to an internal list. For each tool, the **last entry** determines its state. This makes ordering explicit and predictable:

```typescript
const toolSet = createToolSet({ tools })
  // cancel_order: activated
  .activate(['cancel_order'])
  // cancel_order: deactivated
  .deactivate(['cancel_order'])
  // cancel_order: deactivated with conditional activation
  .activateWhen('cancel_order', ({ messages }) => hasUnfulfilledOrders(messages));
```

The reason and the details of an activation also come from the last entry. Because only the last entry counts, two `.activateWhen()` or `.deactivateWhen()` calls for the same tool do not combine. To check several conditions, use one predicate and return `{ active, reason }`, so that the reason tells which condition failed. See [Activation Reasons and Details](#activation-reasons-and-details).

### Activation Reasons and Details

The model does not see inactive tools. It does not know that a tool exists, or why it cannot use it. Give an activation a `reason`, and `.inferTools()` returns it in `toolStatus`, so that you can tell the model:

```typescript
const toolSet = createToolSet({ tools })
  // pass the reason as the third argument
  .activateWhen(
    'list_orders',
    ({ toolSetContext }) => toolSetContext?.isAuthenticated === true,
    { reason: 'The user is not logged in. Ask the user to log in.' }
  )
  // return the reason from the predicate
  .activateWhen(
    'cancel_order',
    ({ toolSetContext }) => {
      if (!toolSetContext?.isAuthenticated)
        return { active: false, reason: 'The user is not logged in. Ask the user to log in.' };
      if (toolSetContext.plan === 'free')
        return { active: false, reason: 'Not available on the free plan. The user can upgrade to Pro.' };

      return true;
    }
  );

const { inactiveTools, toolStatus, ...settings } = toolSet.inferTools({ toolSetContext: { isAuthenticated: true, plan: 'free' } });
// inactiveTools: ['cancel_order']
// toolStatus.cancel_order: { active: false, rule: 'activateWhen', dynamic: true, reason: 'Not available on the free plan. The user can upgrade to Pro.' }

const unavailable = inactiveTools
  .filter((name) => toolStatus[name].reason)
  .map((name) => `- ${name}: ${toolStatus[name].reason}`);

const result = await generateText({
  model,
  ...settings,
  instructions: `You help users with their orders.\n\nUnavailable tools:\n${unavailable.join('\n')}`,
  prompt,
});
```

The model does not get the `cancel_order` tool, but it can tell the user why, and that an upgrade makes it available. In a multi-step run, do the same in `prepareStep()` to update the instructions for each step.

The reason is text for the model. To give your own code more data about the status, for example the remaining quota that your UI shows, return `details` as well. It can have any type, and `.inferTools()` returns it in `toolStatus` too. You can also pass `details` in the options, as with the reason:

```typescript
const toolSet = createToolSet({ tools })
  // return the details from the predicate
  .activateWhen(
    'search',
    ({ toolSetContext }) => {
      const limit = 20;
      const remaining = limit - Number(toolSetContext?.searchesUsed ?? 0);

      if (remaining <= 0)
        return {
          active: false,
          reason: 'The daily search limit is reached. Tell the user to try again tomorrow.',
          details: { remaining: 0, limit },
        };

      return { active: true, details: { remaining, limit } };
    }
  );

const { toolStatus } = toolSet.inferTools({ toolSetContext: { searchesUsed: 20 } });
// toolStatus.search: { active: false, rule: 'activateWhen', dynamic: true, reason: 'The daily search limit is reached. Tell the user to try again tomorrow.', details: { remaining: 0, limit: 20 } }

const remaining = toolStatus.search.details?.remaining;
// number | undefined
```

Predicates are synchronous. Load async data, such as the usage of the user, before you call `.inferTools()`, and pass it in `toolSetContext`.

An immutable tool set infers the type of the details for each tool, so you do not have to cast them. See [`InferToolDetails`](#infertooldetails).

> [!NOTE]
> `inactiveTools` and `toolStatus` are not AI SDK options. When you spread the whole result into `generateText()` or `streamText()`, the AI SDK ignores them.

`inactiveTools` is the complement of `activeTools`: the inactive tool names in insertion order.

`toolStatus` has an entry for each tool:

- `active`: the same result as `activeTools`.
- `rule`: the method of the entry that decided the state, or `'default'` when the tool has no entry.
- `dynamic`: `true` when a predicate decides the state (`.activateWhen()` or `.deactivateWhen()`), so the state can change in a later call or step. Use it to tell the model that a tool is "not available now" and not "not available".
- `reason`: the reason of that entry, if it has one.
- `details`: the details of that entry, if it has them.

A predicate can return `{ active, reason, details }` in place of a boolean. Its `reason` and `details` win over those of the options. When the predicate returns a boolean, or an object without one of them, the options give it.

### Tool Approval

> [!NOTE]
> Tool approval requires AI SDK v7 and `ai-tool-set@2.x`

The AI SDK can gate tool execution with [`toolApproval`](https://ai-sdk.dev/docs/agents/tool-approvals). `.inferTools()` resolves a `toolApproval` record alongside `tools` and `activeTools`, so a single tool set drives both activation and approval.

Use `.approve()` and `.deny()` for static decisions, and `.approval()` for dynamic ones:

```typescript
const toolSet = createToolSet({ tools })
  // Always auto-approve
  .approve(['list_orders'])
  // Always require human approval
  .approval('cancel_order', 'user-approval')
  // Decide dynamically from the toolset context
  .approval('search', ({ toolSetContext }) => (toolSetContext?.isAdmin ? 'approved' : 'denied'));

const { tools, activeTools, toolApproval } = toolSet.inferTools({ toolSetContext: { isAdmin: false } });

const result = await generateText({ model, tools, activeTools, toolApproval, prompt: 'Cancel order 1001' });
```

A tool with no approval entry defaults to `'not-applicable'` (runs without approval). Approval resolution follows the same **last-call wins** rule as activation.

An `.approval()` entry is either a constant [`ToolApprovalStatus`](https://ai-sdk.dev/docs/agents/tool-approvals) (`'approved'`, `'denied'`, `'user-approval'`, `'not-applicable'`) or a **resolver**. The resolver runs inside `.inferTools()` with your toolset values (`{ messages, steps, toolSetContext }`) and returns either:

- a final status decided right there, or
- a [`SingleToolApprovalFunction`](https://ai-sdk.dev/docs/agents/tool-approvals) deferred to tool-call time, which the AI SDK invokes with the tool input and its own runtime values (`runtimeContext`, model messages, tool context).

This two-layer shape keeps the two contexts distinct: `toolSetContext` (yours, available now in `inferTools`) versus the AI SDK's `runtimeContext` (live at tool-call time). Decide with what you know up front, and defer to the live tool input when you don't:

```typescript
type ToolSetContext = { isAdmin: boolean };
type RuntimeContext = { region: string };

const toolSet = createToolSet<typeof tools, MyUIMessage, ToolSetContext, RuntimeContext>({ tools }).approval(
  'cancel_order',
  ({ toolSetContext }) =>
    // Decide now from the toolset context...
    toolSetContext?.isAdmin
      ? 'approved'
      : // ...or defer to the AI SDK with the actual tool input + runtime context
        (input, { runtimeContext }) =>
          input.orderId.startsWith('eu-') && runtimeContext.region === 'eu' ? 'approved' : 'user-approval',
);
```

### Tool Choice

The AI SDK can steer tool calls with [`toolChoice`](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling#tool-choice), which controls whether and which tool the model must call. `.inferTools()` resolves a `toolChoice` value alongside `tools`, `activeTools`, and `toolApproval`, so a single tool set drives activation, approval, and choice together.

Use `.choice()` with a constant for static choices or use a resolver to decide dynamically:

```typescript
const toolSet = createToolSet({ tools })
  .deactivate(['cancel_order'])
  // Force the model to call one of the active tools this turn
  .choice('required')
  // Or resolve dynamically, e.g. force unauthenticated users into search
  .choice(({ toolSetContext }) => (toolSetContext?.isAuthenticated ? 'auto' : { type: 'tool', toolName: 'search' }));

const { tools, activeTools, toolChoice } = toolSet.inferTools();

const result = await generateText({ model, tools, activeTools, toolChoice, prompt: 'Show me my orders' });
```

A `.choice()` entry is either a constant [`ToolChoice`](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling#tool-choice) (`'auto'`, `'required'`, `'none'`, or `{ type: 'tool', toolName }` with `toolName` typed to your tools) or a **resolver**. The resolver runs inside `.inferTools()` with your toolset values (`{ messages, steps, toolSetContext }`) and returns a `ToolChoice`, or `undefined` to leave the choice unconstrained (the AI SDK then defaults to `'auto'`). Since it sets a single value, it follows the same **last-call wins** rule as activation and approval: the last entry decides, and a resolver returning `undefined` does not fall back to an earlier one, so express any fallback inside the resolver itself.

> [!NOTE]
> `toolChoice` is resolved independently of `activeTools` and passed through as-is. Because the AI SDK filters tools by `activeTools` first, forcing `{ type: 'tool', toolName }` for a tool you have deactivated leaves the model unable to see it and surfaces as a provider error, so keep a forced tool active.

Resolving from `steps` makes it easy to guide a multi-step run. Call `.inferTools()` inside `prepareStep()` to recompute `toolChoice` (and `activeTools`) after each step, for example to force a tool on the first step and then hand control back to the model:

```typescript
import { generateText, stepCountIs } from 'ai';

const toolSet = createToolSet({ tools })
.choice(({ steps }) => steps?.length === 0 ? { type: 'tool', toolName: 'search' } : 'auto');

const { tools } = toolSet.inferTools();

const result = await generateText({
  model,
  tools,
  stopWhen: stepCountIs(10),
  prompt: 'Find my orders and cancel the unfulfilled one',
  prepareStep: ({ steps }) => toolSet.inferTools({ steps }),
});
```

### Stable Tool Order

> [!NOTE]
> Tool ordering requires AI SDK v7 and `ai-tool-set@2.x`

The AI SDK sends tools to the provider in the **insertion order** of the `tools` record, filtered by `activeTools`, unless you override it with the [`toolOrder`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text) parameter. When you toggle tools with [conditional activation](#conditional-activation), a dynamic tool in the middle of the record shifts every tool after it as it flips on and off, which can invalidate the provider's prompt cache for the tool block.

`ai-tool-set` resolves this into a `toolOrder` for you. **By default it uses `'stable'`**: always-active (static) tools stay in a fixed prefix and conditionally-activated (dynamic) tools sort to the tail, so the static prefix stays byte-identical as the dynamic tools toggle. `.inferTools()` returns `toolOrder` next to `activeTools`, and because it is a value (not a reordered record) it flows through `prepareStep` — keeping the order stable across every step of a run:

```typescript
import { generateText, stepCountIs } from 'ai';

// Stable tool ordering is default when omitted
const toolSet = createToolSet({ tools, order: 'stable' })
  // list_orders drops out once it has been called this run
  .deactivateWhen('list_orders', ({ steps }) =>
    steps?.some((s) => s.staticToolCalls.some((c) => c.toolName === 'list_orders')),
  );

await generateText({
  model,
  tools: toolSet.inferTools().tools,
  stopWhen: stepCountIs(10),
  prepareStep: ({ steps }) => {
    // activeTools + toolOrder recomputed per step; the static prefix never shifts
    const { activeTools, toolOrder } = toolSet.inferTools({ steps });
    return { activeTools, toolOrder };
  },
});
```

For a single call, spread the whole result including `tools`, `activeTools`, and `toolOrder` directly:

```typescript
await generateText({ model, ...toolSet.inferTools({ toolSetContext }), messages });
```

Use the `order` parameter of `createToolSet()` or the `.order()` method to change the tool order strategy:

- `'stable'` (default), static tools first, conditionally-activated tools to the tail
- `'insertion'`, as declared in the `tools` record (resolves to no `toolOrder`)
- `Array<string>`, an explicit order; names not listed keep insertion order after the listed ones
- a comparator `(a, b) => number` over `{ toolName, tool, dynamic, index }`

Ordering follows **last-call wins**:

```typescript
const toolSet = createToolSet({ tools, order: 'insertion' }); // opt out — keep the declared order

toolSet.order(['search', 'get_weather']); // pin a few, the rest follow insertion order
toolSet.order((a, b) => a.toolName.localeCompare(b.toolName)); // comparator over { toolName, tool, dynamic, index }
```

### Deferred Loading

> [!NOTE]
> Deferred loading requires AI SDK v7.1 or later. In earlier versions, `deferLoading` has no effect.

With [tool search](https://ai-sdk.dev/docs/ai-sdk-core/tool-search), the model does not get all tool definitions at the start. The AI SDK hides a tool with `deferLoading: true` until the `toolSearch()` tool finds it. Then the model can call the tool on the next step.

Use `.defer()` to set `deferLoading: true` on tools. You can also defer tools that you do not define yourself, for example MCP tools:

```typescript
import { generateText, stepCountIs, toolSearch, type ToolSet } from 'ai';

const mcpTools = await mcpClient.tools();

const allTools: ToolSet = { tool_search: toolSearch(), ...tools, ...mcpTools };

const toolSet = createToolSet({ tools: allTools })
  // Hide the Gmail tools until the model searches for them
  .defer(['gmail_list_messages', 'gmail_get_message']);

const result = await generateText({
  model,
  ...toolSet.inferTools(),
  stopWhen: stepCountIs(5),
  prompt: 'Show my last emails',
});
```

The names of MCP tools are not known at compile time. Give the record the type `ToolSet` from `ai`, so that TypeScript accepts their names. Without this type, TypeScript removes the MCP tools from the type of the spread record, and a name such as `'gmail_list_messages'` is a type error. The tool set checks the names at runtime.

`.defer()` does not change your tool objects. It sets `deferLoading: true` on a copy of each tool, in `toolSet.tools` and in the `tools` of `.inferTools()`. A deferred tool stays active, so `activeTools` contains it and the search tool can find it. The search tool cannot find a deactivated tool.

Use `.deferWhen()` to defer a tool only in some calls. The predicate receives `{ messages, steps, toolSetContext }` and returns `true` to defer the tool. `false` or `undefined` loads the tool, also when the tool sets `deferLoading: true` itself.

For example, load the tools of the page that the user is on, and defer the tools of the other pages. The model gets the tools that the user most probably needs at the start, and it can find the other tools with the search tool:

```typescript
const toolSet = createToolSet({ tools: { tool_search: toolSearch(), ...orderTools, ...billingTools } })
  // Load the tools of the current page, and defer the tools of the other pages
  .deferWhen({
    list_orders: ({ toolSetContext }) => toolSetContext?.page !== 'orders',
    cancel_order: ({ toolSetContext }) => toolSetContext?.page !== 'orders',
    list_invoices: ({ toolSetContext }) => toolSetContext?.page !== 'billing',
    refund_payment: ({ toolSetContext }) => toolSetContext?.page !== 'billing',
  });

// The user is on the orders page: the order tools are loaded, and the billing tools are deferred
const { tools, activeTools } = toolSet.inferTools({ toolSetContext: { page: 'orders' } });

const result = await generateText({ model, tools, activeTools, stopWhen: stepCountIs(5), messages });
```

A deferred tool is still available, because the search tool can find it. To make a tool unavailable, for example on the free plan, use [conditional activation](#conditional-activation).

The predicate runs in `.inferTools()`, so only the `tools` of `.inferTools()` have its result. Call `.inferTools()` before `generateText()` and pass its `tools`. See [Passing Tools](#passing-tools). In `prepareStep`, the result has no effect, because `prepareStep` cannot return `tools`.

[Last-call wins](#last-call-wins) applies to `.defer()` and `.deferWhen()` for each tool. It is separate from activation, so `.activate()` does not load a deferred tool. `toolStatus` has `deferred: true` for each deferred tool.

> [!NOTE]
> The AI SDK keeps the found tools only for one call. In the next call, the AI SDK hides the deferred tools again, and the model must search for them again.

### Immutable vs Mutable

By default, `createToolSet()` returns an **immutable** tool set, that means every method returns a new instance and the original is never modified. This is ideal when the tool set is created once in the global scope and shared across requests:

```typescript
// Global scope: created once, shared across requests
const toolSet = createToolSet({ tools }).deactivate(['list_order', 'cancel_order']);

export async function POST(req: Request) {
  const { messages } = await req.json();

  // Activate list_orders only for this request
  // myToolSet !== toolSet, original toolSet is unchanged for next request
  const myToolSet = toolSet.activate(['list_orders']);

  const result = await generateText({
    model,
    ...myToolSet.inferTools({ messages }),
    messages,
  });
}
```

Use `createToolSet({ mutable: true })` to get a **mutable** tool set where each method mutates in-place and returns `this` for chaining. This is useful when the tool set is created per-request in a local scope:

```typescript
export async function POST(req: Request) {
  const { messages } = await req.json();

  // Local scope: created and mutated per request
  const toolSet = createToolSet({ tools, mutable: true })
    .deactivate(['list_order', 'cancel_order'])
    .activate(['list_orders']);

  const result = await generateText({
    model,
    ...toolSet.inferTools({ messages }),
    messages,
  });
}
```

### Cloning

Use `.clone({ mutable?: boolean })` to convert between immutable and mutable, preserving all activation entries:

```typescript
// Convert an immutable toolset to mutable
const mutableToolSet = toolSet.clone({ mutable: true });

// Convert a mutable toolset back to immutable
const immutableToolSet = mutableToolSet.clone();
```

This is useful when you want to create a base tool set in the global scope and clone it per request to add request-specific activation:

```typescript
// Global scope: base tool set
const baseToolSet = createToolSet({ tools }).deactivate(['list_order', 'cancel_order']);

export async function POST(req: Request) {
  const { messages } = await req.json();

  // Clone the base tool set into a mutable instance for this request
  const toolSet = baseToolSet.clone({ mutable: true });

  // Activate list_orders only for this request
  toolSet.activate(['list_orders']);

  const result = await generateText({
    model,
    ...toolSet.inferTools({ messages }),
    messages,
  });
}
```

### Presets

Every method of an immutable toolset returns a new instance. Thus you can make one preset for each role or mode from a shared base, and select the preset at runtime by name:

```typescript
const baseToolSet = createToolSet({ tools }).approval('cancel_order', 'user-approval');

const presets = {
  guest: baseToolSet.deactivate(['list_orders', 'cancel_order']),
  customer: baseToolSet,
  admin: baseToolSet.approve('cancel_order'),
};

type Role = keyof typeof presets; // 'guest' | 'customer' | 'admin'

export async function POST(req: Request) {
  const { messages, role } = await req.json();

  const result = await generateText({
    model,
    ...presets[role as Role].inferTools({ messages }),
    messages,
  });
}
```

Each preset keeps its exact types, and it can use all methods: activation, approval, choice and order. A preset is fixed when you create it: a later change to `baseToolSet` makes a new instance and does not change the presets.

### Typed UI Tool Set

Use `InferUIToolSet` to get fully typed UI messages from your tool set:

```typescript
import type { UIMessage } from 'ai';
import type { InferUIToolSet } from 'ai-tool-set';

const tools = { search, list_orders, cancel_order };
const toolSet = createToolSet({ tools });

// From the tools record
type MyToolSet = InferUIToolSet<typeof tools>;

// Or from the ToolSet instance
type MyToolSet = InferUIToolSet<typeof toolSet>;

// Use MyToolSet in your UIMessage type for type-safe access to tool invocation parts:
type MyUIMessage = UIMessage<unknown, any, MyToolSet>;
```

### UIMessage vs ModelMessage

The second generic `MESSAGE` of `createToolSet()` defaults to [`UIMessage`](https://ai-sdk.dev/docs/reference/ai-sdk-core/ui-message) and types the messages passed to predicates and `inferTools()`. If you already have a custom `UIMessage` type, you can pass it to make messages fully typed:

```typescript
import { myTools } from './my-tools.js';
import { MyUIMessage } from './my-ui-message.js';

const toolSet = createToolSet<typeof myTools, MyUIMessage>({ tools: myTools }).activateWhen(
  'cancel_order',
  ({ messages }) => hasUnfulfilledOrders(messages),
  // ~~~~~~~~
  // Messages are now typed as Array<MyUIMessage> | undefined
);

const { tools, activeTools } = toolSet.inferTools({ messages });
```

If you rather work with model messages than UI messages, you can pass [`ModelMessage`](https://ai-sdk.dev/docs/reference/ai-sdk-core/model-message) instead. This is useful if you want to call `inferTools()` inside the `prepareStep()` callback, where you only have access to model messages:

```typescript
import { myTools } from './my-tools.js';
import { ModelMessage } from 'ai';

const toolSet = createToolSet<typeof myTools, ModelMessage>({ tools: myTools }).activateWhen(
  'cancel_order',
  ({ messages }) => hasUnfulfilledOrders(messages),
  // ~~~~~~~~
  // Messages are now typed as Array<ModelMessage> | undefined
);

const result = await generateText({
  model,
  messages: await convertToModelMessages(messages),
  prepareStep: ({ messages }) => {
    //            ~~~~~~~~
    //            The available model messages for each step
    const { activeTools } = toolSet.inferTools({ messages });
    return { activeTools };
  },
});
```

### Custom Context

The AI SDK has its own [`runtimeContext`](https://ai-sdk.dev/docs/ai-sdk-core/runtime-and-tool-context#runtime-context) and [`toolsContext`](https://ai-sdk.dev/docs/ai-sdk-core/runtime-and-tool-context#tool-context) that flow through generation and are available at tool-call time. `toolSetContext` is this library's own context, evaluated at `.inferTools()` time. It can share the shape of your AI SDK `runtimeContext`, or be something completely different.

Pass a `TOOLSET_CONTEXT` generic to `createToolSet()` to type the `toolSetContext` field in predicates, approval resolvers, and `inferTools`:

```typescript
import { myTools } from './my-tools.js';
import { MyUIMessage } from './my-ui-message.js';

type MyToolSetContext = { userId: string; isAdmin: boolean };

const toolSet = createToolSet<typeof myTools, MyUIMessage, MyToolSetContext>({ tools: myTools }).activateWhen(
  'cancel_order',
  ({ toolSetContext }) => toolSetContext?.isAdmin,
  // ~~~~~~~~~~~~~~
  // toolSetContext is typed as MyToolSetContext | undefined
);

const { tools, activeTools } = toolSet.inferTools({
  messages,
  toolSetContext: { userId: '1', isAdmin: true },
});
```

A fourth `RUNTIME_CONTEXT` generic types the AI SDK `runtimeContext` (defaults to `Record<string, unknown>`). It types both the `runtimeContext` a deferred approval function receives at tool-call time and the `runtimeContext` on each `step` in predicates. It is separate from `toolSetContext` and is passed to `generateText()` as a plain value:

```typescript
type RuntimeContext = { region: string };

const toolSet = createToolSet<typeof myTools, MyUIMessage, MyToolSetContext, RuntimeContext>({
  tools: myTools,
}).approval(
  'cancel_order',
  () =>
    (input, { runtimeContext }) =>
      runtimeContext.region === 'eu' ? 'user-approval' : 'approved',
  //                  ~~~~~~~~~~~~~~
  //                  runtimeContext is typed as RuntimeContext
);

// Pass the matching runtimeContext to generateText — the AI SDK forwards it to the deferred function
const result = await generateText({
  model,
  ...toolSet.inferTools(),
  runtimeContext: { region: 'eu' },
  prompt: 'Cancel order eu-1001',
});
```

## API

## `createToolSet(options)`

- `options.tools`, a plain `Record<string, Tool>` of AI SDK tools
- `options.mutable` (optional), set to `true` for a mutable tool set (default: `false`)
- `options.order` (optional), the ordering strategy resolved into `toolOrder` (default: `'stable'`), see [`.order(order)`](#orderorder)

Returns a `ToolSet` instance. All tools are active by default.

```ts
const toolSet = createToolSet({ tools: { search, list_orders, cancel_order } });

// Mutable mode — methods mutate in-place and return `this`
const toolSet = createToolSet({ tools: { search, list_orders, cancel_order }, mutable: true });
```

#### `.tools`

All tools as a standard AI SDK tool record, regardless of activation state. The record has the static [`.defer()`](#defernames) rules. Only the `tools` of `.inferTools()` have the results of [`.deferWhen()`](#deferwhenname-predicate--deferwhenpredicates). See [Passing Tools](#passing-tools).

```ts
const { tools } = toolSet;
```

#### `.activate(names, options?)`

Statically activate tools by name. Accepts one tool name or an array of tool names. Returns a new instance (immutable) or `this` (mutable).

- `options.reason` (optional), why the tools are active, returned in `toolStatus`. See [Activation Reasons and Details](#activation-reasons-and-details).
- `options.details` (optional), extra data of any type, returned in `toolStatus`. See [Activation Reasons and Details](#activation-reasons-and-details).

```ts
toolSet.activate('cancel_order');
toolSet.activate(['cancel_order', 'list_orders'], { reason: 'Enabled for this user' });
```

#### `.deactivate(names, options?)`

Statically deactivate tools by name. Accepts one tool name or an array of tool names. Returns a new instance (immutable) or `this` (mutable).

- `options.reason` (optional), why the tools are inactive, returned in `toolStatus`. See [Activation Reasons and Details](#activation-reasons-and-details).
- `options.details` (optional), extra data of any type, returned in `toolStatus`. See [Activation Reasons and Details](#activation-reasons-and-details).

```ts
toolSet.deactivate('search');
toolSet.deactivate(['search', 'list_orders'], { reason: 'Read-only mode' });
```

> [!NOTE]
> All methods that take tool names throw an error for a name that is not in the `tools` record. This includes `{ type: 'tool', toolName }` in `.choice()`. When `.choice()` has a resolver, the check runs in `.inferTools()`.

#### `.activateWhen(name, predicate, options?)` / `.activateWhen(predicates, options?)`

Conditionally activate tools. The predicate receives `{ messages, steps, toolSetContext }` and returns `true` to activate. All fields can be `undefined` if not provided to `inferTools`. Returning `undefined` is treated as `false`. The predicate can also return an [`ActivationResult`](#activationresult) `{ active, reason?, details? }`, which states the tool status, the reason and the details directly.

- `options.reason` (optional), the condition of the tools, returned in `toolStatus`. In the record form, the reason applies to all tools in the record. See [Activation Reasons and Details](#activation-reasons-and-details).
- `options.details` (optional), extra data of any type, returned in `toolStatus`. In the record form, the details apply to all tools in the record. See [Activation Reasons and Details](#activation-reasons-and-details).

```ts
toolSet.activateWhen('cancel_order', ({ messages }) => messages?.some((m) => hasOrders(m)));

toolSet.activateWhen(
  {
    cancel_order: ({ toolSetContext }) => toolSetContext?.isAuthenticated,
    list_orders: ({ toolSetContext }) => toolSetContext?.isAuthenticated,
  },
  { reason: 'Only for signed-in users' },
);
```

#### `.deactivateWhen(name, predicate, options?)` / `.deactivateWhen(predicates, options?)`

Conditionally deactivate tools. The predicate receives `{ messages, steps, toolSetContext }` and returns `true` to deactivate. All fields can be `undefined` if not provided to `inferTools`. Returning `undefined` is treated as `false` (tool stays active). The predicate can also return an [`ActivationResult`](#activationresult) `{ active, reason?, details? }`. It is not inverted: `{ active: false }` deactivates the tool.

- `options.reason` (optional), the condition of the tools, returned in `toolStatus`. See [Activation Reasons and Details](#activation-reasons-and-details).
- `options.details` (optional), extra data of any type, returned in `toolStatus`. See [Activation Reasons and Details](#activation-reasons-and-details).

```ts
toolSet.deactivateWhen('search', ({ messages }) => messages && messages.length > 10, {
  reason: 'Search is off in long conversations',
});
```

#### `.defer(names)`

Statically defer tools by name: set `deferLoading: true` on a copy of each tool, in `.tools` and in the `tools` of `.inferTools()`. Accepts one tool name or an array of tool names. Does not change the activation of the tools. Returns a new instance (immutable) or `this` (mutable). See [Deferred Loading](#deferred-loading).

```ts
toolSet.defer('refund_payment');
toolSet.defer(['gmail_list_messages', 'gmail_get_message']);
```

#### `.deferWhen(name, predicate)` / `.deferWhen(predicates)`

Conditionally defer tools. The predicate receives `{ messages, steps, toolSetContext }` and returns `true` to defer the tool. All fields can be `undefined` if not provided to `inferTools`. `false` or `undefined` loads the tool, also when the tool sets `deferLoading: true` itself. The predicate runs in `.inferTools()`, so only the `tools` of `.inferTools()` have its result. Returns a new instance (immutable) or `this` (mutable). See [Deferred Loading](#deferred-loading).

```ts
toolSet.deferWhen('refund_payment', ({ toolSetContext }) => toolSetContext?.page !== 'billing');

toolSet.deferWhen({
  list_invoices: ({ toolSetContext }) => toolSetContext?.page !== 'billing',
  refund_payment: ({ toolSetContext }) => toolSetContext?.page !== 'billing',
});
```

#### `.approve(names)`

Statically approve tools by name (status `'approved'`). Accepts one tool name or an array of tool names. Returns a new instance (immutable) or `this` (mutable).

```ts
toolSet.approve('search');
toolSet.approve(['list_orders']);
```

#### `.deny(names)`

Statically deny tools by name (status `'denied'`). Accepts one tool name or an array of tool names. Returns a new instance (immutable) or `this` (mutable).

```ts
toolSet.deny('search');
toolSet.deny(['cancel_order']);
```

#### `.approval(name, entry)` / `.approval(entries)`

Set a tool's approval to a constant `ToolApprovalStatus` or a resolver. A resolver receives `{ messages, steps, toolSetContext }` and returns either a final status or a `SingleToolApprovalFunction` that the AI SDK calls at tool-call time. Last-call wins.

```ts
// Constant status
toolSet.approval('cancel_order', 'user-approval');

// Resolver — decide from the toolset context
toolSet.approval('cancel_order', ({ toolSetContext }) => (toolSetContext?.isAdmin ? 'approved' : 'user-approval'));

// Resolver — defer to the AI SDK with the tool input + runtime context
toolSet.approval(
  'cancel_order',
  () =>
    (input, { runtimeContext }) =>
      input.orderId ? 'approved' : 'denied',
);

// Multiple tools at once
toolSet.approval({
  search: 'approved',
  cancel_order: ({ toolSetContext }) => (toolSetContext?.isAdmin ? 'approved' : 'denied'),
});
```

#### `.choice(entry)`

Set the toolset's `toolChoice` to a constant `ToolChoice` (`'auto'`, `'none'`, `'required'`, or `{ type: 'tool', toolName }`) or a resolver. A resolver receives `{ messages, steps, toolSetContext }` and returns a `ToolChoice`, or `undefined` to leave it unconstrained (omitted). Last-call wins. The resolved `toolChoice` is passed through as-is; keep a forced tool active so the AI SDK does not filter it out.

```ts
// Constant
toolSet.choice('required');
toolSet.choice({ type: 'tool', toolName: 'search' });

// Resolver — force a tool on the first step, then let the model decide
toolSet.choice(({ steps }) => (steps?.length === 0 ? { type: 'tool', toolName: 'search' } : 'auto'));
```

#### `.order(order)`

Set how tools are ordered for the provider. `.inferTools()` resolves this into a `toolOrder` value (the AI SDK's own [`toolOrder`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text) parameter), so it applies without reordering the `tools` record and flows through `prepareStep`. Returns a new instance (immutable) or `this` (mutable). Last-call wins. `order` is one of:

- `'stable'` (default), static tools first (in insertion order), conditionally-activated tools to the tail — keeps the prompt's static tool prefix stable for provider prompt caching
- `'insertion'`, as declared in the `tools` record (resolves to no `toolOrder`)
- `Array<string>`, an explicit order; names not listed keep insertion order after the listed ones
- a comparator `(a, b) => number` over `{ toolName, tool, dynamic, index }`, matching `Array.prototype.sort`

```ts
toolSet.order('stable');
toolSet.order(['search', 'get_weather']);
toolSet.order((a, b) => a.toolName.localeCompare(b.toolName));
```

#### `.inferTools(input?)`

Evaluate all predicates, approval resolvers, the tool-choice entry, and the order strategy and return `{ tools, activeTools, toolApproval, toolChoice, toolOrder, inactiveTools, toolStatus }`, directly spreadable into `generateText()`, `streamText()`, or a `prepareStep` return. The input is optional; all fields are optional. Predicates and resolvers receive `undefined` for fields not provided.

- `input` (optional):
  - `messages` (optional), the current conversation messages
  - `steps` (optional), the completed steps of the current run (the [`StepResult`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text) array from `prepareStep`)
  - `toolSetContext` (optional), arbitrary values passed to predicates, approval resolvers, and the tool-choice resolver

The result includes `toolChoice` when set via `.choice()` (otherwise `undefined`), and `toolOrder` when `.order()` is anything other than `'insertion'` (otherwise `undefined`). The result also has `inactiveTools` and `toolStatus`, the inactive tool names and the activation status of each tool. They are not AI SDK options, and the AI SDK ignores them in a spread. Each predicate runs once, and `activeTools`, `inactiveTools` and `toolStatus` share its result. See [Activation Reasons and Details](#activation-reasons-and-details).

The `tools` of the result have the [`.defer()`](#defernames) and [`.deferWhen()`](#deferwhenname-predicate--deferwhenpredicates) rules. The `tools` are the same object as `.tools` when no `.deferWhen()` rule changes a tool.

```ts
// Spread the whole result into generateText / streamText
const result = await generateText({ model, ...toolSet.inferTools({ messages, toolSetContext }), messages });

// Or destructure the parts you need
const { tools, activeTools, toolApproval, toolChoice, toolOrder } = toolSet.inferTools({ messages });

// Inside prepareStep — activeTools + toolOrder recomputed per step
const result = await generateText({
  model,
  tools,
  prepareStep: ({ steps }) => {
    const { activeTools, toolOrder } = toolSet.inferTools({ steps });
    return { activeTools, toolOrder };
  },
});
```

#### `.clone(options?)`

Clone the toolset, preserving all activation entries. Pass `{ mutable: true }` to get a mutable clone, or omit for an immutable clone. Defaults to immutable.

```ts
const mutableClone = toolSet.clone({ mutable: true });
const immutableClone = toolSet.clone();
```

## Types

### `InferToolsInput`

Input passed to `inferTools()`, activation predicates, and approval resolvers. Generic over `TOOLS`, `MESSAGE`, `TOOLSET_CONTEXT`, and `RUNTIME_CONTEXT`. All fields are optional since they may not be provided to `inferTools`. `steps` is inferred from `TOOLS` (and carries `RUNTIME_CONTEXT` on each step):

```ts
import type { InferToolsInput } from 'ai-tool-set';

type MyInput = InferToolsInput<typeof tools, MyUIMessage, { isAdmin: boolean }>;
// {
//   messages?: Array<MyUIMessage>;
//   steps?: Array<StepResult<typeof tools>>;
//   toolSetContext?: { isAdmin: boolean };
// }
```

### `ToolSet`

Parameter type that accepts both immutable and mutable variants of an existing tool set. Use it for helpers that should work regardless of which flavor the caller is holding. The `details` of each tool are `unknown` in it, so it also accepts the tool set after a call that adds details:

```ts
import { createToolSet, type ToolSet } from 'ai-tool-set';

const toolSet = createToolSet({ tools }).deactivate(['cancel_order']);

type MyToolSet = ToolSet<typeof toolSet>;

// Accepts the immutable toolset AND the cloned mutable instance
function activateTools(toolSet: MyToolSet) {
  toolSet.activate(['cancel_order']);
}

activateTools(toolSet);

const mutableToolSet = toolSet.clone({ mutable: true });
activateTools(mutableToolSet);
```

### `InferToolSet`

Extract the raw tool record from a tool record or `ToolSet` instance:

```ts
import type { InferToolSet } from 'ai-tool-set';

type Tools = InferToolSet<typeof toolSet>;
// { search: Tool<...>, list_orders: Tool<...>, cancel_order: Tool<...> }
```

### `InferUIToolSet`

Derive typed UI tool parts from a tool record or `ToolSet` instance. Use with `UIMessage` for type-safe access to tool invocation parts:

```ts
import type { UIMessage } from 'ai';
import type { InferUIToolSet } from 'ai-tool-set';

type MyUIMessage = UIMessage<unknown, any, InferUIToolSet<typeof toolSet>>;

// Parts are now typed per tool:
// message.parts[0].type === 'tool-search'
// message.parts[0].output // typed as search tool's return type
```

### `InferActiveTools`

Extract the tool names that are statically active on an immutable `ToolSet` instance: tools with no activation entry and tools from `.activate()`. Tools from `.activateWhen()` and `.deactivateWhen()` are not included, because a predicate decides their state. See [`InferConditionalTools`](#inferconditionaltools).

> [!NOTE]
> `InferActiveTools` returns `never` for mutable toolsets, since TypeScript cannot track type changes on the same reference across method calls.

```ts
import type { InferActiveTools } from 'ai-tool-set';

const toolSet = createToolSet({ tools }).deactivate(['cancel_order']);

type Active = InferActiveTools<typeof toolSet>;
// 'search' | 'list_orders'
```

### `InferInactiveTools`

Extract the tool names that are statically inactive on an immutable `ToolSet` instance: tools from `.deactivate()`. Tools from `.activateWhen()` and `.deactivateWhen()` are not included, because a predicate decides their state. See [`InferConditionalTools`](#inferconditionaltools).

> [!NOTE]
> `InferInactiveTools` returns `never` for mutable toolsets, since TypeScript cannot track type changes on the same reference across method calls.

```ts
import type { InferInactiveTools } from 'ai-tool-set';

const toolSet = createToolSet({ tools }).deactivate(['cancel_order']);

type Inactive = InferInactiveTools<typeof toolSet>;
// 'cancel_order'
```

### `InferConditionalTools`

Extract the tool names whose state is known only at `inferTools()` time, because a predicate from `.activateWhen()` or `.deactivateWhen()` decides it. A later `.activate()` or `.deactivate()` moves the tool out of this set again. Each tool name is in exactly one of `InferActiveTools`, `InferInactiveTools` and `InferConditionalTools`.

> [!NOTE]
> `InferConditionalTools` returns all tool names for mutable toolsets, since TypeScript cannot know their state at compile time. An immutable clone of a mutable toolset (`.clone()`) also starts with all tool names in this set.

```ts
import type { InferConditionalTools } from 'ai-tool-set';

const toolSet = createToolSet({ tools })
  .deactivate('cancel_order')
  .activateWhen('list_orders', ({ toolSetContext }) => toolSetContext?.isAuthenticated);

type Conditional = InferConditionalTools<typeof toolSet>;
// 'list_orders'
```

### `InferAllTools`

Extract all tool names from a `ToolSet` instance, regardless of activation state. Works for both immutable and mutable toolsets since the tool record is statically known.

```ts
import type { InferAllTools } from 'ai-tool-set';

const toolSet = createToolSet({ tools }).deactivate(['cancel_order']);

type All = InferAllTools<typeof toolSet>;
// 'search' | 'list_orders' | 'cancel_order'
```

### `InferToolDetails`

Extract the type of the `details` of each tool from a `ToolSet` instance, the type of `toolStatus[name].details` when the status has details. See [Activation Reasons and Details](#activation-reasons-and-details).

```ts
import type { InferToolDetails, ResolvedToolSet } from 'ai-tool-set';

const toolSet = createToolSet({ tools })
  .activateWhen('cancel_order', ({ toolSetContext }) =>
    toolSetContext?.plan === 'free' ? { active: false, details: { upgradeUrl: 'https://example.com/pricing' } } : true,
  )
  .deactivate('search', { details: { retryAfter: 60 } });

type Details = InferToolDetails<typeof toolSet>;
// {
//   search: { readonly retryAfter: 60 };
//   list_orders: never;
//   cancel_order: { readonly upgradeUrl: 'https://example.com/pricing' };
// }

type Resolved = ResolvedToolSet<typeof tools, Record<string, unknown>, Details>;
// the same type as the return type of toolSet.inferTools()
```

The type of each tool comes from its last entry:

- From the options, the type of the value, with its literal types (as with `as const`).
- From a predicate, the union of the `details` of all objects that it can return, together with the details of the options. Give the return type, for example `(): ActivationResult<MyDetails> => ...`, to check the value against your own type. In the record form, literal types in a predicate become wide (`10` becomes `number`), unless you give the return type.
- `never` when the last entry has no details. In `toolStatus`, its `details` then has the type `undefined`.

For a tool name that is only known at runtime, `toolStatus[name].details` is the union of the details of all tools. A mutable toolset cannot track the details, because its methods return `this`. There, and in an immutable clone of a mutable toolset, each tool has `unknown`.

Because the details are part of the type, a call that adds details gives a new type. A variable whose type comes from `createToolSet()` does not accept the result. Give the variable the type [`ToolSet<typeof toolSet>`](#toolset), which has `unknown` details for each tool, or chain the calls.

### `InferToolSetContext`

Extract the `TOOLSET_CONTEXT` type (the `toolSetContext` that `inferTools()` accepts) from an immutable or mutable `ToolSet` instance:

```ts
import type { InferToolSetContext } from 'ai-tool-set';

const toolSet = createToolSet<typeof tools, MyUIMessage, { isAdmin: boolean }>({ tools });

type Context = InferToolSetContext<typeof toolSet>;
// { isAdmin: boolean }
```

### `ResolvedToolSet`

The return type of `inferTools()`. Generic over `TOOLS`, `RUNTIME_CONTEXT` and `DETAILS`, a map from a tool name to the type of its `details` (`unknown` for each tool by default). The result of an immutable tool set has its own details map, and it is assignable to `ResolvedToolSet<typeof tools>`:

```ts
import type { ResolvedToolSet } from 'ai-tool-set';

type Resolved = ResolvedToolSet<typeof tools>;
// {
//   tools: typeof tools;
//   activeTools: Array<'search' | 'list_orders' | 'cancel_order'>;
//   toolApproval: { search?: ...; list_orders?: ...; cancel_order?: ... };
//   toolChoice?: ToolChoice<typeof tools>;
//   toolOrder?: Array<'search' | 'list_orders' | 'cancel_order'>;
//   inactiveTools: Array<'search' | 'list_orders' | 'cancel_order'>;
//   toolStatus: { search: ToolStatus; list_orders: ToolStatus; cancel_order: ToolStatus };
// }
```

### `ToolStatus`

The status of one tool in `toolStatus`. See [Activation Reasons and Details](#activation-reasons-and-details). `DETAILS` defaults to `unknown`:

```ts
import type { ToolStatus } from 'ai-tool-set';

// ToolStatus<DETAILS = unknown>
// {
//   active: boolean;
//   rule: 'default' | 'activate' | 'deactivate' | 'activateWhen' | 'deactivateWhen';
//   dynamic: boolean;
//   reason?: string;
//   details?: DETAILS;
//   deferred?: boolean;
// }
```

A status has no `reason` or `details` key when the deciding entry has none. Only `undefined` counts as no details, so `null` and `false` are kept. A status has `deferred: true` when the tool is deferred, and no `deferred` key when the tool is loaded. See [Deferred Loading](#deferred-loading).

### `ActivationResult`

What an activation predicate can return in place of a boolean. It states the tool status directly, in `.activateWhen()` and in `.deactivateWhen()`. Its `reason` and its `details` win over those of the activation options. `DETAILS` defaults to `never`, so `ActivationResult` is a result without details. Use `ActivationResult<MyDetails>`, or `ActivationResult<unknown>` for details of any type. `ActivationOptions<DETAILS>` has the same default. See [Activation Reasons and Details](#activation-reasons-and-details):

```ts
import type { ActivationResult } from 'ai-tool-set';

// ActivationResult<DETAILS = never>
// {
//   active: boolean;
//   reason?: string;
//   details?: DETAILS;
// }
```

### `AnyToolSet`

Constraint that accepts any immutable or mutable `ToolSet` instance. Use it for generic helpers that take a toolset of any shape, together with `InferToolSetContext` for its context and `InferToolSet` for its tools:

```ts
import type { AnyToolSet, InferToolSet, InferToolSetContext, ResolvedToolSet } from 'ai-tool-set';

function run<TOOLSET extends AnyToolSet>(input: { toolSet: TOOLSET; toolSetContext?: InferToolSetContext<TOOLSET> }) {
  const { tools, activeTools, toolChoice }: ResolvedToolSet<InferToolSet<TOOLSET>> = input.toolSet.inferTools({
    toolSetContext: input.toolSetContext,
  });
  // ...
}

run({ toolSet, toolSetContext: { isAdmin: true } });
// @ts-expect-error: the context does not match the toolset
run({ toolSet, toolSetContext: { userId: '1' } });
```

> [!NOTE]
> Inside the generic helper, TypeScript resolves `inferTools()` against the `any` type arguments of `AnyToolSet`, so its result is `ResolvedToolSet<any, any>`. Annotate the result as `ResolvedToolSet<InferToolSet<TOOLSET>>` to type it with the tools of the toolset. At the call site, `TOOLSET` is the concrete toolset, so a wrong `toolSetContext` is an error.

## License

MIT
