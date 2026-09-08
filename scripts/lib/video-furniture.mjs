/**
 * On-screen furniture for recorded walkthroughs: captions, a progress bar, a
 * highlight ring and full-screen cards.
 *
 * Injected into whichever page is loaded, because a navigation destroys it.
 * Shared by the tour recorder and the HR training recorder so the two videos
 * look like they came from the same place.
 *
 * There is no audio in either. Captions are burned into the frame, which means
 * the video explains itself with the sound off — how most people watch
 * something forwarded to them — and cannot be shown without its closing card.
 */
export const FURNITURE = `
(() => {
  if (window.__wt) return;
  const S = document.createElement("style");
  S.textContent = \`
    #wt-cap {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 2147483647;
      padding: 22px 36px 26px;
      background: linear-gradient(to top, rgba(9,14,32,.97) 58%, rgba(9,14,32,0));
      color: #fff; pointer-events: none;
      font-family: ui-sans-serif, system-ui, "Segoe UI", sans-serif;
      opacity: 0; transition: opacity .35s ease;
    }
    #wt-cap.on { opacity: 1; }
    #wt-cap .t { font-size: 28px; font-weight: 650; letter-spacing: -.01em; line-height: 1.2; }
    #wt-cap .s { font-size: 17px; opacity: .85; margin-top: 6px; max-width: 90ch; line-height: 1.45; }
    #wt-cap .n {
      font-size: 11px; letter-spacing: .16em; text-transform: uppercase;
      opacity: .62; margin-bottom: 8px; font-variant-numeric: tabular-nums;
    }
    #wt-bar { position: fixed; left: 0; bottom: 0; height: 3px; background: #4B7BFF; z-index: 2147483647; transition: width .4s linear; }
    #wt-ring {
      position: fixed; z-index: 2147483646; border: 3px solid #4B7BFF; border-radius: 10px;
      box-shadow: 0 0 0 9999px rgba(9,14,32,.45); pointer-events: none;
      opacity: 0; transition: opacity .3s ease, all .35s ease;
    }
    #wt-ring.on { opacity: 1; }
    #wt-card {
      position: fixed; inset: 0; z-index: 2147483647; background: #0B1024; color: #fff;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center; padding: 7vw; gap: 18px;
      font-family: ui-sans-serif, system-ui, "Segoe UI", sans-serif;
      opacity: 0; transition: opacity .5s ease;
    }
    #wt-card.on { opacity: 1; }
    #wt-card h1 { font-size: 50px; margin: 0; font-weight: 650; letter-spacing: -.02em; line-height: 1.12; }
    #wt-card p { font-size: 20px; margin: 0; opacity: .82; max-width: 76ch; line-height: 1.5; }
    #wt-card ul { margin: 14px 0 0; padding: 0; list-style: none; display: grid; gap: 11px; text-align: left; }
    #wt-card li { font-size: 18px; opacity: .9; padding-left: 26px; position: relative; }
    #wt-card li::before { content: "—"; position: absolute; left: 0; opacity: .5; }
    #wt-card .kicker { font-size: 12px; letter-spacing: .2em; text-transform: uppercase; opacity: .55; }
  \`;
  document.documentElement.appendChild(S);

  const cap = document.createElement("div"); cap.id = "wt-cap";
  cap.innerHTML = '<div class="n"></div><div class="t"></div><div class="s"></div>';
  const bar = document.createElement("div"); bar.id = "wt-bar"; bar.style.width = "0%";
  const ring = document.createElement("div"); ring.id = "wt-ring";
  document.documentElement.append(cap, bar, ring);

  window.__wt = {
    say(n, title, sub) {
      cap.querySelector(".n").textContent = n;
      cap.querySelector(".t").textContent = title;
      cap.querySelector(".s").textContent = sub || "";
      cap.classList.add("on");
    },
    hide() { cap.classList.remove("on"); },
    progress(p) { bar.style.width = p + "%"; },
    ring(sel) {
      const el = document.querySelector(sel);
      if (!el) { ring.classList.remove("on"); return false; }
      const r = el.getBoundingClientRect();
      Object.assign(ring.style, {
        left: (r.left - 6) + "px", top: (r.top - 6) + "px",
        width: (r.width + 12) + "px", height: (r.height + 12) + "px",
      });
      ring.classList.add("on");
      return true;
    },
    unring() { ring.classList.remove("on"); },
    card(kicker, title, body, items) {
      let c = document.getElementById("wt-card");
      if (!c) { c = document.createElement("div"); c.id = "wt-card"; document.documentElement.appendChild(c); }
      c.innerHTML =
        (kicker ? '<div class="kicker">' + kicker + "</div>" : "") +
        "<h1>" + title + "</h1>" +
        (body ? "<p>" + body + "</p>" : "") +
        (items && items.length ? "<ul>" + items.map((i) => "<li>" + i + "</li>").join("") + "</ul>" : "");
      requestAnimationFrame(() => c.classList.add("on"));
    },
    uncard() {
      const c = document.getElementById("wt-card");
      if (c) { c.classList.remove("on"); setTimeout(() => c.remove(), 600); }
    },
  };
})();
`;
