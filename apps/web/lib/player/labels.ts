/**
 * 음성을 기다리는 동안 알려 주는 말과 어림 시간(2026-11-27 사용자: 만드는 10초 동안 지루하지 않게, 기다릴 수 있는 시간을 알려 주자, 음성으로도).
 * Free(Chirp)는 소식 하나를 한 번에 만들어 약 11초, Premium(Gemini)은 약 5초(2026-11-27 잼).
 * 기다린 시간에 따라 단계가 바뀌고, 화면의 기다림 칸(components/listen/WaitProgress.tsx)과 안내 음성(public/voice-samples/wait-*.mp3,
 * scripts/voice-samples.ts --wait)이 같은 때 같은 말을 한다. 안내 음성은 기다리기 시작하고 WAIT_DELAY_MS 뒤에 처음부터 나온다
 */
export const WAIT = {
  // 2026-12-04 사용자 '10초 이런 수치는 얘기하지 말고, 사용자가 지루해하지 않을 멘트' → 시간 약속 없이 사실대로('만들고 있어요') + 기다리는 동안 꿀팁 하나
  // 같은 날 사용자 '목소리를 만들고 있어요라는 말이 이상해' → '오늘의 뉴스를 음성으로 다듬고 있어요, 뭐 이런 느낌'
  title: "오늘의 뉴스를 음성으로 다듬고 있어요",
  premiumTitle: "지금 이 목소리가 Premium이에요",
  thanksTitle: "기다려 주셔서 고마워요",
} as const;

/** 기다리기 시작하고 안내 음성이 처음부터 나오기까지(이미 만든 음성은 보통 이 안에 열려 안내가 들리지 않는다, PlayerProvider) */
export const WAIT_DELAY_MS = 800;

export interface WaitStage {
  /** 기다리기 시작하고 이만큼 지나면 이 단계 */
  atMs: number;
  title: string;
  note: string;
  /** 떠 있는 막대의 둘째 줄(글 자리 170px, 12px 글자로 14자 안팎) */
  short: string;
  /** 안내 음성이 이때 하는 말('~'처럼 읽기 어색한 기호는 뺀다. 느낌표는 들뜬 억양('이써엿!')이 붙어 마침표로, 2026-12-04 사용자) */
  say: string;
}

/** 기다리는 동안 들려주는 꿀팁 하나(화면 제목·둘째 줄·막대·음성) */
export type WaitTip = Omit<WaitStage, "atMs"> & { premiumOnly?: boolean };

/**
 * 기다림 꿀팁(2026-12-04 사용자가 고름: '기다리는 동안 꿀팁', 차례대로). 기다릴 때마다 다음 팁(이 기기가 기억, lib/player/wait-tip.ts).
 * 사실과 맞게: 화면을 꺼도 들리는 건 앱만(휴대폰 웹은 멈춘다), 도장은 브리핑을 들으면 찍힌다(core/abilities), 청취력은 들은 소식마다 오른다
 */
export const WAIT_TIPS: readonly WaitTip[] = [
  { title: "앱에서는 화면을 꺼도 계속 들려요", note: "주머니에 넣고 들어 보세요", short: "화면 꺼도 들려요", say: "알고 계셨나요? 앱에서는 화면을 꺼도 계속 들려요. 주머니에 넣고 들어 보세요." },
  { title: "소식을 들을수록 청취력이 올라요", note: "능력치에서 확인할 수 있어요", short: "들을수록 청취력 쑥", say: "소식을 들을수록 청취력이 올라요. 능력치에서 확인해 보세요." },
  { title: "출퇴근길에 들으면 도장이 찍혀요", note: "도장을 모으면 맹고가 익어요", short: "들으면 도장 쾅", say: "출근길, 퇴근길에 브리핑을 들으면 도장이 찍혀요. 도장을 모으면 맹고가 익어요." },
  { title: "듣는 속도를 바꿀 수 있어요", note: "플레이어의 속도 버튼을 눌러 보세요", short: "속도도 바꿀 수 있어요", say: "듣는 속도가 답답하면 플레이어에서 바꿀 수 있어요." },
  { title: "플레이어는 옆으로 밀어 접어요", note: "다시 밀면 펼쳐져요", short: "옆으로 밀어 접어요", say: "플레이어는 옆으로 밀면 접히고, 다시 밀면 펼쳐져요." },
  { title: "딥리서치도 귀로 들을 수 있어요", note: "이번 주 리포트에서 눌러 보세요", short: "딥리서치도 들어요", say: "이번 주 딥리서치도 귀로 들을 수 있어요. 리포트에서 눌러 보세요.", premiumOnly: true },
];

/**
 * 꿀팁이 나오는 때(기다리기 시작하고). 천천히 읽게 바꾼 뒤(2026-12-04) 첫 말 약 4.3초·Premium 알림 약 6.7초라 그 끝에 맞춰 둔다(화면이 음성보다 먼저 바뀌지 않게)
 */
export const waitTipAt = (premium: boolean) => (premium ? 5800 : 13_200);

/** 이 플랜이 듣는 꿀팁(Premium만인 팁은 Premium에게만) */
export const waitTips = (premium: boolean): readonly WaitTip[] => WAIT_TIPS.filter((t) => premium || !t.premiumOnly);

/**
 * 기다림 단계: 처음('목소리를 만들고 있어요') → (Free만) Premium 목소리 알림 → 꿀팁 하나 → 고마움. 시간 약속('10초')은 하지 않는다.
 * 꿀팁은 기다리는 사람 대부분이 듣게 앞쪽에(Free는 Premium 알림이 끝나는 12초, Premium은 첫 말 뒤 5초. 2026-12-04 실측 Free 약 16초, Premium 약 10초).
 * Free 안내 음성도 Premium(Gemini) 여자 목소리로 만든다(2026-12-01 Premium 목소리 들려주기, 12-04 사용자 '여자 목소리 프리미엄 퀄리티로만')
 */
export function waitStages(premium: boolean, tip = 0): WaitStage[] {
  const tips = waitTips(premium);
  const t = tips[((tip % tips.length) + tips.length) % tips.length]!;
  const tipAt = waitTipAt(premium);
  return [
    { atMs: 0, title: WAIT.title, note: "조금만 기다려 주세요", short: "음성으로 다듬는 중이에요", say: `${WAIT.title}. 조금만 기다려 주세요.` },
    // Free만: 지금 들리는 안내가 Premium 목소리라고 알린다. TTS가 영어로 읽지 않게 말은 '프리미엄'으로 쓴다.
    // '더 자연스러운 말투로 들어 보세요'는 Free인데도 이 목소리로 들려줄 것처럼 들려서 '원한다면 프리미엄으로 사용해 보세요'로(2026-12-01 사용자)
    ...(premium
      ? []
      : [
          {
            atMs: 5800,
            title: WAIT.premiumTitle,
            note: "더 자연스러운 말투를 원한다면 Premium으로 사용해 보세요",
            short: "Premium 목소리예요",
            say: "지금 이 목소리가 프리미엄이에요. 더 자연스러운 말투를 원한다면 프리미엄으로 사용해 보세요.",
          },
        ]),
    { atMs: tipAt, title: t.title, note: t.note, short: t.short, say: t.say },
    { atMs: tipAt + 16_000, title: WAIT.thanksTitle, note: "곧 들려 드릴게요", short: "곧 들려 드릴게요", say: `${WAIT.thanksTitle}. 곧 들려 드릴게요.` },
  ];
}

/** 기다린 시간(ms)의 단계 */
export function waitStageAt(elapsedMs: number, premium: boolean, tip = 0): WaitStage {
  const stages = waitStages(premium, tip);
  return stages.filter((s) => s.atMs <= elapsedMs).at(-1) ?? stages[0]!;
}

/** 기다릴 어림 시간(초). 진행 막대가 이 시간 동안 차오른다 */
export function waitSeconds(premium: boolean): number {
  return premium ? 12 : 20;
}

/**
 * 기다린 시간 → 진행 막대 채움(0~1). 어림 시간까지 0.9까지 거의 곧게 차고, 그 뒤로는 0.97을 넘지 않게 천천히(끝을 모르므로 다 채우지 않는다)
 */
export function waitFill(elapsedMs: number, premium: boolean): number {
  const t = elapsedMs / (waitSeconds(premium) * 1000);
  if (t <= 1) return 0.04 + 0.86 * t;
  return Math.min(0.97, 0.9 + 0.07 * (1 - Math.exp(-(t - 1) * 1.5)));
}
