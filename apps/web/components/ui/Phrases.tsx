import { Fragment } from "react";
import { phrases, phraseWidth } from "@/lib/phrase";

/** 한 덩어리를 붙여 둘 수 있는 폭(한글 자 수 어림). 이보다 길면 한 줄에 다 못 들어갈 수 있어 덩어리 안에서도 줄을 바꾸게 둔다 */
const KEEP_MAX = 12;

/**
 * 큰 제목을 뜻 덩어리 사이에서만 줄 바꾸기(lib/phrase.ts, 2026-12-10 사용자 '연준 .. 인상, 오늘 밤 / 미국 물가가 남은 관문 이런식으로 해야해').
 * 덩어리는 줄바꿈 없이 붙이고, 말줄임표 뒤처럼 띄어쓰기 없이 끊어도 되는 곳엔 <wbr>. 쓰는 곳에 text-balance를 두면 덩어리 사이 가운데 두 줄 길이가 고른 곳에서 끊는다
 * (앞에서부터 채우면 '…미국 물가가 / 남은 관문'처럼 끝이 짧게 남는다)
 */
export function Phrases({ text }: { text: string }) {
  return (
    <>
      {phrases(text).map((p, i) => (
        <Fragment key={i}>
          {i > 0 && (p.sep === " " ? " " : <wbr />)}
          {phraseWidth(p.text) <= KEEP_MAX ? <span className="whitespace-nowrap">{p.text}</span> : p.text}
        </Fragment>
      ))}
    </>
  );
}
