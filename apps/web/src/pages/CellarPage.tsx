import "./CellarPage.css";

import {
  type Bottle,
  type BottleListResponse,
  type CurrencyCode,
  supportedCurrencies,
  toMinorUnits,
  type WineLookupItem,
} from "@vadevi/contracts";
import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { parseDecimalInput } from "../lib/decimal";
import { useAuth } from "../auth/AuthContext";
import { offlineDatabase, partitionId } from "../offline/database";
import { WinePicker } from "../components/WinePicker";
import { createIdempotencyKey } from "../security/idempotency";
import { lookupWines } from "../services/api";
import { createPurchase, getBottles, updateBottle } from "../services/cellar";
import { useSession } from "../session/SessionContext";
import { LoadError } from "../components/LoadError";
import { LoadMoreButton } from "../components/LoadMoreButton";
import { NeedsConnection } from "../components/NeedsConnection";
import { useOnlineStatus } from "../lib/online-status";
import { useNextPage, useRefresh, useServerOrCopy } from "../lib/offline-query";

const emptyCellar: BottleListResponse = {
  data: {
    bottles: [],
    hasMore: false,
    inventory: { finished: 0, gifted: 0, opened: 0, owned: 0, removed: 0, totalAvailable: 0 },
    nextCursor: null,
  },
};

interface CellarScreen {
  bottles: BottleListResponse;
  /** The wines a purchase can be for. */
  wines: WineLookupItem[];
}

/** One empty list, so a screen with no wines yet does not make a new one each render. */
const noWines: WineLookupItem[] = [];

export function CellarPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const userId = user?.uid ?? "";
  const [searched, setSearched] = useState<WineLookupItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  // A price or quantity that is not one, said beside the fields (U-05).
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [wineId, setWineId] = useState("");
  const [merchantName, setMerchantName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("EUR");
  const [quantity, setQuantity] = useState("1");

  // The Space's in the key: a Space switched mid-read cannot show the old
  // one's answer under the new one's name.
  const queryKey = useMemo(() => ["cellar", userId, spaceId], [spaceId, userId]);
  const cellar = useServerOrCopy<CellarScreen>(
    queryKey,
    {
      ask: async (signal) => {
        const [bottles, wines] = await Promise.all([
          getBottles(user!, spaceId, undefined, signal),
          lookupWines(user!, spaceId, undefined, signal),
        ]);
        return { bottles, wines };
      },
      copy: async () => {
        const [kept, memory] = await Promise.all([
          offlineDatabase.cellar.get(partitionId(userId, spaceId)),
          offlineDatabase.snapshots.where("[userId+spaceId]").equals([userId, spaceId]).toArray(),
        ]);
        return {
          bottles: kept?.response ?? emptyCellar,
          wines: memory.map((snapshot) => snapshot.wine),
        };
      },
      keep: ({ bottles }) =>
        offlineDatabase.cellar.put({
          id: partitionId(userId, spaceId),
          response: bottles,
          spaceId,
          updatedAt: new Date().toISOString(),
          userId,
        }),
    },
    { enabled: user !== null },
  );
  const response = cellar.data?.value.bottles ?? emptyCellar;
  const wines = searched ?? cellar.data?.value.wines ?? noWines;
  const usingCache = cellar.data?.fromCopy ?? false;
  const loading = cellar.isPending;
  const online = useOnlineStatus();
  const refresh = useRefresh(queryKey);
  const { loading: loadingMore, nextPage } = useNextPage<CellarScreen>(queryKey);
  async function load() {
    setSearched(null);
    await refresh();
  }

  const wineById = useMemo(
    () => new Map(wines.map((wine): [string, WineLookupItem] => [wine.id, wine])),
    [wines],
  );

  function showMore() {
    const cursor = response.data.nextCursor;
    if (user === null || cursor === null) return;
    void nextPage(
      () => getBottles(user, spaceId, { cursor }),
      (current, page) => ({
        ...current,
        bottles: {
          data: { ...page.data, bottles: [...current.bottles.data.bottles, ...page.data.bottles] },
        },
      }),
    );
  }

  async function submitPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (user === null || !online || wineId.length === 0) return;
    const parsedAmount = parseDecimalInput(amount) ?? Number.NaN;
    const parsedQuantity = Number.parseInt(quantity, 10);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0 || !(parsedQuantity >= 1)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSaving(true);
    setFailed(false);
    try {
      await createPurchase(
        user,
        spaceId,
        {
          createBottles: true,
          currency,
          merchantName,
          purchasedAt: new Date().toISOString(),
          quantity: parsedQuantity,
          unitAmountMinor: toMinorUnits(parsedAmount, currency),
          wineId,
        },
        createIdempotencyKey(),
      );
      setAmount("");
      setMerchantName("");
      setQuantity("1");
      await load();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  async function transition(bottle: Bottle, state: Bottle["state"]) {
    if (user === null || !online) return;
    setSaving(true);
    setFailed(false);
    try {
      await updateBottle(user, spaceId, bottle.id, {
        occurredAt: new Date().toISOString(),
        state,
        version: bottle.version,
      });
      await load();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  /** Refresh the pickable wines from the server as the reader types. Without
   *  this the picker can only offer the page of wines already loaded, which is
   *  where the old hundred-wine ceiling still bit. */
  async function searchWines(query: string) {
    if (user === null || !online) return;
    try {
      setSearched(await lookupWines(user, spaceId, query));
    } catch {
      // Keep whatever is already offered; the reader can still pick from it.
    }
  }

  return (
    <section className="collection-page">
      <header className="page-heading collection-heading">
        <div>
          <p className="eyebrow">{t("cellar.eyebrow")}</p>
          <h1>{t("cellar.title")}</h1>
          <p>{t("cellar.body")}</p>
        </div>
      </header>

      {usingCache ? <p className="offline-banner">{t("cellar.cached")}</p> : null}
      {cellar.data?.failed === true ? (
        <LoadError
          message={t("cellar.error")}
          onRetry={() => void cellar.refetch()}
          retrying={cellar.isFetching}
        />
      ) : null}
      {failed ? <p className="form-error">{t("cellar.saveError")}</p> : null}

      <section aria-label={t("cellar.inventoryTitle")} className="inventory-grid">
        {(["owned", "opened", "finished", "gifted"] as const).map((state) => (
          <article className="inventory-card" key={state}>
            <span>{t(`cellar.state.${state}`)}</span>
            <strong>{response.data.inventory[state]}</strong>
          </article>
        ))}
        <article className="inventory-card inventory-card--accent">
          <span>{t("cellar.available")}</span>
          <strong>{response.data.inventory.totalAvailable}</strong>
        </article>
      </section>

      <section className="collection-form-card">
        <h2>{t("cellar.purchaseTitle")}</h2>
        <p>{online ? t("cellar.purchaseBody") : t("cellar.onlineRequired")}</p>
        <form className="collection-form" onSubmit={(event) => void submitPurchase(event)}>
          <WinePicker
            onSearch={searchWines}
            label={t("cellar.wine")}
            onChange={setWineId}
            onCreated={() => load()}
            required
            value={wineId}
            wines={wines}
          />
          <label>
            {t("cellar.merchant")}
            <input
              maxLength={200}
              onChange={(event) => setMerchantName(event.target.value)}
              required
              value={merchantName}
            />
          </label>
          <label>
            {t("cellar.unitPrice")}
            <input
              aria-describedby={invalid ? "purchase-invalid" : undefined}
              aria-invalid={invalid}
              inputMode="decimal"
              onChange={(event) => setAmount(event.target.value)}
              required
              value={amount}
            />
          </label>
          <label>
            {t("cellar.currency")}
            <select
              onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
              value={currency}
            >
              {supportedCurrencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("cellar.quantity")}
            <input
              max="100"
              min="1"
              onChange={(event) => setQuantity(event.target.value)}
              required
              type="number"
              value={quantity}
            />
          </label>
          <button className="primary-button" disabled={saving || !online || wines.length === 0}>
            {saving ? t("cellar.saving") : t("cellar.recordPurchase")}
          </button>
          <NeedsConnection />
          {invalid ? (
            <p className="form-error" id="purchase-invalid" role="alert">
              {t("cellar.invalidAmount")}
            </p>
          ) : null}
        </form>
      </section>

      <section>
        <h2>{t("cellar.bottlesTitle")}</h2>
        {loading ? <p>{t("cellar.loading")}</p> : null}
        {!loading && response.data.bottles.length === 0 ? (
          <div className="empty-state">
            <p>{t("cellar.empty")}</p>
          </div>
        ) : (
          <div className="bottle-grid">
            {response.data.bottles.map((bottle: Bottle) => {
              // The name the list itself carries: the picker's wines change as
              // the reader types, and hold only some of the Space's.
              const wine = bottle.wine ?? wineById.get(bottle.wineId);
              return (
                <article className="bottle-card" key={bottle.id}>
                  <span className="evidence-chip" data-evidence="observed">
                    {t(`cellar.state.${bottle.state}`)}
                  </span>
                  <h3>{wine?.displayName ?? t("cellar.unknownWine")}</h3>
                  <p>{wine?.producerName ?? "—"}</p>
                  {bottle.storageLocation === null ? null : <p>{bottle.storageLocation}</p>}
                  <div className="collection-card-actions">
                    {bottle.state === "owned" ? (
                      <>
                        <button
                          disabled={saving || !online}
                          onClick={() => void transition(bottle, "opened")}
                          type="button"
                        >
                          {t("cellar.openBottle")}
                        </button>
                        <button
                          disabled={saving || !online}
                          onClick={() => void transition(bottle, "gifted")}
                          type="button"
                        >
                          {t("cellar.giftBottle")}
                        </button>
                      </>
                    ) : null}
                    {bottle.state === "opened" ? (
                      <button
                        disabled={saving || !online}
                        onClick={() => void transition(bottle, "finished")}
                        type="button"
                      >
                        {t("cellar.finishBottle")}
                      </button>
                    ) : null}
                    {bottle.state === "owned" || bottle.state === "opened" ? (
                      <button
                        disabled={saving || !online}
                        onClick={() => void transition(bottle, "removed")}
                        type="button"
                      >
                        {t("cellar.removeBottle")}
                      </button>
                    ) : null}
                    {bottle.state === "owned" || bottle.state === "opened" ? (
                      <NeedsConnection />
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {(response.data.nextCursor ?? null) === null ? null : (
          <LoadMoreButton
            count={response.data.bottles.length}
            loading={loadingMore}
            onClick={() => showMore()}
          />
        )}
      </section>
    </section>
  );
}
