import { actState } from './feed/develop';
import { josa } from './util/josa';

// 이미 정해진 일을 '기대'로 쓴 글 바로잡기(2026-12-28 첫 평일 점검 → 사용자 '작은 문제 셋도 고쳐').
// 연합뉴스는 '전날 발표된 미·중 무역휴전 6개월 연장에 따른 낙관론'이라고 썼는데 소식 요약이 '미·중 무역휴전 연장 기대와 기술주 매수세가'로 줄였고,
// 이슈 줄과 앵커 원고가 그것을 그대로 옮겼다. 낱말이 다 자료에 있어 숫자·근거 확인을 넘는다. 순수 함수

/** 되고 나면 '기대'일 수 없는 결정. 인상·인하는 '추가 인하 기대'처럼 다음 것을 말할 때가 많아 넣지 않는다 */
const DECISIONS = '서명|연장|합의|타결|체결|통과|가결|발효|승인|해제|종전';
/** '무역휴전 연장 기대와'·'무역휴전 6개월 연장 기대감에'. '기대가 커졌다'·'기대를 키웠다'는 기대가 주인공이라 빼면 말이 안 돼 건드리지 않는다 */
const HOPE = new RegExp(`([가-힣A-Za-z·]{2,})(\\s(?:\\d+\\s?(?:개월|년|주|일)\\s?)?)(${DECISIONS})\\s?기대감?(와|과|로|에(?!서))`, 'g');

const loose = (w: string) => [...w].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s?');

/** 자료가 그 일의 그 결정을 이미 된 일로 말하는지. 아직이라는 말(가능성·전망·논의)이 하나라도 있으면 아니다. '기대'는 우리 요약이 잘못 줄인 것일 수 있어 세지 않는다 */
function decided(topic: string, act: string, source: string): boolean {
  let done = false;
  for (const m of source.matchAll(new RegExp(`${loose(topic)}([^.!?\\n]{0,30}?)${act}`, 'g'))) {
    const at = m.index + m[0].length;
    const tail = source.slice(at, at + 14);
    if (/^\s?기대/.test(tail)) continue;
    const state = actState(source[at - act.length - 1] ?? '', tail);
    if (state === 'plan' || state === 'no') return false;
    if (state) done = true;
  }
  return done;
}

/** '무역휴전 연장 기대와 …' → '무역휴전 연장과 …'(자료에서 이미 연장된 때만) */
export function withDecided(text: string, source: string): string {
  return text.replace(HOPE, (whole, topic: string, gap: string, act: string, j: string) => {
    if (!decided(topic, act, source)) return whole;
    const said = `${topic}${gap}${act}`;
    return j === '에' ? `${said}에` : j === '로' ? josa(said, '으로', '로') : josa(said, '과', '와');
  });
}
