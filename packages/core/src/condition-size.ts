// 조건의 크기를 빠뜨린 숫자 고치기(2026-12-27 일요일 오후 예행연습). 소식은 '금리가 0.25%p 오르면 자영업자 이자가 1조 9천억 원 늘어난다'인데
// 원고는 '금리가 오를 경우 연간 이자 부담이 1조 9천억 원 늘어날 것', 큰 제목 초안은 '금리 오르면 이자 1.9조 원 증가'였다. 얼마나 오를 때인지 없으면 뒤 숫자가 틀린 말이 된다.
// AI 재검토가 어떤 칸은 잡고 원고는 놓쳐서 규칙으로 넣는다. 소식에 그 크기가 하나로 정해져 있을 때만. 순수 함수

const SUBJECT = '금리|환율|유가|관세율|관세|임금|세율|물가';
const UP = '오르면|오를\\s?(?:경우|때|시)|상승하면|상승할\\s?(?:경우|때|시)|상승\\s?시|인상되면|인상하면|인상될\\s?(?:경우|때)|높아지면|뛰면';
const DOWN = '내리면|내릴\\s?(?:경우|때|시)|하락하면|하락할\\s?(?:경우|때|시)|하락\\s?시|인하되면|인하하면|인하될\\s?(?:경우|때)|낮아지면|떨어지면';
const SIZE = '\\d+(?:\\.\\d+)?\\s?(?:%\\s?(?:p|포인트)|%|원|달러)';
const SIZED = new RegExp(`(${SUBJECT})(?:[가이은는]|가\\s?지금보다)?\\s?(?:약\\s?)?(${SIZE})\\s?(?:씩\\s?|만\\s?|더\\s?)?(?:(${UP})|(${DOWN}))`, 'g');
const BARE = new RegExp(`(${SUBJECT})([가이은는]?)\\s(?:(${UP})|(${DOWN}))`, 'g');
/** 조건 뒤에 얼마가 되는지 말한 글인지 */
const AMOUNT = /\d[\d,.]*\s?(?:[조억만천]+\s?)?(?:[\d,.]+\s?[조억만천]*\s?)?(?:원|명|달러|%)/;

const wayOf = (up: string | undefined) => (up ? 'up' : 'down');

/** 조건('금리가 오르면') 뒤에 숫자가 있는데 크기가 빠졌으면 소식의 크기를 넣는다. 소식에 그 크기가 없거나 둘 이상이면 그대로. spoken이면 '%p'를 '%포인트'로 */
export function withConditionSize(text: string, source: string, o: { spoken?: boolean } = {}): string {
  const sizes = new Map<string, Set<string>>();
  for (const m of source.matchAll(SIZED)) {
    const key = `${m[1]}|${wayOf(m[3])}`;
    if (!sizes.has(key)) sizes.set(key, new Set());
    sizes.get(key)!.add(m[2]!.replace(/\s/g, '').replace(/%포인트$/, '%p'));
  }
  if (!sizes.size) return text;
  return text.replace(BARE, (whole, subject: string, josa: string, up: string | undefined, down: string | undefined, at: number) => {
    const found = sizes.get(`${subject}|${wayOf(up)}`);
    // 그 조건이 있는 문장(마침표까지) 안에 숫자가 있을 때만
    const rest = text.slice(at + whole.length).split(/(?<=[가-힣])\.(?:\s|$)|\n/)[0]!;
    if (found?.size !== 1 || !AMOUNT.test(rest)) return whole;
    const size = [...found][0]!;
    return `${subject}${josa} ${o.spoken ? size.replace(/%p$/, '%포인트') : size} ${up ?? down}`;
  });
}
