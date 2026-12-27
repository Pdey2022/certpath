import { useEffect, useRef, useState } from "react";

// Both pilot menus precede their toggle in document order.
export function useMobileMenu() {
  const [mobile, setMobile] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (mobile) {
      const current = menu.current?.querySelector<HTMLAnchorElement>('a[aria-current="page"]');
      (current ?? menu.current?.querySelector<HTMLAnchorElement>("a[href]"))?.focus();
    }
  }, [mobile]);
  function escape(event: React.KeyboardEvent) {
    if (mobile && event.key === "Escape" && !event.defaultPrevented) {
      setMobile(false);
      toggle.current?.focus();
    }
  }
  return { mobile, setMobile, menu, toggle, escape };
}
