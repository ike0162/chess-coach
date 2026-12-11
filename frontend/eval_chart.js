const DOT_COLORS = {
  Blunder: "#ef4444",
  "Missed Win": "#ec4899",
  Mistake: "#f97316",
  Inaccuracy: "#eab308",
};

export function renderEvalChart(svgEl, moves, activePly, onSelectPly) {
  svgEl.innerHTML = "";
  const w = 600;
  const h = 110;
  svgEl.setAttribute("viewBox", `0 0 ${w} ${h}`);

  if (!moves || moves.length === 0) {
    return;
  }

  // Points include starting position (50%) at index 0
  const points = [50, ...moves.map((m) => m.win_prob_after)];
  const n = points.length;
  const xFor = (i) => (n <= 1 ? 0 : (i / (n - 1)) * w);
  const yFor = (wp) => h - (Math.max(0, Math.min(100, wp)) / 100) * h;

  // Center 50% line
  const mid = document.createElementNS("http://www.w3.org/2000/svg", "line");
  mid.setAttribute("x1", "0");
  mid.setAttribute("y1", String(h / 2));
  mid.setAttribute("x2", String(w));
  mid.setAttribute("y2", String(h / 2));
  mid.setAttribute("stroke", "#334155");
  mid.setAttribute("stroke-dasharray", "4 4");
  svgEl.appendChild(mid);

  // Shaded area under win-prob curve
  const areaCoords = [
    `0,${h}`,
    ...points.map((wp, i) => `${xFor(i).toFixed(1)},${yFor(wp).toFixed(1)}`),
    `${w},${h}`,
  ].join(" ");
  const area = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  area.setAttribute("points", areaCoords);
  area.setAttribute("fill", "rgba(241, 245, 249, 0.16)");
  svgEl.appendChild(area);

  // Polyline
  const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  line.setAttribute(
    "points",
    points.map((wp, i) => `${xFor(i).toFixed(1)},${yFor(wp).toFixed(1)}`).join(" ")
  );
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", "#e2e8f0");
  line.setAttribute("stroke-width", "2");
  svgEl.appendChild(line);

  // Active ply cursor
  if (activePly >= 0 && activePly < n) {
    const cx = xFor(activePly);
    const cursor = document.createElementNS("http://www.w3.org/2000/svg", "line");
    cursor.setAttribute("x1", String(cx));
    cursor.setAttribute("y1", "0");
    cursor.setAttribute("x2", String(cx));
    cursor.setAttribute("y2", String(h));
    cursor.setAttribute("stroke", "#38bdf8");
    cursor.setAttribute("stroke-width", "2");
    svgEl.appendChild(cursor);
  }

  // Clickable error markers
  moves.forEach((m, idx) => {
    const color = DOT_COLORS[m.classification];
    if (!color) return;
    const cx = xFor(idx + 1);
    const cy = yFor(m.win_prob_after);
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", String(cx));
    circle.setAttribute("cy", String(cy));
    circle.setAttribute("r", m.is_critical ? "5" : "3.5");
    circle.setAttribute("fill", color);
    circle.setAttribute("stroke", "#0f172a");
    circle.setAttribute("stroke-width", "1.2");
    circle.style.cursor = "pointer";
    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = `${m.move_number}${m.color === "white" ? "." : "..."}${m.san} (${m.classification})`;
    circle.appendChild(title);
    circle.addEventListener("click", (e) => {
      e.stopPropagation();
      onSelectPly(m.ply);
    });
    svgEl.appendChild(circle);
  });

  svgEl.onclick = (e) => {
    const rect = svgEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ply = Math.round(ratio * (n - 1));
    onSelectPly(ply);
  };
}
