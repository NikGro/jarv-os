import { useCallback, useEffect, useLayoutEffect, useRef, useState, type UIEvent } from 'react';

/** Ab diesem Abstand vom Ende gilt der Verlauf als „hochgescrollt“. */
const BOTTOM_THRESHOLD = 120;

export function useChatScroll(conversationId: string | undefined, targetId?: string) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const lastScrollTop = useRef(0);
  const [scrollState, setScrollState] = useState({ conversationId, atBottom: true });
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const atBottom = scrollState.conversationId !== conversationId || scrollState.atBottom;

  function setAtBottom(value: boolean) {
    setScrollState({ conversationId, atBottom: value });
  }

  const scrollToBottom = useCallback((behavior: ScrollBehavior) => {
    const element = scroller.current;
    element?.scrollTo({ top: element.scrollHeight, behavior });
  }, []);

  const updateEdges = useCallback((element: HTMLDivElement) => {
    const top = element.scrollTop > 2;
    const bottom = element.scrollHeight - element.scrollTop - element.clientHeight > 2;
    setEdges((current) =>
      current.top === top && current.bottom === bottom ? current : { top, bottom },
    );
  }, []);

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
    if (scroller.current) updateEdges(scroller.current);
  }, [conversationId, scrollToBottom, targetId, updateEdges]);

  // Wächst der Inhalt (Text, Widgets, Bilder), folgt der Verlauf, solange er unten stand.
  useEffect(() => {
    const element = content.current;
    const viewport = scroller.current;
    if (!element || !viewport) return;
    const observer = new ResizeObserver(() => {
      if (follow.current) scrollToBottom('auto');
      updateEdges(viewport);
    });
    observer.observe(element);
    observer.observe(viewport);
    return () => {
      observer.disconnect();
    };
  }, [scrollToBottom, updateEdges]);

  function onScroll(e: UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    updateEdges(el);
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

  return { scroller, content, atBottom, edges, onScroll, followNextMessage, jumpToBottom };
}
