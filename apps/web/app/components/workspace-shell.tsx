import { useMobileMenu } from "./use-mobile-menu";
import { useState } from "react";
import { Icon } from "../routes/operations-overview";
import { Link, NavLink } from "react-router";

export interface WorkspaceLink {
  label: string;
  to: string;
}

export function WorkspaceShell({
  title,
  mobileNavigation,
  links,
  children,
  limitedRelease = false,
}: {
  title: string;
  mobileNavigation: "learner" | "admin";
  links: WorkspaceLink[];
  children: React.ReactNode;
  limitedRelease?: boolean;
}) {
  const { mobile, setMobile, menu: menuRef, toggle, escape } = useMobileMenu();
  const [compact, collapse] = useState(false);
  const learner = mobileNavigation === "learner";
  const live =
    learner &&
    (!links.length || links.some((link) => link.to === "/app/practice/live"));
  const menu = live && limitedRelease
    ? [{ label: "Dashboard", to: "/app/home" }, { label: "Practice questions", to: "/app/practice/live" }, { label: "My account & support", to: "/app/home#my-account" }]
    : live
    ? [
        { label: "Dashboard", to: "/app/home" },
        { label: "Practice", to: "/app/practice/live" },
        { label: "Timed mock", to: "/app/mock/live" },
        { label: "Full exams", to: "/app/exam/live" },
        { label: "Adaptive · Pro", to: "/app/adaptive/live" },
        { label: "Practice demo", to: "/app/practice" },
      ]
    : links;
  return (
    <div
      className={
        "od-shell cp-workspace" +
        (mobile ? " od-expanded" : "") +
        (compact ? " od-compact" : "")
      }
      onKeyDown={escape}
    >
      <a className="skip-link" href="#workspace-main">
        Skip to workspace
      </a>
      <aside className="od-side" aria-label={title + " navigation"}>
        <div
          className="od-brand workspace-header"
          style={{
            background: "transparent",
            padding: "0 12px",
            border: 0,
            justifyContent: "flex-start",
          }}
        >
          <Icon i={11} />
          <span className="brand" style={{ color: "inherit" }}>
            CertPath
          </span>
        </div>
        <nav ref={menuRef} id="cp-menu" aria-label={title + " sections"}>
          {menu.map((link, i) => link.to.includes("#") ? (
            <Link key={link.to} to={link.to} onClick={() => setMobile(false)}><Icon i={5}/><span>{link.label}</span></Link>
          ) : (
            <NavLink
              key={link.to}
              to={link.to}
              end
              title={link.label}
              aria-label={link.label}
              onClick={() => setMobile(false)}
            >
              <Icon i={[0, 12, 13, 4, 5][i] ?? 2} />
              <span>{link.label}</span>
            </NavLink>
          ))}
        </nav>
        {limitedRelease ? <a className="od-sidefoot" href="https://certpath.uk/" aria-label="CertPath home"><Icon i={8}/><span>CertPath home</span></a> : <Link className="od-sidefoot" to="/" aria-label="CertPath home"><Icon i={8}/><span>CertPath home</span></Link>}
      </aside>
      <div className="od-body">
        <header className="od-top">
          <button
            ref={toggle}
            className="od-mobile"
            aria-label="Toggle navigation"
            aria-controls="cp-menu"
            aria-expanded={mobile}
            onClick={() => setMobile(!mobile)}
          >
            <Icon i={6} />
          </button>
          <button
            className="od-desktop"
            aria-label="Toggle sidebar"
            aria-controls="cp-menu"
            aria-expanded={!compact}
            onClick={() => collapse(!compact)}
          >
            <Icon i={6} />
          </button>
          <strong>{title}</strong>
          <span className="od-role">{live ? "Student" : "Preview"}</span>
        </header>
        <main tabIndex={-1} id="workspace-main" className="cp-content">
          {children}
        </main>
      </div>
    </div>
  );
}
