// Controlled SDK stand-in: drives the real Pi-host runtime, no native SDK loads or inference.
export const sdkEvents = [];
export const PI_AI_VERSION = '1.5.2';
export class InMemoryCredentialStore {}
export class InMemoryModelsStore {}
export function validateToolArguments(definition, call) {
  if (definition.parameters?.required?.some(key => !Object.hasOwn(call.arguments, key))) throw new Error('Invalid arguments');
}
export class AssistantMessageEventStream {
  events = []; waiter = null; ended = false;
  push(event) { sdkEvents.push(structuredClone(event)); this.events.push(structuredClone(event)); if (event.type === 'done' || event.type === 'error') this.ended = true; this.waiter?.(); this.waiter = null; }
  async *[Symbol.asyncIterator]() {
    while (true) {
      if (this.events.length) { yield this.events.shift(); continue; }
      if (this.ended) return;
      await new Promise(resolve => { this.waiter = resolve; });
    }
  }
}
export function createExtensionRuntime() { return {}; }
export class ModelRuntime {
  static async create() { return new ModelRuntime(); }
  registerNativeProvider(provider) { this.provider = provider; }
}
export class SessionManager {
  static inMemory() { return { appendMessage() {}, getEntries() { return []; } }; }
}
export class SettingsManager { static inMemory() { return {}; } }
export async function createAgentSession(options) {
  const messages = []; let controller = new AbortController();
  const session = { sessionId: 'synthetic-pi-session', messages,
    agent: { abort() { controller.abort(); }, dispose() {} },
    async prompt(text) {
      controller = new AbortController(); messages.push({ role: 'user', content: text });
      const stream = options.modelRuntime.provider.stream(options.model, { messages }, { signal: controller.signal });
      for await (const event of stream) if (event.type === 'done' || event.type === 'error') messages.push(event.message ?? event.error);
    },
    async waitForIdle() {}, dispose() {}, async close() {},
  };
  return { session, extensionsResult: { extensions: [], errors: [] } };
}
