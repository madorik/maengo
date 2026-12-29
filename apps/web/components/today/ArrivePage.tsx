"use client";

import { Component, createRef, type ReactNode } from "react";
import { ARRIVE_MS, startArrival } from "@/lib/briefing-open";

/** 앞 화면의 사본: 보이기만 하고, 화면을 찾는 코드(기능 안내·듣는 줄 따라가기·라벨)가 이것을 잡지 않게 표시를 모두 뗀다 */
function copyOf(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  for (const n of copy.querySelectorAll("dialog, script, audio")) n.remove();
  for (const n of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) for (const a of [...n.attributes]) if (a.name === "id" || a.name.startsWith("data-")) n.removeAttribute(a.name);
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  copy.classList.add("arrive-old");
  return copy;
}

/**
 * 켜 둔 화면에서 새 브리핑으로 바뀔 때(어제 것 → 오늘 것, 출근길 → 퇴근길) 앞 화면 위로 새 화면이 위에서 한 번 내려온다(2026-12-29 1안).
 * 그 전엔 내용이 말없이 바뀌어 새로 받은 줄 몰랐다. 바뀌기 직전 모습을 떠야 해서(getSnapshotBeforeUpdate) 클래스로 쓴다.
 * 내용이 통째로 바뀌므로 맨 위로 올린다. 시트가 열려 있거나 화면이 안 보이거나 움직임을 줄인 기기면 움직이지 않는다
 */
export class ArrivePage extends Component<{ /** 브리핑 키(lib/briefing-when.ts) */ id: string; /** 지난 브리핑인지 */ old: boolean; className: string; children: ReactNode }, object, HTMLElement | null> {
  private host = createRef<HTMLDivElement>();
  private page = createRef<HTMLDivElement>();
  private stop: (() => void) | null = null;

  componentDidMount() {
    if (!this.props.old) startArrival(this.props.id);
  }

  getSnapshotBeforeUpdate(prev: { id: string }): HTMLElement | null {
    const page = this.page.current;
    if (!page || this.props.id <= prev.id || document.visibilityState !== "visible" || document.querySelector("dialog[open]")) return null;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
    this.stop?.();
    return copyOf(page);
  }

  componentDidUpdate(_prev: unknown, _state: unknown, old: HTMLElement | null) {
    const page = this.page.current;
    const host = this.host.current;
    if (!old || !page || !host) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    host.prepend(old);
    page.classList.add("arrive-page");
    const done = () => {
      clearTimeout(t);
      old.remove();
      page.classList.remove("arrive-page");
      this.stop = null;
    };
    const t = setTimeout(done, ARRIVE_MS);
    this.stop = done;
  }

  componentWillUnmount() {
    this.stop?.();
  }

  render() {
    return (
      <div ref={this.host} className="relative">
        <div ref={this.page} className={this.props.className}>
          {this.props.children}
        </div>
      </div>
    );
  }
}
