export type LlmPart =
  | { text: string }
  | { functionCall: { name: string; args: Record<string, unknown>; id?: string } }
  | { functionResponse: { id?: string; name: string; response: unknown } };

export type LlmContent = { role: 'user' | 'model'; parts: LlmPart[] };

export type LlmTool = {
  name: string;
  description: string;
  parametersJsonSchema: Record<string, unknown>;
};

export type LlmResponse = {
  text: string;
  functionCalls: { name: string; args: Record<string, unknown>; id?: string }[];
  candidates: { content: LlmContent }[];
  usageMetadata: { candidatesTokenCount: number };
};

type OpenAiMessage = Record<string, unknown>;

class LlmHttpError extends Error {
  status: number;
  body: string;

  constructor(status: number, body: string) {
    super(body);
    this.name = 'LlmHttpError';
    this.status = status;
    this.body = body;
  }
}

function makeError(message: string, status: number): Error {
  const err = new Error(message);
  (err as { status?: number }).status = status;
  return err;
}

function toPublicError(err: LlmHttpError): Error {
  let message: string;
  if (err.status === 401 || err.status === 403) {
    message = 'Ошибка доступа к LLM API. Проверьте ключ ANyMODEL.';
  } else if (err.status === 429) {
    message =
      'Превышен лимит запросов LLM API. Повторите попытку через несколько секунд.';
  } else {
    message = `Ошибка LLM API (${err.status}): ${err.body.slice(0, 300)}`;
  }
  return makeError(message, err.status);
}

function buildMessages(
  contents: LlmContent[],
  systemInstruction?: string
): OpenAiMessage[] {
  const messages: OpenAiMessage[] = [];
  if (systemInstruction) {
    messages.push({ role: 'system', content: systemInstruction });
  }

  const callIdByName = new Map<string, string>();
  let callCounter = 0;

  for (const content of contents) {
    const role = content.role === 'model' ? 'assistant' : 'user';
    const texts: string[] = [];
    const toolCalls: OpenAiMessage[] = [];
    const toolResponses: OpenAiMessage[] = [];

    for (const part of content.parts) {
      if ('text' in part) {
        texts.push(part.text);
      } else if ('functionCall' in part) {
        const call = part.functionCall;
        const id = call.id || `call_${callCounter++}`;
        callIdByName.set(call.name, id);
        toolCalls.push({
          id,
          type: 'function',
          function: {
            name: call.name,
            arguments: JSON.stringify(call.args ?? {}),
          },
        });
      } else if ('functionResponse' in part) {
        const fr = part.functionResponse;
        const id = fr.id || callIdByName.get(fr.name) || 'call_0';
        toolResponses.push({
          role: 'tool',
          tool_call_id: id,
          content: JSON.stringify(fr.response ?? {}),
        });
      }
    }

    const textContent = texts.join('\n');

    if (role === 'assistant') {
      if (toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          content: textContent || null,
          tool_calls: toolCalls,
        });
      } else if (textContent) {
        messages.push({ role: 'assistant', content: textContent });
      }
    } else if (textContent) {
      messages.push({ role: 'user', content: textContent });
    }

    for (const toolResponse of toolResponses) {
      messages.push(toolResponse);
    }
  }

  return messages;
}

async function requestCompletion(body: Record<string, unknown>): Promise<any> {
  const apiKey = process.env.ANYMODEL_API_KEY;
  if (!apiKey) {
    throw makeError('ANYMODEL_API_KEY не настроен на сервере.', 500);
  }

  const baseUrl = (
    process.env.ANYMODEL_BASE_URL || 'https://anymodel.org/v1'
  ).replace(/\/+$/, '');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 180_000);

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      throw new LlmHttpError(res.status, raw);
    }

    return await res.json();
  } catch (err) {
    if (err instanceof LlmHttpError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new LlmHttpError(504, 'Превышено время ожидания ответа LLM API.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function extractText(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((chunk) => {
        if (typeof chunk === 'string') return chunk;
        if (chunk && typeof chunk === 'object' && 'text' in chunk) {
          return String((chunk as { text?: unknown }).text ?? '');
        }
        return '';
      })
      .join('');
  }
  return '';
}

function parseArgs(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string' || !raw.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function llmGenerate(args: {
  model: string;
  contents: LlmContent[];
  systemInstruction?: string;
  tools?: LlmTool[];
  jsonSchema?: Record<string, unknown>;
  thinking?: 'LOW' | 'MEDIUM' | 'HIGH';
}): Promise<LlmResponse> {
  const messages = buildMessages(args.contents, args.systemInstruction);

  const baseBody: Record<string, unknown> = {
    model: args.model,
    messages,
  };

  if (args.tools && args.tools.length > 0) {
    baseBody.tools = args.tools.map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parametersJsonSchema,
      },
    }));
  }

  if (args.jsonSchema) {
    baseBody.response_format = {
      type: 'json_schema',
      json_schema: {
        name: 'response',
        strict: false,
        schema: args.jsonSchema,
      },
    };
  }

  // reasoning_effort не передаём: pg/gpt-6-luna отвечает дольше 100 с и шлюз рвёт соединение

  let data: any;
  try {
    data = await requestCompletion(baseBody);
  } catch (err) {
    const canFallback =
      err instanceof LlmHttpError &&
      err.status === 400 &&
      (Boolean(args.jsonSchema) || Boolean(args.thinking));

    if (!canFallback) {
      throw err instanceof LlmHttpError ? toPublicError(err) : err;
    }

    const retryBody: Record<string, unknown> = { ...baseBody };
    delete retryBody.response_format;
    delete retryBody.reasoning_effort;

    if (args.jsonSchema) {
      const schemaHint = `Отвечай строго валидным JSON по схеме: ${JSON.stringify(
        args.jsonSchema
      )}`;
      const retryMessages = [...messages];
      if (retryMessages[0]?.role === 'system') {
        retryMessages[0] = {
          role: 'system',
          content: `${String(retryMessages[0].content)}\n\n${schemaHint}`,
        };
      } else {
        retryMessages.unshift({ role: 'system', content: schemaHint });
      }
      retryBody.messages = retryMessages;
    }

    try {
      data = await requestCompletion(retryBody);
    } catch (retryErr) {
      throw retryErr instanceof LlmHttpError
        ? toPublicError(retryErr)
        : retryErr;
    }
  }

  const choice = data?.choices?.[0] ?? {};
  const message = choice.message ?? {};
  const text = extractText(message.content);

  const functionCalls = Array.isArray(message.tool_calls)
    ? message.tool_calls.map((toolCall: any) => ({
        name: String(toolCall?.function?.name ?? ''),
        args: parseArgs(toolCall?.function?.arguments),
        id: typeof toolCall?.id === 'string' ? toolCall.id : undefined,
      }))
    : [];

  const parts: LlmPart[] = [];
  if (text) {
    parts.push({ text });
  }
  for (const functionCall of functionCalls) {
    parts.push({ functionCall });
  }

  return {
    text,
    functionCalls,
    candidates: [{ content: { role: 'model', parts } }],
    usageMetadata: {
      candidatesTokenCount: Number(data?.usage?.completion_tokens ?? 0),
    },
  };
}
