import type { LibraryPairingsResponse } from "@vadevi/contracts";
import { resolveSupportedLocale } from "@vadevi/i18n/runtime";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { LoadError } from "../components/LoadError";
import { libraryStaleTime } from "../lib/query-client";
import {
  getLibraryAromaCounts,
  getLibraryPairings,
  listGrapesWithAroma,
} from "../services/library";
import { YourWines } from "./RegionTastings";
import { trailFrom, useLibraryTrail } from "./trail";
import { Wheel, type WheelNode } from "./Wheel";
import { aromaWheel, colourKinds, colourWheel, pairingWheel } from "./wheels";

type Kind = "aromas" | "colours" | "pairings";
const suggestedShown = 12;
type Pairings = Map<string, LibraryPairingsResponse["data"][number]["grapes"]>;
type Aromas = Map<string, { grapeCount: number; label: string }>;
const noPairings: Pairings = new Map();
const noAromas: Aromas = new Map();

/**
 * The library's wheels, a shelf of its page like the grapes: the aroma
 * vocabulary, by family and group, with the grapes whose sources name each
 * aroma; the colours of wine, by the kind of wine that shows them; and the
 * dishes, by meal, with the grapes that go with each — what their sources
 * say first, then what the pairing rules suggest, said as a suggestion. A
 * wheel narrows by touch; what is chosen is shown beneath it.
 */
export function LibraryWheels() {
  const { i18n, t } = useTranslation();
  const { user } = useAuth();
  const locale = resolveSupportedLocale(i18n.language);
  const [kind, setKind] = useState<Kind>("aromas");
  const [selected, setSelected] = useState<string | null>(null);
  // The pairing rules can suggest dozens of grapes for a dish: the best known
  // first, and the rest on request.
  const [allSuggested, setAllSuggested] = useState(false);
  // Library data, kept for the hour the library keeps; a failed read says so
  // and can be tried again, where the wheel used to stay greyed out — every
  // aroma and dish «no grape yet» — as if the library had none (U-06).
  const pairingQuery = useQuery({
    enabled: user !== null && kind === "pairings",
    queryFn: async ({ signal }): Promise<Pairings> =>
      new Map(
        (await getLibraryPairings(user!, locale, signal)).map((entry) => [
          entry.family,
          entry.grapes,
        ]),
      ),
    queryKey: ["library", "pairings", locale],
    retry: 1,
    staleTime: libraryStaleTime,
  });
  const aromaQuery = useQuery({
    enabled: user !== null,
    queryFn: async ({ signal }): Promise<Aromas> =>
      new Map(
        (await getLibraryAromaCounts(user!, locale, signal)).map((aroma) => [aroma.term, aroma]),
      ),
    queryKey: ["library", "aroma-counts", locale],
    retry: 1,
    staleTime: libraryStaleTime,
  });

  const term = selected?.startsWith("aroma:") === true ? selected.slice("aroma:".length) : null;
  const grapeQuery = useQuery({
    enabled: user !== null && term !== null,
    queryFn: ({ signal }) => listGrapesWithAroma(user!, term ?? "", locale, signal),
    queryKey: ["library", "grapes-with-aroma", term, locale],
    retry: 1,
    staleTime: libraryStaleTime,
  });

  const map: Aromas = aromaQuery.data ?? noAromas;
  const dishes: Pairings = pairingQuery.data ?? noPairings;
  // The read the wheel on screen depends on, when it failed.
  const failedRead =
    kind === "aromas" && aromaQuery.isError
      ? aromaQuery
      : kind === "pairings" && pairingQuery.isError
        ? pairingQuery
        : term !== null && grapeQuery.isError
          ? grapeQuery
          : null;
  const root: WheelNode =
    kind === "aromas"
      ? aromaWheel(
          t,
          (term) => map.get(term)?.label ?? term,
          (term) => (map.get(term)?.grapeCount ?? 0) === 0,
        )
      : kind === "colours"
        ? colourWheel(t)
        : pairingWheel(t, (family) => dishes.get(family)?.length ?? 0);
  const switchTo = (next: Kind) => {
    setKind(next);
    setSelected(null);
  };

  const list = term === null ? null : (grapeQuery.data ?? null);
  const hue = selected?.startsWith("hue:") === true ? selected.slice("hue:".length) : null;
  const dish = selected?.startsWith("dish:") === true ? selected.slice("dish:".length) : null;
  const goWith = dish === null ? [] : (dishes.get(dish) ?? []);
  // Grapes and wines reached from here lead back here, and on from here.
  const trail = trailFrom(t("library.wheels.title"), "/library?tab=wheels", useLibraryTrail());

  return (
    <>
      <p className="section-help">{t("library.wheels.intro")}</p>
      <section aria-label={t("library.wheels.title")} className="settings-card wheel-card">
        <div aria-label={t("library.wheels.title")} className="segmented-control" role="group">
          {(["aromas", "colours", "pairings"] as const).map((option) => (
            <button
              aria-pressed={kind === option}
              key={option}
              onClick={() => switchTo(option)}
              type="button"
            >
              {t(`library.wheels.${option}`)}
            </button>
          ))}
        </div>
        <Wheel
          detail={(node) => {
            if (node.id.startsWith("aroma:")) {
              const count = map.get(node.id.slice("aroma:".length))?.grapeCount ?? 0;
              return count === 0
                ? t("library.wheels.noGrapeShort")
                : t("library.wheels.grapeCount", { count });
            }
            if (node.id.startsWith("dish:")) {
              const count = dishes.get(node.id.slice("dish:".length))?.length ?? 0;
              return count === 0
                ? t("library.wheels.noGrapeShort")
                : t("library.wheels.grapeCount", { count });
            }
            if (node.id.startsWith("hue:")) {
              const found = colourKinds.find((entry) =>
                (entry.hues as readonly string[]).includes(node.id.slice("hue:".length)),
              );
              return found === undefined
                ? null
                : t("library.wheels.colourOf", { kind: t(`tasting.value.${found.kind}`) });
            }
            return null;
          }}
          key={kind}
          label={t(`library.wheels.${kind}`)}
          onSelect={(node) => {
            setSelected(node.id);
            setAllSuggested(false);
          }}
          root={root}
          selected={selected}
        />
        {failedRead === null ? null : (
          <LoadError
            message={t("library.wheels.loadError")}
            onRetry={() => void failedRead.refetch()}
            retrying={failedRead.isFetching}
          />
        )}
        <div aria-live="polite" className="wheel-choice">
          {selected === null ? <p className="section-help">{t("library.wheels.pick")}</p> : null}
          {term !== null && list !== null && list.length > 0 ? (
            <>
              <p className="section-help">
                {t("library.wheels.grapesWith", { count: list.length })}
              </p>
              <ul className="library-chips">
                {list.map((grape) => (
                  <li key={grape.id}>
                    <Link className="text-link" state={trail} to={`/library/grapes/${grape.id}`}>
                      {grape.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {/* A dish chosen: its grapes, what their sources say apart from
              what the rules suggest. */}
          {dish === null || pairingQuery.isError ? null : goWith.length === 0 ? (
            <p className="section-help">{t("library.wheels.noPairing")}</p>
          ) : (
            [true, false].map((said) => {
              const all = goWith.filter((grape) => grape.said === said);
              const these = said || allSuggested ? all : all.slice(0, suggestedShown);
              return these.length === 0 ? null : (
                <div key={String(said)}>
                  <p className="section-help">
                    {said ? t("library.wheels.pairingSaid") : t("library.wheels.pairingSuggested")}
                  </p>
                  <ul className="library-chips">
                    {these.map((grape) => (
                      <li key={grape.id}>
                        <Link
                          className="text-link"
                          state={trail}
                          to={`/library/grapes/${grape.id}`}
                        >
                          {grape.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {said || all.length <= suggestedShown ? null : (
                    <button
                      className="text-button"
                      onClick={() => setAllSuggested((shown) => !shown)}
                      type="button"
                    >
                      {allSuggested
                        ? t("library.wheels.showFewer")
                        : t("library.wheels.showAll", { count: all.length })}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
        {/* A colour chosen: the reader's own wines tasted in it. */}
        {hue === null ? null : (
          <YourWines
            backHere={trail}
            empty={t("library.wheels.noWinesInColour")}
            filter={{ hue }}
            key={hue}
            title={t("library.wheels.yourWinesInColour", {
              colour: t(`tasting.hueOption.${hue}`).toLowerCase(),
            })}
          />
        )}
      </section>
    </>
  );
}
