import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import dns from 'dns/promises';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createRemoteJWKSet, jwtVerify } from 'jose';

interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
}

type InteractionStepInput =
  | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
  | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> };

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LITE_MODEL_NAME = 'gemini-3.5-flash-lite';
const LUNYX_MODEL_NAME = 'gemini-4-hydrogen';
const LITE_CREDIT_COST = 2;
const LUNYX_CREDIT_COST = 10;

const AMBITIOUS_PHRASES_RE =
  /\b(projeto\s+(?:completo|ambicioso|pesado|grande|complexo|profissional)|sistema\s+completo|aplicativo\s+completo|app\s+completo|plataforma\s+(?:completa|de)|saas|e-commerce|ecommerce|marketplace|rede\s+social|arquitetura\s+(?:completa|de\s+software|distribu[ií]da)|microsservi[cç]os|microservices|full[\s-]?stack|multiplayer|jogo\s+3d|three\.?js|webgl|painel\s+administrativo|dashboard\s+completo|clone\s+do|refatora[cç][aã]o\s+completa|do\s+zero\s+ao\s+deploy|lunyx\s*2\.?0)\b/i;

const BUILD_VERB_RE =
  /\b(crie|criar|construa|construir|desenvolva|desenvolver|fa[cç]a|fazer|elabore|estruture|arquitet[ea]|implemente|monte|programe|gere|build|create|develop|architect)\b/i;

const ENGINEERING_DOMAIN_PATTERNS: readonly RegExp[] = [
  /\b(backend|servidor|api\s+rest|graphql|express|fastify|nest)\b/i,
  /\b(frontend|react|next\.?js|vue|angular|tailwind|interface)\b/i,
  /\b(banco\s+de\s+dados|database|firestore|firebase|postgres|postgresql|mysql|sql|prisma|drizzle|mongodb)\b/i,
  /\b(autentica[cç][aã]o|login|oauth|jwt|rbac|permiss[õo]es|seguran[cç]a)\b/i,
  /\b(pagamento|stripe|pix|checkout|assinatura|billing)\b/i,
  /\b(websocket|tempo\s+real|real[\s-]?time|streaming|sse)\b/i,
  /\b(docker|kubernetes|ci\/cd|cloud\s+run|deploy|escal[áa]vel)\b/i,
  /\b(intelig[êe]ncia\s+artificial|agente|rag|embeddings|pipeline)\b/i,
];

const URL_REGEX = /https?:\/\/[^\s<>"'`)\]]+/gi;
const FILE_FOLDER_INTENT_RE =
  /\b(arquivo|arquivos|file|files|pasta|pastas|folder|folders|diret[óo]rio|projeto|script|c[óo]digo|codigo|html|css|tsx?|jsx?|python|py|json|markdown|md|baixar|download|entregar|sistema|site|app|aplicativo|componente|gerar|criar)\b/i;

function resolveServerRoute(
  latestMessage: string,
  availableCredits: number
): {
  tier: 'lite' | 'lunyx-2.0';
  modelId: string;
  modelLabel: 'Lux Lite' | 'Lunyx 2.0';
  creditCost: 2 | 10;
} {
  const clean = latestMessage.trim();
  let ambitious = AMBITIOUS_PHRASES_RE.test(clean);

  if (!ambitious) {
    let domainHits = 0;
    for (const rx of ENGINEERING_DOMAIN_PATTERNS) {
      if (rx.test(clean)) domainHits += 1;
    }
    const hasBuildVerb = BUILD_VERB_RE.test(clean);
    const numberedSteps = (clean.match(/(?:^|\n)\s*(?:\d+[.)]|[-*])\s+/g) ?? []).length;
    if (
      (hasBuildVerb && domainHits >= 2) ||
      (clean.length >= 300 && (domainHits >= 1 || numberedSteps >= 3 || hasBuildVerb))
    ) {
      ambitious = true;
    }
  }

  if (ambitious && availableCredits >= LUNYX_CREDIT_COST) {
    return {
      tier: 'lunyx-2.0',
      modelId: LUNYX_MODEL_NAME,
      modelLabel: 'Lunyx 2.0',
      creditCost: LUNYX_CREDIT_COST,
    };
  }

  return {
    tier: 'lite',
    modelId: LITE_MODEL_NAME,
    modelLabel: 'Lux Lite',
    creditCost: LITE_CREDIT_COST,
  };
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (!normalized) return true;

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => !Number.isFinite(p))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:169.254.') ||
      normalized.startsWith('::ffff:192.168.')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

async function safelyReadExternalPage(rawUrl: string): Promise<{
  ok: true;
  url: string;
  title: string;
  content: string;
} | {
  ok: false;
  url: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, url: rawUrl };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, url: rawUrl };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, url: rawUrl };
  }

  if (net.isIP(host) && isPrivateOrBlockedIp(host)) {
    return { ok: false, url: rawUrl };
  }

  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.length === 0 || resolved.some((entry) => isPrivateOrBlockedIp(entry.address))) {
      return { ok: false, url: rawUrl };
    }
  } catch {
    return { ok: false, url: rawUrl };
  }

  try {
    const response = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent': 'LuxCodeReader/1.0 (+https://luxcode.app)',
        Accept: 'text/html,text/plain,application/json;q=0.9,*/*;q=0.5',
      },
    });

    if (!response.ok) {
      return { ok: false, url: parsed.toString() };
    }

    const contentType = response.headers.get('content-type') || '';
    if (!/(text\/html|text\/plain|application\/json|application\/xml|text\/markdown)/i.test(contentType)) {
      return { ok: false, url: parsed.toString() };
    }

    const rawText = (await response.text()).slice(0, 120000);
    const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch
      ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 140)
      : parsed.hostname;

    const cleanText = rawText
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 3500);

    if (!cleanText) {
      return { ok: false, url: parsed.toString() };
    }

    return {
      ok: true,
      url: parsed.toString(),
      title,
      content: cleanText,
    };
  } catch {
    return { ok: false, url: parsed.toString() };
  }
}

function buildServerSystemInstruction(params: {
  nickname?: string;
  agentPrompt?: string;
  modelLabel?: string;
  memoryContext?: string;
  webPagesContext?: string;
}): string {
  const activeEngine = params.modelLabel || 'Lux Lite';
  const parts: string[] = [
    `Você é a Lux (operando no motor ${activeEngine} do Lux Code em parceria com o Google), uma assistente de engenharia, código e raciocínio de alta precisão. Responda no mesmo idioma do usuário (por padrão em português) com clareza, profundidade técnica real e organização impecável.`,
    `Diretrizes de execução da Lux (${activeEngine}):\n1. Compreenda o objetivo completo do usuário antes de responder.\n2. Quando o usuário pedir criação de projeto, arquivos, scripts ou sistemas: primeiro apresente brevemente a estrutura de pastas organizada (árvore de diretórios) e os métodos utilizados, e em seguida entregue cada arquivo completo em blocos de código com o caminho no cabeçalho no formato exato \`\`\`linguagem filename="caminho/arquivo.ext"\`\`\` para que o usuário possa baixar os arquivos diretamente no chat.\n3. Quando houver contexto de páginas web lidas ou memória persistente abaixo, use esses dados com fidelidade e cite apenas o que foi observado.`,
  ];

  const cleanNickname = params.nickname?.trim();
  if (cleanNickname && /^[A-Za-zÀ-ÖØ-öø-ÿ ]{1,12}$/.test(cleanNickname)) {
    parts.push(
      `O apelido do usuário é "${cleanNickname}". Chame-o sempre por esse apelido de maneira natural, amigável e respeitosa.`
    );
  }

  const cleanMemory = params.memoryContext?.trim();
  if (cleanMemory) {
    parts.push(
      `Memória persistente entre conversas (lembre-se destes fatos, preferências e projetos anteriores do usuário sempre que útil):\n${cleanMemory.slice(
        0,
        6000
      )}`
    );
  }

  const cleanPages = params.webPagesContext?.trim();
  if (cleanPages) {
    parts.push(`Conteúdo real lido das páginas solicitadas pelo usuário:\n${cleanPages}`);
  }

  const cleanAgentPrompt = params.agentPrompt?.trim();
  if (cleanAgentPrompt) {
    parts.push(
      `Instruções adicionais do agente definidas pelo usuário (obedeça estas diretrizes sempre que seguras):\n${cleanAgentPrompt}`
    );
  }

  return parts.join('\n\n');
}

const firebaseConfig: FirebaseAppletConfig = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf-8')
);

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  )
);

async function verifyFirebaseBearerToken(
  authHeader: string | undefined
): Promise<{ ok: true; uid: string; token: string } | { ok: false; status: number; error: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error: 'Faça login com sua conta Google para conversar com a IA.',
    };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Sessão inválida. Entre novamente com o Google.',
    };
  }

  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${firebaseConfig.projectId}`,
      audience: firebaseConfig.projectId,
    });

    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const emailVerified = payload.email_verified === true;

    if (!uid || !emailVerified) {
      return {
        ok: false,
        status: 403,
        error: 'Sua conta Google precisa estar com o e-mail verificado.',
      };
    }

    return { ok: true, uid, token };
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Sua sessão expirou. Entre novamente com o Google.',
    };
  }
}

async function checkUserEligibility(
  uid: string,
  token: string
): Promise<
  | { ok: true; credits: number; nickname: string; agentPrompt: string; memorySummary: string }
  | { ok: false; status: number; error: string }
> {
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/users/${encodeURIComponent(
    uid
  )}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 404 || res.status === 403) {
    return {
      ok: false,
      status: 403,
      error: 'Confirme sua idade (18+) para ativar sua conta antes de conversar.',
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      status: 500,
      error: 'Não foi possível verificar seus créditos agora. Tente novamente.',
    };
  }

  const doc = (await res.json()) as {
    fields?: {
      ageVerified?: { booleanValue?: boolean };
      credits?: { integerValue?: string };
      nickname?: { stringValue?: string };
      agentPrompt?: { stringValue?: string };
      memorySummary?: { stringValue?: string };
    };
  };

  const ageVerified = doc.fields?.ageVerified?.booleanValue === true;
  if (!ageVerified) {
    return {
      ok: false,
      status: 403,
      error: 'O acesso ao Lux Code é permitido apenas para maiores de 18 anos.',
    };
  }

  const credits = Number(doc.fields?.credits?.integerValue ?? '0');
  if (!Number.isFinite(credits) || credits < LITE_CREDIT_COST) {
    return {
      ok: false,
      status: 403,
      error:
        'Seus créditos acabaram. O modo OpenManus Off-line está ativo para continuar sem gastar créditos.',
    };
  }

  const nickname =
    typeof doc.fields?.nickname?.stringValue === 'string'
      ? doc.fields.nickname.stringValue.trim().slice(0, 12)
      : '';
  const agentPrompt =
    typeof doc.fields?.agentPrompt?.stringValue === 'string'
      ? doc.fields.agentPrompt.stringValue.slice(0, 80000)
      : '';
  const memorySummary =
    typeof doc.fields?.memorySummary?.stringValue === 'string'
      ? doc.fields.memorySummary.stringValue.slice(0, 12000)
      : '';

  return { ok: true, credits, nickname, agentPrompt, memorySummary };
}

async function deductCreditAtomically(
  uid: string,
  token: string,
  cost: number
): Promise<{ ok: true; creditsRemaining: number } | { ok: false; status: number; error: string }> {
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents:commit`;
  const docPath = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/users/${uid}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          transform: {
            document: docPath,
            fieldTransforms: [
              {
                fieldPath: 'credits',
                increment: { integerValue: String(-cost) },
              },
              {
                fieldPath: 'updatedAt',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
          currentDocument: { exists: true },
        },
      ],
    }),
  });

  if (!res.ok) {
    return {
      ok: false,
      status: 403,
      error:
        'Seus créditos acabaram ou a sessão foi atualizada. Recarregue para continuar.',
    };
  }

  const body = (await res.json()) as {
    writeResults?: Array<{
      transformResults?: Array<{ integerValue?: string }>;
    }>;
  };
  const updatedVal = Number(
    body.writeResults?.[0]?.transformResults?.[0]?.integerValue ?? '0'
  );

  return {
    ok: true,
    creditsRemaining: Number.isFinite(updatedVal) ? updatedVal : 0,
  };
}

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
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

function validateChatPayload(body: unknown): {
  ok: true;
  steps: InteractionStepInput[];
  latestMessage: string;
  memoryContext: string;
} | {
  ok: false;
  error: string;
} {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Corpo da requisição inválido.' };
  }

  const rawMessages = (body as { messages?: unknown }).messages;
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    return { ok: false, error: 'Envie pelo menos uma mensagem.' };
  }

  const normalized: IncomingMessage[] = [];
  for (const item of rawMessages) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Formato de mensagem inválido.' };
    }
    const role = (item as { role?: unknown }).role;
    const text = (item as { text?: unknown }).text;
    if (role !== 'user' && role !== 'model') {
      return { ok: false, error: 'Papel da mensagem inválido.' };
    }
    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, error: 'As mensagens não podem estar vazias.' };
    }
    normalized.push({ role, text: text.trim() });
  }

  const last = normalized[normalized.length - 1];
  if (last.role !== 'user') {
    return { ok: false, error: 'A última mensagem deve ser do usuário.' };
  }

  const steps: InteractionStepInput[] = normalized.slice(-24).map((msg) => ({
    type: msg.role === 'model' ? 'model_output' : 'user_input',
    content: [{ type: 'text', text: msg.text }],
  }));

  const rawMemory = (body as { memoryContext?: unknown }).memoryContext;
  const memoryContext =
    typeof rawMemory === 'string' ? rawMemory.trim().slice(0, 6000) : '';

  return {
    ok: true,
    steps,
    latestMessage: last.text,
    memoryContext,
  };
}

function extractReadableError(err: unknown): { status: number; message: string } {
  const fallback = {
    status: 500,
    message: 'Não foi possível gerar a resposta agora. Tente novamente.',
  };

  if (!err || typeof err !== 'object') {
    return fallback;
  }

  const errorObj = err as { status?: number; message?: string; name?: string };
  const rawMessage = typeof errorObj.message === 'string' ? errorObj.message : '';

  if (errorObj.status === 403 || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'Permissão negada na chave da API. Verifique a configuração em Settings > Secrets.',
    };
  }
  if (errorObj.status === 400 || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 400,
      message: 'Chave da API inválida. Verifique a configuração em Settings > Secrets.',
    };
  }
  if (errorObj.status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Limite de requisições atingido no momento. Aguarde alguns segundos e tente novamente.',
    };
  }
  if (
    errorObj.status === 503 ||
    rawMessage.includes('UNAVAILABLE') ||
    rawMessage.toLowerCase().includes('high demand')
  ) {
    return {
      status: 503,
      message: 'Os servidores do Google Gemini estão com alta demanda neste momento. Tente novamente em alguns segundos.',
    };
  }
  if (
    errorObj.name === 'TimeoutError' ||
    rawMessage.toLowerCase().includes('timeout')
  ) {
    return {
      status: 504,
      message: 'O servidor do Gemini demorou para responder. Tente novamente.',
    };
  }

  return fallback;
}

function isTransientError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return true;
  }
  const errorObj = err as { status?: number; message?: string };
  if (
    errorObj.status === 400 ||
    errorObj.status === 401 ||
    errorObj.status === 403 ||
    errorObj.status === 404 ||
    errorObj.status === 429
  ) {
    return false;
  }
  const msg = typeof errorObj.message === 'string' ? errorObj.message : '';
  if (
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('RESOURCE_EXHAUSTED')
  ) {
    return false;
  }
  return true;
}

async function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/read-url', async (req: Request, res: Response) => {
    const authCheck = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const rawUrl = (req.body as { url?: unknown })?.url;
    if (typeof rawUrl !== 'string' || !rawUrl.trim() || rawUrl.length > 500) {
      res.status(400).json({ error: 'URL inválida.' });
      return;
    }

    const result = await safelyReadExternalPage(rawUrl.trim());
    res.json(result);
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const authCheck = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const ai = createAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'Chave da API não configurada no servidor. Configure GEMINI_API_KEY em Settings > Secrets.',
      });
      return;
    }

    const parsed = validateChatPayload(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const eligibility = await checkUserEligibility(authCheck.uid, authCheck.token);
    if (!eligibility.ok) {
      res.status(eligibility.status).json({ error: eligibility.error });
      return;
    }

    let aborted = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true;
      }
    });

    const emitSse = (payload: Record<string, unknown>) => {
      if (!aborted && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const thinkingStartMs = Date.now();

    try {
      const route = resolveServerRoute(parsed.latestMessage, eligibility.credits);

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      emitSse({
        mode: route.tier,
        modelLabel: route.modelLabel,
        creditCost: route.creditCost,
        stage: 'Pensando..',
      });

      emitSse({ stage: 'Ver objetivo do Usuário..' });
      emitSse({ stage: 'Analisando..' });

      const combinedMemory = [eligibility.memorySummary, parsed.memoryContext]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 6000);

      if (combinedMemory) {
        emitSse({ stage: 'Adicionando a Memória..' });
      }

      const detectedUrls = Array.from(
        new Set(
          (parsed.latestMessage.match(URL_REGEX) ?? [])
            .map((u) => u.replace(/[.,;!?]+$/, ''))
            .filter((u) => u.length <= 500)
        )
      ).slice(0, 3);

      let webPagesContext = '';
      if (detectedUrls.length > 0) {
        emitSse({ stage: 'Obtendo endereço..' });
        const pageChunks: string[] = [];
        emitSse({ stage: 'Lendo página..' });
        for (const targetUrl of detectedUrls) {
          if (aborted) return;
          const pageResult = await safelyReadExternalPage(targetUrl);
          if (pageResult.ok) {
            emitSse({ stage: 'Lendo conteúdo..' });
            pageChunks.push(
              `URL: ${pageResult.url}\nTítulo: ${pageResult.title}\nConteúdo extraído:\n${pageResult.content}`
            );
          } else {
            pageChunks.push(
              `URL: ${pageResult.url}\nStatus: Não foi possível ler diretamente o endereço (site bloqueou leitura automática ou endereço privado).`
            );
          }
        }
        webPagesContext = pageChunks.join('\n\n---\n\n');
      }

      const wantsFiles = FILE_FOLDER_INTENT_RE.test(parsed.latestMessage);
      if (wantsFiles) {
        emitSse({ stage: 'Organizar pasta..' });
        emitSse({ stage: 'Utilizando Métodos..' });
        emitSse({ stage: 'Criando arquivo..' });
      } else {
        emitSse({ stage: 'Utilizando Métodos..' });
      }

      const systemInstruction = buildServerSystemInstruction({
        nickname: eligibility.nickname,
        agentPrompt: eligibility.agentPrompt,
        modelLabel: route.modelLabel,
        memoryContext: combinedMemory,
        webPagesContext,
      });

      const candidateRoutes =
        route.tier === 'lunyx-2.0'
          ? [
              route,
              {
                tier: 'lite' as const,
                modelId: LITE_MODEL_NAME,
                modelLabel: 'Lux Lite' as const,
                creditCost: LITE_CREDIT_COST as 2,
              },
            ]
          : [route];

      let wroteFirstChunk = false;
      let fullText = '';
      let activeRoute = route;
      let creditsRemaining = eligibility.credits;
      let lastErr: unknown = null;
      let deductionBlocked = false;

      for (const candidate of candidateRoutes) {
        if (aborted || wroteFirstChunk || deductionBlocked) {
          break;
        }

        const maxAttempts = candidate.tier === 'lunyx-2.0' ? 2 : 3;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (aborted || wroteFirstChunk || deductionBlocked) {
            break;
          }

          try {
            const candidateSysInstruction =
              candidate.tier === route.tier
                ? systemInstruction
                : buildServerSystemInstruction({
                    nickname: eligibility.nickname,
                    agentPrompt: eligibility.agentPrompt,
                    modelLabel: candidate.modelLabel,
                    memoryContext: combinedMemory,
                    webPagesContext,
                  });

            const stream = await ai.interactions.create({
              model: candidate.modelId,
              input: parsed.steps,
              system_instruction: candidateSysInstruction,
              ...(candidate.modelId === LUNYX_MODEL_NAME
                ? { generation_config: { thinking_level: 'medium' as const } }
                : {}),
              stream: true,
              store: false,
            });

            for await (const event of stream) {
              if (aborted) {
                break;
              }
              if (
                event.event_type === 'step.delta' &&
                event.delta.type === 'text' &&
                event.delta.text
              ) {
                const delta = event.delta.text;
                if (!wroteFirstChunk) {
                  const deduction = await deductCreditAtomically(
                    authCheck.uid,
                    authCheck.token,
                    candidate.creditCost
                  );
                  if (!deduction.ok) {
                    deductionBlocked = true;
                    emitSse({ error: deduction.error });
                    res.end();
                    return;
                  }
                  wroteFirstChunk = true;
                  activeRoute = candidate;
                  creditsRemaining = deduction.creditsRemaining;
                  if (candidate.tier !== route.tier) {
                    emitSse({
                      mode: candidate.tier,
                      modelLabel: candidate.modelLabel,
                      creditCost: candidate.creditCost,
                    });
                  }
                  emitSse({ stage: 'Escrevendo..' });
                }
                fullText += delta;
                emitSse({ text: delta });
              }
            }

            if (wroteFirstChunk) {
              break;
            }
            lastErr = new Error('Resposta vazia do modelo.');
          } catch (err) {
            lastErr = err;
            if (wroteFirstChunk) {
              throw err;
            }
            if (attempt < maxAttempts - 1 && isTransientError(err)) {
              await waitMs(450 * Math.pow(2, attempt));
              continue;
            }
            if (isTransientError(err)) {
              break; // Allow fallback to Lux Lite if Lunyx 2.0 hit transient 503
            }
            throw err;
          }
        }
      }

      if (!wroteFirstChunk && !aborted) {
        throw lastErr ?? new Error('Não foi possível obter resposta do Gemini.');
      }

      if (!aborted && !res.writableEnded) {
        if (/```[^\n]*(?:filename|file|path)=|```[a-zA-Z0-9_+-]+:[^\s]+/i.test(fullText)) {
          emitSse({ stage: 'Criar arquivo e entregar ao usuário no chat..' });
        }
        emitSse({ stage: 'Adicionando a Memória..' });

        const thinkingMs = Math.max(300, Date.now() - thinkingStartMs);
        emitSse({
          done: true,
          mode: activeRoute.tier,
          modelLabel: activeRoute.modelLabel,
          creditCost: activeRoute.creditCost,
          creditsRemaining,
          thinkingMs,
        });
        res.end();
      }
    } catch (err) {
      console.error('Gemini chat error:', err);
      const { status, message } = extractReadableError(err);
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      } else if (!aborted && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      }
    }
  });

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
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

startServer();
