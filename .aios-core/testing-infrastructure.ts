/**
 * AIOS-Core: Testing Infrastructure & Resilience Layer
 * 
 * @description Provides a Mock LLM for deterministic testing (zero cost/latency)
 * and a Resilient Executor that self-corrects common agent failures.
 */

// FIX #1: Removed unused 'EventEmitter' import.

// --- Interfaces ---

export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant' | 'function';
  content: string;
  name?: string;
  function_call?: { name: string; arguments: string };
}

// FIX #4: MockResponse extends ChatCompletionMessage to ensure type safety.
export type MockResponse = ChatCompletionMessage & { role: 'assistant' };

export interface ChatCompletionResponse {
  choices: {
    message: ChatCompletionMessage;
  }[];
}

export class SimulatedLLM {
  private responseQueue: MockResponse[] = [];
  private callHistory: ChatCompletionMessage[][] = [];

  public setNextResponse(response: MockResponse): void {
    this.responseQueue.push(response);
  }

  public async createChatCompletion(messages: ChatCompletionMessage[]): Promise<ChatCompletionResponse> {
    this.callHistory.push(messages);

    if (this.responseQueue.length > 0) {
      // FIX #4: Use non-null assertion (!) since length check guarantees existence.
      const mockResp = this.responseQueue.shift()!;
      return {
        choices: [{
          message: mockResp // Type is now safe.
        }]
      };
    }

    // Safety check for empty messages
    if (messages.length === 0) {
      return {
        choices: [{
          message: { role: 'assistant', content: 'Simulated error: No messages provided.' }
        }]
      };
    }

    const lastUserMsg = messages[messages.length - 1].content;
    return {
      choices: [{
        message: {
          role: 'assistant',
          content: `Simulated response to: ${lastUserMsg}`
        }
      }]
    };
  }

  public getCallHistory(): ChatCompletionMessage[][] {
    return this.callHistory;
  }
}

// --- Resilient Executor ---

export interface ExecutorConfig {
  maxRetries: number;
  parser: (output: string) => unknown;
}

export class ResilientExecutor {
  private config: ExecutorConfig;

  constructor(config: Partial<ExecutorConfig> = {}) {
    this.config = {
      maxRetries: 3,
      parser: JSON.parse,
      ...config
    };
  }

  /**
   * Executes the call and retries ONLY on parsing errors.
   * Network/Auth errors are propagated immediately (Fixing review comment on error discrimination).
   */
  public async execute(llmCall: () => Promise<string>): Promise<unknown> {
    let attempts = 0;
    let lastError: Error | null = null;
    // FIX #5: Removed unused top-level 'output' variable.

    while (attempts < this.config.maxRetries) {
      try {
        // Scope output inside the try block
        const output = await llmCall();
        
        try {
          const parsed = this.config.parser(output);
          return parsed;
        } catch (parseError) {
           lastError = parseError instanceof Error ? parseError : new Error(String(parseError));
           attempts++;
           console.warn(`[ResilientExecutor] Parse error on attempt ${attempts}. Retrying...`);
        }

      } catch (networkError) {
        // Network errors should propagate immediately, not retry.
        console.error(`[ResilientExecutor] Critical LLM call error. Propagating.`);
        throw networkError;
      }
    }

    throw new Error(`Execution failed after ${this.config.maxRetries} parse attempts. Last error: ${lastError?.message}`);
  }
}
