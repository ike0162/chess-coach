const FIGURINE_MAP = {
  K: "♔",
  Q: "♕",
  R: "♖",
  B: "♗",
  N: "♘",
};

const PIECE_SAN_RE = /^([KQRBN])([a-h]?[1-8]?x?[a-h][1-8](?:=([QRBN]))?[+#!?]*)$/;
const PAWN_PROMO_RE = /^([a-h](?:x[a-h])?[18]=)([QRBN])([+#!?]*)$/;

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

export function formatMoveLabel(moveNumber, color, san) {
  const sep = color === "white" ? ". " : "... ";
  return `${moveNumber}${sep}${toFigurine(san)}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const SINGLE_MOVE_TOKEN_RE =
  /^(?:(\d{1,3})(\.\.\.|\.)\s*)?(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#!?]*|[a-h]x[a-h][1-8](?:=[QRBN])?[+#!?]*|[a-h][1-8](?:=[QRBN])?[+#!?]*)$/;

function formatMoveChip(rawToken) {
  const m = SINGLE_MOVE_TOKEN_RE.exec(rawToken.trim());
  if (!m) return null;
  const [, num, dots, san] = m;
  const fig = toFigurine(san);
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
      return `<span class="move-chip">${num}${dots} ${toFigurine(numberedSan)}</span>`;
    }
    if (bareSan) {
      return `<span class="move-chip">${toFigurine(bareSan)}</span>`;
    }
    return full;
  });
}

function formatInlineMarkdown(escapedLine) {
  // 1. Inline code spans `...`
  let html = escapedLine.replace(/`([^`]+)`/g, (_m, inner) => {
    const chip = formatMoveChip(inner);
    return chip || `<code>${inner}</code>`;
  });

  // 2. Bold spans **...** (handle bolded move sequences like **Qh5+ g6 Nxg6** or **d5**)
  html = html.replace(/\*\*([^*]+)\*\*/g, (_m, inner) => {
    const parts = inner.trim().split(/\s+/);
    const chips = parts.map((p) => formatMoveChip(p));
    if (parts.length > 0 && chips.every(Boolean)) {
      return chips.join(" ");
    }
    return `<strong>${inner}</strong>`;
  });

  // 3. Italic spans *...*
  html = html.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>");

  // 4. Highlight remaining bare chess notation outside HTML tags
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
