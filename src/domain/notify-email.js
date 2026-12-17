// @ts-check
import { emailCard } from './email-card.js';
const C = { cobalt: "#1E5BD6" };

export function renderForwardingEmail() {
  return emailCard('Operations', 'Google forwarding setup', '<div>The original forwarding confirmation is attached. Review it only if you requested this setup.</div>', 'Internal operations');
}
const OPEN_URL = "https://www.aerobeat-workouts.com/";
const COMPANY = "AeroBeat by Gambit Games LLC";

/** Remove only known leading sender identities, never infer company or street parts.
 * @param {string} value */
function mailingAddress(value) {
  const identity = /^(?:(?:AeroBeat\s+by\s+)?Gambit\s+Games[,\s]+L\.?L\.?C\.?|AeroBeat)(?=$|[ \t]*[.,;:|—–-]|[ \t]*\r?\n)[\s.,;:|—–-]*/i;
  let postal = value.trim();
  while (identity.test(postal)) postal = postal.replace(identity, "");
  return postal.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    .reduce((address, line) => address ? `${address}${/[,;]$/.test(address) ? " " : ", "}${line}` : line, "");
}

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
 * @param {{subject: string, text: string, unsubscribeUrl?: string, postalAddress: string, opsNightly?: boolean}} message
 * @returns {{text: string, html: string}}
 */
export function renderNotificationEmail({ subject, text, unsubscribeUrl = "", postalAddress, opsNightly = false }) {
  // Internal operational mail is not marketing: no navigation, postal or unsubscribe footer.
  if (opsNightly) {
    const marker = "\n\nTechnical details:\n";
    const split = text.indexOf(marker);
    const main = split < 0 ? text : text.slice(0, split);
    const details = split < 0 ? "" : `<details><summary>Technical details</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${escape(text.slice(split + marker.length))}</pre></details>`;
    const verdict = main.match(/^(?:BROKEN|AT RISK) — [^\n]+\n/);
    const summary = main.slice(verdict?.[0].length ?? 0).split("\n").map(line => {
      const html = bodyHtml(line);
      return line.startsWith('Affected dates:') && !html.includes('<a ')
        ? html.replace(/\d{4}-\d\d-\d\d/g, '<span style="white-space:nowrap">$&</span>') : html;
    }).join('<br>');
    return { text, html: emailCard('Operations', escape(verdict?.[0].trim() ?? subject), `<div>${summary}</div>${details}`, 'Internal operations') };
  }
  const postal = mailingAddress(postalAddress);
  const unsub = webUrl(unsubscribeUrl);
  const plain = `${text}\n\nOpen AeroBeat: ${OPEN_URL}${unsubscribeUrl ? `\n\nUnsubscribe: ${unsubscribeUrl}` : ""}\n\n${COMPANY}\n${postal}`;
  const category = subject.startsWith('[AeroBeat-DMCA]') ? 'Copyright' : subject.includes('free month') ? 'Rewards' : subject === 'Your AeroBeat week' ? 'Activity' : 'Friends';
  const html = emailCard(category, escape(subject.replace(/^\[AeroBeat-DMCA\] /, '')),
    `<div>${bodyHtml(text)}</div><a href="${OPEN_URL}" style="display:inline-block;margin-top:24px;background:#FFD23F;padding:12px 22px;color:#0B3470;border-radius:28px;text-decoration:none;font-weight:bold">Open AeroBeat</a>`,
    `<div style="font-size:14px;color:#41657B">${escape(postal)}</div>${unsub ? `<a href="${escape(unsub)}" style="color:#0B3470;text-decoration:underline">Unsubscribe</a>` : ''}`);
  return { text: plain, html };
}
