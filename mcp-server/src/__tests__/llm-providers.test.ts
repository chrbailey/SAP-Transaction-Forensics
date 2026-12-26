/**
 * Tests for what is sent to a hosted language model
 */

import { jest } from '@jest/globals';
import { createLLMServiceFromEnv } from '../llm/index.js';

describe('hosted language models', () => {
  const realEnv = process.env;
  const realFetch = globalThis.fetch;
  let sent: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }>;
  let reply: unknown;

  beforeEach(() => {
    process.env = { ...realEnv, OPENAI_API_KEY: 'openai-key', ANTHROPIC_API_KEY: 'anthropic-key' };
    delete process.env['LLM_API_KEY'];
    delete process.env['LLM_MODEL'];
    sent = [];
    reply = { content: [{ type: 'text', text: 'answer' }] };
    globalThis.fetch = jest.fn(async (url: unknown, init?: RequestInit) => {
      sent.push({
        url: String(url),
        headers: init?.headers as Record<string, string>,
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return new Response(JSON.stringify(reply));
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    process.env = realEnv;
    globalThis.fetch = realFetch;
  });

  const ask = () => createLLMServiceFromEnv().generate([{ role: 'user', content: 'question' }]);

  it('gives each provider its own key', async () => {
    process.env['LLM_PROVIDER'] = 'anthropic';
    process.env['LLM_MODEL'] = 'some-model';
    await ask();
    expect(sent[0]?.headers['x-api-key']).toBe('anthropic-key');

    process.env['LLM_PROVIDER'] = 'openai';
    reply = { choices: [{ message: { content: 'answer' } }] };
    await ask();
    expect(sent[1]?.headers['Authorization']).toBe('Bearer openai-key');
  });

  it('asks for a model instead of sending a stale or foreign one to Anthropic', async () => {
    process.env['LLM_PROVIDER'] = 'anthropic';

    await expect(ask()).rejects.toThrow(/LLM_MODEL/);
    expect(sent).toEqual([]);
  });

  it('does not send the Ollama model name to OpenAI', async () => {
    process.env['LLM_PROVIDER'] = 'openai';
    reply = { choices: [{ message: { content: 'answer' } }] };

    await ask();
    expect(sent[0]?.body['model']).not.toBe('llama3');
  });

  it('leaves out temperature, which current Anthropic models refuse', async () => {
    process.env['LLM_PROVIDER'] = 'anthropic';
    process.env['LLM_MODEL'] = 'some-model';

    await ask();
    expect(sent[0]?.body['model']).toBe('some-model');
    expect(sent[0]?.body).not.toHaveProperty('temperature');
  });

  it('reports a reply that holds no text', async () => {
    process.env['LLM_PROVIDER'] = 'anthropic';
    process.env['LLM_MODEL'] = 'some-model';
    reply = { content: [], stop_reason: 'max_tokens' };

    await expect(ask()).rejects.toThrow(/no text.*max_tokens/i);
  });
});
