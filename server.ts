import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  Content,
  FunctionDeclaration,
  GoogleGenAI,
  Part,
  ThinkingLevel,
  Type,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '5mb' }));

const MODEL_FAST = 'gemini-4-hydrogen';
const MODEL_REASONING = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY не настроен на сервере. Проверьте Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('GEMINI_API_KEY')) {
    return { status: 500, message: msg };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Ошибка доступа к Gemini API. Проверьте ключ в Settings > Secrets.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Превышен лимит запросов Gemini API. Повторите попытку через несколько секунд.',
    };
  }
  return { status: 500, message: `Ошибка Gemini API: ${msg}` };
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('500') || msg.includes('429');
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastError;
}

// ============================================================================
// 1. AI-SELLER ENDPOINT (with Real Gemini Function Calling / CRM Tools)
// ============================================================================

const sellerTools: FunctionDeclaration[] = [
  {
    name: 'updateDealStage',
    description:
      'Обновить этап сделки клиента в CRM-воронке, когда диалог переходит на следующий шаг (например: квалификация, подбор продукта, отработка возражений, отправка оффера, согласие на оплату или отказ).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        stage: {
          type: Type.STRING,
          description:
            'Новый этап воронки: new | qualification | consultation | objections | offer | won | lost | sleeping',
        },
        reason: {
          type: Type.STRING,
          description: 'Короткое пояснение для лога CRM, почему сделка переведена на этот этап.',
        },
      },
      required: ['stage', 'reason'],
    },
  },
  {
    name: 'updateLeadProfile',
    description:
      'Зафиксировать в карточке CRM выявленные потребности клиента, теги, рекомендованные продукты из каталога, ориентировочную сумму сделки (в рублях), сегмент и обновленное краткое саммари диалога.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        needs: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Список выявленных потребностей или задач клиента.',
        },
        tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Короткие теги для сегментации (например: Севастополь, Косметика, Оптом).',
        },
        recommendedProducts: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Названия рекомендованных или выбранных клиентом продуктов строго из каталога.',
        },
        amount: {
          type: Type.NUMBER,
          description: 'Расчетная сумма сделки в рублях на основе цен из каталога.',
        },
        segment: {
          type: Type.STRING,
          description: 'Сегмент клиента (например: Розница, Обучение, B2B / Клиника, Косметика).',
        },
        summary: {
          type: Type.STRING,
          description: 'Краткое 1-2 предложения саммари текущей ситуации клиента для CRM.',
        },
      },
      required: ['summary'],
    },
  },
  {
    name: 'escalateToHuman',
    description:
      'Передать диалог живому менеджеру, если сработал триггер эскалации: клиент просит человека, жалуется/оформляет претензию, запрашивает нестандартный опт/скидку/отсрочку, или задает сложный медицинский вопрос вне базы знаний.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description: 'Четкая причина передачи диалога менеджеру.',
        },
        urgency: {
          type: Type.STRING,
          description: 'Срочность: high | normal',
        },
      },
      required: ['reason'],
    },
  },
];

interface ExecutedToolAction {
  name: 'updateDealStage' | 'updateLeadProfile' | 'escalateToHuman';
  args: Record<string, unknown>;
}

app.post('/api/ai/seller', async (req: Request, res: Response) => {
  try {
    const { workspace, products, knowledgeBase, referenceAnswers, deal, clientMessage } = req.body;
    if (!workspace || !deal || !clientMessage) {
      res.status(400).json({ error: 'Недостаточно данных для генерации ответа AI-продавца.' });
      return;
    }

    const ai = getAiClient();

    const activeArticles = (knowledgeBase || []).filter(
      (a: { showToAi: boolean }) => a.showToAi
    );
    const kbContext = activeArticles
      .map(
        (a: { order: number; title: string; content: string; alwaysInPrompt: boolean }) =>
          `### [${a.order}] ${a.title}${a.alwaysInPrompt ? ' (ПРИОРИТЕТНЫЙ РЕГЛАМЕНТ)' : ''}\n${a.content}`
      )
      .join('\n\n');

    const catalogContext = (products || [])
      .map(
        (p: {
          name: string;
          category: string;
          price: number;
          format?: string;
          description: string;
          indications?: string;
          contraindications?: string;
        }) =>
          `- ${p.name} (${p.category}${p.format ? `, ${p.format}` : ''}) — ${p.price} ₽.\n  Описание: ${p.description}${p.indications ? `\n  Показания/польза: ${p.indications}` : ''}${p.contraindications ? `\n  Противопоказания/ограничения: ${p.contraindications}` : ''}`
      )
      .join('\n');

    const refsContext = (referenceAnswers || [])
      .slice(0, 8)
      .map(
        (r: { question: string; idealAnswer: string }) =>
          `Вопрос клиента: "${r.question}"\nЭталонный ответ: "${r.idealAnswer}"`
      )
      .join('\n---\n');

    const systemInstruction = `Ты — ${workspace.aiAgentName || 'Василиса'}, AI-продавец-консультант компании "${workspace.businessName}" (ниша: ${workspace.niche}).

ТВОЯ ГЛАВНАЯ ЗАДАЧА:
Вести деликатные, эмпатичные консультационные продажи в Telegram/веб-чате, выявлять потребности без ощущения допроса, подбирать продукты строго из каталога, мягко снимать страхи и возражения, и аккуратно вести клиента к следующему целевому шагу (оформлению заказа, подбору курса, оплате).

TONE OF VOICE И ПРАВИЛА ОБЩЕНИЯ:
${workspace.toneOfVoice}

ЗАПРЕЩЕННЫЕ ФОРМУЛИРОВКИ (НИКОГДА НЕ ИСПОЛЬЗУЙ):
${(workspace.forbiddenPhrases || []).map((p: string) => `- ${p}`).join('\n') || '- Нет жестких запретов, но избегай давления и медицинских гарантий.'}

ТРИГГЕРЫ ЭСКАЛАЦИИ НА ЖИВОГО МЕНЕДЖЕРА (вызывай инструмент escalateToHuman):
${(workspace.escalationRules || []).map((r: string) => `- ${r}`).join('\n')}

КАТАЛОГ ПРОДУКТОВ И ЦЕНЫ (СТРОГО НЕ ВЫДУМЫВАЙ ЦЕНЫ И СВОЙСТВА):
${catalogContext}

БАЗА ЗНАНИЙ КОМПАНИИ:
${kbContext}

${refsContext ? `ЭТАЛОННЫЕ ПРИМЕРЫ ОТВЕТОВ (ОРИЕНТИРУЙСЯ НА ЭТОТ СТИЛЬ):\n${refsContext}\n` : ''}
ТЕКУЩАЯ КАРТОЧКА СДЕЛКИ В CRM:
- Клиент: ${deal.clientName}
- Текущий этап воронки: ${deal.stage}
- Сегмент: ${deal.segment || 'Не определен'}
- Выявленные потребности: ${(deal.needs || []).join(', ') || 'Пока не выявлены'}
- Подобранные продукты: ${(deal.recommendedProducts || []).join(', ') || 'Пока нет'}
- Текущая сумма сделки: ${deal.amount || 0} ₽

ИНСТРУКЦИЯ ПО ИНСТРУМЕНТАМ CRM:
1. Если в ходе сообщения клиента сделка продвинулась (например, клиент назвал задачу -> qualification; просит подобрать продукт -> consultation; сомневается по цене/страху -> objections; готов к расчету/оформлению -> offer; подтверждает заказ/оплату -> won; прямо отказывается -> lost), ОБЯЗАТЕЛЬНО вызови updateDealStage.
2. Если клиент назвал город, цель, количество, интерес к продукту или ты подобрал(а) конкретные позиции из каталога — вызови updateLeadProfile с точной суммой по ценам из каталога, тегами, потребностями и кратким саммари.
3. Если сработал триггер эскалации (жалоба, претензия, запрос нестандартного опта/отсрочки, прямой запрос живого менеджера) — ОБЯЗАТЕЛЬНО вызови escalateToHuman и вежливо напиши клиенту, что уже передаешь диалог профильному специалисту.
4. Отвечай живо, по-человечески, структурированно, не слишком длинно (2–5 предложений или аккуратный короткий список), строго по-русски. Не выдумывай факты, которых нет в базе знаний.`;

    const recentMessages = (deal.messages || [])
      .filter((m: { sender: string }) => m.sender !== 'system')
      .slice(-14);

    const contents: Content[] = recentMessages.map((m: { sender: string; text: string }) => ({
      role: m.sender === 'client' ? 'user' : 'model',
      parts: [{ text: m.text }],
    }));

    // Ensure the latest client message is at the end
    const lastMsg = recentMessages[recentMessages.length - 1];
    if (!lastMsg || lastMsg.sender !== 'client' || lastMsg.text !== clientMessage) {
      contents.push({
        role: 'user',
        parts: [{ text: clientMessage }],
      });
    }

    const toolActions: ExecutedToolAction[] = [];
    let totalOutputTokens = 0;
    let replyText = '';

    const response1 = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_FAST,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ functionDeclarations: sellerTools }],
        },
      })
    );

    totalOutputTokens += response1.usageMetadata?.candidatesTokenCount ?? 0;

    const firstCalls = response1.functionCalls;
    if (firstCalls && firstCalls.length > 0) {
      const fnResponses: Part[] = [];
      for (const call of firstCalls) {
        const name = call.name as ExecutedToolAction['name'];
        const args = (call.args || {}) as Record<string, unknown>;
        toolActions.push({ name, args });
        fnResponses.push({
          functionResponse: {
            id: call.id,
            name: call.name ?? '',
            response: {
              ok: true,
              status: 'CRM успешно обновлена',
              appliedArgs: args,
            },
          },
        });
      }

      const candidateContent = response1.candidates?.[0]?.content;
      if (candidateContent) {
        const followUpContents: Content[] = [
          ...contents,
          candidateContent,
          { role: 'user', parts: fnResponses },
        ];

        const response2 = await withRetry(() =>
          ai.models.generateContent({
            model: MODEL_FAST,
            contents: followUpContents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              tools: [{ functionDeclarations: sellerTools }],
            },
          })
        );
        totalOutputTokens += response2.usageMetadata?.candidatesTokenCount ?? 0;
        replyText = (response2.text || '').trim();
      } else {
        replyText = (response1.text || '').trim();
      }
    } else {
      replyText = (response1.text || '').trim();
    }

    if (!replyText) {
      replyText =
        'Благодарю за сообщение! Я зафиксировала детали в вашей карточке и готова подсказать следующий шаг. Подскажите, пожалуйста, что для вас сейчас наиболее важно уточнить?';
    }

    res.json({
      replyText,
      toolActions,
      tokensUsed: totalOutputTokens || Math.ceil(replyText.length / 3),
      model: MODEL_FAST,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ============================================================================
// 2. AI FOLLOW-UP MESSAGE GENERATOR (for returning quiet leads)
// ============================================================================

app.post('/api/ai/followup', async (req: Request, res: Response) => {
  try {
    const { workspace, products, deal } = req.body;
    if (!workspace || !deal) {
      res.status(400).json({ error: 'Недостаточно данных для генерации follow-up.' });
      return;
    }

    const ai = getAiClient();
    const transcript = (deal.messages || [])
      .filter((m: { sender: string }) => m.sender !== 'system')
      .slice(-10)
      .map((m: { sender: string; text: string }) => `${m.sender === 'client' ? 'Клиент' : 'Компания'}: ${m.text}`)
      .join('\n');

    const prompt = `Компания: ${workspace.businessName} (${workspace.niche}).
Tone of Voice: ${workspace.toneOfVoice}.
Клиент: ${deal.clientName}, текущий этап: ${deal.stage}, интересы: ${(deal.recommendedProducts || []).join(', ') || deal.summary}.
Каталог: ${(products || []).map((p: { name: string; price: number }) => `${p.name} (${p.price} ₽)`).join('; ')}.

Последняя переписка:
${transcript}

Задача: напиши ОДНО деликатное, ненавязчивое контекстное follow-up сообщение для Telegram, чтобы мягко вернуть клиента в диалог (без шаблонного "ну что вы надумали?" и без давления). Максимум 3–4 предложения. Верни только текст сообщения.`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_FAST,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    res.json({
      message: (response.text || '').trim(),
      tokensUsed: response.usageMetadata?.candidatesTokenCount ?? 0,
      model: MODEL_FAST,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ============================================================================
// 3. AI-ROP ENDPOINT (Funnel Analytics & Script Optimization)
// ============================================================================

app.post('/api/ai/rop-audit', async (req: Request, res: Response) => {
  try {
    const { workspace, deals, knowledgeBase, products } = req.body;
    if (!workspace || !deals) {
      res.status(400).json({ error: 'Недостаточно данных для аудита воронки.' });
      return;
    }

    const ai = getAiClient();

    const dealsDigest = deals.map((d: any) => ({
      id: d.id,
      clientName: d.clientName,
      stage: d.stage,
      assignedTo: d.assignedTo,
      needsEscalation: d.needsEscalation,
      escalationReason: d.escalationReason,
      amount: d.amount,
      segment: d.segment,
      lossReason: d.lossReason,
      summary: d.summary,
      qaScore: d.qaReport?.score,
      lastMessages: (d.messages || [])
        .filter((m: any) => m.sender !== 'system')
        .slice(-4)
        .map((m: any) => `${m.sender}: ${m.text}`),
    }));

    const kbDigest = (knowledgeBase || []).map((k: any) => ({
      id: k.id,
      title: k.title,
      category: k.category,
      excerpt: k.content.slice(0, 320),
    }));

    const prompt = `Ты — опытный AI-РОП (Руководитель отдела продаж) для B2B SaaS-платформы.
Проведи глубокий аудит воронки продаж компании "${workspace.businessName}" (${workspace.niche}).

Каталог продуктов:
${(products || []).map((p: any) => `- ${p.name}: ${p.price} ₽`).join('\n')}

Текущая База Знаний (ID и разделы):
${JSON.stringify(kbDigest, null, 2)}

Срез всех сделок и фрагменты последних сообщений:
${JSON.stringify(dealsDigest, null, 2)}

Проанализируй:
1. Где в воронке наибольший отвал и зависания (bottlenecks).
2. Какие конкретные лиды рискуют быть потеряны прямо сейчас (lostLeadsAlert — укажи их реальные dealId и clientName из данных).
3. Какие конкретные правки нужно внести в Базу Знаний и скрипты продаж (scriptRecommendations — привяжи каждую правку к реальному targetArticleId и targetArticleTitle из списка Базы Знаний, чтобы собственник мог применить правку одной кнопкой).

Отвечай строго на русском языке, конкретно, с цифрами и практическими формулировками.`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_REASONING,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: {
                type: Type.STRING,
                description: 'Краткий вывод AI-РОПа по состоянию воронки (2-3 предложения).',
              },
              conversionForecast: {
                type: Type.STRING,
                description: 'Оценка потенциала роста конверсии и выручки после устранения узких мест.',
              },
              bottlenecks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    stage: { type: Type.STRING },
                    severity: { type: Type.STRING, description: 'high | medium | low' },
                    dropoffDescription: { type: Type.STRING },
                    rootCause: { type: Type.STRING },
                    actionPlan: { type: Type.STRING },
                  },
                  required: ['stage', 'severity', 'dropoffDescription', 'rootCause', 'actionPlan'],
                },
              },
              lostLeadsAlert: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dealId: { type: Type.STRING },
                    clientName: { type: Type.STRING },
                    stage: { type: Type.STRING },
                    riskReason: { type: Type.STRING },
                    recommendedNextStep: { type: Type.STRING },
                  },
                  required: ['dealId', 'clientName', 'stage', 'riskReason', 'recommendedNextStep'],
                },
              },
              scriptRecommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    targetArticleId: { type: Type.STRING },
                    targetArticleTitle: { type: Type.STRING },
                    issueDetected: { type: Type.STRING },
                    proposedRule: {
                      type: Type.STRING,
                      description: 'Готовый текст правила/скрипта для добавления в базу знаний.',
                    },
                    expectedImpact: { type: Type.STRING },
                  },
                  required: [
                    'id',
                    'targetArticleId',
                    'targetArticleTitle',
                    'issueDetected',
                    'proposedRule',
                    'expectedImpact',
                  ],
                },
              },
            },
            required: [
              'executiveSummary',
              'conversionForecast',
              'bottlenecks',
              'lostLeadsAlert',
              'scriptRecommendations',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text || '{}').trim());
    res.json({
      report: {
        ...parsed,
        generatedAt: new Date().toISOString(),
      },
      tokensUsed: response.usageMetadata?.candidatesTokenCount ?? 0,
      model: MODEL_REASONING,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ============================================================================
// 4. AI-QA (ОКК) ENDPOINT (Unified Audit for Human Managers & AI Sellers)
// ============================================================================

app.post('/api/ai/qa-audit', async (req: Request, res: Response) => {
  try {
    const { workspace, deal, knowledgeBase, products, checklist } = req.body;
    if (!workspace || !deal) {
      res.status(400).json({ error: 'Недостаточно данных для аудита ОКК.' });
      return;
    }

    const ai = getAiClient();

    const evaluatedRole: 'ai' | 'human' = deal.messages.some(
      (m: any) => m.sender === 'manager'
    )
      ? 'human'
      : 'ai';

    const transcript = (deal.messages || [])
      .filter((m: any) => m.sender !== 'system')
      .map(
        (m: any) =>
          `[${m.timestamp}] ${
            m.sender === 'client'
              ? `Клиент (${deal.clientName})`
              : m.sender === 'manager'
              ? `Менеджер (${deal.managerName || 'Отдел продаж'})`
              : `AI-продавец (${workspace.aiAgentName})`
          }: ${m.text}`
      )
      .join('\n');

    const activeChecklist = (checklist || [])
      .filter((c: any) => c.enabled)
      .map((c: any) => `- ${c.name} (вес ${c.weight}%): ${c.description}`)
      .join('\n');

    const kbSummary = (knowledgeBase || [])
      .filter((k: any) => k.showToAi)
      .map((k: any) => `[${k.title}]: ${k.content.slice(0, 450)}`)
      .join('\n');

    const prompt = `Ты — строгий, объективный AI-контролер качества отдела продаж (ОКК) компании "${workspace.businessName}" (${workspace.niche}).
Оцени следующий диалог, который вел: ${evaluatedRole === 'human' ? 'ЖИВОЙ МЕНЕДЖЕР' : 'AI-ПРОДАВЕЦ'}.

Tone of Voice и стандарты компании:
${workspace.toneOfVoice}

Запрещенные формулировки:
${(workspace.forbiddenPhrases || []).join('; ')}

Чек-лист стандартов оценки (оцени КАЖДЫЙ пункт от 0 до 100):
${activeChecklist}

Каталог и цены:
${(products || []).map((p: any) => `- ${p.name}: ${p.price} ₽ (${p.contraindications ? `Противопоказания: ${p.contraindications}` : 'без спец. ограничений'})`).join('\n')}

Ключевые факты из Базы Знаний:
${kbSummary}

ПОЛНЫЙ ЛОГ ДИАЛОГА (Этап CRM: ${deal.stage}, Клиент: ${deal.clientName}):
${transcript}

Инструкции:
1. Будь внимателен к реальным ошибкам: сухой тон, отсутствие эмпатии, неотработанные возражения, пропущенная квалификация/противопоказания, неточности по прайсу или доставке, отсутствие целевого шага или допродажи.
2. В массиве mistakes приводи ТОЧНЫЕ цитаты из сообщений менеджера/AI (quote), пояснение проблемы (issue) и идеальную деликатную замену (betterAlternative).
3. Если диалог проведен качественно — поставь высокий балл (85–96), но всё равно дай 2–3 конструктивные точки роста (growthPoints).
4. Отвечай строго на русском языке.`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_REASONING,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              score: {
                type: Type.INTEGER,
                description: 'Итоговая оценка от 0 до 100.',
              },
              summary: {
                type: Type.STRING,
                description: 'Краткий вердикт ОКК по диалогу (2 предложения).',
              },
              criteria: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    score: { type: Type.INTEGER },
                    comment: { type: Type.STRING },
                  },
                  required: ['name', 'score', 'comment'],
                },
              },
              mistakes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    quote: { type: Type.STRING },
                    issue: { type: Type.STRING },
                    betterAlternative: { type: Type.STRING },
                  },
                  required: ['quote', 'issue', 'betterAlternative'],
                },
              },
              growthPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['score', 'summary', 'criteria', 'mistakes', 'growthPoints'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text || '{}').trim());
    res.json({
      qaReport: {
        ...parsed,
        evaluatedRole,
        evaluatedAt: new Date().toISOString(),
      },
      tokensUsed: response.usageMetadata?.candidatesTokenCount ?? 0,
      model: MODEL_REASONING,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ============================================================================
// 5. AI-MARKETER (AUTOFUNNELS & REACTIVATION) ENDPOINT
// ============================================================================

app.post('/api/ai/autofunnel', async (req: Request, res: Response) => {
  try {
    const { workspace, segmentName, segmentDescription, sampleDeals, products, goal } = req.body;
    if (!workspace || !segmentName) {
      res.status(400).json({ error: 'Выберите сегмент базы для генерации автоворонки.' });
      return;
    }

    const ai = getAiClient();

    const prompt = `Ты — AI-маркетолог и архитектор автоворонок для нишевого B2C/B2B бизнеса "${workspace.businessName}" (${workspace.niche}).
Tone of Voice: ${workspace.toneOfVoice}.

Выбранный сегмент клиентской базы: "${segmentName}"
Описание сегмента: ${segmentDescription || 'Клиенты из CRM'}
Цель кампании: ${goal || 'Мягкая реактивация и возврат к покупке / допродаже'}

Примеры сделок из этого сегмента:
${JSON.stringify(
  (sampleDeals || []).map((d: any) => ({
    clientName: d.clientName,
    stage: d.stage,
    summary: d.summary,
    lossReason: d.lossReason,
    recommendedProducts: d.recommendedProducts,
  })),
  null,
  2
)}

Каталог продуктов:
${(products || []).map((p: any) => `- ${p.name} (${p.price} ₽): ${p.description}`).join('\n')}

Спроектируй полную деликатную автоворонку (без агрессивного спама):
1. segmentInsight — психологический инсайт сегмента (почему они остановились и что поможет вернуть доверие).
2. strategyName — понятное название стратегии.
3. leadMagnet — полезный лид-магнит (гайды, памятка, мини-разбор, методичка) под специфику бизнеса.
4. offer — персональное спецпредложение/оффер с опорой на конкретные продукты каталога.
5. messageSequence — цепочка ровно из 4 сообщений (День 1, День 3, День 7, День 12) с реальными готовыми текстами для Telegram, переменными вроде {Имя}, заботливым тоном и мягким призывом к ответу.

Отвечай строго на русском языке.`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_FAST,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              segmentInsight: { type: Type.STRING },
              strategyName: { type: Type.STRING },
              leadMagnet: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  format: { type: Type.STRING },
                  description: { type: Type.STRING },
                },
                required: ['title', 'format', 'description'],
              },
              offer: {
                type: Type.OBJECT,
                properties: {
                  headline: { type: Type.STRING },
                  valueProposition: { type: Type.STRING },
                  urgencyNote: { type: Type.STRING },
                  targetProducts: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['headline', 'valueProposition', 'urgencyNote', 'targetProducts'],
              },
              messageSequence: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    dayOffset: { type: Type.INTEGER },
                    dayLabel: { type: Type.STRING },
                    channel: { type: Type.STRING, description: 'telegram | email | web' },
                    goal: { type: Type.STRING },
                    subject: { type: Type.STRING },
                    text: { type: Type.STRING },
                  },
                  required: ['id', 'dayOffset', 'dayLabel', 'channel', 'goal', 'subject', 'text'],
                },
              },
            },
            required: ['segmentInsight', 'strategyName', 'leadMagnet', 'offer', 'messageSequence'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text || '{}').trim());
    res.json({
      campaign: parsed,
      tokensUsed: response.usageMetadata?.candidatesTokenCount ?? 0,
      model: MODEL_FAST,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVER
// ============================================================================

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
