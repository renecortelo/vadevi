import type { BootstrapResponse } from "@vadevi/contracts";
import { BrandLockup } from "../brand/Wordmark";
import { ConnectionStatus } from "./ConnectionStatus";
import { LocaleToggle } from "./LocaleToggle";
import { ThemeButton } from "./ThemeToggle";
import { SyncStatus } from "./SyncStatus";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router";
import { useTranslation } from "react-i18next";

import { useKeepFocusVisible } from "../lib/keep-focus-visible";
import { useViewTransition } from "../motion/useViewTransition";
import { BackLink } from "../navigation/BackLink";
import { SectionTabs } from "../navigation/SectionTabs";
import { sectionOf, sections } from "../navigation/sections";
import { useSession } from "../session/SessionContext";

type SpaceOption = BootstrapResponse["data"]["spaces"][number];

/**
 * The value that turns the Space menu into a way to reach Space management.
 * A menu that also performs an action is a compromise — it is chosen here
 * because the alternative was a separate link crowding the bar, and because the
 * option reads as a destination rather than as a Space. The selection is put
 * back immediately, so the menu never appears to hold a Space you are not in.
 */
const manageSpacesValue = "__manage__";

/** The name the server gives every personal Space when it is created. */
const defaultPersonalName = "Personal space";

export function AppShell() {
  const { bootstrap, isUpdating, signOut, updateProfile } = useSession();
  const { t } = useTranslation();
  const transition = useViewTransition();
  const navigate = useNavigate();
  // A field moved to never ends behind the bars at the bottom (R-01).
  useKeepFocusVisible();
  // A new page opens at its top. It used to keep the last page's scroll, so a
  // wine opened from far down a list opened halfway down, its way back out of
  // sight. Going back keeps the browser's own place; a change of filter on the
  // same page is not a new page.
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType !== "POP") globalThis.scrollTo?.(0, 0);
  }, [navigationType, pathname]);
  const [switchError, setSwitchError] = useState(false);
  const activeSpaceId = bootstrap.data.user.activeSpaceId;

  async function switchSpace(value: string) {
    if (value === manageSpacesValue) {
      void navigate("/spaces");
      return;
    }
    setSwitchError(false);
    try {
      await updateProfile({ activeSpaceId: value });
    } catch {
      setSwitchError(true);
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        {t("skipToContent")}
      </a>

      {/* The wordmark is a sibling of the bars rather than a child, so it can
          head the navigation column on wide viewports and sit beside the status
          on narrow ones without the markup changing. That left it outside every
          landmark (P32, R-05), and it is the same way home as «Home» in the
          navigation: so it is for a finger or a pointer only, and a keyboard
          or a screen reader meets «Home» once. */}
      <NavLink aria-hidden="true" className="wordmark" tabIndex={-1} to="/">
        <BrandLockup />
      </NavLink>

      {/* Beside the brand: what you glance at, and the way out. */}
      <header className="topbar">
        <div className="topbar__status">
          <ConnectionStatus />
          <SyncStatus />
        </div>
        {/* The reader's own settings, small, beside the way out: a language
            code and a sun or a moon. */}
        <div className="topbar__preferences">
          <LocaleToggle />
          <ThemeButton />
          <button className="text-button" onClick={() => void signOut()} type="button">
            {t("auth.signOut")}
          </button>
        </div>
      </header>

      {/* Below it: the Space, the one menu worth its full width. Everything
          that used to sit here as a link now lives on the About screen. */}
      {/* A region of its own, named as its menu is, so a screen reader finds
          the Space among the page's landmarks (P32, R-05). */}
      <section aria-label={t("space.switchLabel")} className="controlbar">
        <div className="space-switcher">
          <label className="sr-only" htmlFor="active-space">
            {t("space.switchLabel")}
          </label>
          <select
            aria-busy={isUpdating}
            disabled={isUpdating}
            id="active-space"
            onChange={(event) => void switchSpace(event.target.value)}
            value={activeSpaceId}
          >
            {bootstrap.data.spaces.map((space: SpaceOption) => (
              <option key={space.id} value={space.id}>
                {/* The personal Space is created with an English name before
                    the reader has chosen a language; until they rename it,
                    it is called what their language calls it. */}
                {space.type === "personal" && space.name === defaultPersonalName
                  ? t("spaces.type.personal")
                  : space.name}
              </option>
            ))}
            <option value={manageSpacesValue}>{t("spaces.manageAction")}</option>
          </select>
          {switchError ? (
            <span className="form-error" role="alert">
              {t("space.switchError")}
            </span>
          ) : null}
        </div>
      </section>

      <nav aria-label={t("primaryNav")} className="primary-nav">
        {/* Five destinations; a section lights up on any of its pages. */}
        {sections.map((item) => {
          const active = sectionOf(pathname) === item;
          return (
            <NavLink
              aria-current={active ? "page" : undefined}
              className={`nav-link${active ? " nav-link--active" : ""}`}
              end={item.key === "home"}
              key={item.key}
              onClick={transition(item.to)}
              to={item.to}
            >
              <item.Icon />
              <span>{t(`nav.${item.key}`)}</span>
            </NavLink>
          );
        })}
      </nav>

      <main className="main-content" id="main-content" tabIndex={-1}>
        <SectionTabs />
        <BackLink />
        <Outlet />
      </main>
    </div>
  );
}
