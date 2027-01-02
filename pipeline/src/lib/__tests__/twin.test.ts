import assert from 'node:assert/strict';
import test from 'node:test';
import { isTwin, TWIN_COSINE } from '../assign';
import { repointItems } from '../repoint';

const at = (s: string) => Date.parse(`${s}:00+09:00`);

// 숫자(거리)와 때는 모두 2026-12-25~2027-01-02 운영 값이다
test('이미 전한 소식은 언론사가 여럿이어도, 시세 기사여도 다시 주지 않는다', () => {
  assert.equal(isTwin({ title: '네이버페이·업비트 기업결합 불허…공정위 “플랫폼 독과점 심화”', at: at('2026-12-30T12:00') }, { title: '공정위, 네이버파이낸셜·두나무 기업결합 불허', at: at('2026-12-30T12:00') }, 0.985), true);
  assert.equal(isTwin({ title: '코스피, 마지막 거래일 1.16% 하락한 5177.80 마감…코스닥 2.27%↑', at: at('2026-12-30T18:06') }, { title: '코스피 1.16% 하락 마감, 연간 22.9% 상승', at: at('2026-12-30T15:37') }, 0.838), true);
  assert.equal(isTwin({ title: '주가 하락 막으려 도입한 공매도 규제…기업에는 이득이라고? [너드의 투자법]', at: at('2026-12-28T18:46') }, { title: '공매도 규제 기업, 발명가 유치·유지율 높아', at: at('2026-12-28T05:00') }, 0.953), true);
});

test('이어지는 시장 소식과 새 전개는 다른 소식이다', () => {
  // 다음 날 뉴욕 마감(0.921), 이틀 뒤 코스피 마감(0.88)
  assert.equal(isTwin({ title: '뉴욕증시 사흘째 하락, 다우 5만선 아래로', at: at('2026-12-31T06:10') }, { title: '뉴욕증시 이틀째 하락, 나스닥 0.62% 내려', at: at('2026-12-30T06:10') }, 0.921), false);
  assert.equal(isTwin({ title: '코스피 1.16% 하락 마감', at: at('2026-12-30T15:37') }, { title: '코스피 2.05% 하락해 5,139.09 마감', at: at('2026-12-28T15:37') }, 0.88), false);
  // 사흘 뒤 뒤집힌 소식(0.898), 같은 날 다른 이야기(0.869)
  assert.equal(isTwin({ title: '트럼프, 대중 반도체 수출통제법 서명 않기로', at: at('2026-12-28T06:35') }, { title: '중국, 트럼프 반도체 수출통제법 서명 방침에 대응 경고', at: at('2026-12-25T05:30') }, 0.898), false);
  assert.equal(isTwin({ title: '금융지주 회장 4명, 한은 금리 추가 인상 전망', at: at('2027-01-01T07:00') }, { title: '금융지주 회장들, 2027년 성장률 3.1~4% 전망', at: at('2027-01-01T07:00') }, 0.869), false);
});

test('한 목록 안에서는 시세 기사도 아주 가까울 때만 같은 소식으로 본다', () => {
  const a = { title: '코스닥 3.27% 급등, 외국인 순매수', at: at('2026-12-29T15:50') };
  const b = { title: '코스피 1.93% 반등해 5,200선 회복', at: at('2026-12-29T15:40') };
  assert.equal(isTwin(a, b, 0.86), true);
  assert.equal(isTwin(a, b, 0.86, TWIN_COSINE), false);
});

test('합쳐진 묶음은 공통 목록에서도 남긴 묶음이 된다', () => {
  const items = [
    { c: 1, t: 'economy' },
    { c: 72849, t: 'economy', k: 'changed', b: '골드만삭스 전망', w: 'past' },
    { c: 3, t: 'economy' },
  ];
  assert.deepEqual(repointItems(items, 72849, 72837), [items[0], { c: 72837, t: 'economy', k: 'changed', b: '골드만삭스 전망', w: 'past' }, items[2]]);
  assert.equal(repointItems(items, 99, 72837), null);
  // 둘 다 있으면 앞자리 하나만, 표시는 있는 쪽 것
  assert.deepEqual(
    repointItems(
      [
        { c: 10, t: 'economy' },
        { c: 5, t: 'economy' },
        { c: 11, t: 'stock', k: 'changed' },
      ],
      11,
      10,
    ),
    [
      { c: 10, t: 'economy', k: 'changed' },
      { c: 5, t: 'economy' },
    ],
  );
});
