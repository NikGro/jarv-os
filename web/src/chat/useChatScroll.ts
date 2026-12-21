import { useCallback, useEffect, useLayoutEffect, useRef, useState, type UIEvent } from 'react';

/** Ab diesem Abstand vom Ende gilt der Verlauf als „hochgescrollt“. */
const BOTTOM_THRESHOLD = 120;

export function useChatScroll(conversationId: string | undefined, targetId?: string) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const lastScrollTop = useRef(0);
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

  // The unmasked history runs behind the entire header and composer. Their actual
  // heights include the optional creature, notices and multi-line drafts.
  useLayoutEffect(() => {
    const top = header.current;
    const bottom = footer.current;
    const frame = viewport.current;
    if (!top || !bottom || !frame) return;
    const measure = () => {
      frame.style.setProperty('--under-header', String(top.getBoundingClientRect().height) + 'px');
      frame.style.setProperty(
        '--under-composer',
        String(bottom.getBoundingClientRect().height) + 'px',
      );
      if (follow.current) scrollToBottom('auto');
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(top);
    observer.observe(bottom);
    return () => {
      observer.disconnect();
    };
  }, [scrollToBottom]);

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
      scrollToBottom('auto');
    }
  }, [conversationId, scrollToBottom, targetId]);

  // Wächst der Inhalt (Text, Widgets, Bilder), folgt der Verlauf, solange er unten stand.
  useEffect(() => {
    const element = content.current;
    const history = scroller.current;
    if (!element || !history) return;
    const observer = new ResizeObserver(() => {
      if (follow.current) scrollToBottom('auto');
    });
    observer.observe(element);
    observer.observe(history);
    return () => {
      observer.disconnect();
    };
  }, [scrollToBottom]);

  function onScroll(e: UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD;
    // Nur wer selbst nach oben scrollt, hält das Mitlaufen an. Ein eigener Sprung ans
    // Ende kann ankommen, nachdem der Inhalt schon weiter gewachsen ist.
    if (bottom) follow.current = true;
    else if (el.scrollTop < lastScrollTop.current - 1) follow.current = false;
    lastScrollTop.current = el.scrollTop;
    if (bottom !== atBottom) setAtBottom(bottom);
  }

  function followNextMessage() {
    follow.current = true;
    setAtBottom(true);
  }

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
