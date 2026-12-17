export function enableFastNav() {
  if (window.__ftFastNav) return;
  window.__ftFastNav = true;
  document.addEventListener(
    "pointerdown",
    (e) => {
      const a = e.target.closest("a[href]");
      if (!a || a.download || a.target === "_blank") return;
      let url;
      try {
        url = new URL(a.href, location.href);
      } catch {
        return;
      }
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      const id = `prefetch:${url.pathname}${url.search}`;
      if (document.getElementById(id)) return;
      const link = document.createElement("link");
      link.id = id;
      link.rel = "prefetch";
      link.href = url.href;
      document.head.appendChild(link);
    },
    { capture: true, passive: true }
  );
}
