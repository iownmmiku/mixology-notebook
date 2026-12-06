import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  budgetHistory, MAX_HISTORY_CHARS, MAX_HISTORY_MESSAGES, MAX_RECIPE_CONTEXT_CHARS,
  createStreamReader, postChatCompletion, testConnection, validateApiSettings,
} from '../src/api';
import type { ApiSettings, ChatMessage } from '../src/types';

const settings: ApiSettings = { endpoint: ' https://example.com/v1/chat/completions ', apiKey: ' test-only-key ', model: ' test-model ' };
const messages: ChatMessage[] = [{ role: 'user', content: '推荐一杯无酒精饮品' }];
async function withFetch(mock: typeof fetch, run: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = mock;
  try { await run(); } finally { globalThis.fetch = original; }
}

test('settings enforce TLS and trim values without making a request', () => {
  assert.equal(validateApiSettings(settings).apiKey, 'test-only-key');
  assert.equal(validateApiSettings(settings).model, 'test-model');
  assert.equal(validateApiSettings({ ...settings, endpoint: 'http://localhost:8080/chat' }).endpoint, 'http://localhost:8080/chat');
  for (const endpoint of ['http://example.com/chat', 'ftp://example.com', 'https://user:password@example.com/chat', 'https://example.com/chat#fragment']) {
    assert.throws(() => validateApiSettings({ ...settings, endpoint }));
  }
  assert.throws(() => validateApiSettings({ ...settings, apiKey: '' }), /请填写/);
});

test('chat payload has bounded history/context and blocks redirect forwarding', async () => {
  const history: ChatMessage[] = Array.from({ length: 40 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content: String(index).padEnd(1800, 'x') }));
  history.push({ role: 'user', content: '最新问题' });
  await withFetch(async (url, options) => {
    assert.equal(url, 'https://example.com/v1/chat/completions');
    assert.equal(options?.redirect, 'error');
    assert.equal((options?.headers as Record<string, string>).Authorization, 'Bearer test-only-key');
    assert.ok(options?.signal);
    const body = JSON.parse(options!.body as string);
    const submitted = body.messages.slice(1) as ChatMessage[];
    assert.ok(submitted.length <= MAX_HISTORY_MESSAGES);
    assert.ok(submitted.reduce((total, message) => total + message.content.length, 0) <= MAX_HISTORY_CHARS);
    assert.equal(submitted.at(-1)?.content, '最新问题');
    assert.ok(body.messages[0].content.length < MAX_RECIPE_CONTEXT_CHARS + 2400);
    return new Response(JSON.stringify({ choices: [{ message: { content: ' 测试回复 ' } }] }), { status: 200 });
  }, async () => {
    assert.equal(await postChatCompletion(settings, history, ['金酒'], 'r'.repeat(100000)), '测试回复');
  });
});

test('budget keeps latest question even if a single message exceeds the budget', () => {
  const result = budgetHistory([{ role: 'assistant', content: 'old' }, { role: 'user', content: 'x'.repeat(MAX_HISTORY_CHARS + 1000) }]);
  assert.equal(result.length, 1);
  assert.equal(result[0].role, 'user');
  assert.equal(result[0].content.length, MAX_HISTORY_CHARS);
});

test('API status errors explain authorization, rate limits, quota and model problems', async () => {
  for (const [status, data, expected] of [
    [401, { error: { message: 'invalid key test-only-key' } }, /API 密钥无效/],
    [429, { error: { message: 'too many requests' } }, /请求过于频繁/],
    [429, { error: { code: 'insufficient_quota', message: 'billing required' } }, /余额或额度不足/],
    [404, { error: { code: 'model_not_found', message: 'unknown model' } }, /模型不可用/],
    [503, { error: { message: 'temporarily unavailable' } }, /暂时异常/],
  ] as const) {
    await withFetch(async () => new Response(JSON.stringify(data), { status }), async () => {
      await assert.rejects(postChatCompletion(settings, messages, [], ''), (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, expected);
        assert.equal(error.message.includes('test-only-key'), false);
        return true;
      });
    });
  }
});

test('successful HTTP with empty or malformed response is not shown as success', async () => {
  for (const data of [{}, { choices: [{ message: { content: '   ' } }] }, { choices: [{ message: { content: 123 } }] }]) {
    await withFetch(async () => new Response(JSON.stringify(data), { status: 200 }), async () => {
      await assert.rejects(postChatCompletion(settings, messages, [], ''), /有效内容|空回复/);
      assert.equal((await testConnection(settings)).ok, false);
    });
  }
});

test('cancellation rejects immediately and aborts fetch while ignoring late results', async () => {
  const controller = new AbortController();
  let submittedSignal: AbortSignal | null | undefined;
  let finish: ((response: Response) => void) | undefined;
  await withFetch((_url, options) => {
    submittedSignal = options?.signal;
    return new Promise((resolve) => { finish = resolve; });
  }, async () => {
    const pending = postChatCompletion(settings, messages, [], '', controller.signal);
    controller.abort();
    await assert.rejects(pending, (error: unknown) => error instanceof Error && error.name === 'AbortError');
    assert.equal(submittedSignal?.aborted, true);
    finish?.(new Response(JSON.stringify({ choices: [{ message: { content: 'late response' } }] }), { status: 200 }));
  });
});

test('a signal aborted before submission avoids any network request', async () => {
  const controller = new AbortController();
  controller.abort();
  await withFetch(async () => { assert.fail('fetch must not run'); }, async () => {
    await assert.rejects(postChatCompletion(settings, messages, [], '', controller.signal), (error: unknown) => error instanceof Error && error.name === 'AbortError');
  });
});

test('connection test validates settings and successful model output using mocks only', async () => {
  let calls = 0;
  await withFetch(async () => {
    calls++;
    return new Response(JSON.stringify({ choices: [{ message: { content: '连接成功' } }] }), { status: 200 });
  }, async () => {
    assert.equal((await testConnection({ ...settings, apiKey: '' })).ok, false);
    assert.equal(calls, 0);
    assert.equal((await testConnection(settings)).ok, true);
    assert.equal(calls, 1);
  });
});

test('the desktop app sends chat through its main process with redirects refused', async () => {
  const sent: { url: string; method: string; redirect: string; body?: string; auth?: string }[] = [];
  const answers = [
    { ok: true, status: 200, body: JSON.stringify({ choices: [{ message: { content: '桌面端回复' } }] }) },
    { ok: false, error: 'network' },
    { ok: false, error: 'timeout' },
  ];
  (globalThis as { desktop?: unknown }).desktop = {
    request: async (options: { url: string; method: string; redirect: string; body?: string; headers: Record<string, string> }) => {
      sent.push({ url: options.url, method: options.method, redirect: options.redirect, body: options.body, auth: options.headers.Authorization });
      return answers.shift();
    },
  };
  try {
    await withFetch((async () => { throw new Error('the page should not fetch'); }) as typeof fetch, async () => {
      assert.equal(await postChatCompletion(settings, messages, [], ''), '桌面端回复');
      await assert.rejects(postChatCompletion(settings, messages, [], ''), /无法连接接口/);
      await assert.rejects(postChatCompletion(settings, messages, [], ''), /超时/);
    });
    assert.deepEqual(sent[0], {
      url: 'https://example.com/v1/chat/completions', method: 'POST', redirect: 'error',
      body: sent[0].body, auth: 'Bearer test-only-key',
    });
    assert.equal(JSON.parse(sent[0].body!).model, 'test-model');
  } finally {
    delete (globalThis as { desktop?: unknown }).desktop;
  }
});

const sse = (...events: unknown[]) =>
  events.map((event) => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`).join('');
const piece = (content: string) => ({ choices: [{ delta: { content } }] });

test('the stream reader joins delta pieces across chunk boundaries', () => {
  const seen: string[] = [];
  const reader = createStreamReader((text) => seen.push(text));
  const body = `: keep-alive\r\n\r\n${sse(piece('试试'), { choices: [{ delta: { role: 'assistant' } }] }, piece('**内格罗尼**'))}data: ${JSON.stringify(piece('。'))}`;
  for (let at = 0; at < body.length; at += 7) reader.push(body.slice(at, at + 7));
  assert.deepEqual(seen, ['试试', '试试**内格罗尼**']);
  reader.end();
  assert.equal(reader.text, '试试**内格罗尼**。');
  assert.deepEqual(seen.at(-1), '试试**内格罗尼**。');
  reader.push(sse('[DONE]', 'not json'));
  assert.equal(reader.text, '试试**内格罗尼**。');
  assert.equal(reader.error, undefined);
});

test('web chat streams the reply and reports the text so far', async () => {
  const bodies: Record<string, unknown>[] = [];
  const chunks = [sse(piece('第一句。')), sse(piece('第二句。'), '[DONE]')];
  await withFetch(async (_url, options) => {
    bodies.push(JSON.parse(String(options?.body)));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
  }, async () => {
    const seen: string[] = [];
    assert.equal(await postChatCompletion(settings, messages, [], '', undefined, (text) => seen.push(text)), '第一句。第二句。');
    assert.deepEqual(seen, ['第一句。', '第一句。第二句。']);
    assert.equal(bodies[0].stream, true);
    // Without a listener (and for the connection test) the request does not stream.
    await testConnection(settings).catch(() => undefined);
    assert.equal(bodies[1].stream, undefined);
  });
});

test('a provider that ignores or mislabels streaming still works', async () => {
  const replies = [
    new Response(JSON.stringify({ choices: [{ message: { content: '整段回复' } }] }), { status: 200, headers: { 'content-type': 'application/json' } }),
    new Response(sse(piece('标错'), piece('类型')), { status: 200, headers: { 'content-type': 'application/json' } }),
    new Response(sse('[DONE]'), { status: 200, headers: { 'content-type': 'text/event-stream' } }),
    new Response(sse(piece('半句'), { error: { message: 'quota gone for test-only-key', code: 'insufficient_quota' } }), { status: 200, headers: { 'content-type': 'text/event-stream' } }),
    new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401, headers: { 'content-type': 'application/json' } }),
  ];
  await withFetch(async () => replies.shift()!, async () => {
    const onText = () => undefined;
    assert.equal(await postChatCompletion(settings, messages, [], '', undefined, onText), '整段回复');
    assert.equal(await postChatCompletion(settings, messages, [], '', undefined, onText), '标错类型');
    await assert.rejects(postChatCompletion(settings, messages, [], '', undefined, onText), /空回复/);
    await assert.rejects(postChatCompletion(settings, messages, [], '', undefined, onText), (error: unknown) => {
      assert.match(String(error), /余额或额度不足/);
      assert.doesNotMatch(String(error), /test-only-key|HTTP 0/);
      return true;
    });
    await assert.rejects(postChatCompletion(settings, messages, [], '', undefined, onText), /HTTP 401/);
  });
});

test('the desktop app streams through its main process and can stop it', async () => {
  const cancelled: string[] = [];
  let release: (() => void) | undefined;
  (globalThis as { desktop?: unknown }).desktop = {
    request: async () => assert.fail('a streamed chat should not use request'),
    stream: (options: { body?: string }, onChunk: (text: string) => void) => {
      const prompt = JSON.parse(options.body!).messages.at(-1).content as string;
      if (prompt === '停下') {
        const done = new Promise((resolve) => { release = () => resolve({ ok: false, error: 'aborted' }); });
        return { done, cancel: () => { cancelled.push(prompt); release?.(); } };
      }
      assert.equal(JSON.parse(options.body!).stream, true);
      onChunk(sse(piece('桌面')).slice(0, 10));
      onChunk(sse(piece('桌面')).slice(10));
      onChunk(sse(piece('流式')));
      return { done: Promise.resolve({ ok: true, status: 200 }), cancel: () => cancelled.push(prompt) };
    },
  };
  try {
    await withFetch((async () => { throw new Error('the page should not fetch'); }) as typeof fetch, async () => {
      const seen: string[] = [];
      assert.equal(await postChatCompletion(settings, messages, [], '', undefined, (text) => seen.push(text)), '桌面流式');
      assert.deepEqual(seen, ['桌面', '桌面流式']);
      const controller = new AbortController();
      const pending = postChatCompletion(settings, [{ role: 'user', content: '停下' }], [], '', controller.signal, () => undefined);
      controller.abort();
      await assert.rejects(pending, (error: unknown) => error instanceof Error && error.name === 'AbortError');
      assert.deepEqual(cancelled, ['停下']);
    });
  } finally {
    delete (globalThis as { desktop?: unknown }).desktop;
  }
});
