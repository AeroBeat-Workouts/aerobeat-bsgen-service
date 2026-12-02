// @ts-check
// Dependency-free email view. Colours reference the Frutiger Aero kit palette;
// email uses inline styles and system fonts, never browser/theme imports or remote assets.
const C = { cobalt: "#1E5BD6", lagoon: "#1BC6C6", cloud: "#F7FBFF", ink: "#0B3470" };
const OPEN_URL = "https://www.aerobeat-workouts.com/";
const COMPANY = "Gambit Games LLC";

/** @param {string} value */
const escape = (value) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** @param {string} value */
function webUrl(value) {
  try { return ["https:", "http:"].includes(new URL(value).protocol) ? value : ""; } catch { return ""; }
}

/** Keep notice text intact in plain text; show any notice URLs as labelled links in HTML.
 * @param {string} value */
function bodyHtml(value) {
  return value.split(/(https?:\/\/[^\s<>]+)/g).map((part, i) => {
    if (i % 2 === 0) return escape(part).replace(/\r?\n/g, "<br>");
    const url = part.replace(/[.,;!?]+$/, "");
    const suffix = part.slice(url.length);
    return `<a href="${escape(url)}" style="color:${C.cobalt};text-decoration:underline">View link</a>${escape(suffix)}`;
  }).join("");
}

/**
 * BODY ONLY comes from the dispatcher. This view appends navigation and the legal footer.
 * Postal details are runtime-only; callers must never log the rendered result.
 * @param {{subject: string, text: string, unsubscribeUrl?: string, postalAddress: string}} message
 * @returns {{text: string, html: string}}
 */
export function renderNotificationEmail({ subject, text, unsubscribeUrl = "", postalAddress }) {
  const postal = postalAddress.trim();
  const parts = postal.split(/[,\n]+/).map((p) => p.trim()).filter(Boolean);
  const company = /\b(?:LLC|Inc\.?|Ltd\.?)$/i.test(parts[0] ?? "") ? parts[0] : COMPANY;
  // Only summarize recognizably structured city/state/ZIP input. Free-form addresses
  // stay intact below rather than guessing a city or dropping part of the address.
  const city = /(?:^|[,\n])\s*([^,\n]+?)\s*[,\n]\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?\b/.exec(postal);
  const summary = `${company}${city ? ` · ${city[1].trim()}, ${city[2]}` : ""}`;
  const fullPostal = company === parts[0] ? postal : `${company}, ${postal}`;
  const unsub = webUrl(unsubscribeUrl);
  const plain = `${text}\n\nOpen AeroBeat: ${OPEN_URL}${unsubscribeUrl ? `\n\nUnsubscribe: ${unsubscribeUrl}` : ""}\n\n${fullPostal}`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background-color:${C.cloud};color:${C.ink};font-family:Selawik,'Segoe UI',Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #D9EAF7;border-radius:20px"><tr><td style="padding:28px">
<div style="font-size:30px;line-height:1.2;font-weight:800;letter-spacing:-1px;color:${C.cobalt}">Aero<span style="color:${C.ink}">Beat</span></div>
<div style="height:4px;margin-top:14px;background-color:${C.lagoon};border-radius:4px"></div>
<h1 style="margin:26px 0 16px;font-size:23px;line-height:1.3;color:${C.ink}">${escape(subject)}</h1>
<div style="font-size:16px;line-height:1.65;overflow-wrap:anywhere">${bodyHtml(text)}</div>
<p style="margin:26px 0 8px"><a href="${OPEN_URL}" style="display:inline-block;padding:14px 24px;border-radius:24px;background-color:${C.cobalt};color:#FFFFFF;font-size:16px;font-weight:700;text-decoration:none">Open AeroBeat</a></p>
</td></tr></table>
<div style="max-width:520px;margin:20px auto 0;text-align:center;color:#737B84;font-size:12px;line-height:1.6">
<div>${escape(summary)}</div>
<div style="margin-top:4px;font-size:11px;color:#737B84">${escape(fullPostal).replace(/\r?\n/g, "<br>")}</div>
${unsub ? `<p style="margin:12px 0 0"><a href="${escape(unsub)}" style="color:#66717D;text-decoration:underline">Unsubscribe</a></p>` : ""}
</div></body></html>`;
  return { text: plain, html };
}
