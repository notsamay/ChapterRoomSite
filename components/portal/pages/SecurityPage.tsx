"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ADMIN, can, feedReach, fullName, memberPowers, rolePowers, sections, type AuditEntry, type SecurityType } from "../data";
import { usePortal } from "../store";
import { ago, Avatar, Badge, Button, Drawer, Empty, Gate, Icon, MemberLink, PageHead, plural, when, time, type IconName } from "../ui";

// Security: the log of everything the app records on secure chats, feeds and albums (screenshots,
// screen recordings and media downloads, on Medium and Max security), and who holds Admin. Click an
// entry for what was on their screen at that moment (the frame the app kept), the details and Mark
// reviewed. Needs Manage security. Admins also get the activity log (admin_audit, 20261202): who
// changed roles, members and money, newest first.

// The app's wording for each type it logs (lib/models/security_event.dart), as a sentence.
const WHAT: Record<SecurityType, { label: string; icon: IconName }> = {
  screenshot_taken: { label: "Took a screenshot", icon: "camera" },
  screenshot_attempted: { label: "Tried to screenshot, blocked", icon: "lock" },
  recording_started: { label: "Started a screen recording", icon: "record" },
  recording_stopped: { label: "Stopped a screen recording", icon: "record" },
  recording_attempted: { label: "Tried to record the screen, blocked", icon: "lock" },
  media_exported: { label: "Downloaded media", icon: "download" },
  media_export_blocked: { label: "Tried to download media, blocked", icon: "lock" },
};

export default function SecurityPage() {
  const p = usePortal();
  const c = p.chapter;
  const [only, setOnly] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const rows = c.security.filter((s) => !only || !s.reviewed).sort((a, b) => b.at - a.at);
  const unreviewed = c.security.filter((s) => !s.reviewed).map((s) => s.id);
  const name = (id: string) => {
    const m = c.members.find((x) => x.id === id);
    return m ? fullName(m) : "Former member";
  };
  const roleOf = (id: string) => {
    const m = c.members.find((x) => x.id === id);
    return m ? (m.suspended ? "Suspended" : c.roles.find((r) => r.id === m.roleId)?.name) : undefined;
  };
  const admins = c.members.filter((m) => memberPowers(c, m.id).has(ADMIN));
  const adminRoles = [...c.roles].filter((r) => rolePowers(c, r.id).has(ADMIN)).sort((a, b) => a.rank - b.rank);
  const showAudit = c.server.hardening && can(c, ADMIN) && !!c.audit;

  return (
    <Gate allowed={sections(c).security} title="Security" needs="Manage security">
      <div className="pt-page">
        <PageHead title="Security" sub="Screenshots, screen recordings and downloads in chats, feeds and albums set to Medium or Max security, and who holds Admin.">
          <Button icon="check" disabled={!unreviewed.length} onClick={() => p.markReviewed(unreviewed)}>
            Mark all reviewed
          </Button>
        </PageHead>

        <div className="pt-split">
          <section className="pt-card pt-sheet">
            <header className="pt-sheet-head">
              <h2>Security log</h2>
              <span className="pt-seg pt-seg-tabs" role="radiogroup" aria-label="Show">
                <button type="button" role="radio" aria-checked={only} onClick={() => setOnly(true)}>
                  Not reviewed {unreviewed.length ? `(${unreviewed.length})` : ""}
                </button>
                <button type="button" role="radio" aria-checked={!only} onClick={() => setOnly(false)}>
                  Everything
                </button>
              </span>
            </header>
            {rows.length ? (
              <ul className="pt-log">
                {rows.map((s) => {
                  const feed = c.feeds.find((f) => f.name === s.where);
                  return (
                    <li
                      key={s.id}
                      data-reviewed={s.reviewed}
                      className="pt-log-row"
                      tabIndex={0}
                      onClick={() => setOpen(s.id)}
                      onKeyDown={(e) => e.key === "Enter" && setOpen(s.id)}
                      aria-label={`${name(s.memberId)} ${WHAT[s.type].label.toLowerCase()}, ${s.where}. Open`}
                    >
                      {/* The sample's pictures are public files; a live capture only loads when its entry opens. */}
                      {s.capture ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="pt-log-thumb" src={s.capture} alt="" loading="lazy" />
                      ) : (
                        <span className="pt-log-icon" data-level={s.level}>
                          <Icon name={WHAT[s.type].icon} />
                        </span>
                      )}
                      <span className="pt-log-text">
                        <b>
                          <MemberLink id={s.memberId}>{name(s.memberId)}</MemberLink>
                          {roleOf(s.memberId) && <span className="pt-log-what"> ({roleOf(s.memberId)})</span>}{" "}
                          <span className="pt-log-what">{WHAT[s.type].label.toLowerCase()}</span>
                        </b>
                        <small>
                          {feed ? (
                            <Link href={`/portal/roles?tab=feeds&f=${feed.id}`} className="pt-name-link" title="Who can see this feed" onClick={(e) => e.stopPropagation()}>
                              {s.where} ({plural(feedReach(c, feed, "view").length, "viewer")})
                            </Link>
                          ) : (
                            s.where
                          )}{" "}
                          · {s.device} · {when(s.at, { month: "short", day: "numeric" })} at {time(s.at)} ({ago(s.at)})
                        </small>
                      </span>
                      <Badge tone={s.level === "high" ? "bad" : "warn"}>{s.level === "high" ? "Max" : "Medium"}</Badge>
                      {s.reviewed ? (
                        <span className="pt-muted pt-log-done">Reviewed</span>
                      ) : (
                        <span onClick={(e) => e.stopPropagation()}>
                          <Button kind="plain" onClick={() => p.markReviewed([s.id])}>
                            Mark reviewed
                          </Button>
                        </span>
                      )}
                      <Icon name="right" size={18} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>
                All caught up. Nothing waiting for review.{" "}
                {c.security.length > 0 && (
                  <button type="button" className="pt-add pt-inline" onClick={() => setOnly(false)}>
                    See the whole log
                  </button>
                )}
              </Empty>
            )}
          </section>

          <aside className="pt-card pt-preview">
            <h2 className="pt-card-title">Who holds Admin</h2>
            <p className="pt-muted">
              {adminRoles.map((r) => r.name).join(", ")} {adminRoles.length === 1 ? "holds" : "hold"} Admin: every section of this portal, roles and powers, and invite codes.{" "}
              {can(c, ADMIN) && (
                <Link href="/portal/roles" className="pt-name-link">
                  Change who has it
                </Link>
              )}
            </p>
            <ul className="pt-mini">
              {admins.map((m, i) => (
                <li key={m.id}>
                  <span className="pt-person">
                    <Avatar name={fullName(m)} size={28} tone={i} />
                    <span>
                      <MemberLink id={m.id}>{fullName(m)}</MemberLink>
                      <small>{c.roles.find((r) => r.id === m.roleId)?.name}</small>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </aside>
        </div>

        {showAudit && <ActivityLog rows={c.audit!} />}

        <Capture id={open} onClose={() => setOpen(null)} />
      </div>
    </Gate>
  );
}

// ── The activity log (admin_audit): "<actor> <verb> <target>", newest first ─────────────────────

type AuditFilter = "all" | "roles" | "members" | "money";
const VERB: Record<string, string> = {
  "role.created": "made the role",
  "role.renamed": "renamed the role",
  "role.deleted": "deleted the role",
  "role.reordered": "reordered the roles",
  "role.powers": "changed the powers of",
  "role.default": "made new members join as",
  "role.invite_code": "made an invite code for",
  "role.top_transfer": "handed the top role to",
  "member.role": "changed the role of",
  "member.suspended": "suspended",
  "member.unsuspended": "reinstated",
  "member.removed": "removed",
  "member.banned": "removed and banned",
  "member.unbanned": "unbanned",
  "group.join_policy": "changed who can join",
  "event.archived": "archived",
  "event.unarchived": "unarchived",
  "payout.bank_changed": "changed the payout bank",
  "payout.details_submitted": "sent the payout details",
};
const filterOf = (action: string): AuditFilter => (action.startsWith("role.") ? "roles" : action.startsWith("member.") || action.startsWith("group.") ? "members" : action.startsWith("payout.") ? "money" : "all");

function ActivityLog({ rows }: { rows: AuditEntry[] }) {
  const [show, setShow] = useState<AuditFilter>("all");
  const list = [...rows].sort((a, b) => b.at - a.at).filter((r) => show === "all" || filterOf(r.action) === show);
  const FILTERS: { id: AuditFilter; label: string }[] = [
    { id: "all", label: "Everything" },
    { id: "roles", label: "Roles" },
    { id: "members", label: "Members" },
    { id: "money", label: "Money" },
  ];
  return (
    <section className="pt-card pt-sheet" aria-label="Activity log">
      <header className="pt-sheet-head">
        <h2>Activity log</h2>
        <span className="pt-seg pt-seg-tabs" role="radiogroup" aria-label="Show in the activity log">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={show === f.id} onClick={() => setShow(f.id)}>
              {f.label}
            </button>
          ))}
        </span>
      </header>
      {list.length ? (
        <ul className="pt-list pt-audit">
          {list.slice(0, 100).map((r) => (
            <li key={r.id} className="pt-act">
              <Avatar name={r.actor} size={30} tone={r.actor.length} />
              <span>
                <b>{r.actor}</b> {VERB[r.action] ?? r.action}
                {r.target ? <> {r.target}</> : null}
              </span>
              <small title={new Date(r.at).toLocaleString("en-US")}>{ago(r.at)}</small>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Nothing here yet. Changes to roles, members and payouts show up here.</Empty>
      )}
    </section>
  );
}

/** One entry, opened: the frame that was on their screen, and the details. */
function Capture({ id, onClose }: { id: string | null; onClose: () => void }) {
  const p = usePortal();
  const c = p.chapter;
  const s = id ? c.security.find((x) => x.id === id) : undefined;
  const m = s ? c.members.find((x) => x.id === s.memberId) : undefined;
  const who = m ? fullName(m) : "Former member";
  const feed = s ? c.feeds.find((f) => f.name === s.where) : undefined;
  const reviewer = s?.reviewedBy ? c.members.find((x) => x.id === s.reviewedBy) : undefined;

  // Live: the frame is downloaded with the officer's session when the entry opens and shown from a
  // blob: URL, which is revoked when it closes. No link that could be passed on is ever made.
  const path = s?.capturePath ?? null;
  const [blob, setBlob] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let url: string | null = null;
    let gone = false;
    void p.loadCapture(path).then((u) => {
      url = u;
      if (gone) {
        if (u) URL.revokeObjectURL(u);
        return;
      }
      setBlob({ path, url: u });
    });
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
      setBlob(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  const src = s?.capture ?? (blob && blob.path === path ? blob.url : null);
  const loading = !!path && !blob;

  return (
    <Drawer
      open={!!s}
      onClose={onClose}
      title={s ? `${m ? m.first : who} ${WHAT[s.type].label.toLowerCase()}` : ""}
      sub={s ? `${s.where} · ${when(s.at, { weekday: "short", month: "short", day: "numeric" })} at ${time(s.at)}` : undefined}
    >
      {s && (
        <div className="pt-capture">
          {src ? (
            <div className="pt-capture-shot">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`What was on ${who}’s screen in ${s.where}`} />
            </div>
          ) : (
            <div className="pt-capture-none">
              <Icon name={WHAT[s.type].icon} />
              <p>{loading ? "Loading what was on their screen…" : "No picture was kept for this one."}</p>
              {!loading && <small>{s.type.endsWith("_attempted") || s.type.endsWith("_blocked") ? "The phone blocked it, so there was nothing to keep." : "The phone only reported it."}</small>}
            </div>
          )}
          <dl className="pt-capture-facts">
            <div>
              <dt>Who</dt>
              <dd>
                {m ? <MemberLink id={m.id}>{who}</MemberLink> : who}
                {m && <span className="pt-muted"> · {m.suspended ? "Suspended" : c.roles.find((r) => r.id === m.roleId)?.name}</span>}
              </dd>
            </div>
            <div>
              <dt>Where</dt>
              <dd>
                {feed ? (
                  <Link href={`/portal/roles?tab=feeds&f=${feed.id}`} className="pt-name-link">
                    {s.where}
                  </Link>
                ) : (
                  s.where
                )}
              </dd>
            </div>
            <div>
              <dt>When</dt>
              <dd>
                {when(s.at, { weekday: "long", month: "long", day: "numeric" })} at {time(s.at)} <span className="pt-muted">({ago(s.at)})</span>
              </dd>
            </div>
            <div>
              <dt>Device</dt>
              <dd>{s.device || "Unknown"}</dd>
            </div>
            <div>
              <dt>Security</dt>
              <dd>
                <Badge tone={s.level === "high" ? "bad" : "warn"}>{s.level === "high" ? "Max" : "Medium"}</Badge>
              </dd>
            </div>
          </dl>
          <div className="pt-capture-actions">
            {s.reviewed ? (
              <span className="pt-muted pt-reviewed-stamp">
                Reviewed{reviewer ? ` by ${fullName(reviewer)}` : ""}
                {s.reviewedAt ? `, ${when(s.reviewedAt, { month: "short", day: "numeric" })} at ${time(s.reviewedAt)}` : ""}
              </span>
            ) : (
              <Button kind="primary" icon="check" onClick={() => p.markReviewed([s.id])}>
                Mark reviewed
              </Button>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
