const FIGURINE_MAP = {
  K: "♔",
  Q: "♕",
  R: "♖",
  B: "♗",
  N: "♘",
};

export const PIECE_GLYPH_SVGS = {
  K: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2h2v2h2v2h-2v1.6c2.8.4 5.5 2.4 5.5 5.4 0 2.3-1.3 4.3-3 5.5V20h2v2H6.5v-2h2v-1.5c-1.7-1.2-3-3.2-3-5.5 0-3 2.7-5 5.5-5.4V6H9V4h2V2z"/></svg>`,
  Q: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="4" cy="7" r="1.5"/><circle cx="8.2" cy="5.2" r="1.5"/><circle cx="12" cy="4.2" r="1.6"/><circle cx="15.8" cy="5.2" r="1.5"/><circle cx="20" cy="7" r="1.5"/><path d="M4.5 9l3.2 5 1.3-6.5L12 13.5l3-6 1.3 6.5 3.2-5-2 9H6.5l-2-9zm1.5 10.5h12V22H6v-2.5z"/></svg>`,
  R: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 3h3v2.5h2V3h3v2.5h2V3h3v5.5L16.8 10v7l1.7 2v2.5h-13V19l1.7-2v-7L5.5 8.5V3z"/></svg>`,
  B: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="3.8" r="1.6"/><path d="M12 6c-3.2 2-4.8 4.9-4.8 7.6 0 1.8.8 3.2 2.1 4.1L7.5 20v2h9v-2l-1.8-2.3c1.3-.9 2.1-2.3 2.1-4.1 0-2.7-1.6-5.6-4.8-7.6zm2.4 5.2l-3.6 3.6-1.1-1.1 3.6-3.6 1.1 1.1z"/></svg>`,
  N: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.8 19.5V22H6.2v-2.5l2.2-1.8c.3-2.1 1-3.8 2.4-5.2-1.2.4-2.5.7-3.9.4-.9-.2-1.4-.9-1.1-1.8.4-1.3 1.7-2.9 3.4-4.2l-.3-2.6 2.7 1.3c1.1-.4 2.3-.5 3.4-.2 2.8.8 4.4 3.5 4.4 7.3 0 2.7-.8 5-1.6 6.8z"/></svg>`,
};

const PIECE_SAN_RE = /^([KQRBN])([a-h]?[1-8]?x?[a-h][1-8](?:=([QRBN]))?[+#!?]*)$/;
const PAWN_PROMO_RE = /^([a-h](?:x[a-h])?[18]=)([QRBN])([+#!?]*)$/;

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function toFigurine(san) {
  if (!san || typeof san !== "string") return "";
  const trimmed = san.trim();
  const pieceMatch = PIECE_SAN_RE.exec(trimmed);
  if (pieceMatch) {
    const [, piece, rest, promo] = pieceMatch;
    let out = (FIGURINE_MAP[piece] || piece) + rest;
    if (promo && FIGURINE_MAP[promo]) {
      out = out.replace(`=${promo}`, `=${FIGURINE_MAP[promo]}`);
    }
    return out;
  }
  const promoMatch = PAWN_PROMO_RE.exec(trimmed);
  if (promoMatch) {
    const [, prefix, promo, suffix] = promoMatch;
    return `${prefix}${FIGURINE_MAP[promo] || promo}${suffix}`;
  }
  return trimmed;
}

function glyphHtml(piece) {
  const svg = PIECE_GLYPH_SVGS[piece];
  return svg ? `<span class="fig-icon" aria-hidden="true">${svg}</span>` : escapeHtml(piece);
}

export function toFigurineHtml(san) {
  if (!san || typeof san !== "string") return "";
  const trimmed = san.trim();
  const pieceMatch = PIECE_SAN_RE.exec(trimmed);
  if (pieceMatch) {
    const [, piece, rest, promo] = pieceMatch;
    let restHtml = escapeHtml(rest);
    if (promo && PIECE_GLYPH_SVGS[promo]) {
      restHtml = restHtml.replace(`=${promo}`, `=${glyphHtml(promo)}`);
    }
    return `${glyphHtml(piece)}${restHtml}`;
  }
  const promoMatch = PAWN_PROMO_RE.exec(trimmed);
  if (promoMatch) {
    const [, prefix, promo, suffix] = promoMatch;
    return `${escapeHtml(prefix)}${glyphHtml(promo)}${escapeHtml(suffix)}`;
  }
  return escapeHtml(trimmed);
}

export function formatMoveLabel(moveNumber, color, san) {
  const sep = color === "white" ? ". " : "... ";
  return `${moveNumber}${sep}${toFigurine(san)}`;
}

export function formatMoveLabelHtml(moveNumber, color, san) {
  const sep = color === "white" ? ". " : "... ";
  return `${moveNumber}${sep}${toFigurineHtml(san)}`;
}

const SINGLE_MOVE_TOKEN_RE =
  /^(?:(\d{1,3})(\.\.\.|\.)\s*)?(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#!?]*|[a-h]x[a-h][1-8](?:=[QRBN])?[+#!?]*|[a-h][1-8](?:=[QRBN])?[+#!?]*)$/;

function formatMoveChip(rawToken) {
  const m = SINGLE_MOVE_TOKEN_RE.exec(rawToken.trim());
  if (!m) return null;
  const [, num, dots, san] = m;
  const fig = toFigurineHtml(san);
  if (num && dots) {
    return `<span class="move-chip">${num}${dots} ${fig}</span>`;
  }
  return `<span class="move-chip">${fig}</span>`;
}

const INLINE_NOTATION_RE =
  /(?<![A-Za-z0-9_])(?:(\d{1,3})(\.\.\.|\.)\s*(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#!?]*|[a-h]x[a-h][1-8](?:=[QRBN])?[+#!?]*|[a-h][1-8](?:=[QRBN])?[+#!?]*)|(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#!?]*|[a-h]x[a-h][1-8](?:=[QRBN])?[+#!?]*|[a-h][1-8](?:=[QRBN])?[+#!?]*))(?![A-Za-z0-9_])/g;

function highlightNotationInPlainText(escapedText) {
  return escapedText.replace(INLINE_NOTATION_RE, (full, num, dots, numberedSan, bareSan) => {
    if (num && dots && numberedSan) {
      return `<span class="move-chip">${num}${dots} ${toFigurineHtml(numberedSan)}</span>`;
    }
    if (bareSan) {
      return `<span class="move-chip">${toFigurineHtml(bareSan)}</span>`;
    }
    return full;
  });
}

function formatInlineMarkdown(escapedLine) {
  let html = escapedLine.replace(/`([^`]+)`/g, (_m, inner) => {
    const chip = formatMoveChip(inner);
    return chip || `<code>${inner}</code>`;
  });

  html = html.replace(/\*\*([^*]+)\*\*/g, (_m, inner) => {
    const parts = inner.trim().split(/\s+/);
    const chips = parts.map((p) => formatMoveChip(p));
    if (parts.length > 0 && chips.every(Boolean)) {
      return chips.join(" ");
    }
    return `<strong>${inner}</strong>`;
  });

  html = html.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>");

  const segments = html.split(/(<[^>]+>)/g);
  let insideCodeOrChip = false;
  return segments
    .map((seg) => {
      if (seg.startsWith("<")) {
        if (/^<(?:code|span\b[^>]*class="move-chip")/i.test(seg)) {
          insideCodeOrChip = true;
        } else if (/^<\/(?:code|span)>/i.test(seg)) {
          insideCodeOrChip = false;
        }
        return seg;
      }
      if (insideCodeOrChip) return seg;
      return highlightNotationInPlainText(seg);
    })
    .join("");
}

export function renderRichCoachHtml(rawText) {
  if (!rawText) return "";
  const escaped = escapeHtml(String(rawText).replace(/\r\n/g, "\n"));
  const lines = escaped.split("\n");

  const blocks = [];
  let listItems = [];
  let paraLines = [];

  const flushPara = () => {
    if (paraLines.length > 0) {
      blocks.push(`<p>${paraLines.map(formatInlineMarkdown).join("<br />")}</p>`);
      paraLines = [];
    }
  };

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push(`<ul>${listItems.map((li) => `<li>${formatInlineMarkdown(li)}</li>`).join("")}</ul>`);
      listItems = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushPara();
      flushList();
      continue;
    }
    const bulletMatch = /^(?:[-*]|\u2022)\s+(.*)$/.exec(trimmed);
    if (bulletMatch) {
      flushPara();
      listItems.push(bulletMatch[1]);
    } else {
      flushList();
      paraLines.push(trimmed);
    }
  }
  flushPara();
  flushList();

  return blocks.join("");
}
