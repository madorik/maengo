import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { WAIT_DELAY_MS, waitFill, waitStageAt, waitStages, waitTips } from '../labels';
import { waitCues, waitPath, waitSpeechLeftMs, waitTipCount } from '../../voice-samples';

describe('기다림 단계(화면과 안내 음성이 같은 때 같은 말)', () => {
  // 2026-12-04 사용자: 시간 약속('10초') 없이, 지루하지 않게 꿀팁 하나(차례대로), 안내는 여자 목소리 Premium 음질로만
  it('Free: 처음 → 5.8초 Premium 목소리 알림 → 13.2초 꿀팁 → 29.2초 고마움, 시간 숫자는 말하지 않는다', () => {
    assert.equal(waitStageAt(0, false).title, '오늘의 뉴스를 음성으로 다듬고 있어요');
    assert.equal(waitStageAt(6000, false).title, '지금 이 목소리가 Premium이에요');
    assert.equal(waitStageAt(13_500, false, 0).title, '앱에서는 화면을 꺼도 계속 들려요');
    assert.equal(waitStageAt(13_500, false, 2).title, '출퇴근길에 들으면 도장이 찍혀요');
    assert.equal(waitStageAt(29_500, false).title, '기다려 주셔서 고마워요');
    for (const p of [false, true]) for (let t = 0; t < waitTips(p).length; t++) for (const s of waitStages(p, t)) assert.ok(!/\d+\s*초/.test(`${s.title}${s.note}${s.short}${s.say}`), s.say);
  });
  it('Premium: Premium 알림 없이 첫 말 뒤 5.8초에 꿀팁, Premium만인 팁(딥리서치)이 있다', () => {
    assert.equal(waitStages(true).some((s) => s.title === '지금 이 목소리가 Premium이에요'), false);
    assert.equal(waitStageAt(6000, true, 0).title, '앱에서는 화면을 꺼도 계속 들려요');
    assert.equal(waitTips(true).length, waitTips(false).length + 1);
    assert.equal(waitStageAt(6000, true, 5).title, '딥리서치도 귀로 들을 수 있어요');
    // Free는 딥리서치 팁이 없고 번호는 돌아간다
    assert.equal(waitStageAt(13_500, false, 5).title, waitStageAt(13_500, false, 0).title);
  });
  it('막대 한 줄은 좁은 자리용 짧은 말(15자 안)', () => {
    for (const p of [false, true]) for (let t = 0; t < waitTips(p).length; t++) for (const s of waitStages(p, t)) assert.ok(s.short.length <= 15, s.short);
  });
  it("안내 음성에는 '~'를 넣지 않는다", () => {
    for (const p of [false, true]) for (let t = 0; t < waitTips(p).length; t++) for (const s of waitStages(p, t)) assert.ok(!s.say.includes('~'), s.say);
  });
  it('안내 음성의 말은 단계 시각에서 안내가 늦게 켜지는 만큼 앞당기고, 팁마다 파일 하나', () => {
    const cues = waitCues('chirp', 1);
    assert.deepEqual(
      cues.map((c) => c.atMs),
      waitStages(false, 1).map((s) => Math.max(0, s.atMs - WAIT_DELAY_MS)),
    );
    assert.equal(cues[0]!.text, '오늘의 뉴스를 음성으로 다듬고 있어요. 조금만 기다려 주세요.');
    assert.equal(cues[2]!.text, '소식을 들을수록 청취력이 올라요. 능력치에서 확인해 보세요.');
    assert.equal(waitCues('gemini').length, 3);
    assert.equal(waitTipCount('chirp'), 5);
    assert.equal(waitTipCount('gemini'), 6);
    assert.equal(waitPath('chirp', 0), '/voice-samples/wait-tip1.mp3');
    assert.equal(waitPath('gemini', 5), '/voice-samples/gemini-wait-tip6.mp3');
  });
  it('진행 막대는 끝까지 채우지 않는다', () => {
    assert.ok(waitFill(20_000, false) <= 0.9 + 1e-9);
    assert.ok(waitFill(120_000, false) < 0.97 + 1e-9);
    assert.ok(waitFill(6000, false) < waitFill(9000, false));
  });
  it('음성이 다 되어도 안내가 하던 말은 끝낸다: 말 구간 안이면 남은 시간, 말 사이·끝이면 0, 8초까지만', () => {
    const spans = { 'wait-tip1.mp3': [[0, 4090], [4760, 10683]], 'gemini-wait-tip1.mp3': [[0, 20_000]] };
    assert.equal(waitSpeechLeftMs('chirp', 0, 1000, spans), 3090);
    assert.equal(waitSpeechLeftMs('chirp', 0, 4400, spans), 0); // 말 사이(띵)
    assert.equal(waitSpeechLeftMs('chirp', 0, 9683, spans), 1000);
    assert.equal(waitSpeechLeftMs('chirp', 0, 10_683, spans), 0);
    assert.equal(waitSpeechLeftMs('chirp', 1, 1000, spans), 0); // 구간을 모르면 붙잡지 않는다
    assert.equal(waitSpeechLeftMs('gemini', 0, 1000, spans), 8000);
    // 실제 안내 파일의 구간 표가 있다(scripts/voice-samples.ts --wait가 적는다)
    for (const e of ['chirp', 'gemini'] as const) for (let t = 0; t < waitTipCount(e); t++) assert.ok(waitSpeechLeftMs(e, t, 1000) > 0, `${e}/${t}`);
  });
});
