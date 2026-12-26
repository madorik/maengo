import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dartText, earningsCorp, EARNINGS_WEEK_MAX, isConsolidated, isPrelimReport, isScheduleReport, parseEarningsDate, parsePrelim, prelimText, wonText } from '../dart';
import { outlookCandidates } from '../outlook';

// 2026-10 실제 공시 본문(필요한 칸만)
const IR = '기업설명회(IR) 개최(안내공시) 1. 일시 및 장소 일시 2026-10-29 10:00 장소 - 2. 참가 대상자 투자자, Analyst 및 언론 등 3. 개최목적 2026년 3분기 경영실적 발표 4. 개최방법 Conference Call 5. 후원기관 - 6. 주요 설명회내용(요약) 2026년 3분기 경영실적 및 Q&A 7. 결정일자 2026-10-08';
const ROADSHOW = '1. 일시 및 장소 일시 2026-11-04 09:00 장소 유럽/미국/아시아 3. 개최목적 해외지역 방문 IR (Non-Deal Roadshow) 실시 4. 개최방법 투자자 면담 (One-on-One 및 소그룹) 5. 후원기관 CLSA 6. 주요 설명회내용(요약) 2026년 3분기 경영실적 설명 및 질의응답 7. 결정일자 2026-11-04';
const NOTICE = '결산실적공시 예고(안내공시) 2. 결산대상기간 시작일 2026-01-01 종료일 2026-09-30 3. 결산실적 공시예정일 2026-10-21 4. 기타';
const PRELIM =
  '실적기간 당기실적 2026-07-01 ~ 2026-09-30 전기실적 2026-04-01 ~ 2026-06-30 1. 연결실적내용 단위 : 조원, % 매출액 당해실적 195.00 171.50 13.70 - 86.06 126.59 - 누계실적 500.37 - - - 239.77 108.69 - 영업이익 당해실적 107.40 89.49 20.01 - 12.17 782.50 - 누계실적 254.13 - 당기순이익 당해실적 - - - - - - - 누계실적 -';

test('전자공시 제목: 실적 예고·잠정실적만, 자회사 것과 전망은 뺀다', () => {
  assert.ok(isScheduleReport('기업설명회(IR)개최(안내공시)               '));
  assert.ok(isScheduleReport('결산실적공시예고(안내공시)'));
  assert.ok(isPrelimReport('[기재정정]연결재무제표기준영업(잠정)실적(공정공시)  '));
  assert.ok(!isPrelimReport('연결재무제표기준영업(잠정)실적(공정공시)(자회사의 주요경영사항)'));
  assert.ok(!isPrelimReport('연결재무제표기준영업실적등에대한전망(공정공시)'));
  assert.ok(isConsolidated('연결재무제표기준영업(잠정)실적(공정공시)') && !isConsolidated('영업(잠정)실적(공정공시)'));
});

test('실적 발표일: 설명회·예고 공시에서 읽고, 해외 방문과 이미 지난 날은 뺀다', () => {
  assert.deepEqual(parseEarningsDate(IR, '2026-10-08'), { date: '2026-10-29', quarter: '3분기' });
  assert.deepEqual(parseEarningsDate(NOTICE, '2026-10-07'), { date: '2026-10-21', quarter: '3분기' });
  assert.equal(parseEarningsDate(ROADSHOW, '2026-10-20'), null);
  assert.equal(parseEarningsDate(IR, '2026-10-29'), null);
  assert.equal(parseEarningsDate('본문 없음', '2026-10-08'), null);
});

test('잠정실적: 분기 매출·영업이익과 증감, 석 달치가 아니면 없음', () => {
  const p = parsePrelim(PRELIM)!;
  assert.equal(p.period, '2026년 3분기');
  assert.deepEqual(p.rows.map((r) => [r.label, wonText(r.now), r.yoy, r.qoq]), [
    ['매출', '195조 원', 126.6, 13.7],
    ['영업이익', '107.4조 원', 782.5, 20],
  ]);
  assert.match(prelimText('삼성전자', p), /^삼성전자가 .*영업이익 107\.4조 원\(1년 전 같은 분기보다 782\.5% 증가/);
  assert.equal(parsePrelim(PRELIM.replace('2026-07-01 ~ 2026-09-30', '2026-09-01 ~ 2026-09-30')), null);
  assert.equal(wonText(-296_900_000_000), '−2,969억 원');
});

test('일정 제목에서 회사 찾기: 이름에 회사 하나와 실적이 있을 때만', () => {
  assert.equal(earningsCorp('삼성전자 4분기 실적, 반도체 반전 카드')?.name, '삼성전자');
  assert.equal(earningsCorp('SK하이닉스 실적 발표, 삼성전자 뒤이을까')?.name, 'SK하이닉스');
  assert.equal(earningsCorp('삼성전자·SK하이닉스 실적, 반도체 운명'), null);
  assert.equal(earningsCorp('미국 고용보고서, 삼성전자 실적 앞두고'), null);
  assert.equal(earningsCorp('카카오뱅크 실적 발표'), null);
});

test('실적 발표 예고는 그 주 일정 후보로, 여덟 곳까지만', () => {
  const earnings = Array.from({ length: 12 }, (_, i) => ({ name: `회사${i}`, date: '2026-10-29', quarter: '3분기' }));
  const out = outlookCandidates('2026-10-26', { us: [], watches: [], news: [], earnings: [...earnings, { name: '다음 주', date: '2026-11-05', quarter: '' }] });
  const mine = out.filter((c) => /실적 발표/.test(c.text));
  assert.equal(mine.length, EARNINGS_WEEK_MAX);
  assert.ok(mine.every((c) => c.source === 'calendar' && c.date === '2026-10-29'));
});

test('공시 본문 HTML에서 글만', () => {
  assert.equal(dartText('<style>td{}</style><td>매출액</td>\n<td>&nbsp;1&amp;2</td>'), '매출액 1&2');
});
