import assert from "node:assert/strict";
import { test } from "node:test";
import { conflictsFigure, isDateValue, reportedSpeech, sourceOnly, subjectOf, tidyFlowNumbers, tidyLabel, withoutHousingItem } from "../figure-tidy";

// 2026-12-26 운영 이슈 분석 102개 흐름에서 나온 실제 글
test("날짜를 큰 숫자로 쓴 값만 날짜로 본다(연도만은 그대로)", () => {
  for (const v of ["12월28일", "2027년2월", "12월 16일", "16일", "2026.12.28", "1월부터"]) assert.equal(isDateValue(v), true, v);
  for (const v of ["2029년", "-0.8%", "86만명", "6조263억원", "15개월", "1,724원"]) assert.equal(isDateValue(v), false, v);
});

test("이름표: % 값의 종가는 등락으로, 주어 없는 이름엔 제목의 주어를", () => {
  assert.equal(tidyLabel("앤트로픽 종가", "-4.2%", ""), "앤트로픽 등락");
  assert.equal(tidyLabel("24일 종가", "+2.7%", ""), "24일 등락");
  assert.equal(tidyLabel("코스피 마감", "+0.44%", ""), "코스피 등락");
  assert.equal(tidyLabel("코스피 마감", "5,246.43", ""), "코스피 마감");
  // 값이 지수 수준이면 종가가 맞다
  assert.equal(tidyLabel("코스피 종가", "5,246.43", ""), "코스피 종가");
  assert.equal(tidyLabel("전일 대비", "-7.19%", "엔비디아, 실적 뒤 급락"), "엔비디아 전일 대비");
  assert.equal(tidyLabel("한 주 등락", "-0.8%", "코스닥 한 주 하락세"), "코스닥 한 주 등락");
  // 주어를 못 찾으면 그대로
  assert.equal(tidyLabel("전 거래일 대비", "-0.06%", "수출 기업 환율 부담"), "전 거래일 대비");
  assert.equal(subjectOf("연준, 또 금리 인상"), "연준");
  assert.equal(subjectOf("12월, 수출 최대"), "");
});

test("출처만 적은 줄, 남의 말을 옮긴 의미 줄", () => {
  assert.equal(sourceOnly("뉴시스 집계"), true);
  assert.equal(sourceOnly("복지부 추산"), true);
  assert.equal(sourceOnly("연합뉴스 보도 기준"), true);
  assert.equal(sourceOnly("11월 기준"), false);
  assert.equal(sourceOnly("지난주 +0.09%"), false);
  assert.equal(reportedSpeech("고객 자산 피해는 없다고 회사 설명"), true);
  assert.equal(reportedSpeech("추가 인하에 신중하겠다는 입장"), true);
  assert.equal(reportedSpeech("대출 이자 부담 지속"), false);
});

test("큰 숫자와 10배 어긋나는 숫자 줄만 어긋남으로 본다", () => {
  assert.equal(conflictsFigure({ label: "보강 대상", value: "8개" }, { label: "보강 기둥", value: "80개" }), true);
  assert.equal(conflictsFigure({ label: "신규 사망", value: "3명" }, { label: "신규 확진", value: "120명" }), false);
  assert.equal(conflictsFigure({ label: "보강 대상", value: "8곳" }, { label: "보강 기둥", value: "80개" }), false);
  assert.equal(conflictsFigure({ label: "수출 증가율", value: "8%" }, { label: "수출 증가율", value: "80%" }), false);
});

test("흐름 하나 다듬기: 날짜 숫자는 칸 아래 줄과 함께 빼고, 바꿀 게 없으면 같은 것", () => {
  const f = {
    title: "세관신고 웹 86만 명 유출 추정",
    figure: { value: "12월28일", label: "시범 운영 시작" },
    figureNote: "원래 1월",
    numbers: [{ label: "유출 추정", value: "86만 명", note: "뉴시스 집계" }],
    effect: "고객 자산 피해는 없다고 회사 설명",
    tone: "minus",
  };
  const t = tidyFlowNumbers(f);
  assert.equal(t.figure, undefined);
  assert.equal(t.figureNote, undefined);
  assert.deepEqual(t.numbers, [{ label: "유출 추정", value: "86만 명", note: "" }]);
  assert.equal(t.effect, undefined);
  assert.equal(t.tone, undefined);
  const same = { title: "코스닥 한 주 하락세", figure: { value: "-0.8%", label: "코스닥 한 주" } };
  assert.equal(tidyFlowNumbers(same), same);
});

test("이미 말한 등락을 되풀이한 의미 줄은 뺀다", () => {
  const f = { title: "코스피 2.72% 반등", claim: "기관 순매수 1조 원대, 개인·외국인은 순매도", fact: "코스피 2.72% 상승, 5,290.34 마감", effect: "국내 주식 가격 반등", tone: "plus" };
  assert.equal(tidyFlowNumbers(f).effect, undefined);
  const real = { ...f, effect: "급락 뒤 반등이라 차익 매물에 약한 자리" };
  assert.equal(tidyFlowNumbers(real), real);
});

test("줄 제목의 큰 숫자도 칸과 같은 표기로", () => {
  assert.equal(tidyFlowNumbers({ title: "대출모집인 5만9천여 명 정보 유출", figure: { label: "정보 유출 대상", value: "5만 9천여 명" } }).title, "대출모집인 5만 9천여 명 정보 유출");
  const same = { title: "코스피 5,000선 탈환" };
  assert.equal(tidyFlowNumbers(same), same);
});

test("의미 줄에 나란히 낀 부동산만 뺀다", () => {
  assert.equal(withoutHousingItem("차입 비용과 시장금리 상승 압력, 성장주·부동산에 부담"), "차입 비용과 시장금리 상승 압력, 성장주에 부담");
  assert.equal(withoutHousingItem("금리 상승으로 채권·부동산이 약세"), "금리 상승으로 채권이 약세");
  assert.equal(withoutHousingItem("주식·부동산을 함께 누르는 요인"), "주식을 함께 누르는 요인");
  assert.equal(withoutHousingItem("성장주·부동산은 부담"), "성장주는 부담");
  assert.equal(withoutHousingItem("부동산·건설주에 부담"), "건설주에 부담");
  for (const t of ["부동산 시장에 부담", "성장주·부동산금융에 부담", "중국 부동산 부진", "은행·부동산 PF 부담", "성장주·부동산 관련주에 부담", "증시·부동산 모두에 부담"]) assert.equal(withoutHousingItem(t), t);
  assert.equal(tidyFlowNumbers({ title: "주요국 금리 인상 확산", effect: "성장주·부동산에 부담" }).effect, "성장주에 부담");
});
