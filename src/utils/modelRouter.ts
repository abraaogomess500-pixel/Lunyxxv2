export type ModelTier = 'lite' | 'lunyx-2.0' | 'ollama';

export interface RouteDecision {
  tier: 'lite' | 'lunyx-2.0';
  modelId: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen';
  modelLabel: 'Lux Lite' | 'Lunyx 2.0';
  creditCost: 2 | 10;
  reason: string;
}

export const LITE_CREDIT_COST = 2;
export const LUNYX_CREDIT_COST = 10;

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

export function classifyProjectComplexity(latestMessage: string): 'lite' | 'lunyx-2.0' {
  const clean = latestMessage.trim();
  if (!clean) return 'lite';

  if (AMBITIOUS_PHRASES_RE.test(clean)) {
    return 'lunyx-2.0';
  }

  let domainHits = 0;
  for (const rx of ENGINEERING_DOMAIN_PATTERNS) {
    if (rx.test(clean)) {
      domainHits += 1;
    }
  }

  const hasBuildVerb = BUILD_VERB_RE.test(clean);
  if (hasBuildVerb && domainHits >= 2) {
    return 'lunyx-2.0';
  }

  const numberedSteps = (clean.match(/(?:^|\n)\s*(?:\d+[.)]|[-*])\s+/g) ?? []).length;
  if (clean.length >= 300 && (domainHits >= 1 || numberedSteps >= 3 || hasBuildVerb)) {
    return 'lunyx-2.0';
  }

  return 'lite';
}

export function resolveModelRoute(
  latestMessage: string,
  availableCredits: number
): RouteDecision | null {
  if (!Number.isFinite(availableCredits) || availableCredits < LITE_CREDIT_COST) {
    return null;
  }

  const desired = classifyProjectComplexity(latestMessage);
  if (desired === 'lunyx-2.0' && availableCredits >= LUNYX_CREDIT_COST) {
    return {
      tier: 'lunyx-2.0',
      modelId: 'gemini-4-hydrogen',
      modelLabel: 'Lunyx 2.0',
      creditCost: LUNYX_CREDIT_COST,
      reason: 'Projeto ambicioso ou arquitetura complexa detectada',
    };
  }

  return {
    tier: 'lite',
    modelId: 'gemini-3.5-flash-lite',
    modelLabel: 'Lux Lite',
    creditCost: LITE_CREDIT_COST,
    reason: 'Chat rápido e leve',
  };
}
