/**
 * Deferred loading: hide tools until the model finds them with the AI SDK `toolSearch()` tool.
 *
 * `.defer()` sets `deferLoading: true` on a copy of each named tool, also on tools that you do not define
 * yourself (for example MCP tools). `.deferWhen()` decides it for each call from
 * `{ messages, steps, toolSetContext }`, so only the `tools` of `inferTools()` have its result.
 *
 * Here the tools of the page that the user is on are loaded, and the tools of the other pages are deferred.
 * On the orders page, the model must search for the invoice tool first, and it can call the tool on the next
 * step. On the billing page, the model can call the invoice tool at once.
 *
 * Uses ai-test-kit's MockLanguageModel so it runs without any API keys. The mock prints the tools that each
 * request sends to the model.
 *
 * Run: pnpm tsx examples/deferred-loading.ts
 */
import { generateText, stepCountIs, tool, toolSearch } from 'ai';
import { Language, MockLanguageModel } from 'ai-test-kit/language';
import { z } from 'zod';
import { createToolSet } from '../src/tool-set.js';

const listOrders = tool({
  description: 'List the orders of the customer',
  inputSchema: z.object({}),
  execute: async () => ({ orders: ['1000', '1001'] }),
});

const listInvoices = tool({
  description: 'List the invoices of the customer',
  inputSchema: z.object({}),
  execute: async () => ({ invoices: ['INV-1000', 'INV-1001'] }),
});

const toolSet = createToolSet({
  tools: { tool_search: toolSearch(), list_orders: listOrders, list_invoices: listInvoices },
}).deferWhen({
  list_orders: ({ toolSetContext }) => toolSetContext?.page !== 'orders',
  list_invoices: ({ toolSetContext }) => toolSetContext?.page !== 'billing',
});

/** A mock model that searches for the invoice tool, calls it when it has it, and then answers. */
const createModel = () => {
  let request = 0;
  let listed = false;
  return MockLanguageModel.from({
    doGenerate: async ({ tools = [] }) => {
      const names = tools.map((t) => t.name);
      console.log(`  request ${++request} tools: [${names.join(', ')}]`);
      if (listed) return Language.result([Language.text('Here are your invoices.')]);
      if (names.includes('list_invoices')) {
        listed = true;
        return Language.result([
          Language.toolCall({ toolCallId: `c-${request}`, toolName: 'list_invoices', input: {} }),
        ]);
      }
      return Language.result([
        Language.toolCall({ toolCallId: `c-${request}`, toolName: 'tool_search', input: { query: 'invoices' } }),
      ]);
    },
  });
};

for (const page of ['orders', 'billing']) {
  console.log(`\n${page} page`);
  const { tools, activeTools, toolStatus } = toolSet.inferTools({ toolSetContext: { page } });
  console.log(
    `  deferred: list_orders=${toolStatus.list_orders.deferred === true}, list_invoices=${toolStatus.list_invoices.deferred === true}`,
  );

  const result = await generateText({
    model: createModel(),
    tools,
    activeTools,
    stopWhen: stepCountIs(5),
    prompt: 'Show my invoices',
  });
  const invoices = result.steps.flatMap((s) => s.toolResults).find((r) => r.toolName === 'list_invoices');
  console.log(`  invoices: ${JSON.stringify(invoices?.output)}`);
}
