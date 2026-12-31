// One stroke weight throughout the room, notebook and player.
const paths = {
  brand: "M2 15C0 9 6 3 10 6C15 9 4 22 3 16C2 12 20 -1 21 8C22 14 12 22 9 20C5 17 20 9 22 14C23 17 20 19 17 20",
  lamp: "M5 13h14L16 3H8L5 13Zm7 0v8m-5 0h10m-1-8v4",
  rain: "M6 14a4 4 0 1 1 0-8 6 6 0 0 1 11.4 2A3.5 3.5 0 1 1 18 15M8 17l-1 3m6-5-2 6m6-3-1 3",
  sunset: "M2 15h20M6 15a6 6 0 0 1 12 0M5 19h14M12 3v2M3 7l1.8 1.7M21 7l-1.8 1.7",
  morning: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  down: "M6 9l6 6 6-6",
  phones: "M3 15v-3a9 9 0 0 1 18 0v3M3 14q0-1 1-1h3v8H6q-3 0-3-3Zm18 0q0-1-1-1h-3v8h1q3 0 3-3Z",
  frame: "M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3M3 16v3q0 2 2 2h3m8 0h3q2 0 2-2v-3M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0M7 17q5-6 10 0",
  still: "M2 8q0-2 2-2h3l2-3h6l2 3h3q2 0 2 2v10q0 2-2 2H4q-2 0-2-2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  touch: "M10 13V7a1.6 1.6 0 0 1 3.2 0v5-1a1.6 1.6 0 0 1 3.2 0v1a1.6 1.6 0 0 1 3.2 0v4c0 3-2 5.5-5 5.5h-2q-3 0-5-3L4 14q-.5-3 2.5-2L10 15Zm-4-4a5.8 5.8 0 1 1 11-3",
  expand: "M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6",
  collapse: "M9 3v6H3m18 0h-6V3M9 21v-6H3m18 0h-6v6",
  bubble: "M4 17a9 9 0 0 1-1.5-5C2.5 6.5 7 3 12 3s9.5 3.5 9.5 9-4.5 9-9.5 9q-2 0-4.2-1L3 21Zm4-6h.15m3.85 0h.15M16 11h.15",
  book: "M12 6q-4-3-10-1v14q5-2 10 1 5-3 10-1V5q-6-2-10 1V20",
  volume: "M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q6 7 0 14",
  mute: "M3 9h4l5-5v16l-5-5H3Zm13 0 6 6m0-6-6 6",
  new: "M12 4H6q-3 0-3 3v11q0 3 3 3h11q3 0 3-3v-6M9 15l1-4L19 2l3 3-9 9-4 1Zm8-11 3 3",
  settings: "M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",
  wind: "M2 8h10a3 3 0 1 0-3-3M3 12h16a2.5 2.5 0 1 0-2.5-2.5M5 16h8a2.5 2.5 0 1 1-2.5 2.5",
  thread: "M2 19C2 11 19 6 17 13S3 20 5 9C8-3 21 4 15 14Q13 20 22 18",
  leaf: "M4 17C-1 8 14 7 20 2C23 15 15 23 7 19M3 22q5-9 12-11",
  heart: "M12 21C9 18 2 14 2 8a5 5 0 0 1 10-1A5 5 0 0 1 22 8c0 6-7 10-10 13Z",
  music: "M9 17V5l12-2v12M9 8l12-2M9 17.5c0 3.9-7 5-7 1.4S9 14.2 9 17.5ZM21 15.2c0 3.8-7 4.9-7 1.3s7-4.6 7-1.3Z",
  pause: "M8 5v14M16 5v14",
  resume: "M7 4v16l12-8Z",
  steps: "M7 14c-4 1-6-5-4-9s5-2 5 1l-1 8ZM4 17l4-1 .5 2c.5 3-3.6 3.6-4 1L4 17ZM16 11c0-4 0-10 4-9 3 .9 2 5 0 10l-4-1ZM16 14l4 1-.7 2c-1.2 2.4-4.9 1-4-1.4L16 14Z",
  stars: "M10 3c.9 6.5 2.4 8 8 9-5.6.9-7.1 2.6-8 9-.9-6.4-2.4-8.1-8-9 5.6-1 7.1-2.5 8-9ZM19 2v6m-3-3h6M20 17v4m-2-2h4",
  globe: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2a16 16 0 0 0 0 20 16 16 0 0 0 0-20Z",
  stop: "M6 6h12v12H6Z",
  mic: "M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0Zm-4 5v1a7 7 0 1 0 14 0v-1m-7 8v4m-3 0h6",
  send: "M21 3 3 10.5 11 13l2.5 8L21 3 11 13",
  close: "M6 6l12 12M18 6 6 18",
};
export function drawIcon(node, name) {
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
export function labelButton(node, label) {
  node.title = label;
  node.setAttribute("aria-label", label);
}
export function drawControls() {
  document.querySelectorAll("[data-icon]").forEach(el => drawIcon(el, el.dataset.icon));
  document.querySelectorAll("button[title]:not([aria-label])").forEach(el => labelButton(el, el.title));
}
