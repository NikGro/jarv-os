import { useCallback, useEffect, useLayoutEffect, useRef, useState, type UIEvent } from 'react';

/** Ab diesem Abstand vom Ende gilt der Verlauf als „hochgescrollt“. */
const BOTTOM_THRESHOLD = 120;

export function useChatScroll(
  conversationId: string | undefined,
  firstId: string | undefined,
  targetId?: string,
) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const lastScrollTop = useRef(0);
  /** Die unterste Scrollposition nach dem letzten Layout, also so, wie sie zu sehen war. */
  const lastEnd = useRef(0);
  /** Die oberste Nachricht und wo sie stand, bevor ältere darüber erscheinen. */
  const first = useRef<{ conversationId: string | undefined; element: HTMLElement; top: number }>(
    null,
  );
  const [scrollState, setScrollState] = useState({ conversationId, atBottom: true });
  const header = useRef<HTMLDivElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const atBottom = scrollState.conversationId !== conversationId || scrollState.atBottom;

  function setAtBottom(value: boolean) {
    setScrollState({ conversationId, atBottom: value });
  }

  const scrollToBottom = useCallback((behavior: ScrollBehavior) => {
    const element = scroller.current;
    element?.scrollTo({ top: element.scrollHeight, behavior });
  }, []);

  /** Nach jeder Änderung der Größe: am Ende bleiben, falls der Verlauf dort stand. */
  const keepUp = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    if (follow.current) scrollToBottom('auto');
    lastEnd.current = element.scrollHeight - element.clientHeight;
  }, [scrollToBottom]);

  // Der Verlauf läuft hinter Kopf und Eingabefeld durch. Gemessen wird ihre wirkliche Höhe,
  // mit Wesen, Hinweisen und mehrzeiligem Text.
  useLayoutEffect(() => {
    const top = header.current;
    const bottom = footer.current;
    const frame = viewport.current;
    if (!top || !bottom || !frame) return;
    const measure = () => {
      frame.style.setProperty('--under-top', String(top.getBoundingClientRect().height) + 'px');
      frame.style.setProperty(
        '--under-bottom',
        String(bottom.getBoundingClientRect().height) + 'px',
      );
      keepUp();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(top);
    observer.observe(bottom);
    return () => {
      observer.disconnect();
    };
  }, [keepUp]);

  // Erscheinen oben ältere Nachrichten, bleibt stehen, was die Person gerade liest.
  useLayoutEffect(() => {
    const element = scroller.current;
    const before = first.current;
    if (element && before?.conversationId === conversationId && before?.element.isConnected) {
      if (!follow.current)
        element.scrollTop = lastScrollTop.current + before.element.offsetTop - before.top;
    }
    const top = firstId && document.getElementById('message-' + firstId);
    first.current = top ? { conversationId, element: top, top: top.offsetTop } : null;
  }, [conversationId, firstId]);

  // Beim Gesprächswechsel ans Ende springen und wieder mitlaufen.
  useLayoutEffect(() => {
    const target = targetId
      ? scroller.current?.querySelector('#' + CSS.escape('message-' + targetId))
      : null;
    if (target) {
      follow.current = false;
      target.scrollIntoView({ block: 'center', inline: 'nearest' });
    } else {
      follow.current = true;
      lastScrollTop.current = 0;
    }
    keepUp();
  }, [conversationId, keepUp, targetId]);

  // Wächst der Inhalt (Text, Widgets, Bilder), folgt der Verlauf, solange er unten stand.
  useEffect(() => {
    const element = content.current;
    const history = scroller.current;
    if (!element || !history) return;
    const observer = new ResizeObserver(keepUp);
    observer.observe(element);
    observer.observe(history);
    return () => {
      observer.disconnect();
    };
  }, [keepUp]);

  function onScroll(e: UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    // Wächst das Eingabefeld oder der Inhalt, kurz bevor das Scrollen gemeldet wird, zählt das
    // Ende, das die Person gesehen hat.
    const end = Math.min(el.scrollHeight - el.clientHeight, lastEnd.current);
    const bottom = end - el.scrollTop < BOTTOM_THRESHOLD;
    // Nur wer selbst nach oben scrollt, hält das Mitlaufen an. Ein eigener Sprung ans
    // Ende kann ankommen, nachdem der Inhalt schon weiter gewachsen ist.
    if (bottom) follow.current = true;
    else if (el.scrollTop < lastScrollTop.current - 1) follow.current = false;
    lastScrollTop.current = el.scrollTop;
    if (bottom !== atBottom) setAtBottom(bottom);
  }

  const followNextMessage = useCallback(() => {
    follow.current = true;
    setScrollState({ conversationId, atBottom: true });
  }, [conversationId]);

  function jumpToBottom() {
    follow.current = true;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scrollToBottom(reducedMotion ? 'auto' : 'smooth');
  }

  return {
    scroller,
    content,
    atBottom,
    header,
    footer,
    viewport,
    onScroll,
    followNextMessage,
    jumpToBottom,
  };
}
