import assert from 'node:assert/strict';
import { test } from 'node:test';
import { impactOf, isAiModelRelease, isKoreaMarketShock, isSecurityThreat, titleImpact } from '../feed/impact';

test('새 AI 모델 출시는 제목으로 알아본다', () => {
  for (const t of [
    'OpenAI, GPT-5.5 출시…추론 속도 두 배',
    'Anthropic releases Claude Opus 5',
    '앤트로픽, 새 AI 모델 공개',
    '구글, 제미나이 3 공개',
    'DeepSeek-V4 is now available',
    '메타, 오픈소스 AI 모델 라마 5 공개',
    'OpenAI launches o5-mini',
    'LG AI연구원, 엑사원 5.0 공개',
    '앤트로픽, 오퍼스 5 출시',
  ])
    assert.ok(isAiModelRelease(t), t);
  for (const t of [
    '삼성, 갤럭시 새 모델 출시',
    '구글 신형 픽셀 모델 공개',
    'GPT-6 출시 임박…다음 달 공개 전망',
    'OpenAI, 새 쇼핑 기능 출시',
    '앤트로픽, IPO 앞두고 매출 15배 급증',
    '현대차, 새 전기차 모델 공개',
  ])
    assert.ok(!isAiModelRelease(t), t);
});

test('보안 위협(취약점·해킹·유출·악성코드)은 제목으로 알아본다', () => {
  for (const t of [
    '크롬 제로데이 취약점, 긴급 패치 배포',
    'SK텔레콤 고객 정보 유출 2,300만 명',
    'Ransomware gang hits US hospital chain',
    'npm 공급망 공격으로 패키지 18개 감염',
    'Hackers exploit Fortinet flaw',
    'CVE-2026-1234: OpenSSH 원격 실행',
  ])
    assert.ok(isSecurityThreat(t), t);
  for (const t of ['서울시 AI 해커톤 개최', '스타트업 그로스 해킹 전략', 'Our first hackathon recap', 'Inside Shopify Hack Days', '보안 업계 채용 늘어']) assert.ok(!isSecurityThreat(t), t);
});

test('제목 무게는 경제 기준(2026-12-04): 시장 급변·금융 보안 사고만 major, AI 모델 출시·금융 밖 유출은 모른다', () => {
  assert.equal(titleImpact('Anthropic releases Claude Opus 5'), null);
  assert.equal(titleImpact('굿닥 9만3천명 개인정보 유출'), null);
  assert.equal(titleImpact('뉴욕증시, AI발 보안 위협 우려에 하락'), null);
  assert.equal(titleImpact('OO카드 고객 정보 유출…금감원 검사'), 'major');
  assert.equal(titleImpact('코스피 4.8% 급락하며 매도 사이드카 발동'), 'major');
  assert.equal(titleImpact('코스닥 3.2% 급등 마감'), 'major');
  assert.equal(titleImpact('코스피 0.8% 하락 마감'), null);
  assert.equal(titleImpact('서울 아침 기온 영하'), null);
});

test('AI가 매긴 무게가 있으면 제목보다 그것을 따른다(시장 급변 제목은 앞선다)', () => {
  assert.equal(impactOf({ title: '코스피 5.1% 폭락, 서킷브레이커' }), 'major');
  assert.equal(impactOf({ impact: 'notable', title: '코스피 4.8% 급락하며 매도 사이드카 발동' }), 'major');
  assert.equal(impactOf({ impact: 'routine', title: 'OO카드 해킹 피해' }), 'routine');
  assert.equal(impactOf({ impact: 'major', title: '금통위, 기준금리 동결' }), 'major');
  assert.equal(impactOf({ impact: null, title: null }), null);
});

test('장중 급변 알림 제목(국내, 2026-12-04, 리뷰 뒤 다시)', () => {
  for (const t of [
    '[속보] 코스피 4.8% 급락…매도 사이드카 발동',
    '코스피 매도 사이드카 발동',
    '코스닥 5% 폭락, 서킷브레이커 발동',
    '사이드카 발동…코스피 급락',
    '코스피 3.2% 급등',
    '코스피, 4.8% 급락 마감',
    '코스피, 외국인 매도에 4% 급락',
    '코스피 5,000선 붕괴…4.8% 급락',
  ])
    assert.ok(isKoreaMarketShock(t), t);
  for (const t of [
    '코스피 1.2% 하락 마감',
    '코스피 0.3% 급락',
    '사이드카 발동 가능성 커져',
    '일본 닛케이 5% 급락에 사이드카',
    '나스닥 3% 급락',
    '코스피 사이드카 해제',
    '코스피 5,000선 회복',
    '인도 증시 사이드카 발동',
    '인도네시아 증시 서킷브레이커 발동',
    '비트코인 급락에 서킷브레이커 발동',
    '서킷브레이커 발동',
    '코스닥 신규 상장 OO 따블 200% 급등',
    '지난달 코스피 10% 급락 때 개인은 순매수',
    '[그래픽] 코스피 사이드카 발동 사례',
    '"코스피 사이드카 발동할 듯"',
  ])
    assert.ok(!isKoreaMarketShock(t), t);
});

test('시장 급변(큰 소식) 판정: 쉼표 뒤 숫자도, 0.3%는 아니다', () => {
  assert.equal(titleImpact('코스피, 4.8% 급락 마감'), 'major');
  assert.equal(titleImpact('나스닥 3.5% 급락'), 'major');
  assert.equal(titleImpact('코스피 0.3% 하락'), null);
  assert.equal(titleImpact('코스피 5,000선 돌파'), null);
});

test('급변 판정 리뷰 사례(2026-12-04): 종목·기간 등락은 아니고, 전일 대비·해외 원인은 맞다', () => {
  for (const t of ['코스피 전일 대비 4.8% 급락…사이드카 발동', '뉴욕증시 급락에 코스피 사이드카 발동', '미국발 쇼크에 코스피 5% 급락'])
    assert.ok(isKoreaMarketShock(t), t);
  for (const t of ['코스피 0.5% 상승 마감…삼성전자 5% 급등', '코스피 소폭 하락, SK하이닉스 7% 급락', '코스피, 한 달 새 12.3% 상승', '코스피 1주일간 6% 급락', '코스피 3% 이상 하락 시 사이드카 발동 기준', '2024년 8월 코스피 사이드카 발동 당시 하락률 8.8%'])
    assert.ok(!isKoreaMarketShock(t), t);
  assert.equal(titleImpact('다우기술 5% 급등'), null);
  assert.equal(titleImpact('코스피 연초 대비 37% 상승'), null);
  assert.equal(titleImpact('카카오페이 개인정보 유출'), 'major');
  assert.equal(titleImpact('금융감독원, 보이스피싱 피해 예방 캠페인'), null);
});
