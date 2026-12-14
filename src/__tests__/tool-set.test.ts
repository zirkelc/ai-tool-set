import { generateText, type StepResult, stepCountIs, ToolChoiceViolationError, toolSearch, type UIMessage } from 'ai';
import { Language, MockLanguageModel } from 'ai-test-kit/language';
import { describe, expect, test } from 'vitest';
import { createToolSet } from '../tool-set.js';
import { TOOLS, UIMessages } from './fixtures.js';

const getToolNames = (model: MockLanguageModel, callIndex = 0) =>
  model.doGenerate.mock.calls[callIndex]?.[0]?.tools?.map((t) => t.name) ?? [];

const getToolChoice = (model: MockLanguageModel, callIndex = 0) =>
  model.doGenerate.mock.calls[callIndex]?.[0]?.toolChoice;

/** Build a minimal step whose tool calls reference the given tool names. */
const stepWith = (...toolNames: Array<keyof typeof TOOLS & string>): StepResult<typeof TOOLS> => {
  const calls = toolNames.map((toolName) => ({ toolName }));
  return { toolCalls: calls, staticToolCalls: calls } as unknown as StepResult<typeof TOOLS>;
};

/** Count how often a tool was called across steps, reading `staticToolCalls`. */
const countCalls = (steps: Array<StepResult<typeof TOOLS>>, toolName: string) =>
  steps.reduce((sum, step) => sum + step.staticToolCalls.filter((c) => c.toolName === toolName).length, 0);

describe('createToolSet', () => {
  test('should return immutable toolset by default', () => {
    // Arrange & Act
    const toolSet = createToolSet({ tools: TOOLS });

    // Assert — immutable: deactivate returns a different reference
    const result = toolSet.deactivate(['plain']);
    expect(result).not.toBe(toolSet);
  });

  test('should return mutable toolset when mutable: true', () => {
    // Arrange & Act
    const toolSet = createToolSet({ tools: TOOLS, mutable: true });

    // Assert — mutable: deactivate returns the same reference
    const result = toolSet.deactivate(['plain']);
    expect(result).toBe(toolSet);
  });

  test('should have all tools active by default', () => {
    // Arrange & Act
    const toolSet = createToolSet({ tools: TOOLS });

    // Assert
    const { activeTools } = toolSet.inferTools();
    expect(activeTools.length).toBe(5);
    expect(activeTools).toContain('plain');
    expect(activeTools).toContain('calc');
    expect(activeTools).toContain('cancel');
    expect(activeTools).toContain('edit');
    expect(activeTools).toContain('archive');
  });
});

describe('immutable toolset', () => {
  describe('tools', () => {
    test('should expose all tools', () => {
      // Arrange & Act
      const toolSet = createToolSet({ tools: TOOLS });

      // Assert
      expect(Object.keys(toolSet.tools).length).toBe(5);
    });

    test('should only spread tools', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const spread = { ...toolSet };
      const keys = Object.keys(spread);

      // Assert
      expect(keys.length).toBe(1);
      expect(keys).toContain('tools');
    });
  });

  describe('activate', () => {
    test('should activate a deactivated tool', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivate(['plain']);

      // Act
      const { activeTools } = toolSet.activate(['plain']).inferTools();

      // Assert
      expect(activeTools).toContain('plain');
    });

    test('should accept a single tool name', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivate(['plain']);

      // Act
      const { activeTools } = toolSet.activate('plain').inferTools();

      // Assert
      expect(activeTools).toContain('plain');
    });

    test('should not mutate the original toolset', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivate(['plain']);

      // Act
      toolSet.activate(['plain']);

      // Assert
      expect(toolSet.inferTools().activeTools).not.toContain('plain');
    });
  });

  describe('deactivate', () => {
    test('should exclude tools from activeTools', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const { activeTools } = toolSet.deactivate(['plain', 'calc']).inferTools();

      // Assert
      expect(activeTools).not.toContain('plain');
      expect(activeTools).not.toContain('calc');
      expect(activeTools).toContain('cancel');
    });

    test('should accept a single tool name', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const { activeTools } = toolSet.deactivate('plain').inferTools();

      // Assert
      expect(activeTools).toEqual(['calc', 'cancel', 'edit', 'archive']);
    });

    test('should not mutate the original toolset', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      toolSet.deactivate(['plain']);

      // Assert
      expect(toolSet.inferTools().activeTools).toContain('plain');
    });
  });

  describe('activateWhen', () => {
    test('should activate tool when predicate returns true', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('please cancel')],
      });

      // Assert
      expect(activeTools).toContain('cancel');
    });

    test('should not activate tool when predicate returns false', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('hello')],
      });

      // Assert
      expect(activeTools).not.toContain('cancel');
    });

    test('should accept object form for multiple tools', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen({
        edit: ({ messages }) =>
          messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('edit'))),
        archive: ({ messages }) =>
          messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('archive'))),
      });

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('edit and archive')],
      });

      // Assert
      expect(activeTools).toContain('edit');
      expect(activeTools).toContain('archive');
    });
  });

  describe('deactivateWhen', () => {
    test('should deactivate tool when predicate returns true', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivateWhen('plain', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('no search'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('no search needed')],
      });

      // Assert
      expect(activeTools).not.toContain('plain');
    });

    test('should keep tool active when predicate returns false', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivateWhen('plain', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('no search'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('hello')],
      });

      // Assert
      expect(activeTools).toContain('plain');
    });
  });

  describe('defer', () => {
    test('should set deferLoading on the named tools in tools and in the inferTools result', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).defer(['cancel', 'edit']);

      // Act
      const { tools } = toolSet.inferTools();

      // Assert
      expect(toolSet.tools.cancel.deferLoading).toBe(true);
      expect(toolSet.tools.edit.deferLoading).toBe(true);
      expect(toolSet.tools.plain.deferLoading).toBe(undefined);
      expect(tools).toBe(toolSet.tools);
    });

    test('should accept a single tool name', () => {
      // Arrange & Act
      const toolSet = createToolSet({ tools: TOOLS }).defer('cancel');

      // Assert
      expect(toolSet.tools.cancel.deferLoading).toBe(true);
    });

    test('should copy a deferred tool and keep the original tool and the other tools', () => {
      // Arrange & Act
      const toolSet = createToolSet({ tools: TOOLS }).defer('cancel');

      // Assert
      const { deferLoading, ...rest } = toolSet.tools.cancel;
      expect(deferLoading).toBe(true);
      expect(rest).toEqual({ ...TOOLS.cancel });
      expect(TOOLS.cancel.deferLoading).toBe(undefined);
      expect(toolSet.tools.plain).toBe(TOOLS.plain);
    });

    test('should not change the activation of a deferred tool', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).defer('cancel');

      // Act
      const { activeTools } = toolSet.inferTools();

      // Assert
      expect(activeTools).toContain('cancel');
    });

    test('should report deferred tools in toolStatus', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .defer('cancel')
        .deferWhen('edit', () => true)
        .deferWhen('archive', () => false);

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel).toEqual({ active: true, rule: 'default', dynamic: false, deferred: true });
      expect(toolStatus.edit).toEqual({ active: true, rule: 'default', dynamic: false, deferred: true });
      expect(toolStatus.archive).toEqual({ active: true, rule: 'default', dynamic: false });
    });

    test('should throw on an unknown tool name', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const result = () => toolSet.defer(['unknown' as keyof typeof TOOLS]);

      // Assert
      expect(result).toThrow('Unknown tool: "unknown"');
    });
  });

  describe('deferWhen', () => {
    test('should defer a tool when the predicate returns true', () => {
      // Arrange
      const toolSet = createToolSet<typeof TOOLS, UIMessage, { plan: string }>({ tools: TOOLS }).deferWhen(
        'cancel',
        ({ toolSetContext }) => toolSetContext?.plan === 'free',
      );

      // Act
      const free = toolSet.inferTools({ toolSetContext: { plan: 'free' } });
      const pro = toolSet.inferTools({ toolSetContext: { plan: 'pro' } });

      // Assert
      expect(free.tools.cancel.deferLoading).toBe(true);
      expect(pro.tools.cancel).toBe(TOOLS.cancel);
    });

    test('should pass messages to the predicate', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deferWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('later'))),
      );

      // Act
      const { tools } = toolSet.inferTools({ messages: [UIMessages.user('cancel it later')] });

      // Assert
      expect(tools.cancel.deferLoading).toBe(true);
    });

    test('should load a tool with its own deferLoading when the predicate returns false', () => {
      // Arrange
      const lazyTool = { ...TOOLS.plain, deferLoading: true };
      const toolSet = createToolSet({ tools: { ...TOOLS, lazy: lazyTool } }).deferWhen('lazy', () => false);

      // Act
      const { tools } = toolSet.inferTools();

      // Assert
      expect(tools.lazy.deferLoading).toBe(false);
      expect(lazyTool.deferLoading).toBe(true);
    });

    test('should treat an undefined predicate result as false', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deferWhen('cancel', () => undefined);

      // Act
      const { tools } = toolSet.inferTools();

      // Assert
      expect(tools.cancel).toBe(TOOLS.cancel);
    });

    test('should keep tools without the predicate result', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deferWhen('cancel', () => true);

      // Act
      const { tools } = toolSet.inferTools();

      // Assert
      expect(toolSet.tools.cancel).toBe(TOOLS.cancel);
      expect(tools.cancel.deferLoading).toBe(true);
    });

    test('should accept the record form', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deferWhen({ cancel: () => true, edit: () => false });

      // Act
      const { tools } = toolSet.inferTools();

      // Assert
      expect(tools.cancel.deferLoading).toBe(true);
      expect(tools.edit).toBe(TOOLS.edit);
    });

    test('should throw when a predicate is not a function', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const result = () => toolSet.deferWhen('cancel', true as unknown as () => boolean);

      // Assert
      expect(result).toThrow('Predicate for tool "cancel" must be a function');
    });

    test('should let the last defer or deferWhen call win', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .defer('cancel')
        .deferWhen('cancel', () => false)
        .deferWhen('edit', () => false)
        .defer('edit');

      // Act
      const { tools } = toolSet.inferTools();

      // Assert
      expect(tools.cancel).toBe(TOOLS.cancel);
      expect(tools.edit.deferLoading).toBe(true);
    });
  });

  describe('inferTools', () => {
    test('should return resolved tools and activeTools', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivate(['cancel']);

      // Act
      const result = toolSet.inferTools();

      // Assert
      expect(result.tools).toBe(toolSet.tools);
      expect(result.activeTools).not.toContain('cancel');
      expect(result.activeTools).toContain('plain');
    });

    test('should evaluate predicates with provided input', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('cancel')],
      });

      // Assert
      expect(activeTools).toContain('cancel');
    });

    test('should accept no arguments', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivate(['cancel']);

      // Act
      const { activeTools } = toolSet.inferTools();

      // Assert
      expect(activeTools).not.toContain('cancel');
      expect(activeTools.length).toBe(4);
    });

    test('should accept messages without context', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('cancel')],
      });

      // Assert
      expect(activeTools).toContain('cancel');
    });

    test('should accept toolSetContext without messages', () => {
      // Arrange
      const toolSet = createToolSet<typeof TOOLS, UIMessage, { isAdmin: boolean }>({
        tools: TOOLS,
      }).activateWhen('cancel', ({ toolSetContext }) => toolSetContext?.isAdmin);

      // Act
      const { activeTools } = toolSet.inferTools({ toolSetContext: { isAdmin: true } });

      // Assert
      expect(activeTools).toContain('cancel');
    });

    test('should treat undefined predicate result as false for activateWhen', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
      );

      // Act — no input, predicate receives undefined messages, returns undefined
      const { activeTools } = toolSet.inferTools();

      // Assert — undefined treated as false, tool stays inactive
      expect(activeTools).not.toContain('cancel');
    });

    test('should treat undefined predicate result as false for deactivateWhen', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivateWhen('plain', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('no search'))),
      );

      // Act — no input, predicate receives undefined messages, returns undefined
      const { activeTools } = toolSet.inferTools();

      // Assert — undefined treated as false, tool stays active
      expect(activeTools).toContain('plain');
    });

    test('should pass undefined messages to predicates when not provided', () => {
      // Arrange
      let receivedMessages: unknown = 'not-called';
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('cancel', ({ messages }) => {
        receivedMessages = messages;
        return false;
      });

      // Act
      toolSet.inferTools();

      // Assert
      expect(receivedMessages).toBe(undefined);
    });

    test('should pass undefined toolSetContext to predicates when not provided', () => {
      // Arrange
      let receivedContext: unknown = 'not-called';
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('cancel', ({ toolSetContext }) => {
        receivedContext = toolSetContext;
        return false;
      });

      // Act
      toolSet.inferTools();

      // Assert
      expect(receivedContext).toBe(undefined);
    });
  });

  describe('last-call wins', () => {
    test('should let activate override deactivate', () => {
      // Arrange & Act
      const { activeTools } = createToolSet({ tools: TOOLS }).deactivate(['plain']).activate(['plain']).inferTools();

      // Assert
      expect(activeTools).toContain('plain');
    });

    test('should let deactivate override activate', () => {
      // Arrange & Act
      const { activeTools } = createToolSet({ tools: TOOLS }).activate(['plain']).deactivate(['plain']).inferTools();

      // Assert
      expect(activeTools).not.toContain('plain');
    });

    test('should let activateWhen override deactivate', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate(['cancel'])
        .activateWhen('cancel', ({ messages }) =>
          messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
        );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('cancel order')],
      });

      // Assert
      expect(activeTools).toContain('cancel');
    });

    test('should let deactivateWhen override activateWhen', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => true)
        .deactivateWhen('cancel', ({ messages }) => !messages || messages.length === 0);

      // Act
      const { activeTools } = toolSet.inferTools();

      // Assert
      expect(activeTools).not.toContain('cancel');
    });

    test('should let activate override activateWhen', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => false)
        .activate(['cancel']);

      // Act
      const { activeTools } = toolSet.inferTools();

      // Assert
      expect(activeTools).toContain('cancel');
    });
  });

  describe('toolSetContext', () => {
    test('should pass toolSetContext to predicates', () => {
      // Arrange
      const toolSet = createToolSet<typeof TOOLS, UIMessage, { isAdmin: boolean }>({
        tools: TOOLS,
      }).activateWhen('cancel', ({ toolSetContext }) => toolSetContext?.isAdmin);

      // Act
      const { activeTools } = toolSet.inferTools({ toolSetContext: { isAdmin: true } });

      // Assert
      expect(activeTools).toContain('cancel');
    });
  });

  describe('steps', () => {
    test('should pass steps to predicates', () => {
      // Arrange
      let received: Array<StepResult<typeof TOOLS>> | undefined;
      const toolSet = createToolSet({ tools: TOOLS }).deactivateWhen('cancel', ({ steps }) => {
        received = steps;
        return false;
      });

      // Act
      const steps = [stepWith('cancel')];
      toolSet.inferTools({ steps });

      // Assert
      expect(received).toBe(steps);
    });

    test('should deactivate a tool once it reaches its call limit', () => {
      // Arrange
      const MAX_CALLS = 2;
      const toolSet = createToolSet({ tools: TOOLS }).deactivateWhen(
        'cancel',
        ({ steps }) => countCalls(steps ?? [], 'cancel') >= MAX_CALLS,
      );

      // Act
      const { activeTools } = toolSet.inferTools({ steps: [stepWith('cancel'), stepWith('cancel')] });

      // Assert
      expect(activeTools).not.toContain('cancel');
    });

    test('should keep a tool active below its call limit', () => {
      // Arrange
      const MAX_CALLS = 2;
      const toolSet = createToolSet({ tools: TOOLS }).deactivateWhen(
        'cancel',
        ({ steps }) => countCalls(steps ?? [], 'cancel') >= MAX_CALLS,
      );

      // Act
      const { activeTools } = toolSet.inferTools({ steps: [stepWith('cancel')] });

      // Assert
      expect(activeTools).toContain('cancel');
    });

    test('should only deactivate the limited tool, leaving others active', () => {
      // Arrange
      const MAX_CALLS = 1;
      const toolSet = createToolSet({ tools: TOOLS }).deactivateWhen(
        'cancel',
        ({ steps }) => countCalls(steps ?? [], 'cancel') >= MAX_CALLS,
      );

      // Act
      const { activeTools } = toolSet.inferTools({ steps: [stepWith('cancel'), stepWith('edit')] });

      // Assert
      expect(activeTools).not.toContain('cancel');
      expect(activeTools).toContain('edit');
      expect(activeTools).toContain('plain');
    });

    test('should treat missing steps as no calls', () => {
      // Arrange
      const MAX_CALLS = 2;
      const toolSet = createToolSet({ tools: TOOLS }).deactivateWhen(
        'cancel',
        ({ steps }) => countCalls(steps ?? [], 'cancel') >= MAX_CALLS,
      );

      // Act
      const { activeTools } = toolSet.inferTools();

      // Assert
      expect(activeTools).toContain('cancel');
    });
  });

  describe('approval', () => {
    test('should omit tools without an approval entry', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const { toolApproval } = toolSet.inferTools();

      // Assert
      expect(Object.keys(toolApproval).length).toBe(0);
    });

    test('should set approved status via approve', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).approve(['cancel']);

      // Act
      const { toolApproval } = toolSet.inferTools();

      // Assert
      expect(toolApproval.cancel).toBe('approved');
    });

    test('should set denied status via deny', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deny(['cancel']);

      // Act
      const { toolApproval } = toolSet.inferTools();

      // Assert
      expect(toolApproval.cancel).toBe('denied');
    });

    test('should accept a single tool name for approve and deny', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).approve('cancel').deny('edit');

      // Act
      const { toolApproval } = toolSet.inferTools();

      // Assert
      expect(toolApproval).toEqual({ cancel: 'approved', edit: 'denied' });
    });

    test('should set a constant status via approval', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).approval('cancel', 'user-approval');

      // Act
      const { toolApproval } = toolSet.inferTools();

      // Assert
      expect(toolApproval.cancel).toBe('user-approval');
    });

    test('should run a resolver and store its returned status', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).approval('cancel', () => 'denied');

      // Act
      const { toolApproval } = toolSet.inferTools();

      // Assert — a resolver returning a constant produces that constant
      expect(toolApproval.cancel).toBe('denied');
    });

    test('should store a deferred function returned by a resolver', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).approval('cancel', () => () => 'approved');

      // Act
      const { toolApproval } = toolSet.inferTools();

      // Assert — a resolver returning an AI SDK function passes it through
      expect(typeof toolApproval.cancel).toBe('function');
    });

    test('should accept the record form', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).approval({
        cancel: 'denied',
        edit: 'user-approval',
      });

      // Act
      const { toolApproval } = toolSet.inferTools();

      // Assert
      expect(toolApproval.cancel).toBe('denied');
      expect(toolApproval.edit).toBe('user-approval');
    });

    test('should pass inferTools messages and toolSetContext to the resolver', () => {
      // Arrange
      const messages = [UIMessages.user('cancel order')];
      let received: unknown;
      const toolSet = createToolSet<typeof TOOLS, UIMessage, { isAdmin: boolean }>({
        tools: TOOLS,
      }).approval('cancel', (input) => {
        received = input;
        return 'approved';
      });

      // Act
      const { toolApproval } = toolSet.inferTools({ messages, toolSetContext: { isAdmin: true } });

      // Assert — the resolver runs at inferTools time with the toolset's own values
      expect(toolApproval.cancel).toBe('approved');
      expect(received).toEqual({ messages, toolSetContext: { isAdmin: true } });
    });

    test('should let the last approval entry win', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).approve(['cancel']).deny(['cancel']);

      // Act
      const { toolApproval } = toolSet.inferTools();

      // Assert
      expect(toolApproval.cancel).toBe('denied');
    });
  });

  describe('choice', () => {
    test('should be undefined when no choice is set', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const { toolChoice } = toolSet.inferTools();

      // Assert
      expect(toolChoice).toBeUndefined();
    });

    test('should resolve a static string toolChoice', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).choice('required');

      // Act
      const { toolChoice } = toolSet.inferTools();

      // Assert
      expect(toolChoice).toBe('required');
    });

    test('should resolve a static tool toolChoice', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).choice({ type: 'tool', toolName: 'plain' });

      // Act
      const { toolChoice } = toolSet.inferTools();

      // Assert
      expect(toolChoice).toEqual({ type: 'tool', toolName: 'plain' });
    });

    test('should resolve toolChoice from a resolver using steps', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).choice(({ steps }) =>
        steps?.length ? 'auto' : { type: 'tool', toolName: 'plain' },
      );

      // Act
      const firstStep = toolSet.inferTools({ steps: [] }).toolChoice;
      const laterStep = toolSet.inferTools({ steps: [stepWith('plain')] }).toolChoice;

      // Assert
      expect(firstStep).toEqual({ type: 'tool', toolName: 'plain' });
      expect(laterStep).toBe('auto');
    });

    test('should be undefined when the resolver returns undefined', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).choice(() => undefined);

      // Act
      const { toolChoice } = toolSet.inferTools();

      // Assert
      expect(toolChoice).toBeUndefined();
    });

    test('should follow last-call wins', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).choice('required').choice('none');

      // Act
      const { toolChoice } = toolSet.inferTools();

      // Assert
      expect(toolChoice).toBe('none');
    });

    test('should not mutate the original toolset', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).choice('required');

      // Act
      toolSet.choice('none');

      // Assert
      expect(toolSet.inferTools().toolChoice).toBe('required');
    });
  });

  describe('order', () => {
    /** The effective order the provider sees: toolOrder filtered to the active tools. */
    const providerOrder = (result: { activeTools: Array<string>; toolOrder?: Array<string> }) =>
      (result.toolOrder ?? []).filter((name) => result.activeTools.includes(name));

    test('should default to stable, pushing dynamic tools to the tail', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('cancel', () => true);

      // Act
      const result = toolSet.inferTools();

      // Assert — default is 'stable'; the tools record itself is untouched
      expect(result.toolOrder).toEqual(['plain', 'calc', 'edit', 'archive', 'cancel']);
      expect(Object.keys(result.tools)).toEqual(['plain', 'calc', 'cancel', 'edit', 'archive']);
    });

    test('should keep the insertion order under the default when no tools are dynamic', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const result = toolSet.inferTools();

      // Assert — all tools static, so stable resolves to the declared order
      expect(result.toolOrder).toEqual(['plain', 'calc', 'cancel', 'edit', 'archive']);
    });

    test('should push dynamic tools to the tail with an explicit "stable"', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => true)
        .order('stable');

      // Act
      const result = toolSet.inferTools();

      // Assert
      expect(result.toolOrder).toEqual(['plain', 'calc', 'edit', 'archive', 'cancel']);
    });

    test('should resolve no toolOrder for "insertion"', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => true)
        .order('insertion');

      // Act
      const result = toolSet.inferTools();

      // Assert
      expect(result.toolOrder).toBeUndefined();
    });

    test('should order by an explicit name list, keeping the rest in insertion order', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).order(['edit', 'plain']);

      // Act
      const result = toolSet.inferTools();

      // Assert
      expect(result.toolOrder).toEqual(['edit', 'plain', 'calc', 'cancel', 'archive']);
    });

    test('should order by a custom comparator', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).order((a, b) => b.toolName.length - a.toolName.length);

      // Act
      const result = toolSet.inferTools();

      // Assert
      expect(result.toolOrder).toEqual(['archive', 'cancel', 'plain', 'calc', 'edit']);
    });

    test('should keep activeTools in insertion order and carry the order in toolOrder', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivate(['cancel']).order(['archive', 'edit']);

      // Act
      const result = toolSet.inferTools();

      // Assert
      expect(result.activeTools).toEqual(['plain', 'calc', 'edit', 'archive']);
      expect(result.toolOrder).toEqual(['archive', 'edit', 'plain', 'calc', 'cancel']);
    });

    test('should keep the static provider prefix stable when a dynamic tool toggles', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', ({ messages }) =>
          messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
        )
        .order('stable');

      // Act
      const withoutTrigger = toolSet.inferTools({ messages: [UIMessages.user('hello')] });
      const withTrigger = toolSet.inferTools({ messages: [UIMessages.user('cancel my order')] });

      // Assert — toolOrder is identical, so the active provider prefix never shifts
      expect(withoutTrigger.toolOrder).toEqual(withTrigger.toolOrder);
      expect(providerOrder(withoutTrigger)).toEqual(['plain', 'calc', 'edit', 'archive']);
      expect(providerOrder(withTrigger)).toEqual(['plain', 'calc', 'edit', 'archive', 'cancel']);
      expect(providerOrder(withTrigger).slice(0, 4)).toEqual(providerOrder(withoutTrigger));
    });

    test('should follow last-call wins', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).order('insertion').order(['edit', 'plain']);

      // Act
      const result = toolSet.inferTools();

      // Assert
      expect(result.toolOrder).toEqual(['edit', 'plain', 'calc', 'cancel', 'archive']);
    });

    test('should not mutate the original toolset', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).order(['edit', 'plain']);

      // Act
      toolSet.order('insertion');

      // Assert
      expect(toolSet.inferTools().toolOrder).toEqual(['edit', 'plain', 'calc', 'cancel', 'archive']);
    });

    test('should accept order from the factory options', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, order: ['edit', 'plain'] });

      // Act
      const result = toolSet.inferTools();

      // Assert
      expect(result.toolOrder).toEqual(['edit', 'plain', 'calc', 'cancel', 'archive']);
    });
  });

  describe('toolStatus', () => {
    test('should report the default rule for a tool without an entry', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(Object.keys(toolStatus)).toEqual(['plain', 'calc', 'cancel', 'edit', 'archive']);
      expect(toolStatus.plain).toEqual({ active: true, rule: 'default', dynamic: false });
    });

    test('should report the rule and reason of activate and deactivate', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate(['cancel', 'edit'], { reason: 'Read-only mode' })
        .activate('edit', { reason: 'Enabled for this user' })
        .deactivate('archive');

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel).toEqual({
        active: false,
        rule: 'deactivate',
        dynamic: false,
        reason: 'Read-only mode',
      });
      expect(toolStatus.edit).toEqual({
        active: true,
        rule: 'activate',
        dynamic: false,
        reason: 'Enabled for this user',
      });
      expect(toolStatus.archive).toEqual({ active: false, rule: 'deactivate', dynamic: false });
    });

    test('should report the predicate result with the rule and reason of activateWhen and deactivateWhen', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => false, { reason: 'Admins only' })
        .deactivateWhen('plain', () => true, { reason: 'Limit reached' })
        .deactivateWhen('calc', () => false, { reason: 'Limit reached' });

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel).toEqual({ active: false, rule: 'activateWhen', dynamic: true, reason: 'Admins only' });
      expect(toolStatus.plain).toEqual({
        active: false,
        rule: 'deactivateWhen',
        dynamic: true,
        reason: 'Limit reached',
      });
      expect(toolStatus.calc).toEqual({ active: true, rule: 'deactivateWhen', dynamic: true, reason: 'Limit reached' });
    });

    test('should apply one reason to all tools in the record form', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen(
        { cancel: () => true, edit: () => false },
        { reason: 'Admins only' },
      );

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel).toEqual({ active: true, rule: 'activateWhen', dynamic: true, reason: 'Admins only' });
      expect(toolStatus.edit).toEqual({ active: false, rule: 'activateWhen', dynamic: true, reason: 'Admins only' });
    });

    test('should take the state and reason from an object that a predicate returns', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => ({ active: false, reason: 'Not available on the free plan' }))
        .activateWhen('edit', () => ({ active: true, reason: 'Enabled for this user' }));

      // Act
      const { activeTools, toolStatus } = toolSet.inferTools();

      // Assert
      expect(activeTools).toEqual(['plain', 'calc', 'edit', 'archive']);
      expect(toolStatus.cancel).toEqual({
        active: false,
        rule: 'activateWhen',
        dynamic: true,
        reason: 'Not available on the free plan',
      });
      expect(toolStatus.edit).toEqual({
        active: true,
        rule: 'activateWhen',
        dynamic: true,
        reason: 'Enabled for this user',
      });
    });

    test('should not invert an object that a deactivateWhen predicate returns', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivateWhen('cancel', () => ({ active: false, reason: 'Limit reached' }))
        .deactivateWhen('edit', () => ({ active: true }));

      // Act
      const { activeTools, toolStatus } = toolSet.inferTools();

      // Assert
      expect(activeTools).toEqual(['plain', 'calc', 'edit', 'archive']);
      expect(toolStatus.cancel).toEqual({
        active: false,
        rule: 'deactivateWhen',
        dynamic: true,
        reason: 'Limit reached',
      });
      expect(toolStatus.edit).toEqual({ active: true, rule: 'deactivateWhen', dynamic: true });
    });

    test('should prefer the reason of the object over the reason of the options', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => ({ active: false, reason: 'From the predicate' }), { reason: 'From the options' })
        .activateWhen('edit', () => ({ active: false }), { reason: 'From the options' });

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel.reason).toBe('From the predicate');
      expect(toolStatus.edit.reason).toBe('From the options');
    });

    test('should use the reason of the options when a predicate that can return an object returns a boolean', () => {
      // Arrange
      type Context = { loggedIn: boolean; plan: 'free' | 'pro' };
      const toolSet = createToolSet<typeof TOOLS, UIMessage, Context>({ tools: TOOLS }).activateWhen(
        'cancel',
        ({ toolSetContext }) => {
          if (!toolSetContext?.loggedIn) return { active: false, reason: 'The user is not logged in' };
          return toolSetContext.plan === 'pro';
        },
        { reason: 'Not available on the free plan' },
      );

      // Act
      const loggedOut = toolSet.inferTools({ toolSetContext: { loggedIn: false, plan: 'free' } });
      const free = toolSet.inferTools({ toolSetContext: { loggedIn: true, plan: 'free' } });

      // Assert
      expect(loggedOut.toolStatus.cancel).toEqual({
        active: false,
        rule: 'activateWhen',
        dynamic: true,
        reason: 'The user is not logged in',
      });
      expect(free.toolStatus.cancel).toEqual({
        active: false,
        rule: 'activateWhen',
        dynamic: true,
        reason: 'Not available on the free plan',
      });
    });

    test('should give the reason of the condition that failed when one predicate checks several conditions', () => {
      // Arrange
      type Context = { loggedIn: boolean; plan: 'free' | 'pro' };
      const toolSet = createToolSet<typeof TOOLS, UIMessage, Context>({ tools: TOOLS }).activateWhen(
        'cancel',
        ({ toolSetContext }) => {
          if (!toolSetContext?.loggedIn) return { active: false, reason: 'The user is not logged in' };
          if (toolSetContext.plan === 'free') return { active: false, reason: 'Not available on the free plan' };
          return true;
        },
      );

      // Act
      const loggedOut = toolSet.inferTools({ toolSetContext: { loggedIn: false, plan: 'pro' } });
      const free = toolSet.inferTools({ toolSetContext: { loggedIn: true, plan: 'free' } });
      const pro = toolSet.inferTools({ toolSetContext: { loggedIn: true, plan: 'pro' } });

      // Assert
      expect(loggedOut.toolStatus.cancel.reason).toBe('The user is not logged in');
      expect(free.toolStatus.cancel.reason).toBe('Not available on the free plan');
      expect(pro.toolStatus.cancel).toEqual({ active: true, rule: 'activateWhen', dynamic: true });
    });

    test('should take the reason from the last entry, and drop it when that entry has none', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate('cancel', { reason: 'Read-only mode' })
        .activate('cancel');

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel).toEqual({ active: true, rule: 'activate', dynamic: false });
    });

    test('should agree with activeTools and run each predicate once', () => {
      // Arrange
      let calls = 0;
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('cancel', () => {
        calls++;
        return calls % 2 === 1;
      });

      // Act
      const { activeTools, toolStatus } = toolSet.inferTools();

      // Assert
      expect(calls).toBe(1);
      expect(activeTools).toContain('cancel');
      expect(toolStatus.cancel.active).toBe(true);
    });

    test('should evaluate predicates with the inferTools input', () => {
      // Arrange
      const toolSet = createToolSet<typeof TOOLS, UIMessage, { isAdmin: boolean }>({ tools: TOOLS }).activateWhen(
        'cancel',
        ({ toolSetContext }) => toolSetContext?.isAdmin,
        { reason: 'Admins only' },
      );

      // Act
      const guest = toolSet.inferTools({ toolSetContext: { isAdmin: false } });
      const admin = toolSet.inferTools({ toolSetContext: { isAdmin: true } });

      // Assert
      expect(guest.toolStatus.cancel.active).toBe(false);
      expect(admin.toolStatus.cancel.active).toBe(true);
    });

    test('should keep a tool named __proto__ as an own key', () => {
      // Arrange
      const tools: Record<string, (typeof TOOLS)['plain']> = { plain: TOOLS.plain };
      Object.defineProperty(tools, '__proto__', {
        value: TOOLS.calc,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      const toolSet = createToolSet({ tools })
        .deactivate('__proto__', { reason: 'Reserved name' })
        .approve('__proto__');

      // Act
      const { toolStatus, toolApproval } = toolSet.inferTools();

      // Assert
      expect(Object.keys(toolStatus)).toEqual(['plain', '__proto__']);
      expect(Object.getOwnPropertyDescriptor(toolStatus, '__proto__')?.value).toEqual({
        active: false,
        rule: 'deactivate',
        dynamic: false,
        reason: 'Reserved name',
      });
      expect(Object.keys(toolApproval)).toEqual(['__proto__']);
    });

    test('should return toolStatus and toolApproval as plain objects', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivate('cancel').approve('edit');

      // Act
      const { toolStatus, toolApproval } = toolSet.inferTools();

      // Assert
      expect(Object.getPrototypeOf(toolStatus)).toBe(Object.prototype);
      expect(Object.getPrototypeOf(toolApproval)).toBe(Object.prototype);
      expect(toolApproval).toStrictEqual({ edit: 'approved' });
    });

    test('should return the inactive tools in insertion order', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate(['archive', 'plain'])
        .activateWhen('cancel', () => false);

      // Act
      const { activeTools, inactiveTools } = toolSet.inferTools();

      // Assert
      expect(inactiveTools).toEqual(['plain', 'cancel', 'archive']);
      expect(activeTools).toEqual(['calc', 'edit']);
    });

    test('should report the details of activate and deactivate', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate(['cancel', 'edit'], { reason: 'Read-only mode', details: { retryAfter: 60 } })
        .activate('edit', { details: { maxResults: 100 } });

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel).toStrictEqual({
        active: false,
        rule: 'deactivate',
        dynamic: false,
        reason: 'Read-only mode',
        details: { retryAfter: 60 },
      });
      expect(toolStatus.edit).toStrictEqual({
        active: true,
        rule: 'activate',
        dynamic: false,
        details: { maxResults: 100 },
      });
    });

    test('should take the details from an object that a predicate returns', () => {
      // Arrange
      const details = { upgradeUrl: '/pricing', plans: ['pro'] };
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => ({ active: false, reason: 'Admins only', details }))
        .deactivateWhen('edit', () => ({ active: true, details: { maxResults: 100 } }));

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel).toStrictEqual({
        active: false,
        rule: 'activateWhen',
        dynamic: true,
        reason: 'Admins only',
        details: { upgradeUrl: '/pricing', plans: ['pro'] },
      });
      expect(toolStatus.cancel.details).toBe(details);
      expect(toolStatus.edit).toStrictEqual({
        active: true,
        rule: 'deactivateWhen',
        dynamic: true,
        details: { maxResults: 100 },
      });
    });

    test('should prefer the details of the object over the details of the options', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => ({ active: false, details: 'From the predicate' }), {
          details: 'From the options',
        })
        .activateWhen('edit', () => ({ active: false, reason: 'Admins only' }), { details: 'From the options' })
        .deactivateWhen('plain', () => true, { details: 'From the options' });

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel.details).toBe('From the predicate');
      expect(toolStatus.edit.details).toBe('From the options');
      expect(toolStatus.plain.details).toBe('From the options');
    });

    test('should keep details that are null or false', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .activateWhen('cancel', () => ({ active: true, details: null }), { details: 'From the options' })
        .deactivate('edit', { details: false });

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel.details).toBe(null);
      expect(toolStatus.edit.details).toBe(false);
    });

    test('should give the same status without details', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate('cancel', { reason: 'Read-only mode' })
        .activateWhen('edit', () => ({ active: false, reason: 'Admins only' }))
        .deactivateWhen('archive', () => ({ active: true, details: undefined }));

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.plain).toStrictEqual({ active: true, rule: 'default', dynamic: false });
      expect(toolStatus.cancel).toStrictEqual({
        active: false,
        rule: 'deactivate',
        dynamic: false,
        reason: 'Read-only mode',
      });
      expect(toolStatus.edit).toStrictEqual({
        active: false,
        rule: 'activateWhen',
        dynamic: true,
        reason: 'Admins only',
      });
      expect(toolStatus.archive).toStrictEqual({ active: true, rule: 'deactivateWhen', dynamic: true });
    });

    test('should take the details from the last entry, and drop them when that entry has none', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate('cancel', { details: { retryAfter: 60 } })
        .activateWhen('cancel', () => true);

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.cancel).toStrictEqual({ active: true, rule: 'activateWhen', dynamic: true });
    });

    test('should keep reasons in a clone', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivate('cancel', { reason: 'Read-only mode' });

      // Act
      const { toolStatus } = toolSet.clone({ mutable: true }).inferTools();

      // Assert
      expect(toolStatus.cancel).toEqual({
        active: false,
        rule: 'deactivate',
        dynamic: false,
        reason: 'Read-only mode',
      });
    });
  });

  describe('chaining', () => {
    test('should support method chaining', () => {
      // Arrange & Act
      const { activeTools } = createToolSet({ tools: TOOLS })
        .deactivate(['cancel'])
        .activate(['cancel'])
        .deactivate(['plain'])
        .inferTools();

      // Assert
      expect(activeTools).toContain('cancel');
      expect(activeTools).not.toContain('plain');
    });
  });

  describe('clone', () => {
    test('should clone as immutable by default', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const cloned = toolSet.clone();

      // Assert — immutable: returns new reference
      expect(cloned).not.toBe(toolSet);
      const result = cloned.deactivate(['plain']);
      expect(result).not.toBe(cloned);
    });

    test('should clone as mutable', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const cloned = toolSet.clone({ mutable: true });

      // Assert — mutable: returns same reference on mutation
      const result = cloned.deactivate(['plain']);
      expect(result).toBe(cloned);
    });

    test('should preserve activation entries', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).deactivate(['cancel', 'edit']);

      // Act
      const cloned = toolSet.clone({ mutable: true });

      // Assert
      const { activeTools } = cloned.inferTools();
      expect(activeTools).not.toContain('cancel');
      expect(activeTools).not.toContain('edit');
      expect(activeTools).toContain('plain');
    });

    test('should not share state with original', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });
      const cloned = toolSet.clone();

      // Act — mutate cloned via chaining
      const modified = cloned.deactivate(['plain']);

      // Assert — original unchanged
      expect(toolSet.inferTools().activeTools).toContain('plain');
      expect(modified.inferTools().activeTools).not.toContain('plain');
    });
  });

  describe('validation', () => {
    test('should throw on an unknown tool name in activate', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.activate(['unknown' as any])).toThrow();
    });

    test('should throw on an unknown tool name in deactivate', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.deactivate('unknown' as any)).toThrow();
    });

    test('should throw on an unknown tool name in activateWhen', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.activateWhen('unknown' as any, () => true)).toThrow();
      expect(() => toolSet.activateWhen({ unknown: () => true } as any)).toThrow();
    });

    test('should throw on an unknown tool name in deactivateWhen', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.deactivateWhen('unknown' as any, () => true)).toThrow();
      expect(() => toolSet.deactivateWhen({ unknown: () => true } as any)).toThrow();
    });

    test('should throw on an unknown tool name in approve, deny and approval', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.approve(['unknown' as any])).toThrow();
      expect(() => toolSet.deny(['unknown' as any])).toThrow();
      expect(() => toolSet.approval('unknown' as any, 'approved')).toThrow();
      expect(() => toolSet.approval({ unknown: 'approved' } as any)).toThrow();
    });

    test('should throw on an unknown tool name in an order list', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.order(['unknown' as any])).toThrow();
      expect(() => createToolSet({ tools: TOOLS, order: ['unknown' as any] })).toThrow();
    });

    test('should throw on an unknown tool name in a constant choice', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.choice({ type: 'tool', toolName: 'unknown' as any })).toThrow();
    });

    test('should throw on an unknown tool name from a choice resolver', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS }).choice(() => ({ type: 'tool', toolName: 'unknown' as any }));

      // Act & Assert
      expect(() => toolSet.inferTools()).toThrow();
    });

    test('should throw when activateWhen or deactivateWhen has no predicate', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => (toolSet.activateWhen as any)('cancel')).toThrow();
      expect(() => (toolSet.deactivateWhen as any)('cancel')).toThrow();
    });

    test('should throw when a predicate in object form is not a function', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.activateWhen({ cancel: true } as any)).toThrow();
    });

    test('should skip undefined predicates in object form', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act
      const { activeTools } = toolSet.activateWhen({ cancel: undefined, edit: () => false }).inferTools();

      // Assert
      expect(activeTools).toEqual(['plain', 'calc', 'cancel', 'archive']);
    });

    test('should throw when a reason is not a string', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.activate('cancel', { reason: 1 } as any)).toThrow();
      expect(() => toolSet.deactivate('cancel', { reason: 1 } as any)).toThrow();
      expect(() => toolSet.activateWhen('cancel', () => true, { reason: 1 } as any)).toThrow();
      expect(() => toolSet.deactivateWhen({ cancel: () => true }, { reason: 1 } as any)).toThrow();
    });

    test('should throw when a predicate returns an object with an invalid active or reason', () => {
      // Arrange
      const badActive = createToolSet({ tools: TOOLS }).activateWhen('cancel', () => ({ active: 'no' }) as any);
      const badReason = createToolSet({ tools: TOOLS }).deactivateWhen(
        'cancel',
        () => ({ active: false, reason: 1 }) as any,
      );

      // Act & Assert
      expect(() => badActive.inferTools()).toThrow();
      expect(() => badReason.inferTools()).toThrow();
    });

    test('should throw when the options are not an object', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => toolSet.activate('cancel', 'Read-only mode' as any)).toThrow();
      expect(() => toolSet.deactivate('cancel', 'Read-only mode' as any)).toThrow();
      expect(() => toolSet.activateWhen('cancel', () => true, 'Admins only' as any)).toThrow();
      expect(() => toolSet.deactivateWhen({ cancel: () => true }, null as any)).toThrow();
      expect(() => toolSet.activateWhen({ cancel: () => true }, (() => true) as any)).toThrow();
    });

    test('should throw when the record form gets the options as the third argument', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS });

      // Act & Assert
      expect(() => (toolSet.activateWhen as any)({ cancel: () => true }, undefined, { reason: 'x' })).toThrow();
      expect(() => (toolSet.deactivateWhen as any)({ cancel: () => true }, undefined, { reason: 'x' })).toThrow();
    });

    test('should not change the toolset when validation fails', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      expect(() => toolSet.deactivate(['plain', 'unknown' as any])).toThrow();

      // Assert
      expect(toolSet.inferTools().activeTools).toContain('plain');
    });
  });

  describe('generateText integration', () => {
    test('should spread the whole result into generateText, which ignores inactiveTools and toolStatus', async () => {
      // Arrange
      const model = MockLanguageModel.from('Done');
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate('cancel', { reason: 'Not available on the free plan' })
        .deactivate('archive');
      const result = toolSet.inferTools();
      const unavailable = result.inactiveTools
        .filter((name) => result.toolStatus[name].reason)
        .map((name) => `- ${name}: ${result.toolStatus[name].reason}`);

      // Act
      await generateText({
        model,
        ...result,
        instructions: `Unavailable tools:\n${unavailable.join('\n')}`,
        prompt: 'Hello',
      });

      // Assert
      const callOptions = model.doGenerate.mock.calls[0]![0];
      expect(callOptions.prompt[0]).toEqual({
        role: 'system',
        content: 'Unavailable tools:\n- cancel: Not available on the free plan',
      });
      expect(getToolNames(model)).toEqual(['plain', 'calc', 'edit']);
      expect('inactiveTools' in callOptions).toBe(false);
      expect('toolStatus' in callOptions).toBe(false);
    });

    test('should spread the whole result into the prepareStep result, which ignores inactiveTools and toolStatus', async () => {
      // Arrange
      const model = MockLanguageModel.from('Done');
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate('cancel', { reason: 'Not available on the free plan' })
        .deactivate('archive');

      // Act
      await generateText({
        model,
        tools: toolSet.tools,
        prompt: 'Hello',
        prepareStep: ({ steps }) => {
          const result = toolSet.inferTools({ steps });
          const unavailable = result.inactiveTools
            .filter((name) => result.toolStatus[name].reason)
            .map((name) => `- ${name}: ${result.toolStatus[name].reason}`);
          return { ...result, instructions: `Unavailable tools:\n${unavailable.join('\n')}` };
        },
      });

      // Assert
      const callOptions = model.doGenerate.mock.calls[0]![0];
      expect(callOptions.prompt[0]).toEqual({
        role: 'system',
        content: 'Unavailable tools:\n- cancel: Not available on the free plan',
      });
      expect(getToolNames(model)).toEqual(['plain', 'calc', 'edit']);
      expect('inactiveTools' in callOptions).toBe(false);
      expect('toolStatus' in callOptions).toBe(false);
    });

    test('should pass only active tools to the model', async () => {
      // Arrange
      const model = MockLanguageModel.from('Done');
      const toolSet = createToolSet({ tools: TOOLS }).deactivate(['cancel', 'edit', 'archive']);

      // Act
      await generateText({ model, ...toolSet.inferTools(), prompt: 'Hello' });

      // Assert
      const toolNames = getToolNames(model);
      expect(toolNames.length).toBe(2);
      expect(toolNames).toContain('plain');
      expect(toolNames).toContain('calc');
    });

    test('should forward the resolved toolChoice to the model', async () => {
      // Arrange — force the `plain` tool via choice
      const model = MockLanguageModel.from({
        content: [Language.toolCall({ toolCallId: 'call-1', toolName: 'plain', input: { query: 'search' } })],
      });
      const toolSet = createToolSet({ tools: TOOLS }).choice({ type: 'tool', toolName: 'plain' });

      // Act
      await generateText({ model, ...toolSet.inferTools(), prompt: 'Hello' });

      // Assert
      expect(getToolChoice(model)).toEqual({ type: 'tool', toolName: 'plain' });
    });

    /**
     * Edge case: choice forces a tool that activeTools deactivates. The AI SDK filters tools by
     * activeTools first, so the forced tool is dropped from the list sent to the model, yet the
     * toolChoice is forwarded unchanged — the model receives a toolChoice pointing at a tool it
     * cannot see. A real provider rejects this; here we observe the mismatch the SDK passes through.
     */
    test('should forward a toolChoice for a deactivated tool without the tool', async () => {
      // Arrange — `cancel` is deactivated but also forced via choice
      const model = MockLanguageModel.from('Done');
      const toolSet = createToolSet({ tools: TOOLS })
        .deactivate(['cancel'])
        .choice({ type: 'tool', toolName: 'cancel' });

      // Act
      const { activeTools, toolChoice } = toolSet.inferTools();
      const result = generateText({ model, ...toolSet.inferTools(), prompt: 'Hello' });

      // Assert — the SDK rejects the response, because the model cannot call the forced tool
      await expect(result).rejects.toThrow(ToolChoiceViolationError);

      // Assert — inferTools resolves the conflicting pair as-is (no validation, no auto-activation)
      expect(activeTools).not.toContain('cancel');
      expect(toolChoice).toEqual({ type: 'tool', toolName: 'cancel' });

      // Assert — the SDK drops `cancel` from the tools but still forwards the forced toolChoice
      expect(getToolNames(model)).not.toContain('cancel');
      expect(getToolChoice(model)).toEqual({ type: 'tool', toolName: 'cancel' });
    });

    test('should execute an active tool the model calls', async () => {
      // Arrange — the model calls the active `plain` tool
      const model = MockLanguageModel.from({
        content: [Language.toolCall({ toolCallId: 'call-1', toolName: 'plain', input: { query: 'search' } })],
      });
      const toolSet = createToolSet({ tools: TOOLS }).deactivate(['cancel', 'edit', 'archive']);

      // Act
      const result = await generateText({ model, ...toolSet.inferTools(), prompt: 'Hello' });

      // Assert — the active tool is called and executed end-to-end
      expect(result.toolCalls.length).toBe(1);
      expect(result.toolCalls[0]!.toolName).toBe('plain');
      expect(result.toolResults[0]!.output).toEqual({ result: 'search' });
    });

    test('should execute a tool activated by messages', async () => {
      // Arrange — `edit` only activates when a message mentions it, and the model calls it
      const model = MockLanguageModel.from({
        content: [
          Language.toolCall({ toolCallId: 'call-1', toolName: 'edit', input: { orderId: 'o-1', changes: 'qty=2' } }),
        ],
      });
      const toolSet = createToolSet({ tools: TOOLS }).activateWhen('edit', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('edit'))),
      );
      const messages = [UIMessages.user('edit order')];

      // Act
      const result = await generateText({ model, ...toolSet.inferTools({ messages }), prompt: 'Hello' });

      // Assert — the message-activated tool is passed and executed
      expect(getToolNames(model)).toContain('edit');
      expect(result.toolCalls[0]!.toolName).toBe('edit');
      expect(result.toolResults[0]!.output).toEqual({ success: true });
    });

    test('should not execute a tool denied by approval', async () => {
      // Arrange — the model calls `cancel`, but the toolset denies it
      const model = MockLanguageModel.from({
        content: [Language.toolCall({ toolCallId: 'call-1', toolName: 'cancel', input: { orderId: 'o-1' } })],
      });
      const toolSet = createToolSet({ tools: TOOLS }).deny(['cancel']);

      // Act
      const result = await generateText({ model, ...toolSet.inferTools(), prompt: 'Hello' });

      // Assert — the call is emitted but never executed
      expect(result.toolCalls.length).toBe(1);
      expect(result.toolResults.length).toBe(0);
      expect(result.content.map((c) => c.type)).toContain('tool-approval-response');
    });

    test('should auto-approve via a resolver using toolSetContext and execute', async () => {
      // Arrange — the model calls `cancel`; the resolver decides now from toolSetContext
      const model = MockLanguageModel.from({
        content: [Language.toolCall({ toolCallId: 'call-1', toolName: 'cancel', input: { orderId: 'o-1' } })],
      });
      const toolSet = createToolSet<typeof TOOLS, UIMessage, { isAdmin: boolean }>({ tools: TOOLS }).approval(
        'cancel',
        ({ toolSetContext }) => (toolSetContext?.isAdmin ? 'approved' : 'denied'),
      );

      // Act
      const result = await generateText({
        model,
        ...toolSet.inferTools({ toolSetContext: { isAdmin: true } }),
        prompt: 'Hello',
      });

      // Assert — auto-approved, so the tool executes end-to-end
      expect(result.toolResults.length).toBe(1);
      expect(result.toolResults[0]!.output).toEqual({ success: true });
    });

    test('should defer approval to an AI SDK function and execute when approved', async () => {
      // Arrange — the resolver returns an SDK function that decides from the SDK runtimeContext
      const model = MockLanguageModel.from({
        content: [Language.toolCall({ toolCallId: 'call-1', toolName: 'cancel', input: { orderId: 'o-1' } })],
      });
      const received: Array<{ input: unknown; runtimeContext: unknown }> = [];
      const toolSet = createToolSet<typeof TOOLS, UIMessage, Record<string, unknown>, { role: string }>({
        tools: TOOLS,
      }).approval('cancel', () => (input, { runtimeContext }) => {
        received.push({ input, runtimeContext });
        return runtimeContext.role === 'admin' ? 'approved' : 'denied';
      });

      // Act
      const result = await generateText({
        model,
        ...toolSet.inferTools(),
        runtimeContext: { role: 'admin' },
        prompt: 'Hello',
      });

      // Assert — the AI SDK calls the deferred function with the tool input and runtimeContext
      expect(received[0]).toEqual({ input: { orderId: 'o-1' }, runtimeContext: { role: 'admin' } });
      // Assert — deferred function approved at call time, so the tool executes
      expect(result.toolResults.length).toBe(1);
      expect(result.toolResults[0]!.output).toEqual({ success: true });
    });

    test('should send a deferred tool to the model only after the search tool finds it', async () => {
      // Arrange — the model searches for `cancel`, then calls it, then finishes with text
      const model = MockLanguageModel.from([
        { content: [Language.toolCall({ toolCallId: 'c-0', toolName: 'search', input: { query: 'cancel' } })] },
        { content: [Language.toolCall({ toolCallId: 'c-1', toolName: 'cancel', input: { orderId: 'o-1' } })] },
        { content: [Language.text('done')] },
      ]);
      const toolSet = createToolSet({ tools: { ...TOOLS, search: toolSearch() } }).defer(['cancel', 'edit']);

      // Act
      const result = await generateText({
        model,
        ...toolSet.inferTools(),
        stopWhen: stepCountIs(5),
        prompt: 'Cancel order o-1',
      });

      // Assert — the deferred tools are hidden until the search finds `cancel`
      expect(getToolNames(model, 0)).toEqual(['plain', 'calc', 'archive', 'search']);
      expect(getToolNames(model, 1)).toEqual(['plain', 'calc', 'cancel', 'archive', 'search']);
      // Assert — the found tool executes
      expect(result.steps[1]!.toolResults[0]!.output).toEqual({ success: true });
    });

    test('should send a tool that deferWhen defers in this call only after the search tool finds it', async () => {
      // Arrange
      const model = MockLanguageModel.from('Done');
      const toolSet = createToolSet<
        typeof TOOLS & { search: ReturnType<typeof toolSearch> },
        UIMessage,
        { plan: string }
      >({ tools: { ...TOOLS, search: toolSearch() } }).deferWhen(
        'cancel',
        ({ toolSetContext }) => toolSetContext?.plan === 'free',
      );

      // Act
      await generateText({ model, ...toolSet.inferTools({ toolSetContext: { plan: 'free' } }), prompt: 'Hello' });

      // Assert
      expect(getToolNames(model)).toEqual(['plain', 'calc', 'edit', 'archive', 'search']);
    });

    test('should stop offering a tool to the model after its call limit via prepareStep', async () => {
      // Arrange — the model calls `cancel` twice, then finishes with text
      const model = MockLanguageModel.from([
        { content: [Language.toolCall({ toolCallId: 'c-0', toolName: 'cancel', input: { orderId: 'o-1' } })] },
        { content: [Language.toolCall({ toolCallId: 'c-1', toolName: 'cancel', input: { orderId: 'o-2' } })] },
        { content: [Language.text('done')] },
      ]);
      const MAX_CALLS = 2;
      const toolSet = createToolSet({ tools: TOOLS }).deactivateWhen(
        'cancel',
        ({ steps }) => countCalls(steps ?? [], 'cancel') >= MAX_CALLS,
      );

      // Act — pass the freshly inferred activeTools before each step
      const result = await generateText({
        model,
        tools: toolSet.tools,
        stopWhen: stepCountIs(10),
        prompt: 'cancel everything',
        prepareStep: ({ steps }) => {
          const { activeTools } = toolSet.inferTools({ steps });
          return { activeTools };
        },
      });

      // Assert — `cancel` is offered on the first two steps, then withdrawn on the third
      expect(getToolNames(model, 0)).toContain('cancel');
      expect(getToolNames(model, 1)).toContain('cancel');
      expect(getToolNames(model, 2)).not.toContain('cancel');
      // Assert — `cancel` executed exactly MAX_CALLS times
      const cancelCalls = result.steps.flatMap((s) => s.staticToolCalls).filter((c) => c.toolName === 'cancel').length;
      expect(cancelCalls).toBe(MAX_CALLS);
    });
  });
});

describe('mutable toolset', () => {
  describe('tools', () => {
    test('should expose all tools', () => {
      // Arrange & Act
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Assert
      expect(Object.keys(toolSet.tools).length).toBe(5);
    });

    test('should only spread tools', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      const spread = { ...toolSet };
      const keys = Object.keys(spread);

      // Assert
      expect(keys.length).toBe(1);
      expect(keys).toContain('tools');
    });
  });

  describe('activate', () => {
    test('should activate a deactivated tool', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.deactivate(['plain']);

      // Act
      toolSet.activate(['plain']);

      // Assert
      expect(toolSet.inferTools().activeTools).toContain('plain');
    });

    test('should accept a single tool name', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.deactivate('plain');

      // Act
      toolSet.activate('plain');

      // Assert
      expect(toolSet.inferTools().activeTools).toContain('plain');
    });

    test('should throw on an unknown tool name', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act & Assert
      expect(() => toolSet.activate('unknown' as any)).toThrow();
    });

    test('should return the same reference', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      const result = toolSet.activate(['plain']);

      // Assert
      expect(result).toBe(toolSet);
    });
  });

  describe('deactivate', () => {
    test('should exclude tools from activeTools', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      toolSet.deactivate(['plain', 'calc']);

      // Assert
      const { activeTools } = toolSet.inferTools();
      expect(activeTools).not.toContain('plain');
      expect(activeTools).not.toContain('calc');
      expect(activeTools).toContain('cancel');
    });

    test('should mutate in-place', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      const result = toolSet.deactivate(['plain']);

      // Assert
      expect(result).toBe(toolSet);
      expect(toolSet.inferTools().activeTools).not.toContain('plain');
    });
  });

  describe('activateWhen', () => {
    test('should activate tool when predicate returns true', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.activateWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('please cancel')],
      });

      // Assert
      expect(activeTools).toContain('cancel');
    });

    test('should not activate tool when predicate returns false', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.activateWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('hello')],
      });

      // Assert
      expect(activeTools).not.toContain('cancel');
    });
  });

  describe('deactivateWhen', () => {
    test('should deactivate tool when predicate returns true', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.deactivateWhen('plain', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('no search'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('no search needed')],
      });

      // Assert
      expect(activeTools).not.toContain('plain');
    });

    test('should keep tool active when predicate returns false', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.deactivateWhen('plain', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('no search'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('hello')],
      });

      // Assert
      expect(activeTools).toContain('plain');
    });
  });

  describe('defer', () => {
    test('should set deferLoading on the named tools in tools after the call', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      const returned = toolSet.defer(['cancel']);

      // Assert
      expect(returned).toBe(toolSet);
      expect(toolSet.tools.cancel.deferLoading).toBe(true);
      expect({ ...toolSet }.tools.cancel.deferLoading).toBe(true);
      expect(toolSet.inferTools().tools).toBe(toolSet.tools);
    });
  });

  describe('deferWhen', () => {
    test('should defer a tool when the predicate returns true', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      const returned = toolSet.deferWhen('cancel', () => true).deferWhen({ edit: () => false });
      const { tools } = toolSet.inferTools();

      // Assert
      expect(returned).toBe(toolSet);
      expect(tools.cancel.deferLoading).toBe(true);
      expect(tools.edit).toBe(TOOLS.edit);
      expect(toolSet.tools.cancel).toBe(TOOLS.cancel);
    });
  });

  describe('inferTools', () => {
    test('should treat undefined predicate result as false for activateWhen', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.activateWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
      );

      // Act — no input, predicate receives undefined messages, returns undefined
      const { activeTools } = toolSet.inferTools();

      // Assert — undefined treated as false, tool stays inactive
      expect(activeTools).not.toContain('cancel');
    });

    test('should treat undefined predicate result as false for deactivateWhen', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.deactivateWhen('plain', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('no search'))),
      );

      // Act — no input, predicate receives undefined messages, returns undefined
      const { activeTools } = toolSet.inferTools();

      // Assert — undefined treated as false, tool stays active
      expect(activeTools).toContain('plain');
    });

    test('should return resolved tools and activeTools', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.deactivate(['cancel']);

      // Act
      const result = toolSet.inferTools();

      // Assert
      expect(result.tools).toBe(toolSet.tools);
      expect(result.activeTools).not.toContain('cancel');
      expect(result.activeTools).toContain('plain');
    });

    test('should evaluate predicates with provided input', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.activateWhen('cancel', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
      );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('cancel')],
      });

      // Assert
      expect(activeTools).toContain('cancel');
    });
  });

  describe('last-call wins', () => {
    test('should let activate override deactivate', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      toolSet.deactivate(['plain']).activate(['plain']);

      // Assert
      expect(toolSet.inferTools().activeTools).toContain('plain');
    });

    test('should let activateWhen override deactivate', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet
        .deactivate(['cancel'])
        .activateWhen('cancel', ({ messages }) =>
          messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('cancel'))),
        );

      // Act
      const { activeTools } = toolSet.inferTools({
        messages: [UIMessages.user('cancel order')],
      });

      // Assert
      expect(activeTools).toContain('cancel');
    });
  });

  describe('toolSetContext', () => {
    test('should pass toolSetContext to predicates', () => {
      // Arrange
      const toolSet = createToolSet<typeof TOOLS, UIMessage, { isAdmin: boolean }>({
        tools: TOOLS,
        mutable: true,
      });
      toolSet.activateWhen('cancel', ({ toolSetContext }) => toolSetContext?.isAdmin);

      // Act
      const { activeTools } = toolSet.inferTools({ toolSetContext: { isAdmin: true } });

      // Assert
      expect(activeTools).toContain('cancel');
    });
  });

  describe('steps', () => {
    test('should deactivate a tool once it reaches its call limit', () => {
      // Arrange
      const MAX_CALLS = 2;
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.deactivateWhen('cancel', ({ steps }) => countCalls(steps ?? [], 'cancel') >= MAX_CALLS);

      // Act
      const { activeTools } = toolSet.inferTools({ steps: [stepWith('cancel'), stepWith('cancel')] });

      // Assert
      expect(activeTools).not.toContain('cancel');
    });

    test('should keep a tool active below its call limit', () => {
      // Arrange
      const MAX_CALLS = 2;
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.deactivateWhen('cancel', ({ steps }) => countCalls(steps ?? [], 'cancel') >= MAX_CALLS);

      // Act
      const { activeTools } = toolSet.inferTools({ steps: [stepWith('cancel')] });

      // Assert
      expect(activeTools).toContain('cancel');
    });
  });

  describe('choice', () => {
    test('should mutate in-place and return this', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      const result = toolSet.choice('required');

      // Assert
      expect(result).toBe(toolSet);
    });

    test('should resolve toolChoice and follow last-call wins', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      toolSet.choice('required').choice('none');

      // Assert
      expect(toolSet.inferTools().toolChoice).toBe('none');
    });
  });

  describe('order', () => {
    test('should mutate in-place and return this', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      const result = toolSet.order('stable');

      // Assert
      expect(result).toBe(toolSet);
    });

    test('should resolve order and follow last-call wins', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      toolSet.order('insertion').order(['edit', 'plain']);

      // Assert
      expect(toolSet.inferTools().toolOrder).toEqual(['edit', 'plain', 'calc', 'cancel', 'archive']);
    });
  });

  describe('toolStatus', () => {
    test('should report the rule and reason of each entry', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.deactivate('cancel', { reason: 'Read-only mode' });
      toolSet.activateWhen({ edit: () => false }, { reason: 'Admins only' });

      // Act
      const { toolStatus } = toolSet.inferTools();

      // Assert
      expect(toolStatus.plain).toEqual({ active: true, rule: 'default', dynamic: false });
      expect(toolStatus.cancel).toEqual({
        active: false,
        rule: 'deactivate',
        dynamic: false,
        reason: 'Read-only mode',
      });
      expect(toolStatus.edit).toEqual({ active: false, rule: 'activateWhen', dynamic: true, reason: 'Admins only' });
    });
  });

  describe('chaining', () => {
    test('should support method chaining', () => {
      // Arrange & Act
      const toolSet = createToolSet({ tools: TOOLS, mutable: true })
        .deactivate(['cancel'])
        .activate(['cancel'])
        .deactivate(['plain']);

      // Assert
      const { activeTools } = toolSet.inferTools();
      expect(activeTools).toContain('cancel');
      expect(activeTools).not.toContain('plain');
    });
  });

  describe('clone', () => {
    test('should clone as immutable by default', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      const cloned = toolSet.clone();

      // Assert — immutable: returns new reference on mutation
      const result = cloned.deactivate(['plain']);
      expect(result).not.toBe(cloned);
    });

    test('should clone as mutable', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });

      // Act
      const cloned = toolSet.clone({ mutable: true });

      // Assert — mutable: returns same reference on mutation
      expect(cloned).not.toBe(toolSet);
      const result = cloned.deactivate(['plain']);
      expect(result).toBe(cloned);
    });

    test('should preserve activation entries', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true }).deactivate(['cancel', 'edit']);

      // Act
      const cloned = toolSet.clone();

      // Assert
      const { activeTools } = cloned.inferTools();
      expect(activeTools).not.toContain('cancel');
      expect(activeTools).not.toContain('edit');
      expect(activeTools).toContain('plain');
    });

    test('should not share state with original', () => {
      // Arrange
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      const cloned = toolSet.clone({ mutable: true });

      // Act
      cloned.deactivate(['plain']);

      // Assert — original unchanged
      expect(toolSet.inferTools().activeTools).toContain('plain');
      expect(cloned.inferTools().activeTools).not.toContain('plain');
    });
  });

  describe('generateText integration', () => {
    test('should pass only active tools to the model', async () => {
      // Arrange
      const model = MockLanguageModel.from('Done');
      const toolSet = createToolSet({ tools: TOOLS, mutable: true }).deactivate(['cancel', 'edit', 'archive']);

      // Act
      await generateText({ model, ...toolSet.inferTools(), prompt: 'Hello' });

      // Assert
      const toolNames = getToolNames(model);
      expect(toolNames.length).toBe(2);
      expect(toolNames).toContain('plain');
      expect(toolNames).toContain('calc');
    });

    test('should execute an active tool the model calls', async () => {
      // Arrange — the model calls the active `plain` tool
      const model = MockLanguageModel.from({
        content: [Language.toolCall({ toolCallId: 'call-1', toolName: 'plain', input: { query: 'search' } })],
      });
      const toolSet = createToolSet({ tools: TOOLS, mutable: true }).deactivate(['cancel', 'edit', 'archive']);

      // Act
      const result = await generateText({ model, ...toolSet.inferTools(), prompt: 'Hello' });

      // Assert — the active tool is called and executed end-to-end
      expect(result.toolCalls.length).toBe(1);
      expect(result.toolCalls[0]!.toolName).toBe('plain');
      expect(result.toolResults[0]!.output).toEqual({ result: 'search' });
    });

    test('should execute a tool activated by messages', async () => {
      // Arrange — `edit` only activates when a message mentions it, and the model calls it
      const model = MockLanguageModel.from({
        content: [
          Language.toolCall({ toolCallId: 'call-1', toolName: 'edit', input: { orderId: 'o-1', changes: 'qty=2' } }),
        ],
      });
      const toolSet = createToolSet({ tools: TOOLS, mutable: true });
      toolSet.activateWhen('edit', ({ messages }) =>
        messages?.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('edit'))),
      );
      const messages = [UIMessages.user('edit order')];

      // Act
      const result = await generateText({ model, ...toolSet.inferTools({ messages }), prompt: 'Hello' });

      // Assert — the message-activated tool is passed and executed
      expect(getToolNames(model)).toContain('edit');
      expect(result.toolCalls[0]!.toolName).toBe('edit');
      expect(result.toolResults[0]!.output).toEqual({ success: true });
    });
  });
});
