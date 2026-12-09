// 앵커 브리핑 공통 원고 시험(2026-12-08 공통 원고, lib/server/anchor.ts sharedAnchor). 저장하지 않고 재료와 원고만 보여 준다.
// 운영 DB는 읽기만 한다(그 브리핑의 이슈 분석·대표 회원 소식). 루나를 한 번 부른다(약 ₩3, usage_log openai/anchor).
// 실행(apps/web): node --conditions=react-server --env-file=.env.local --import tsx scripts/shared-anchor-try.ts [YYYY-MM-DD] [am|pm]
import { briefingScriptSeconds, spokenNumbers } from "@maengo/core/briefing-script";
import { kstDate } from "@maengo/core/kst";
import { sharedInput, writeScriptWith, ANCHOR_EDIT_MODE } from "@/lib/server/anchor";

const date = process.argv[2] ?? kstDate();
const slot = (process.argv[3] ?? "am") as "am" | "pm";
const built = await sharedInput(date, slot);
if (!built) {
  console.log(`${date} ${slot}: 공통 원고 재료 없음`);
  process.exit(0);
}
console.log(`${date} ${slot}: 회원 ${built.rows}명의 이슈 분석 기준, 이슈 ${built.ids.length}개`);
for (const f of built.input.issues) console.log(`- ${f.title}: ${f.claim ?? ""}`);
console.log(`소식 ${built.input.items.length}개, 탭 제목 ${built.topics.join(" → ")}\n`);
const run = await writeScriptWith(built.input, ANCHOR_EDIT_MODE);
if (!run.paragraphs) {
  console.log("원고를 못 썼다");
  process.exit(1);
}
console.log(run.paragraphs.join("\n\n"));
const nums = run.paragraphs.map((p) => spokenNumbers(p));
console.log(`\n${run.paragraphs.join("").length}자, 약 ${briefingScriptSeconds(run.paragraphs)}초, 숫자 ${nums.reduce((a, b) => a + b, 0)}개(${nums.join("/")}), 초안 ${run.draft.length}문단 → ${run.paragraphs.length}문단, ${Math.round(run.ms.draft / 100) / 10}초 걸림`);
