import assert from 'node:assert/strict';
import { test } from 'node:test';
import { basisOf, countText, fredPrev, prevAsOf, prevSpecFor, unclearExpect, type FredGet, type FredObs } from '../expect-prev';

// 시장 예상 옆 직전 값(2026-12-24 사용자 '예상치에 기준이랑 직전 값 붙이는 것도 해줘'). 숫자는 2026-12-08 시점 FRED 실제 값

/** 최근 것 먼저인 월 관측값(첫 달부터 values 차례로 한 달씩 앞으로) */
function monthly(latest: string, values: number[]): FredObs[] {
  const y = Number(latest.slice(0, 4));
  const m = Number(latest.slice(5, 7));
  return values.map((value, i) => {
    const t = new Date(Date.UTC(y, m - 1 - i, 1));
    return { date: t.toISOString().slice(0, 10), value };
  });
}

const SERIES: Record<string, FredObs[]> = {
  // 10월 337.476, 9월 336.298 → 전월 대비 0.35%. 1년 전(2025-10)은 아래 13번째 값
  CPIAUCSL: monthly('2026-10-01', [337.476, 336.298, 335.0, 334.5, 334.0, 333.5, 333.0, 332.5, 332.0, 331.5, 331.0, 330.5, 329.0]),
  CPIAUCNS: monthly('2026-10-01', [337.511, 336.94, 336.0, 335.5, 335.0, 334.0, 333.0, 332.0, 331.0, 330.5, 330.0, 329.5, 328.6]),
  CPILFESL: monthly('2026-10-01', [339.9, 338.896, 338.0, 337.5, 337.0, 336.5, 336.0, 335.5, 335.0, 334.5, 334.0, 333.5, 331.0]),
  PPIFIS: monthly('2026-10-01', [159.931, 159.792]),
  RSAFS: monthly('2026-10-01', [748693, 746553]),
  PAYEMS: monthly('2026-10-01', [159215, 159071]),
  UNRATE: monthly('2026-10-01', [4.1, 4.2]),
  A191RL1Q225SBEA: [{ date: '2026-07-01', value: 4.3 }],
  ICSA: [{ date: '2026-12-05', value: 195000 }],
  DFEDTARL: [{ date: '2026-12-08', value: 3.75 }],
  DFEDTARU: [{ date: '2026-12-08', value: 4 }],
};
const get: FredGet = async (id) => SERIES[id] ?? [];

test('어느 미국 지표인지: 예상 값에 이름이 있으면 그것, 없으면 일정 이름(첫 쉼표 앞). 한국 일정·둘 넘게 걸리면 모른다', () => {
  assert.equal(prevSpecFor('미국 CPI, 2.7%로 낮아진 물가 흐름', '근원 전월 대비 0.2% 상승')?.key, 'cpi');
  assert.equal(prevSpecFor('미국 소비자물가(CPI), 연준 인상 뒤 첫 물가', '전년 대비 2.8% 상승')?.key, 'cpi');
  assert.equal(prevSpecFor('미국 고용보고서, 5,000선 탈환이냐 추락이냐', '5만 명')?.key, 'jobs');
  assert.equal(prevSpecFor('미국 고용보고서, 5,000선 탈환이냐 추락이냐', '4.4%')?.key, 'unemployment');
  assert.equal(prevSpecFor('미국 FOMC, 인상 확률 95%에 긴축 공포', '0.25%p 인상')?.key, 'fomc');
  assert.equal(prevSpecFor('미국 GDP·PCE, 성장과 물가에 출렁일 증시', '0.0%'), undefined); // 둘이 걸린다
  assert.equal(prevSpecFor('미국 GDP·PCE, 성장과 물가에 출렁일 증시', 'PCE 전년 대비 2.8% 상승')?.key, 'pce');
  assert.equal(prevSpecFor('경상수지·GDP 발표, 수출 사상 최대', '1.2%'), undefined); // 한국 GDP
  assert.equal(prevSpecFor('11월 소비자물가, 생활비 부담', '전년 대비 2.4% 상승'), undefined); // 한국 물가
  assert.equal(prevSpecFor('일본은행 금융정책회의, 엔화 긴장', '1.5%'), undefined);
  // 이름 뒤 글에 나온 '연준'으로 미국 일정이 되지 않는다
  assert.equal(prevSpecFor('11월 소비자물가, 연준 인상 뒤 첫 물가', '2.4%'), undefined);
});

test('예상 값의 비교 기준', () => {
  assert.deepEqual(basisOf('근원 전월 대비 0.2% 상승'), { basis: 'mom', core: true });
  assert.deepEqual(basisOf('전년 대비 2.8% 상승'), { basis: 'yoy', core: false });
  assert.deepEqual(basisOf('전년 동월 대비 2.8%'), { basis: 'yoy', core: false });
  assert.deepEqual(basisOf('2.8%'), { core: false });
});

test('FRED 직전 값: 기준이 있으면 같은 기준 값만, 기준 없는 변화율엔 대표 기준을 앞에, 수준 지표는 그대로', async () => {
  assert.equal(await fredPrev('미국 CPI, 물가 흐름', '근원 전월 대비 0.2% 상승', get), '0.3%');
  assert.equal(await fredPrev('미국 CPI, 물가 흐름', '전월 대비 0.3% 상승', get), '0.4%');
  assert.equal(await fredPrev('미국 CPI, 물가 흐름', '전년 대비 2.8% 상승', get), '2.7%');
  // 기준 없는 숫자(화인 규칙: 직전 값을 기준과 함께)
  assert.equal(await fredPrev('미국 CPI, 물가 흐름', '2.8%', get), '전년 대비 2.7%');
  assert.equal(await fredPrev('미국 생산자물가, 연준 긴장', '하락', get), '전월 대비 0.1% 상승'); // 내림 예상 옆 오름엔 말을 붙인다
  assert.equal(await fredPrev('미국 소매판매, 소비 둔화', '전월 대비 0.0%', get), '0.3%');
  assert.equal(await fredPrev('미국 고용보고서, 5,000선', '5만 명', get), '14만 4,000명');
  assert.equal(await fredPrev('미국 고용보고서, 5,000선', '4.4%', get), '4.1%');
  assert.equal(await fredPrev('미국 GDP, 성장 확인', '연율 4.3%', get), '연율 4.3%');
  assert.equal(await fredPrev('미국 신규 실업수당 청구, 고용 냉각', '21만 건', get), '19만 5,000건');
  assert.equal(await fredPrev('미국 FOMC, 긴축 공포', '0.25%p 인상', get), '3.75~4.00%');
  // 모르는 지표·시리즈가 없는 것(근원 생산자물가)·받은 값이 모자라면 없다
  assert.equal(await fredPrev('일본은행 금융정책회의, 엔화', '1.5%', get), undefined);
  assert.equal(await fredPrev('미국 생산자물가, 연준 긴장', '근원 전월 대비 0.2% 상승', get), undefined);
  assert.equal(await fredPrev('미국 소매판매, 소비 둔화', '전년 대비 3.0% 증가', get), undefined); // 13달 치가 없다
});

test('내림 값: 늘 하락·감소를 붙인다', async () => {
  const down: FredGet = async (id) => (id === 'PAYEMS' ? monthly('2026-11-01', [159209, 159215]) : id === 'CPIAUCSL' ? monthly('2026-11-01', [337.196, 337.476]) : []);
  assert.equal(await fredPrev('미국 고용보고서, 5,000선', '5만 명', down), '6,000명 감소');
  assert.equal(await fredPrev('미국 CPI, 물가 흐름', '전월 대비 0.2% 상승', down), '0.1% 하락');
});

test('직전 값을 읽는 시점: 일정 하루 전과 어제 가운데 이른 날', () => {
  assert.equal(prevAsOf('2026-12-10', '2026-12-07'), '2026-12-06');
  assert.equal(prevAsOf('2026-12-10', '2026-12-24'), '2026-12-09'); // 발표 뒤 다시 만들어도 결과 값이 새지 않는다
});

test('사람·건수 표기', () => {
  assert.equal(countText(119_000, '명'), '11만 9,000명');
  assert.equal(countText(50_000, '명'), '5만 명');
  assert.equal(countText(-6_000, '명'), '6,000명');
  assert.equal(countText(181_000, '건'), '18만 1,000건');
});

test("무엇의 값인지도 기준도 모르는 숫자 예상: '미국 GDP·PCE'의 '0.0%'(2026-12-23 운영)만 걸린다", () => {
  assert.equal(unclearExpect('미국 GDP·PCE, 성장과 물가에 출렁일 증시', '0.0%'), true);
  assert.equal(unclearExpect('미국 GDP·PCE, 성장과 물가에 출렁일 증시', '0.0%', '0.2%'), false); // 직전 값이 있다
  assert.equal(unclearExpect('미국 GDP·PCE, 성장과 물가에 출렁일 증시', 'PCE 전년 대비 2.8% 상승'), false);
  assert.equal(unclearExpect('미국 GDP·PCE, 성장과 물가에 출렁일 증시', '연율 4.3%'), false);
  assert.equal(unclearExpect('미국 GDP·PCE, 성장과 물가에 출렁일 증시', '동결'), false); // 숫자가 아니다
  assert.equal(unclearExpect('미국 소매판매, 소비 둔화', '0.0%'), false); // 지표가 하나(직전 값을 대표 기준과 함께 붙인다)
  assert.equal(unclearExpect('일본은행 금융정책회의, 엔화', '1.5%'), false); // 미국 지표가 아니다
  assert.equal(unclearExpect('미국 고용보고서, 5,000선', '4.4%'), false); // '%'면 실업률 하나
});
