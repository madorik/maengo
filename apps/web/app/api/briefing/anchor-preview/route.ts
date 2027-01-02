// 예전 Free 퇴근길 미리 듣기 주소(2026-12-05~2027-01-02, 첫머리 20~30초 + '끝까지는 프리미엄에서…'). 이제 누구나 끝까지 듣는다.
// 배포 전에 열어 둔 화면은 아직 이 주소를 부르므로 전체 음성(api/briefing/anchor-audio)을 그대로 준다
export { GET } from "../anchor-audio/route";

export const maxDuration = 300;
