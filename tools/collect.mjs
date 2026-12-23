// Each morning: reads the public feeds, picks a few headlines and adds them to site/data.json.
// It keeps the title, the date and the link only. No key, no account, no personal data.
import { readFileSync, writeFileSync } from "node:fs";

const FILE = new URL("../site/data.json", import.meta.url);
const DAY = 864e5, now = Date.now(), dayOf = ms => new Date(ms + 9 * 36e5).toISOString().slice(0, 10), today = dayOf(now);

// max = the most items a day from this source, days = how old an item may be, need = words of which the title must have one
const AI = /AI|인공지능|GPT|챗봇|LLM|생성형|에이전트|클로드|제미나이|오픈AI|앤트로픽|코파일럿|Gemini|Claude|Copilot|Codex/i;
const SOURCES = [
  { name: "AI타임스", url: "https://www.aitimes.com/rss/allArticle.xml", side: "ai", max: 3, days: 2 },
  { name: "ZDNet Korea", url: "https://feeds.feedburner.com/zdkorea", side: "ai", max: 2, days: 2, need: AI },
  { name: "OpenAI", url: "https://openai.com/news/rss.xml", side: "ai", max: 1, days: 2, bonus: 1, why: "영문 공식 발표입니다." },
  { name: "Google", url: "https://blog.google/technology/ai/rss/", side: "ai", max: 1, days: 3, bonus: 1, why: "영문 공식 발표입니다." },
  { name: "건축사신문", url: "https://www.ancnews.kr/rss/allArticle.xml", side: "build", max: 2, days: 4 },
  { name: "마실와이드", url: "https://masilwide.com/feed/", side: "build", max: 1, days: 7 },
  { name: "C3 Korea", url: "https://www.c3korea.net/feed/", side: "build", max: 1, days: 7 },
  { name: "월간 디자인", url: "https://design.co.kr/feed", side: "build", max: 1, days: 7, need: /건축|공간|전시|전$|인테리어|가구|도시|호텔|미술관|박물관|재료|주택|하우스/ },
];
const DROP = /주가|증시|코스피|코스닥|시총|상장|IPO|투자\s?유치|억\s?원|조\s?원|매출|영업이익|실적|부고|\[?인사\]|동정|칼럼|기고|포토|모집|수강|채용|협약|협력|MOU|실증|사업화|수주|공급|소부장|결제|취임|총회|시상|갱신|사설|회장|선거|건축사회|접수|심사|운세|earnings|funding/i;
const VENDOR = /오픈AI|OpenAI|앤트로픽|Anthropic|구글|Google|메타|마이크로소프트|\bMS\b|엔비디아|네이버|카카오|어도비|Adobe|오토데스크|Autodesk|피그마|Figma|미드저니|Midjourney/i;
const CRAFT = /3D|CAD|캐드|BIM|건축|설계|디자인|렌더|도면|모델링|이미지|영상/i;
const NEW = /출시|공개|선보|발표|등장|추가|탑재|도입|introduc|launch|releas|\bnew\b/i;
const kindOf = t =>
  /저작권|규제|소송|판결|유출|보안|해킹|논란|개인정보|기본법|가짜|딥페이크|차단|금지|취약점|안전|의무|중단|경고|copyright|lawsuit|security|safety/i.test(t) ? "issue"
  : /업데이트|업그레이드|개편|성능 개선|새 버전|update|upgrade/i.test(t) ? "update"
  : /모델|GPT-?\d|Gemini \w|제미나이 \S|클로드 \S|Claude \w|Llama|라마|그록|큐원|딥시크|미스트랄|\bmodel/i.test(t) && NEW.test(t) ? "model"
  : /기능|도구|앱|툴|에이전트|서비스|플랫폼|\bapp|tools?\b|feature/i.test(t) && NEW.test(t) ? "feature" : "ai";

// a pick is a new model, feature or update. The advice belongs to its subject, not to the article, which nothing here has read
const TIPS = [
  [/3D|CAD|캐드|BIM|모델링|건축|설계/i, ["방 하나를 간단한 3D로 만들어 보기", "직접 그린 연습용 단면과 비교하기"], "AI로 방 하나를 3D로 만들어 보기"],
  [/이미지|영상|렌더|그림|디자인|image|video|design/i, ["손스케치 한 장으로 분위기 이미지 3개 만들기", "같은 공간을 재료만 바꿔 비교하기"], "손스케치로 분위기 이미지 3개 만들기"],
  [/문서|검색|요약|리서치|노트|회의|번역|음성|search|research|voice/i, ["건축 기사 1개를 다섯 줄로 요약해 보기", "모르는 용어를 골라 원문에서 확인하기"], "건축 기사 1개를 AI로 요약하고 원문과 비교하기"],
  [/코딩|코드|자동화|에이전트|cod(e|ing)|agent/i, ["파일 이름 정리처럼 반복되는 일 1개 맡겨 보기", "결과를 직접 확인한 뒤 사용하기"], "반복 작업 1개를 AI로 줄여 보기"],
  [/./, ["평소 쓰던 질문 1개로 이전 답과 비교하기", "틀린 부분을 찾아 원문으로 확인하기"], "새 AI 기능을 질문 1개로 시험해 보기"],
];
const LAST = "회사 도면과 자료는 넣지 않기";

const plain = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&(quot|apos|lt|gt|nbsp|amp);/g, (_, n) => ({ quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", amp: "&" })[n]).replace(/\s+/g, " ").trim();
const part = (x, tag) => { const m = new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i").exec(x); return m ? plain(m[1]) : ""; };
const timeOf = s => Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d)?$/.test(s) ? s.replace(" ", "T") + "+09:00" : s);   // Korean sites write local time with no zone
const same = s => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, "");

async function read(s) {
  const r = await fetch(s.url, { headers: { "user-agent": "Mozilla/5.0 (compatible; daily-headlines)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Error("HTTP " + r.status);
  const items = (await r.text()).match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  if (!items.length) throw Error("no items");
  return items.map(x => ({ title: part(x, "title"), url: part(x, "link").replace(/^http:/, "https:"), at: timeOf(part(x, "pubDate") || part(x, "dc:date")) }))
    .filter(n => n.title.length > 5 && n.title.length <= 110 && /^https:\/\//.test(n.url) && n.at <= now + 36e5 && now - n.at < s.days * DAY && !DROP.test(n.title) && (!s.need || s.need.test(n.title)))
    .map(n => {
      const kind = s.side === "build" ? "build" : kindOf(n.title);
      const score = (s.bonus || 0) + (kind === "ai" || kind === "build" ? 0 : 3) + (VENDOR.test(n.title) ? 2 : 0) + (CRAFT.test(n.title) ? 2 : 0) + (AI.test(n.title) ? 1 : 0) - (now - n.at) / DAY / 2;
      return { ...n, kind, score, s };
    });
}

const data = JSON.parse(readFileSync(FILE, "utf8"));
if (data.news.some(n => n.date === today && n.auto)) { console.log("today is already done"); process.exit(0); }

const got = await Promise.allSettled(SOURCES.map(read)), found = [];
got.forEach((g, i) => { console.log(SOURCES[i].name + ": " + (g.status === "fulfilled" ? g.value.length + " fit" : "failed, " + g.reason.message)); if (g.status === "fulfilled") found.push(...g.value); });
if (got.every(g => g.status === "rejected")) throw Error("no feed answered");

const urls = new Set(data.news.map(n => n.url)), titles = new Set(data.news.map(n => same(n.title))), count = {};
const take = (side, most) => {
  const out = [];
  for (const n of found.filter(n => n.s.side === side).sort((a, b) => b.score - a.score)) {
    if (out.length === most) break;
    if (urls.has(n.url) || titles.has(same(n.title)) || (count[n.s.name] || 0) >= n.s.max) continue;
    urls.add(n.url); titles.add(same(n.title)); count[n.s.name] = (count[n.s.name] || 0) + 1; out.push(n);
  }
  return out;
};
const list = [...take("ai", 6), ...take("build", 4)];
if (!list.length) { console.log("nothing new"); process.exit(0); }

const best = list.find(n => ["model", "feature", "update"].includes(n.kind) && AI.test(n.title) && (n.kind === "update" || NEW.test(n.title)) && (VENDOR.test(n.title) || CRAFT.test(n.title)));
if (best) list.sort((a, b) => (b === best) - (a === best));
const fresh = list.map((n, i) => {
  const d = { title: n.title, why: n.s.why || "", source: n.s.name, url: n.url, kind: n.kind, date: today, published: dayOf(n.at), order: i + 1, auto: true };
  if (n === best) { const [, use, task] = TIPS.find(([r]) => r.test(n.title)); Object.assign(d, { pick: true, use: [...use, LAST], task }); }
  return d;
});
data.news = [...fresh, ...data.news].filter(n => now - Date.parse(n.date) < 45 * DAY).slice(0, 80);
data.shows = data.shows.filter(s => s.end >= today);
writeFileSync(FILE, JSON.stringify(data, null, 1) + "\n");
console.log("added " + fresh.length + (best ? ", pick: " + best.title : ", no pick"));
