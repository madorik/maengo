import assert from 'node:assert/strict';
import { test } from 'node:test';
import { figureText, keepNumbers, keepTail, shortLabel, whoOf } from '../insight-card';

test('숫자와 단위는 한 덩어리로(줄바꿈 없는 칸), 나머지 띄어쓰기는 그대로', () => {
  const nb = ' ';
  assert.equal(keepNumbers('국내 거래대금 16조 5,600억 원, 전주 대비 7.9% 증가'), `국내 거래대금 16조${nb}5,600억${nb}원, 전주 대비 7.9% 증가`);
  assert.equal(keepNumbers('수요예측에 1조 3,900억 원 주문'), `수요예측에 1조${nb}3,900억${nb}원 주문`);
  assert.equal(keepNumbers('고객 3,800명 계좌번호 유출'), '고객 3,800명 계좌번호 유출');
  assert.equal(keepNumbers('2027년 3 분기'), '2027년 3 분기');
});

test('핵심 숫자: 앞의 -는 빼기 기호로', () => {
  assert.equal(figureText('-4.6%'), '▼4.6%');
  assert.equal(figureText('+15.5만원'), '▲15.5만 원');
  assert.equal(figureText('9만3,332명'), '9만 3,332명');
  assert.equal(figureText('+2만 5,000 원'), '▲2만 5,000원');
  assert.equal(figureText('820조9000억원'), '820조 9,000억 원');
  assert.equal(figureText('97%'), '97%');
  assert.equal(figureText(' 552명 '), '552명');
});
test('관심 이름 줄이기: 앞말을 떼고 분야는 "○○ 분야"로', () => {
  assert.equal(shortLabel('신경 쓰는 국내 주식'), '국내 주식');
  assert.equal(shortLabel('관심 있는 반도체'), '반도체');
  assert.equal(shortLabel('내 키워드 전기차'), '전기차');
  assert.equal(shortLabel('고른 IT/과학 분야'), 'IT/과학 분야');
  assert.equal(shortLabel('자주 보는 경제'), '경제 분야');
  assert.equal(shortLabel('IT·개발 일'), 'IT·개발 일');
  assert.equal(shortLabel('전세'), '전세');
});

test('카드가 짚을 관심: 고른 사정·키워드가 분야보다 먼저', () => {
  assert.equal(whoOf(['고른 경제 분야', '신경 쓰는 국내 주식']), '국내 주식');
  assert.equal(whoOf(['신경 쓰는 미국 주식', '신경 쓰는 대출 이자']), '미국 주식');
  assert.equal(whoOf(['고른 부동산 분야']), '부동산 분야');
  assert.equal(whoOf([]), '');
  assert.equal(whoOf(undefined), '');
});


test('큰 제목은 뜻 단위로: 마지막 조사 낱말 뒤 서술 덩어리를 묶는다(2026-12-05)', () => {
  const nb = '\u00a0';
  assert.equal(keepTail('AI주 저평가 기대와 실적 우려가 함께 남아 있어요.'), `AI주 저평가 기대와 실적 우려가 함께${nb}남아${nb}있어요.`);
  assert.equal(keepTail('주택담보대출 이자 부담이 커지고 있어요.'), `주택담보대출 이자 부담이 커지고${nb}있어요.`);
  // 서술 덩어리가 길면 끝 낱말만 붙인다
  assert.equal(keepTail('코스피가 외국인 매도와 반도체 실적 걱정으로 크게 흔들리며 떨어졌어요.'), `코스피가 외국인 매도와 반도체 실적 걱정으로 크게 흔들리며${nb}떨어졌어요.`);
  assert.equal(keepTail('금리 동결'), `금리${nb}동결`);
});

test('칸 숫자의 쉼표·띄어쓰기를 하나로(2026-12-27 점검)', async () => {
  const { figureParts } = await import('../issue-view');
  const cases: [string, string, string][] = [
    ['8조5000억원', '8조 5,000', '억 원'],
    ['1만7000명', '1만 7,000', '명'],
    ['1천100만명', '1,100', '만 명'],
    ['5만9천여명', '5만 9천', '여 명'],
    ['580여개사', '580', '여 개사'],
    ['20곳이상', '20', '곳 이상'],
    ['10억달러이상', '10', '억 달러 이상'],
    ['25%이상', '25%', '이상'],
    ['약87조원', '약 87', '조 원'],
    ['1만~6만달러', '1만~6만', '달러'],
    ['3천대', '3천', '대'],
    ['43만호', '43', '만 호'],
  ];
  for (const [raw, num, unit] of cases) assert.deepEqual([figureParts(figureText(raw)).num, figureParts(figureText(raw)).unit], [num, unit], raw);
  for (const same of ['2027년', '5000선 회복', '제3여객터미널', '4000~9300', '2026년 12월']) assert.equal(figureText(same), same);
});
