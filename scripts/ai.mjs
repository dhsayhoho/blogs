// Calls an outside AI for one role (research, draft, seo) under a daily token budget.
// Claude is the orchestrator: when this script cannot finish the job it says so, and Claude does the role itself.
//
//   node scripts/ai.mjs <role> --in <prompt file> --out <result file>
//   node scripts/ai.mjs status
//
// Last line printed is JSON: {"role","provider","status","reason","tokens","used","budget"}
// Exit codes: 0 ok · 3 fallback (nothing usable; Claude does the role) · 4 partial (cut off; Claude finishes it) · 1 usage error
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './lib.mjs';

// Node's built-in fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY is set (Node >= 22.21). Re-run once with it.
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, ['--no-warnings', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
  process.exit(r.status ?? 1);
}

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'ai.config.json'), 'utf8'));
const LEDGER = path.join(ROOT, '.ai-usage.json');
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // KST

function loadLedger() {
  try {
    const l = JSON.parse(fs.readFileSync(LEDGER, 'utf8'));
    if (l.date === today) return l;
  } catch {}
  return { date: today, used: {} };
}
const saveLedger = (l) => fs.writeFileSync(LEDGER, JSON.stringify(l, null, 2));

// Korean text runs about 1 token per 1.5 characters; this errs on the high side.
const estimateTokens = (s) => Math.ceil(s.length / 1.5);

const args = process.argv.slice(2);
const role = args[0];
const opt = (name) => { const i = args.indexOf(name); return i > -1 ? args[i + 1] : undefined; };

if (role === 'status') {
  const l = loadLedger();
  for (const [name, p] of Object.entries(cfg.providers)) {
    const used = l.used[name] || 0;
    const roles = Object.entries(cfg.roles).filter(([, r]) => r.provider === name).map(([k]) => k).join(', ') || '-';
    console.log(`${p.label.padEnd(16)} ${p.enabled ? '켜짐' : '꺼짐'}  사용 ${used}/${p.dailyTokenBudget}  역할: ${roles}`);
  }
  process.exit(0);
}

const roleCfg = cfg.roles[role];
const inFile = opt('--in');
const outFile = opt('--out');
if (!roleCfg || !inFile || !outFile) {
  console.error(`사용법: node scripts/ai.mjs <${Object.keys(cfg.roles).join('|')}> --in <파일> --out <파일>  또는  node scripts/ai.mjs status`);
  process.exit(1);
}

const name = roleCfg.provider;
const p = cfg.providers[name];
const ledger = loadLedger();
const used = ledger.used[name] || 0;
const report = (status, reason, tokens = 0) => {
  console.log(JSON.stringify({ role, provider: name, status, reason, tokens, used: used + tokens, budget: p?.dailyTokenBudget }));
  process.exit(status === 'ok' ? 0 : status === 'partial' ? 4 : 3);
};

if (name === 'claude') report('fallback', `${role} 역할은 Claude가 맡습니다 (ai.config.json) → Claude가 직접 합니다`);

if (!p || !p.enabled || !p.baseUrl || !p.model) report('fallback', `${p?.label || name}이(가) 꺼져 있거나 설정되지 않았습니다 → Claude가 ${role} 역할을 직접 합니다`);

const prompt = fs.readFileSync(inFile, 'utf8');
const need = estimateTokens(roleCfg.system + prompt) + p.maxOutputTokens;
if (used + need > p.dailyTokenBudget) {
  report('fallback', `오늘 한도 부족 (사용 ${used}, 이번 예상 ${need}, 한도 ${p.dailyTokenBudget}) → Claude가 ${role} 역할을 직접 합니다`);
}

// In a Claude Code cloud session the network proxy injects the saved key for this host; the placeholder is replaced there.
const key = process.env[p.keyEnv] || 'proxy-injected';

let searchSkipped = false;
async function call(useSearch = !!roleCfg.googleSearch) {
  if (p.kind === 'gemini') {
    const body = {
      systemInstruction: { parts: [{ text: roleCfg.system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: p.maxOutputTokens },
      ...(useSearch ? { tools: [{ google_search: {} }] } : {}),
    };
    const res = await fetch(`${p.baseUrl}/models/${p.model}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    // Google Search grounding needs a paid plan; on the free tier it answers 429. Try once more without it.
    if (res.status === 429 && useSearch) { searchSkipped = true; return call(false); }
    if (!res.ok) return { error: res.status, message: j.error?.message || res.statusText };
    const c = j.candidates?.[0];
    const text = (c?.content?.parts || []).map((x) => x.text || '').join('');
    const sources = (c?.groundingMetadata?.groundingChunks || []).map((g) => g.web && `- ${g.web.title} | ${g.web.uri}`).filter(Boolean);
    return {
      text: sources.length ? `${text}\n\n## 검색 근거 (Gemini grounding)\n${sources.join('\n')}` : text,
      tokens: j.usageMetadata?.totalTokenCount ?? estimateTokens(prompt + text),
      truncated: c?.finishReason === 'MAX_TOKENS',
    };
  }
  // OpenAI-compatible chat/completions (OpenAI, and Muse Spark once configured)
  const res = await fetch(`${p.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: p.model,
      messages: [{ role: 'system', content: roleCfg.system }, { role: 'user', content: prompt }],
      max_completion_tokens: p.maxOutputTokens,
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) return { error: res.status, message: j.error?.message || res.statusText };
  const c = j.choices?.[0];
  const text = c?.message?.content || '';
  return { text, tokens: j.usage?.total_tokens ?? estimateTokens(prompt + text), truncated: c?.finish_reason === 'length' };
}

let r;
try { r = await call(); } catch (e) { report('fallback', `${p.label} 연결 실패 (${e.message}) → Claude가 ${role} 역할을 직접 합니다`); }

if (r.error) {
  const why = r.error === 429 ? '사용량 한도 초과(429)' : r.error === 401 || r.error === 403 || /API key/i.test(r.message) ? `키 없음 또는 권한 없음(${r.error})` : `오류 ${r.error}`;
  report('fallback', `${p.label} ${why}: ${r.message} → Claude가 ${role} 역할을 직접 합니다`);
}

ledger.used[name] = used + r.tokens;
saveLedger(ledger);
fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
fs.writeFileSync(outFile, r.text);

if (!r.text.trim()) report('fallback', `${p.label}이(가) 빈 결과를 돌려줬습니다 → Claude가 ${role} 역할을 직접 합니다`, r.tokens);
if (r.truncated) report('partial', `${p.label}의 출력이 토큰 한도에서 끊겼습니다 → ${outFile}의 내용을 이어받아 Claude가 마무리합니다`, r.tokens);
report('ok', `${p.label} 완료${searchSkipped ? ' (구글 검색 연동은 무료 등급 한도로 빠짐: 출처 URL은 Claude가 직접 찾아 확인)' : ''}`, r.tokens);
